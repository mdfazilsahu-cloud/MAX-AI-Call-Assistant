import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  clampArOffset,
  clampArScale,
  normalizeArRotation,
} from '../services/arCapabilities';
import type {
  ArGestureMode,
  ArModeKind,
  ArPlacementSnapshot,
  ArRobotAction,
  ArTrackingState,
} from '../types/arCompanion';
import type { RobotEmotion } from '../types/robot';
import { buildArRobotRig, type ArRobotRigController } from './arRobotRig';

// Minimal WebXR ambient interfaces so TS compiles cleanly across lib versions
interface XrPoseLike {
  transform: {
    matrix: Float32Array;
    position: DOMPointReadOnly;
    orientation: DOMPointReadOnly;
  };
}

interface XrAnchorLike {
  anchorSpace: XRSpace;
  delete?: () => void;
}

interface XrHitTestResultLike {
  getPose: (baseSpace: XRSpace) => XrPoseLike | null;
  createAnchor?: () => Promise<XrAnchorLike>;
}

interface XrFrameLike {
  getHitTestResults?: (source: unknown) => XrHitTestResultLike[];
  getPose?: (space: XRSpace, baseSpace: XRSpace) => XrPoseLike | null;
}

interface XrSessionLike extends EventTarget {
  requestReferenceSpace: (type: string) => Promise<XRSpace>;
  requestHitTestSource?: (options: { space: XRSpace }) => Promise<{ cancel?: () => void }>;
  end: () => Promise<void>;
}

interface NavigatorWithXr {
  xr?: {
    requestSession: (mode: string, options?: Record<string, unknown>) => Promise<XrSessionLike>;
  };
}

export interface ArEngineLiveState {
  emotion: RobotEmotion;
  action: ArRobotAction;
  isSpeaking: boolean;
  speechLevel: number;
  speechRoundness: number;
  gestureMode: ArGestureMode;
}

export interface ArCompanionEngineOptions {
  container: HTMLElement;
  mode: ArModeKind;
  domOverlayRoot?: HTMLElement | null;
  getLiveState: () => ArEngineLiveState;
  onPlacementChange?: (snapshot: ArPlacementSnapshot) => void;
  onRobotTapped?: () => void;
  onXrEnded?: () => void;
  onXrError?: (message: string) => void;
}

function detectSoftwareWebGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Basic Render|Mesa OffScreen/i.test(renderer);
  } catch {
    return false;
  }
}

export class ArCompanionEngine {
  private readonly container: HTMLElement;
  private readonly mode: ArModeKind;
  private readonly domOverlayRoot: HTMLElement | null;
  private readonly getLiveState: () => ArEngineLiveState;
  private readonly onPlacementChange?: (snapshot: ArPlacementSnapshot) => void;
  private readonly onRobotTapped?: () => void;
  private readonly onXrEnded?: () => void;
  private readonly onXrError?: (message: string) => void;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly isSoftwareGl: boolean;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private readonly robot: ArRobotRigController;
  private readonly shadowCatcher: THREE.Mesh;
  private readonly reticle: THREE.Mesh;
  private readonly studioGroup: THREE.Group;
  private readonly controls: OrbitControls | null = null;
  private readonly resizeObserver: ResizeObserver;

  // Pre-allocated scratch math objects (zero per-frame GC)
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _pointerNdc = new THREE.Vector2();
  private readonly _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _hitPoint = new THREE.Vector3();
  private readonly _matrix = new THREE.Matrix4();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _tmpScale = new THREE.Vector3();

  // Placement & tracking state
  private userX = 0;
  private userZ = 0;
  private userRotationY = 0;
  private userScale = 1.0;
  private trackingState: ArTrackingState;
  private surfaceDetected = false;
  private isAnchored = false;
  private hasInitialPlacement = false;
  private lastReportedSignature = '';

