import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { RobotEmotion } from '../types/robot';
import type { UniverseAgentId, UniverseRunStatus } from '../types/parallelUniverse';
import { CORE_UNIVERSE_AGENTS } from '../services/parallelUniverseData';
import { buildMaxAvatarRig, type MaxWorldAvatarController } from './maxAvatarRig';

export interface ParallelUniverseSceneState {
  selectedAgentId: UniverseAgentId | null;
  focusedView: boolean;
  statuses: Record<UniverseAgentId, UniverseRunStatus>;
  hologramMode: boolean;
  isSpeaking: boolean;
  speechLevel: number;
  speechRoundness: number;
  commanderEmotion: RobotEmotion;
}

export interface ParallelUniverseCallbacks {
  onSelectAgent?: (agentId: UniverseAgentId) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

interface ChamberRig {
  agentId: UniverseAgentId;
  accentHex: string;
  baseEmotion: RobotEmotion;
  position: THREE.Vector3;
  avatar: MaxWorldAvatarController;
  haloRing: THREE.Mesh;
  baseRingMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  conduitMat: THREE.MeshBasicMaterial | null;
  wavePulse: number;
  wasDone: boolean;
}

const CHAMBER_LAYOUT: Array<{ id: UniverseAgentId; pos: THREE.Vector3; scale: number; yaw: number }> = [
  { id: 'researcher', pos: new THREE.Vector3(-6.8, 0, 0.8), scale: 0.92, yaw: 0.48 },
  { id: 'inventor', pos: new THREE.Vector3(-3.55, 0, -2.1), scale: 0.95, yaw: 0.24 },
  { id: 'strategist', pos: new THREE.Vector3(3.55, 0, -2.1), scale: 0.95, yaw: -0.24 },
  { id: 'explorer', pos: new THREE.Vector3(6.8, 0, 0.8), scale: 0.92, yaw: -0.48 },
  { id: 'commander', pos: new THREE.Vector3(0, 0.35, -0.35), scale: 1.18, yaw: 0 },
];

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
    }
  } catch {
    // Ignore extension errors
  }
  return false;
}

function createFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090d24';
    ctx.fillRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(99,102,241,0.22)');
    grad.addColorStop(0.55, 'rgba(56,189,248,0.06)');
    grad.addColorStop(1, 'rgba(5,8,22,0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(129,140,248,0.22)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56,189,248,0.38)';
    ctx.lineWidth = 2.5;
    for (const r of [68, 136, 204]) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export class ParallelUniverseSceneController {
  private container: HTMLElement;
  private callbacks: ParallelUniverseCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private disposed = false;
  private rafId: number | null = null;
  private softTimerId: number | null = null;
  private resizeObserver: ResizeObserver;
  private clock = new THREE.Clock();
  private elapsed = 0;

  private trackedGeos: THREE.BufferGeometry[] = [];
  private trackedMats: THREE.Material[] = [];
  private trackedTexs: THREE.Texture[] = [];

  private galaxyMat: THREE.ShaderMaterial;
  private portalMat: THREE.ShaderMaterial;
  private portalRingOuter: THREE.Mesh;
  private portalRingInner: THREE.Mesh;
  private starMesh: THREE.InstancedMesh;
  private starCount: number;
  private starData: Array<{ x: number; y: number; z: number; s: number; p: number }> = [];
  private chambers: ChamberRig[] = [];
  private pickables: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;
  private state: ParallelUniverseSceneState;
  private _tmpObj = new THREE.Object3D();

  constructor(
    container: HTMLElement,
    initialState: ParallelUniverseSceneState,
    callbacks: ParallelUniverseCallbacks = {},
  ) {
    this.container = container;
    this.state = initialState;
    this.callbacks = callbacks;

    const testCanvas = document.createElement('canvas');
    const testGl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    this.isSoftwareGl = testGl ? detectSoftwareGl(testGl) : false;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = false; // Lightweight emissive sci-fi look for smooth mobile perf

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy() || 1);

    // 1. Scene, Fog & IBL
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050816');
    this.scene.fog = new THREE.FogExp2('#070b1e', 0.018);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const env = new RoomEnvironment();
      this.envRT = pmrem.fromScene(env, 0.04);
      this.scene.environment = this.envRT.texture;
      env.dispose();
      pmrem.dispose();
    } catch {
      // Safe fallback
    }

    // 2. Animated Galaxy & Nebula Dome Shader
    this.galaxyMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vDir;
          void main() {
            float y = vDir.y * 0.5 + 0.5;
            float waveA = sin(vDir.x * 4.5 + vDir.z * 3.0 + uTime * 0.14) * 0.5 + 0.5;
            float waveB = cos(vDir.z * 5.2 - vDir.y * 4.0 - uTime * 0.11) * 0.5 + 0.5;
            float band = exp(-pow((vDir.y - 0.12 - vDir.x * 0.22) * 3.6, 2.0));
            vec3 deep = vec3(0.02, 0.03, 0.09);
            vec3 nebulaPurple = vec3(0.27, 0.09, 0.46);
            vec3 nebulaBlue = vec3(0.06, 0.26, 0.52);
            vec3 col = mix(deep, nebulaPurple, band * waveA * 0.72);
            col = mix(col, nebulaBlue, band * waveB * 0.55);
            col += vec3(0.03, 0.05, 0.14) * (1.0 - y);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    const sky = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(72, 24, 16)), this.galaxyMat);
    this.scene.add(sky);

    // 3. Lightweight Starfield InstancedMesh
    this.starCount = this.isSoftwareGl ? 90 : 180;
    const starGeo = this.trackGeo(new THREE.OctahedronGeometry(0.09, 0));
    const starMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
    this.starMesh = new THREE.InstancedMesh(starGeo, starMat, this.starCount);
    for (let i = 0; i < this.starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * 44;
      const y = -4 + Math.random() * 28;
      this.starData.push({
        x: Math.cos(a) * r,
        y,
        z: Math.sin(a) * r,
        s: 0.4 + Math.random() * 1.15,
        p: Math.random() * Math.PI * 2,
      });
    }
    this.scene.add(this.starMesh);

    // 4. Distant Ringed Planets
    const planetA = new THREE.Group();
    planetA.position.set(-22, 9.5, -28);
    planetA.add(
      new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(4.2, 20, 16)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3b1f73, emissive: 0x1e1b4b, emissiveIntensity: 0.35, roughness: 0.72 })),
      ),
    );
    const ringA = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(5.6, 8.2, 32)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25, side: THREE.DoubleSide })),
    );
    ringA.rotation.set(1.22, 0.2, 0.3);
    planetA.add(ringA);
    this.scene.add(planetA);

    const planetB = new THREE.Group();
    planetB.position.set(24, 11, -32);
    planetB.add(
      new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(2.8, 18, 14)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, emissive: 0x115e59, emissiveIntensity: 0.4, roughness: 0.65 })),
      ),
    );
    this.scene.add(planetB);

    // 5. Camera & Controls
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 140);
    this.camera.position.set(0, 4.9, 13.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.set(0, 1.5, -0.8);
    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    // 6. Lighting
    this.scene.add(new THREE.HemisphereLight(0x93c5fd, 0x1e1b4b, 1.05));
    const key = new THREE.DirectionalLight(0xe0f2fe, 2.0);
    key.position.set(8, 16, 12);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xa855f7, 1.45);
    rim.position.set(-10, 8, -10);
    this.scene.add(rim);

    // 7. Lab Circular Observatory Floor
    const floorTex = createFloorGridTexture(this.maxAnisotropy);
    this.trackedTexs.push(floorTex);
    const floor = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(11.5, 12.2, 0.28, 48)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.52,
          metalness: 0.45,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    );
    floor.position.y = -0.14;
    this.scene.add(floor);

    // 8. Central Glowing Interdimensional Portal behind Commander
    const portalGroup = new THREE.Group();
    portalGroup.position.set(0, 3.6, -5.6);
    this.portalMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv * 2.0 - 1.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float r = length(vUv);
            float angle = atan(vUv.y, vUv.x);
            float swirl = sin(angle * 4.0 + r * 9.0 - uTime * 2.6) * 0.5 + 0.5;
            float ring = smoothstep(0.98, 0.72, r) * smoothstep(0.08, 0.42, r);
            vec3 c1 = vec3(0.22, 0.74, 0.97);
            vec3 c2 = vec3(0.66, 0.33, 0.97);
            vec3 col = mix(c2, c1, swirl);
            float alpha = ring * (0.28 + swirl * 0.38);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const portalDisc = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(3.4, 32)), this.portalMat);
    portalGroup.add(portalDisc);

    this.portalRingOuter = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(3.48, 0.11, 10, 48)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.0 })),
    );
    portalGroup.add(this.portalRingOuter);

    this.portalRingInner = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(2.85, 0.06, 8, 40)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0xa855f7, emissiveIntensity: 0.95 })),
    );
    portalGroup.add(this.portalRingInner);
    this.scene.add(portalGroup);

    // 9. Build the 5 Holographic Robot Chambers & MAX Avatars
    const darkMetal = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x161d3a, roughness: 0.4, metalness: 0.78 }),
    );
    const commanderPos = CHAMBER_LAYOUT[4].pos;

    for (const slot of CHAMBER_LAYOUT) {
      const profile = CORE_UNIVERSE_AGENTS.find((a) => a.id === slot.id) ?? CORE_UNIVERSE_AGENTS[0];
      const group = new THREE.Group();
      group.position.copy(slot.pos);
      group.name = `Chamber_${profile.id}`;

      const baseRingMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: profile.accentHex,
          emissive: profile.accentHex,
          emissiveIntensity: 0.85,
          roughness: 0.2,
          metalness: 0.35,
        }),
      );

      // Pedestal
      const pedestal = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(1.42 * slot.scale, 1.68 * slot.scale, 0.32, 24)),
        darkMetal,
      );
      pedestal.position.y = 0.16;
      group.add(pedestal);

      const baseRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(1.48 * slot.scale, 0.055, 8, 32)),
        baseRingMat,
      );
      baseRing.rotation.x = Math.PI / 2;
      baseRing.position.y = 0.33;
      group.add(baseRing);

      // Holographic containment glass cylinder
      const glassMat = this.trackMat(
        new THREE.MeshPhysicalMaterial({
          color: profile.accentHex,
          emissive: profile.accentHex,
          emissiveIntensity: 0.16,
          transparent: true,
          opacity: 0.12,
          roughness: 0.1,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const glass = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(1.36 * slot.scale, 1.36 * slot.scale, 3.05 * slot.scale, 24, 1, true)),
        glassMat,
      );
      glass.position.y = 0.32 + 1.52 * slot.scale;
      group.add(glass);

      // Floating upper chamber halo
      const haloRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(1.38 * slot.scale, 0.045, 8, 32)),
        baseRingMat,
      );
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.y = 0.32 + 3.05 * slot.scale;
      group.add(haloRing);

      // Exact existing MAX Avatar inside chamber
      const avatar = buildMaxAvatarRig({
        maxAnisotropy: this.maxAnisotropy,
        isSoftwareGl: this.isSoftwareGl,
      });
      avatar.root.position.y = 0.32;
      avatar.root.scale.setScalar(slot.scale * 0.88);
      avatar.root.rotation.y = slot.yaw;
      group.add(avatar.root);

      // Floor energy conduit linking specialist to Commander hub
      let conduitMat: THREE.MeshBasicMaterial | null = null;
      if (!profile.isCommander) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(slot.pos.x, 0.06, slot.pos.z),
          new THREE.Vector3(slot.pos.x * 0.45, 0.06, (slot.pos.z + commanderPos.z) * 0.5 + 0.5),
          new THREE.Vector3(commanderPos.x, 0.06, commanderPos.z),
        ]);
        conduitMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: profile.accentHex,
            transparent: true,
            opacity: 0.42,
          }),
        );
        const conduit = new THREE.Mesh(this.trackGeo(new THREE.TubeGeometry(curve, 18, 0.045, 6, false)), conduitMat);
        this.scene.add(conduit);
      }

      // Click proxy for reliable raycasting
      const proxy = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(1.55 * slot.scale, 1.55 * slot.scale, 3.6 * slot.scale, 12)),
        this.trackMat(new THREE.MeshBasicMaterial({ visible: false })),
      );
      proxy.position.y = 1.9 * slot.scale;
      proxy.userData.agentId = profile.id;
      group.add(proxy);
      this.pickables.push(proxy);

      this.chambers.push({
        agentId: profile.id,
        accentHex: profile.accentHex,
        baseEmotion: profile.defaultEmotion,
        position: slot.pos.clone(),
        avatar,
        haloRing,
        baseRingMat,
        glassMat,
        conduitMat,
        wavePulse: 0,
        wasDone: false,
      });
      this.scene.add(group);
    }

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);

    this.updateState(initialState);
    this.scheduleNextFrame();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.trackedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.trackedMats.push(m);
    return m;
  }

  public updateState(next: ParallelUniverseSceneState): void {
    const prevSelected = this.state.selectedAgentId;
    const prevFocused = this.state.focusedView;
    this.state = next;

    // Trigger wave celebration when an agent completes a run
    for (const c of this.chambers) {
      const st = next.statuses[c.agentId] ?? 'idle';
      if (st === 'done' && !c.wasDone) {
        c.wavePulse = 1.0;
      }
      c.wasDone = st === 'done';
    }

    if (next.focusedView && next.selectedAgentId && (next.selectedAgentId !== prevSelected || !prevFocused)) {
      const chamber = this.chambers.find((c) => c.agentId === next.selectedAgentId);
      if (chamber) {
        this.camGoalTarget = new THREE.Vector3(chamber.position.x, chamber.position.y + 1.65, chamber.position.z);
        this.camGoalPos = new THREE.Vector3(chamber.position.x * 0.85, chamber.position.y + 2.5, chamber.position.z + 5.8);
      }
    } else if (!next.focusedView && prevFocused) {
      this.camGoalTarget = new THREE.Vector3(0, 1.5, -0.8);
      this.camGoalPos = new THREE.Vector3(0, 4.9, 13.6);
    }
  }

  public resetCamera(): void {
    this.camGoalTarget = new THREE.Vector3(0, 1.5, -0.8);
    this.camGoalPos = new THREE.Vector3(0, 4.9, 13.6);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private updatePointerNdc(ev: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private handlePointerDown = (ev: PointerEvent): void => {
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    if (this.isSoftwareGl || this.disposed) return;
    this.updatePointerNdc(ev);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 8) return;
    this.updatePointerNdc(ev);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.agentId as UniverseAgentId | undefined;
      if (id) {
        this.callbacks.onSelectAgent?.(id);
      }
    }
  };

  private handleContextLost = (ev: Event): void => {
    ev.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextRestored?.();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.softTimerId = window.setTimeout(() => {
        if (!this.disposed) this.tick();
      }, 36);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.004, this.clock.getDelta()));
    this.elapsed += dt;

    this.galaxyMat.uniforms.uTime.value = this.elapsed;
    this.portalMat.uniforms.uTime.value = this.elapsed;
    this.portalRingOuter.rotation.z = this.elapsed * 0.25;
    this.portalRingInner.rotation.z = -this.elapsed * 0.42;

    // Subtle drifting starfield
    for (let i = 0; i < this.starCount; i++) {
      const d = this.starData[i];
      this._tmpObj.position.set(d.x, d.y + Math.sin(this.elapsed * 0.35 + d.p) * 0.3, d.z);
      this._tmpObj.rotation.set(0, this.elapsed * 0.3 + d.p, 0);
      this._tmpObj.scale.setScalar(d.s * (0.85 + 0.15 * Math.sin(this.elapsed * 2 + d.p)));
      this._tmpObj.updateMatrix();
      this.starMesh.setMatrixAt(i, this._tmpObj.matrix);
    }
    this.starMesh.instanceMatrix.needsUpdate = true;

    // Update all 5 MAX robot avatars & chamber visuals
    for (const c of this.chambers) {
      const status = this.state.statuses[c.agentId] ?? 'idle';
      const isSelected = this.state.selectedAgentId === c.agentId;
      const isWorking = status === 'working';
      const isDone = status === 'done';
      const isCommander = c.agentId === 'commander';

      c.wavePulse = Math.max(0, c.wavePulse - dt * 0.72);
      c.haloRing.rotation.z = this.elapsed * (isWorking ? 2.4 : 0.45);
      c.baseRingMat.emissiveIntensity = isWorking
        ? 1.25 + Math.sin(this.elapsed * 6) * 0.35
        : isSelected
          ? 1.2
          : isDone
            ? 0.98
            : 0.65;
      c.glassMat.opacity = isWorking ? 0.22 : isSelected ? 0.2 : 0.1;
      if (c.conduitMat) {
        c.conduitMat.opacity = isWorking ? 0.92 : isDone ? 0.72 : 0.3;
      }

      const emo: RobotEmotion = isWorking
        ? 'thinking'
        : status === 'error'
          ? 'confused'
          : isDone
            ? 'excited'
            : isCommander
              ? this.state.commanderEmotion
              : c.baseEmotion;

      c.avatar.update({
        dt,
        elapsed: this.elapsed + c.position.x * 0.25,
        emotion: emo,
        isSpeaking: isCommander && this.state.isSpeaking,
        speechLevel: isCommander ? this.state.speechLevel : 0,
        speechRoundness: isCommander ? this.state.speechRoundness : 0.5,
        hologramMode: this.state.hologramMode || isWorking,
        moveSpeed: isWorking ? 1.8 : 0,
        accentColor: c.accentHex,
        wavePulse: c.wavePulse,
      });
    }

    if (this.camGoalPos && this.camGoalTarget) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, 4.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, 5.0, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, 5.0, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, 5.0, dt);
      if (this.camera.position.distanceTo(this.camGoalPos) < 0.08) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.softTimerId !== null) clearTimeout(this.softTimerId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.dispose();
    for (const c of this.chambers) c.avatar.dispose();
    for (const g of this.trackedGeos) g.dispose();
    for (const m of this.trackedMats) m.dispose();
    for (const t of this.trackedTexs) t.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