  // WebXR session state
  private xrSession: XrSessionLike | null = null;
  private hitTestSource: { cancel?: () => void } | null = null;
  private hitTestSourceRequested = false;
  private activeAnchor: XrAnchorLike | null = null;
  private lastReticleMatrix = new THREE.Matrix4();
  private lastHitResult: XrHitTestResultLike | null = null;

  // Pointer gesture tracking
  private activePointers = new Map<number, { x: number; y: number }>();
  private pointerDownPos: { x: number; y: number } | null = null;
  private pointerDownTime = 0;
  private didDrag = false;
  private prevPinchDist = 0;
  private prevTwistAngle = 0;
  private dragOffsetX = 0;
  private dragOffsetZ = 0;
  private isDraggingFloor = false;

  // Loop & lifecycle
  private disposed = false;
  private rafId = 0;
  private timeoutId = 0;
  private lastFrameTime = performance.now();
  private elapsed = 0;

  constructor(options: ArCompanionEngineOptions) {
    this.container = options.container;
    this.mode = options.mode;
    this.domOverlayRoot = options.domOverlayRoot ?? null;
    this.getLiveState = options.getLiveState;
    this.onPlacementChange = options.onPlacementChange;
    this.onRobotTapped = options.onRobotTapped;
    this.onXrEnded = options.onXrEnded;
    this.onXrError = options.onXrError;

    this.trackingState =
      options.mode === 'webxr'
        ? 'scanning_surface'
        : options.mode === 'camera_overlay'
          ? 'overlay_untracked'
          : 'studio_interactive';

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.scene = new THREE.Scene();
    if (this.mode === 'studio_3d') {
      this.scene.background = new THREE.Color(0x060b1a);
      this.scene.fog = new THREE.Fog(0x060b1a, 5.5, 14);
    } else {
      this.scene.background = null;
    }

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.05, 40);
    if (this.mode === 'studio_3d') {
      this.camera.position.set(0.55, 1.32, 2.75);
    } else {
      this.camera.position.set(0, 1.15, 2.55);
    }

    // Create renderer (alpha transparency for AR & live camera overlay)
    const isTransparent = this.mode !== 'studio_3d';
    const tempCanvas = document.createElement('canvas');
    const tempGl = tempCanvas.getContext('webgl2') || tempCanvas.getContext('webgl');
    this.isSoftwareGl = tempGl ? detectSoftwareWebGl(tempGl) : false;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: isTransparent,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    if (isTransparent) {
      this.renderer.setClearColor(0x000000, 0);
    }
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // PBR image-based lighting on every device
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envTarget.texture;
    roomEnv.dispose();

    // Balanced three-point + hemisphere studio/room lighting rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.05);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.15);
    keyLight.position.set(2.4, 4.2, 2.8);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 12;
      const s = 2.4;
      keyLight.shadow.camera.left = -s;
      keyLight.shadow.camera.right = s;
      keyLight.shadow.camera.top = s;
      keyLight.shadow.camera.bottom = -s;
      keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-2.6, 2.4, -2.2);
    this.scene.add(rimLight);

    // Real-floor shadow catcher plane
    const shadowGeo = new THREE.PlaneGeometry(7, 7);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.42 });
    this.shadowCatcher = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.shadowCatcher);

    // Studio futuristic landing pad (visible only in Studio 3D fallback mode)
    this.studioGroup = new THREE.Group();
    this.studioGroup.visible = this.mode === 'studio_3d';
    const grid = new THREE.GridHelper(10, 20, 0x1d4ed8, 0x101c3d);
    grid.position.y = 0.001;
    this.studioGroup.add(grid);

    const padOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.74, 48),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      }),
    );
    padOuter.rotation.x = -Math.PI / 2;
    padOuter.position.y = 0.003;
    this.studioGroup.add(padOuter);

    const padInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0b1530,
        roughness: 0.35,
        metalness: 0.65,
      }),
    );
    padInner.rotation.x = -Math.PI / 2;
    padInner.position.y = 0.002;
    padInner.receiveShadow = !this.isSoftwareGl;
    this.studioGroup.add(padInner);
    this.scene.add(this.studioGroup);

    // WebXR surface hit-test reticle ring
    const reticleGeo = new THREE.RingGeometry(0.16, 0.22, 36);
    reticleGeo.rotateX(-Math.PI / 2);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.reticle = new THREE.Mesh(reticleGeo, reticleMat);
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    // Build full-body articulated MAX AR robot
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.robot = buildArRobotRig({
      maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.robot.root.visible = this.mode !== 'webxr';
    this.scene.add(this.robot.root);

    // OrbitControls only in Studio 3D mode (in camera overlay we use direct drag/pinch/rotate)
    if (this.mode === 'studio_3d') {
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.target.set(0, 0.66, 0);
      this.controls.enableDamping = !this.isSoftwareGl;
      this.controls.dampingFactor = 0.08;
      this.controls.minDistance = 1.1;
      this.controls.maxDistance = 6.2;
      this.controls.maxPolarAngle = Math.PI * 0.49;
      this.controls.minPolarAngle = 0.2;
      this.controls.update();
    } else {
      this.camera.lookAt(0, 0.68, 0);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.attachPointerListeners();
    this.emitPlacement();

    if (this.mode === 'webxr') {
      void this.startWebXrSession();
    } else {
      this.startStandardLoop();
    }
  }

  public getIsSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  public resetPosition(): void {
    this.userX = 0;
    this.userZ = 0;
    this.userRotationY = 0;
    this.userScale = 1.0;

    if (this.mode === 'webxr') {
      if (this.activeAnchor?.delete) {
        try {
          this.activeAnchor.delete();
        } catch {
          // Ignore already-deleted anchors
        }
      }
      this.activeAnchor = null;
      this.isAnchored = false;
      this.hasInitialPlacement = false;
      this.robot.root.visible = false;
      this.trackingState = this.surfaceDetected ? 'ready_to_place' : 'scanning_surface';
    } else {
      this.robot.root.position.set(0, 0, 0);
      this.robot.root.rotation.set(0, 0, 0);
      this.robot.root.scale.setScalar(1);
      if (this.controls) {
        this.camera.position.set(0.55, 1.32, 2.75);
        this.controls.target.set(0, 0.66, 0);
        this.controls.update();
      }
    }
    this.emitPlacement();
  }

  public setScale(nextScale: number): void {
    this.userScale = clampArScale(nextScale);
    this.robot.root.scale.setScalar(this.userScale);
    this.emitPlacement();
  }

  public adjustScale(delta: number): void {
    this.setScale(this.userScale + delta);
  }

  public rotateBy(deltaRad: number): void {
    this.userRotationY = normalizeArRotation(this.userRotationY + deltaRad);
    this.robot.root.rotation.y = this.userRotationY;
    this.emitPlacement();
  }

  public triggerTapReaction(): void {
    this.robot.triggerTapReaction();
  }

  public placeAtReticle(): boolean {
    if (this.mode !== 'webxr' || !this.reticle.visible) return false;
    this.applyPlacementFromReticle();
    return true;
  }

  private async startWebXrSession(): Promise<void> {
    const navXr = (navigator as unknown as NavigatorWithXr).xr;
    if (!navXr || typeof navXr.requestSession !== 'function') {
      this.onXrError?.('WebXR API is not available in this browser.');
      return;
    }

    try {
      const init: Record<string, unknown> = {
        requiredFeatures: ['local'],
        optionalFeatures: ['hit-test', 'anchors', 'dom-overlay'],
      };
      if (this.domOverlayRoot) {
        init.domOverlay = { root: this.domOverlayRoot };
      }

      const session = await navXr.requestSession('immersive-ar', init);
      if (this.disposed) {
        await session.end();
        return;
      }

      this.xrSession = session;
      this.renderer.xr.enabled = true;
      this.renderer.xr.setReferenceSpaceType('local');
      await this.renderer.xr.setSession(session as unknown as XRSession);

      session.addEventListener('end', () => {
        this.xrSession = null;
        this.hitTestSource = null;
        this.hitTestSourceRequested = false;
        if (!this.disposed) {
          this.onXrEnded?.();
        }
      });

      session.addEventListener('select', () => {
        if (this.reticle.visible) {
          this.applyPlacementFromReticle();
        }
      });

      this.renderer.setAnimationLoop((time: number, frame?: XRFrame) => {
        this.onXrFrame(time, frame as unknown as XrFrameLike | undefined);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start WebXR AR session.';
      this.onXrError?.(msg);
    }
  }

  private applyPlacementFromReticle(): void {
    this.lastReticleMatrix.decompose(this._tmpPos, this._tmpQuat, this._tmpScale);
    this.robot.root.position.copy(this._tmpPos);
    this.shadowCatcher.position.set(this._tmpPos.x, this._tmpPos.y, this._tmpPos.z);
    this.robot.root.visible = true;

    // Face the camera horizontally on initial placement
    this.camera.getWorldPosition(this._hitPoint);
    const faceAngle = Math.atan2(
      this._hitPoint.x - this._tmpPos.x,
      this._hitPoint.z - this._tmpPos.z,
    );
    this.userRotationY = normalizeArRotation(faceAngle);
    this.robot.root.rotation.set(0, this.userRotationY, 0);
    this.robot.root.scale.setScalar(this.userScale);
    this.hasInitialPlacement = true;
    this.trackingState = 'anchored';
    this.robot.triggerTapReaction();

    // Attempt native WebXR spatial anchor for persistent world locking
    if (this.lastHitResult && typeof this.lastHitResult.createAnchor === 'function') {
      void this.lastHitResult
        .createAnchor()
        .then((anchor) => {
          if (this.disposed) {
            anchor.delete?.();
            return;
          }
          if (this.activeAnchor?.delete) {
            try {
              this.activeAnchor.delete();
            } catch {
              // ignore
            }
          }
          this.activeAnchor = anchor;
          this.isAnchored = true;
          this.emitPlacement();
        })
        .catch(() => {
          this.isAnchored = false;
          this.emitPlacement();
        });
    } else {
      this.isAnchored = false;
    }

    this.emitPlacement();
  }

  private onXrFrame(nowMs: number, frame?: XrFrameLike): void {
    if (this.disposed) return;

    const dt = Math.min(Math.max((nowMs - this.lastFrameTime) / 1000, 0.001), 0.05);
    this.lastFrameTime = nowMs;
    this.elapsed += dt;

    const refSpace = this.renderer.xr.getReferenceSpace();
    if (frame && this.xrSession && !this.hitTestSourceRequested) {
      this.hitTestSourceRequested = true;
      void this.xrSession
        .requestReferenceSpace('viewer')
        .then((viewerSpace) => {
          if (this.xrSession?.requestHitTestSource) {
            return this.xrSession.requestHitTestSource({ space: viewerSpace });
          }
          return null;
        })
        .then((source) => {
          if (source && !this.disposed) {
            this.hitTestSource = source;
          }
        })
        .catch(() => {
          // Hit test unavailable on this device
        });
    }

    if (frame && refSpace) {
      // Update world-locked anchor pose if native anchor exists
      if (this.activeAnchor && typeof frame.getPose === 'function') {
        const anchorPose = frame.getPose(this.activeAnchor.anchorSpace, refSpace);
        if (anchorPose) {
          this._matrix.fromArray(anchorPose.transform.matrix);
          this._matrix.decompose(this._tmpPos, this._tmpQuat, this._tmpScale);
          this.robot.root.position.copy(this._tmpPos);
          this.shadowCatcher.position.set(this._tmpPos.x, this._tmpPos.y, this._tmpPos.z);
        }
      }

      // Update surface hit-test reticle
      if (this.hitTestSource && typeof frame.getHitTestResults === 'function') {
        const hits = frame.getHitTestResults(this.hitTestSource);
        if (hits.length > 0) {
          const hit = hits[0];
          const pose = hit.getPose(refSpace);
          if (pose) {
            this.reticle.visible = !this.hasInitialPlacement;
            this.reticle.matrix.fromArray(pose.transform.matrix);
            this.lastReticleMatrix.fromArray(pose.transform.matrix);
            this.lastHitResult = hit;
            if (!this.surfaceDetected) {
              this.surfaceDetected = true;
              if (!this.hasInitialPlacement) {
                this.trackingState = 'ready_to_place';
              }
              this.emitPlacement();
            }
          }
        } else {
          this.reticle.visible = false;
        }
      }
    }

    const live = this.getLiveState();
    this.robot.update({
      dt,
      elapsed: this.elapsed,
      emotion: live.emotion,
      action: live.action,
      isSpeaking: live.isSpeaking,
      speechLevel: live.speechLevel,
      speechRoundness: live.speechRoundness,
    });

    this.renderer.render(this.scene, this.camera);
  }

  private startStandardLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;

      const dt = Math.min(Math.max((nowMs - this.lastFrameTime) / 1000, 0.001), 0.05);
      this.lastFrameTime = nowMs;
      this.elapsed += dt;

      if (this.controls) {
        this.controls.update();
      }

      const live = this.getLiveState();
      this.robot.update({
        dt,
        elapsed: this.elapsed,
        emotion: live.emotion,
        action: live.action,
        isSpeaking: live.isSpeaking,
        speechLevel: live.speechLevel,
        speechRoundness: live.speechRoundness,
      });

      this.renderer.render(this.scene, this.camera);

      // Software WebGL pacing: never stack setTimeout immediately after a draw call
      if (this.isSoftwareGl) {
        const scheduleNext = () => {
          if (this.disposed) return;
          this.timeoutId = window.setTimeout(() => {
            if (!this.disposed) {
              this.rafId = window.requestAnimationFrame(tick);
            }
          }, 120);
        };
        const gl = this.renderer.getContext();
        gl.flush();
        this.rafId = window.requestAnimationFrame(scheduleNext);
      } else {
        this.rafId = window.requestAnimationFrame(tick);
      }
    };

    this.lastFrameTime = performance.now();
    this.rafId = window.requestAnimationFrame(tick);
  }

  private emitPlacement(): void {
    if (!this.onPlacementChange) return;
    const sig = [
      this.userX.toFixed(2),
      this.userZ.toFixed(2),
      this.userRotationY.toFixed(2),
      this.userScale.toFixed(2),
      this.surfaceDetected ? 1 : 0,
      this.isAnchored ? 1 : 0,
      this.trackingState,
    ].join('|');
    if (sig === this.lastReportedSignature) return;
    this.lastReportedSignature = sig;

    this.onPlacementChange({
      x: this.userX,
      z: this.userZ,
      rotationY: this.userRotationY,
      scale: this.userScale,
      surfaceDetected: this.surfaceDetected,
      isAnchored: this.isAnchored,
      trackingState: this.trackingState,
    });
  }

  private handleResize(): void {
    if (this.disposed || this.mode === 'webxr') return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this._pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private raycastRobot(clientX: number, clientY: number): boolean {
    if (!this.robot.root.visible) return false;
    this.updatePointerNdc(clientX, clientY);
    this._raycaster.setFromCamera(this._pointerNdc, this.camera);
    const hits = this._raycaster.intersectObject(this.robot.hitProxy, false);
    return hits.length > 0;
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    if (this.mode === 'webxr') return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 1) {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.pointerDownTime = performance.now();
      this.didDrag = false;

      if (this.mode === 'camera_overlay' && this.getLiveState().gestureMode === 'move') {
        this.updatePointerNdc(e.clientX, e.clientY);
        this._raycaster.setFromCamera(this._pointerNdc, this.camera);
        if (this._raycaster.ray.intersectPlane(this._dragPlane, this._hitPoint)) {
          this.dragOffsetX = this.userX - this._hitPoint.x;
          this.dragOffsetZ = this.userZ - this._hitPoint.z;
          this.isDraggingFloor = true;
        }
      }
    } else if (this.activePointers.size === 2) {
      this.isDraggingFloor = false;
      const pts = Array.from(this.activePointers.values());
      this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.prevTwistAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (this.mode === 'webxr') return;
    const prev = this.activePointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.pointerDownPos) {
      const moved = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y,
      );
      if (moved > 8) this.didDrag = true;
    }

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);

      if (this.prevPinchDist > 8) {
        this.userScale = clampArScale(this.userScale * (dist / this.prevPinchDist));
        this.robot.root.scale.setScalar(this.userScale);
      }
      const dAngle = angle - this.prevTwistAngle;
      this.userRotationY = normalizeArRotation(this.userRotationY - dAngle * 1.15);
      this.robot.root.rotation.y = this.userRotationY;

      this.prevPinchDist = dist;
      this.prevTwistAngle = angle;
      this.emitPlacement();
      return;
    }

    if (this.mode === 'camera_overlay' && this.activePointers.size === 1) {
      if (this.getLiveState().gestureMode === 'rotate') {
        this.userRotationY = normalizeArRotation(this.userRotationY + dx * 0.012);
        this.robot.root.rotation.y = this.userRotationY;
        this.emitPlacement();
      } else if (this.isDraggingFloor) {
        this.updatePointerNdc(e.clientX, e.clientY);
        this._raycaster.setFromCamera(this._pointerNdc, this.camera);
        if (this._raycaster.ray.intersectPlane(this._dragPlane, this._hitPoint)) {
          const clamped = clampArOffset(
            this._hitPoint.x + this.dragOffsetX,
            this._hitPoint.z + this.dragOffsetZ,
          );
          this.userX = clamped.x;
          this.userZ = clamped.z;
          this.robot.root.position.set(this.userX, 0, this.userZ);
          this.emitPlacement();
        }
      }
    } else if (this.mode === 'studio_3d' && Math.abs(dx) > 0 && Math.abs(dy) > 0) {
      // OrbitControls already handles camera orbit in studio mode
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (this.mode === 'webxr') return;
    if (
      !this.didDrag &&
      this.pointerDownPos &&
      performance.now() - this.pointerDownTime < 350 &&
      this.activePointers.size === 1
    ) {
      if (this.raycastRobot(e.clientX, e.clientY)) {
        this.robot.triggerTapReaction();
        this.onRobotTapped?.();
      }
    }
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.pointerDownPos = null;
      this.isDraggingFloor = false;
    } else if (this.activePointers.size === 1) {
      this.prevPinchDist = 0;
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    if (this.mode !== 'camera_overlay') return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.07 : 0.93;
    this.setScale(this.userScale * factor);
  };

  private attachPointerListeners(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    this.renderer.setAnimationLoop(null);

    if (this.hitTestSource?.cancel) {
      try {
        this.hitTestSource.cancel();
      } catch {
        // ignore
      }
    }
    if (this.activeAnchor?.delete) {
      try {
        this.activeAnchor.delete();
      } catch {
        // ignore
      }
    }
    if (this.xrSession) {
      void this.xrSession.end().catch(() => {
        // ignore
      });
      this.xrSession = null;
    }

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);

    this.resizeObserver.disconnect();
    this.controls?.dispose();
    this.robot.dispose();

    this.shadowCatcher.geometry.dispose();
    (this.shadowCatcher.material as THREE.Material).dispose();
    this.reticle.geometry.dispose();
    (this.reticle.material as THREE.Material).dispose();

    this.studioGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });

    this.envTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }
}
