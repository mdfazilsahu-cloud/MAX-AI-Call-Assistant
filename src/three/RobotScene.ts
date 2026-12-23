import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { PersonalityMode, RobotEmotion } from '../types/robot';
import {
  createContactShadowTexture,
  createDynamicLip,
  createIrisTexture,
  createRoundedRobotHeadGeometry,
  type DynamicLipMesh,
} from './robotFaceBuilder';

interface ExpressionPose {
  leftBrowY: number;
  rightBrowY: number;
  leftBrowRot: number;
  rightBrowRot: number;
  upperLidRest: number;
  upperLidTilt: number;
  lowerLidLift: number;
  pupilScale: number;
  mouthWidth: number;
  upperLipY: number;
  lowerLipY: number;
  upperArc: number;
  lowerArc: number;
  mouthSkew: number;
  cheekGlow: number;
  headTiltZ: number;
  headPitchX: number;
}

const EXPRESSION_POSES: Record<RobotEmotion, ExpressionPose> = {
  happy: {
    leftBrowY: 0.595,
    rightBrowY: 0.595,
    leftBrowRot: 0.14,
    rightBrowRot: -0.14,
    upperLidRest: 0.04,
    upperLidTilt: 0.0,
    lowerLidLift: 0.32,
    pupilScale: 1.08,
    mouthWidth: 0.27,
    upperLipY: 0.032,
    lowerLipY: -0.038,
    upperArc: 0.14,
    lowerArc: 0.19,
    mouthSkew: 0,
    cheekGlow: 0.72,
    headTiltZ: 0.04,
    headPitchX: -0.02,
  },
  sad: {
    leftBrowY: 0.545,
    rightBrowY: 0.545,
    leftBrowRot: 0.28,
    rightBrowRot: -0.28,
    upperLidRest: 0.34,
    upperLidTilt: 0.22,
    lowerLidLift: 0.12,
    pupilScale: 0.92,
    mouthWidth: 0.2,
    upperLipY: -0.02,
    lowerLipY: -0.055,
    upperArc: -0.11,
    lowerArc: -0.13,
    mouthSkew: 0,
    cheekGlow: 0.18,
    headTiltZ: -0.06,
    headPitchX: 0.11,
  },
  angry: {
    leftBrowY: 0.505,
    rightBrowY: 0.505,
    leftBrowRot: -0.36,
    rightBrowRot: 0.36,
    upperLidRest: 0.3,
    upperLidTilt: -0.26,
    lowerLidLift: 0.34,
    pupilScale: 0.84,
    mouthWidth: 0.21,
    upperLipY: -0.01,
    lowerLipY: -0.048,
    upperArc: -0.13,
    lowerArc: -0.14,
    mouthSkew: 0,
    cheekGlow: 0.56,
    headTiltZ: 0.0,
    headPitchX: 0.08,
  },
  excited: {
    leftBrowY: 0.648,
    rightBrowY: 0.648,
    leftBrowRot: 0.2,
    rightBrowRot: -0.2,
    upperLidRest: -0.1,
    upperLidTilt: 0.04,
    lowerLidLift: 0.36,
    pupilScale: 1.2,
    mouthWidth: 0.3,
    upperLipY: 0.044,
    lowerLipY: -0.068,
    upperArc: 0.16,
    lowerArc: 0.24,
    mouthSkew: 0,
    cheekGlow: 0.92,
    headTiltZ: 0.05,
    headPitchX: -0.04,
  },
  neutral: {
    leftBrowY: 0.575,
    rightBrowY: 0.575,
    leftBrowRot: 0.02,
    rightBrowRot: -0.02,
    upperLidRest: 0.08,
    upperLidTilt: 0.0,
    lowerLidLift: 0.08,
    pupilScale: 1.0,
    mouthWidth: 0.21,
    upperLipY: 0.014,
    lowerLipY: -0.016,
    upperArc: 0.02,
    lowerArc: 0.02,
    mouthSkew: 0,
    cheekGlow: 0.34,
    headTiltZ: 0.0,
    headPitchX: 0.0,
  },
  surprised: {
    leftBrowY: 0.655,
    rightBrowY: 0.655,
    leftBrowRot: 0.08,
    rightBrowRot: -0.08,
    upperLidRest: -0.12,
    upperLidTilt: 0.0,
    lowerLidLift: 0.0,
    pupilScale: 1.18,
    mouthWidth: 0.135,
    upperLipY: 0.062,
    lowerLipY: -0.095,
    upperArc: -0.09,
    lowerArc: 0.11,
    mouthSkew: 0,
    cheekGlow: 0.45,
    headTiltZ: 0.0,
    headPitchX: -0.07,
  },
  confused: {
    leftBrowY: 0.625,
    rightBrowY: 0.525,
    leftBrowRot: 0.18,
    rightBrowRot: 0.24,
    upperLidRest: 0.18,
    upperLidTilt: 0.14,
    lowerLidLift: 0.14,
    pupilScale: 0.94,
    mouthWidth: 0.21,
    upperLipY: 0.014,
    lowerLipY: -0.026,
    upperArc: 0.02,
    lowerArc: -0.04,
    mouthSkew: 0.055,
    cheekGlow: 0.25,
    headTiltZ: 0.14,
    headPitchX: 0.02,
  },
  thinking: {
    leftBrowY: 0.585,
    rightBrowY: 0.545,
    leftBrowRot: 0.12,
    rightBrowRot: 0.16,
    upperLidRest: 0.28,
    upperLidTilt: 0.06,
    lowerLidLift: 0.26,
    pupilScale: 0.88,
    mouthWidth: 0.175,
    upperLipY: 0.014,
    lowerLipY: -0.02,
    upperArc: 0.03,
    lowerArc: 0.03,
    mouthSkew: -0.03,
    cheekGlow: 0.28,
    headTiltZ: -0.09,
    headPitchX: -0.05,
  },
};

export interface RobotSceneState {
  emotion: RobotEmotion;
  personalityMode?: PersonalityMode;
  isSpeaking: boolean;
  isListening: boolean;
  isThinking: boolean;
  isSearching?: boolean;
  isStreaming?: boolean;
  speechLevel: number;
  speechRoundness: number;
  hologramMode?: boolean;
}

export class RobotSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;

  // Disposable assets tracking
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];

  // Robot rig groups
  private robotRoot = new THREE.Group();
  private headGroup = new THREE.Group();
  private antennaGroup = new THREE.Group();
  private leftEyeBall = new THREE.Group();
  private rightEyeBall = new THREE.Group();
  private leftPupil!: THREE.Mesh;
  private rightPupil!: THREE.Mesh;
  private leftUpperLidPivot = new THREE.Group();
  private rightUpperLidPivot = new THREE.Group();
  private leftLowerLidPivot = new THREE.Group();
  private rightLowerLidPivot = new THREE.Group();
  private leftBrow!: THREE.Mesh;
  private rightBrow!: THREE.Mesh;
  private upperLip!: DynamicLipMesh;
  private lowerLip!: DynamicLipMesh;
  private mouthCavity!: THREE.Mesh;
  private tongueMesh!: THREE.Mesh;
  private cheekMat!: THREE.MeshStandardMaterial;
  private earGlowMat!: THREE.MeshStandardMaterial;
  private antennaTipMat!: THREE.MeshStandardMaterial;
  private chestCoreMat!: THREE.MeshStandardMaterial;
  private starPoints!: THREE.Points;

  // Hologram Mode resources (zero draw calls when OFF)
  private holoBlend = 0; // 0 = exact normal MAX, 1 = full hologram MAX
  private holoShellMat!: THREE.ShaderMaterial;
  private holoVisorMat!: THREE.ShaderMaterial;
  private holoOutlineCyanMat!: THREE.LineBasicMaterial;
  private holoOutlineVioletMat!: THREE.LineBasicMaterial;
  private holoParticleMat!: THREE.ShaderMaterial;
  private holoBaseGroup = new THREE.Group();
  private holoBaseRingOuter!: THREE.Mesh;
  private holoBaseRingInner!: THREE.Mesh;
  private holoBaseRingMatOuter!: THREE.MeshBasicMaterial;
  private holoBaseRingMatInner!: THREE.MeshBasicMaterial;
  private holoScanDiscMat!: THREE.MeshBasicMaterial;
  private holoScanDisc!: THREE.Mesh;
  private holoOverlayObjects: THREE.Object3D[] = [];
  private holoBodySwaps: Array<{
    mesh: THREE.Mesh;
    normalMat: THREE.Material;
    holoMat: THREE.ShaderMaterial;
  }> = [];
  private normalMatSnapshots: Array<{
    mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial;
    color: THREE.Color;
    emissive?: THREE.Color;
    emissiveIntensity?: number;
    transparent: boolean;
    opacity: number;
    depthWrite: boolean;
  }> = [];
  private holoCyan = new THREE.Color(0x38bdf8);
  private holoViolet = new THREE.Color(0xa855f7);
  private holoDeepBlue = new THREE.Color(0x1d4ed8);
  private holoWhiteCyan = new THREE.Color(0xe0f2fe);
  private holoIrisMat!: THREE.MeshStandardMaterial;
  private holoBrowMat!: THREE.MeshStandardMaterial;
  private holoLipMat!: THREE.MeshPhysicalMaterial;
  private holoScleraMat!: THREE.MeshPhysicalMaterial;
  private holoEyelidMat!: THREE.MeshStandardMaterial;
  private holoPupilMat!: THREE.MeshBasicMaterial;
  private holoNoseTipMat!: THREE.MeshPhysicalMaterial;
  private holoTongueMat!: THREE.MeshStandardMaterial;
  private holoCavityMat!: THREE.MeshBasicMaterial;
  private holoParticles!: THREE.Points;

  // Dynamic state
  private state: RobotSceneState = {
    emotion: 'happy',
    personalityMode: 'friendly',
    isSpeaking: false,
    isListening: false,
    isThinking: false,
    isSearching: false,
    isStreaming: false,
    speechLevel: 0,
    speechRoundness: 0.5,
    hologramMode: false,
  };

  // Pointer tracking & blinking
  private pointerX = 0;
  private pointerY = 0;
  private currentLookX = 0;
  private currentLookY = 0;
  private nextBlinkTimer = 2.2;
  private blinkPhase = 0; // 0 = open, >0 = blinking
  private doubleBlinkQueued = false;
  private tapBounce = 0;

  // Interpolated pose values
  private curLeftBrowY = EXPRESSION_POSES.happy.leftBrowY;
  private curRightBrowY = EXPRESSION_POSES.happy.rightBrowY;
  private curLeftBrowRot = EXPRESSION_POSES.happy.leftBrowRot;
  private curRightBrowRot = EXPRESSION_POSES.happy.rightBrowRot;
  private curUpperLid = EXPRESSION_POSES.happy.upperLidRest;
  private curUpperLidTilt = EXPRESSION_POSES.happy.upperLidTilt;
  private curLowerLid = EXPRESSION_POSES.happy.lowerLidLift;
  private curPupilScale = EXPRESSION_POSES.happy.pupilScale;
  private curMouthWidth = EXPRESSION_POSES.happy.mouthWidth;
  private curUpperLipY = EXPRESSION_POSES.happy.upperLipY;
  private curLowerLipY = EXPRESSION_POSES.happy.lowerLipY;
  private curUpperArc = EXPRESSION_POSES.happy.upperArc;
  private curLowerArc = EXPRESSION_POSES.happy.lowerArc;
  private curMouthSkew = EXPRESSION_POSES.happy.mouthSkew;
  private curCheekGlow = EXPRESSION_POSES.happy.cheekGlow;
  private curHeadTiltZ = EXPRESSION_POSES.happy.headTiltZ;
  private curHeadPitchX = EXPRESSION_POSES.happy.headPitchX;
  private curSpeechLevel = 0;
  private curRoundness = 0.5;

  private lastWidth = 0;
  private lastHeight = 0;
  private resizeObserver: ResizeObserver | null = null;
  private onContextLost?: () => void;
  private onContextRestored?: () => void;

  constructor(
    container: HTMLElement,
    callbacks?: { onContextLost?: () => void; onContextRestored?: () => void },
  ) {
    this.container = container;
    this.onContextLost = callbacks?.onContextLost;
    this.onContextRestored = callbacks?.onContextRestored;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'default',
      alpha: false,
    });
    this.isSoftwareGl = this.detectSoftwareGlFromContext(this.renderer.getContext());

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b1a);
    this.scene.fog = new THREE.FogExp2(0x0b0d24, 0.065);

    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 60);
    this.updateCameraFraming(width, height);

    // Studio environment reflection (RoomEnvironment) guarded for constrained mobile GPUs
    try {
      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      // Fallback safely to scene directional & hemisphere lights if PMREM fails
    }

    this.setupLighting(width);
    this.setupEnvironmentStage();
    this.buildMaxRobot();

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Proceed with lazy shader compilation on first frame
      }
    }

    this.bindEvents();
    this.startLoop();
  }

  private detectSoftwareGlFromContext(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
    if (!gl) return true;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }

  private setupLighting(viewportWidth: number) {
    // Warm/cool contrast: cool cosmic hemisphere + warm key directional + purple/cyan rim
    const hemi = new THREE.HemisphereLight(0xa5b4fc, 0x1e1b4b, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e6, 2.2);
    keyLight.position.set(3.2, 4.2, 4.6);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      const shadowRes = viewportWidth < 640 ? 512 : 1024;
      keyLight.shadow.mapSize.set(shadowRes, shadowRes);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 15;
      const d = 2.6;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    // Cool violet fill light on left
    const fillLight = new THREE.DirectionalLight(0x818cf8, 0.95);
    fillLight.position.set(-4.0, 1.5, 3.0);
    this.scene.add(fillLight);

    // Crisp cosmic purple-cyan rim backlight to separate MAX silhouette
    const rimLight = new THREE.DirectionalLight(0xc084fc, 1.65);
    rimLight.position.set(0.5, 3.0, -4.5);
    this.scene.add(rimLight);
  }

  private setupEnvironmentStage() {
    // Subtle dark cosmic backdrop dome gradient plane far behind MAX
    const backdropGeo = this.trackGeo(new THREE.SphereGeometry(22, 32, 24));
    const backdropMat = this.trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new THREE.Color(0x070b1a) },
          midColor: { value: new THREE.Color(0x131135) },
          bottomColor: { value: new THREE.Color(0x211347) },
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          varying vec3 vWorldPos;
          uniform vec3 topColor;
          uniform vec3 midColor;
          uniform vec3 bottomColor;
          void main() {
            float h = normalize(vWorldPos).y;
            vec3 col = mix(midColor, topColor, smoothstep(0.0, 0.7, h));
            col = mix(col, bottomColor, smoothstep(0.0, -0.55, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const sky = new THREE.Mesh(backdropGeo, backdropMat);
    this.scene.add(sky);

    // Subtle cosmic dust particles
    const starCount = 110;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 4.5 + Math.random() * 9.0;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = (Math.random() - 0.3) * 7.5;
      starPositions[i * 3 + 2] = -Math.abs(r * Math.cos(phi)) - 1.8;
    }
    const starGeo = this.trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xc4b5fd,
        size: 0.045,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.starPoints = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starPoints);

    // Grounded soft contact shadow & subtle futuristic holographic stage ring under MAX
    const shadowTex = this.trackTex(createContactShadowTexture());
    const shadowPlane = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(3.4, 3.4)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.65,
        }),
      ),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.62;
    this.scene.add(shadowPlane);

    const stageRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(1.18, 0.018, 12, 64)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x6366f1,
          emissive: 0x4f46e5,
          emissiveIntensity: 0.55,
          roughness: 0.3,
          metalness: 0.6,
          transparent: true,
          opacity: 0.45,
        }),
      ),
    );
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.y = -1.6;
    this.scene.add(stageRing);
  }

  private buildMaxRobot() {
    this.robotRoot.position.set(0, -0.02, 0);
    this.scene.add(this.robotRoot);

    // Materials library (distinct roughness/metalness contrast between parts)
    const pearlShellMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf1f4ff,
        roughness: 0.18,
        metalness: 0.06,
        clearcoat: 0.92,
        clearcoatRoughness: 0.1,
      }),
    );

    const lavenderTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8b5cf6,
        roughness: 0.28,
        metalness: 0.72,
      }),
    );

    const darkTitaniumMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2240,
        roughness: 0.45,
        metalness: 0.68,
      }),
    );

    const visorPlateMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b1029,
        roughness: 0.22,
        metalness: 0.18,
        clearcoat: 0.65,
        clearcoatRoughness: 0.14,
      }),
    );

    const eyelidShellMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b356e,
        roughness: 0.36,
        metalness: 0.42,
      }),
    );

    const browMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8d0ff,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.25,
        roughness: 0.26,
        metalness: 0.35,
      }),
    );

    const noseBridgeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xddd6fe,
        roughness: 0.25,
        metalness: 0.2,
      }),
    );

    const noseTipMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xfb7185,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.2,
        roughness: 0.2,
        metalness: 0.12,
        clearcoat: 0.7,
      }),
    );

    const lipMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf472b6,
        emissive: 0xdb2777,
        emissiveIntensity: 0.14,
        roughness: 0.26,
        metalness: 0.08,
        clearcoat: 0.58,
        clearcoatRoughness: 0.2,
      }),
    );

    this.cheekMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.38,
        roughness: 0.55,
        metalness: 0.0,
        transparent: true,
        opacity: 0.62,
      }),
    );

    this.earGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.2,
      }),
    );

    this.antennaTipMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x8b5cf6,
        emissiveIntensity: 0.85,
        roughness: 0.18,
        metalness: 0.2,
      }),
    );

    this.chestCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.8,
        roughness: 0.2,
        metalness: 0.3,
      }),
    );

    // --- 1. TORSO & NECK (grounded lower bust) ---
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, -1.18, -0.05);
    this.robotRoot.add(torsoGroup);

    const torsoGeo = this.trackGeo(
      createRoundedRobotHeadGeometry(0.76, 0.44, 0.52, 3.0, 32),
    );
    const torsoMesh = new THREE.Mesh(torsoGeo, pearlShellMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoGroup.add(torsoMesh);

    // Purple collar trim
    const collarMesh = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.37, 0.055, 14, 40)),
      lavenderTrimMat,
    );
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.y = 0.36;
    torsoGroup.add(collarMesh);

    // Ribbed dark titanium neck column
    const neckMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 28)),
      darkTitaniumMat,
    );
    neckMesh.position.y = 0.5;
    torsoGroup.add(neckMesh);

    // Chest emblem core
    const chestRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.14, 0.022, 12, 32)),
      darkTitaniumMat,
    );
    chestRing.position.set(0, 0.04, 0.5);
    torsoGroup.add(chestRing);

    const chestCore = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.1, 20, 20)),
      this.chestCoreMat,
    );
    chestCore.scale.set(1, 1, 0.45);
    chestCore.position.set(0, 0.04, 0.5);
    torsoGroup.add(chestCore);

    // --- 2. HEAD GROUP (large, front-and-center) ---
    this.headGroup.position.set(0, 0.14, 0);
    this.robotRoot.add(this.headGroup);

    // Main outer cranium shell
    const craniumGeo = this.trackGeo(
      createRoundedRobotHeadGeometry(1.16, 0.96, 0.96, 3.3, 44),
    );
    const craniumMesh = new THREE.Mesh(craniumGeo, pearlShellMat);
    craniumMesh.castShadow = true;
    craniumMesh.receiveShadow = true;
    this.headGroup.add(craniumMesh);

    // Recessed dark navy-indigo face visor plate
    const visorGeo = this.trackGeo(
      createRoundedRobotHeadGeometry(0.99, 0.78, 0.32, 3.6, 40),
    );
    const visorMesh = new THREE.Mesh(visorGeo, visorPlateMat);
    visorMesh.position.set(0, 0.01, 0.76);
    visorMesh.receiveShadow = true;
    this.headGroup.add(visorMesh);

    // Subtle metallic bezel rim framing the visor
    const bezelGeo = this.trackGeo(
      createRoundedRobotHeadGeometry(1.03, 0.82, 0.25, 3.6, 40),
    );
    const bezelMesh = new THREE.Mesh(bezelGeo, lavenderTrimMat);
    bezelMesh.position.set(0, 0.01, 0.74);
    this.headGroup.add(bezelMesh);

    // Side Ear-Pods / Headphones
    const buildEarPod = (side: -1 | 1) => {
      const ear = new THREE.Group();
      ear.position.set(side * 1.17, 0.04, 0.02);
      ear.rotation.z = (side * Math.PI) / 2;

      const cup = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.2, 28)),
        darkTitaniumMat,
      );
      cup.castShadow = true;
      ear.add(cup);

      const cap = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.28, 24, 16)),
        lavenderTrimMat,
      );
      cap.scale.set(1, 0.42, 1);
      cap.position.y = -0.1;
      ear.add(cap);

      const glowRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.27, 0.025, 12, 36)),
        this.earGlowMat,
      );
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = -0.09;
      ear.add(glowRing);

      this.headGroup.add(ear);
    };
    buildEarPod(-1);
    buildEarPod(1);

    // Cute curved top antenna
    this.antennaGroup.position.set(0, 0.92, -0.02);
    this.headGroup.add(this.antennaGroup);

    const antennaBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.09, 20)),
      lavenderTrimMat,
    );
    this.antennaGroup.add(antennaBase);

    const antennaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0.04, 0.18, 0.02),
      new THREE.Vector3(0.0, 0.34, 0.05),
    ]);
    const antennaStem = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(antennaCurve, 16, 0.024, 10, false)),
      darkTitaniumMat,
    );
    this.antennaGroup.add(antennaStem);

    const antennaBobble = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.082, 20, 20)),
      this.antennaTipMat,
    );
    antennaBobble.position.set(0.0, 0.36, 0.05);
    this.antennaGroup.add(antennaBobble);

    // --- 3. TWO LARGE EXPRESSIVE 3D EYES (SCLERA, IRIS, PUPIL, EYELIDS) ---
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const irisTex = this.trackTex(createIrisTexture(maxAnisotropy));

    const scleraMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.14,
        metalness: 0.0,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
      }),
    );

    const irisMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: irisTex,
        emissiveMap: irisTex,
        emissive: new THREE.Color(0x6366f1),
        emissiveIntensity: 0.42,
        roughness: 0.18,
        metalness: 0.1,
      }),
    );

    const pupilMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x050711,
      }),
    );

    const catchlightMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      }),
    );

    const eyeSocketRimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a2048,
        roughness: 0.35,
        metalness: 0.55,
      }),
    );

    const buildEye = (
      xPos: number,
      ballGroup: THREE.Group,
      upperPivot: THREE.Group,
      lowerPivot: THREE.Group,
    ): THREE.Mesh => {
      const eyeRoot = new THREE.Group();
      eyeRoot.position.set(xPos, 0.22, 0.83);
      this.headGroup.add(eyeRoot);

      // Subtle recessed socket ring
      const socketRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.292, 0.024, 12, 36)),
        eyeSocketRimMat,
      );
      socketRing.position.z = 0.09;
      eyeRoot.add(socketRing);

      // Rotating eyeball
      eyeRoot.add(ballGroup);
      const eyeRadius = 0.275;
      const sclera = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(eyeRadius, 32, 28)),
        scleraMat,
      );
      ballGroup.add(sclera);

      // Textured iris dome slightly protruding on front of eyeball
      const irisCap = new THREE.Mesh(
        this.trackGeo(
          new THREE.SphereGeometry(0.28, 28, 18, 0, Math.PI * 2, 0, 0.54),
        ),
        irisMat,
      );
      irisCap.rotation.x = Math.PI / 2;
      irisCap.position.z = 0.002;
      ballGroup.add(irisCap);

      // Dynamic pupil
      const pupilMesh = new THREE.Mesh(
        this.trackGeo(new THREE.CircleGeometry(0.082, 28)),
        pupilMat,
      );
      pupilMesh.position.z = eyeRadius + 0.009;
      ballGroup.add(pupilMesh);

      // Crisp corneal catchlight dots (make eyes sparkle!)
      const catchMain = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.026, 12, 12)),
        catchlightMat,
      );
      catchMain.scale.set(1, 1, 0.4);
      catchMain.position.set(-0.056, 0.064, eyeRadius + 0.013);
      ballGroup.add(catchMain);

      const catchSmall = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.013, 10, 10)),
        catchlightMat,
      );
      catchSmall.scale.set(1, 1, 0.4);
      catchSmall.position.set(0.052, -0.044, eyeRadius + 0.012);
      ballGroup.add(catchSmall);

      // Upper 3D curved eyelid shell
      eyeRoot.add(upperPivot);
      const upperLidGeo = this.trackGeo(
        new THREE.SphereGeometry(
          eyeRadius + 0.018,
          28,
          16,
          0,
          Math.PI * 2,
          0,
          Math.PI * 0.52,
        ),
      );
      const upperLidMesh = new THREE.Mesh(upperLidGeo, eyelidShellMat);
      // Orient cap to cover upper hemisphere facing +Z when rotated forward
      upperLidMesh.rotation.x = -Math.PI * 0.05;
      upperPivot.add(upperLidMesh);

      // Sleek lash rim on upper lid
      const upperRim = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(eyeRadius + 0.02, 0.013, 10, 32, Math.PI)),
        darkTitaniumMat,
      );
      upperRim.position.z = 0.01;
      upperPivot.add(upperRim);

      // Lower 3D curved eyelid shell
      eyeRoot.add(lowerPivot);
      const lowerLidGeo = this.trackGeo(
        new THREE.SphereGeometry(
          eyeRadius + 0.016,
          28,
          16,
          0,
          Math.PI * 2,
          Math.PI * 0.5,
          Math.PI * 0.5,
        ),
      );
      const lowerLidMesh = new THREE.Mesh(lowerLidGeo, eyelidShellMat);
      lowerPivot.add(lowerLidMesh);

      return pupilMesh;
    };

    this.leftPupil = buildEye(
      -0.41,
      this.leftEyeBall,
      this.leftUpperLidPivot,
      this.leftLowerLidPivot,
    );
    this.rightPupil = buildEye(
      0.41,
      this.rightEyeBall,
      this.rightUpperLidPivot,
      this.rightLowerLidPivot,
    );

    // --- 4. NATURAL ANIMATED 3D EYEBROWS ---
    const browGeo = this.trackGeo(new THREE.CapsuleGeometry(0.036, 0.22, 10, 18));
    this.leftBrow = new THREE.Mesh(browGeo, browMat);
    this.leftBrow.rotation.z = Math.PI / 2;
    this.leftBrow.scale.set(1, 1, 0.72);
    this.leftBrow.position.set(-0.41, 0.59, 0.99);
    this.headGroup.add(this.leftBrow);

    this.rightBrow = new THREE.Mesh(browGeo, browMat);
    this.rightBrow.rotation.z = Math.PI / 2;
    this.rightBrow.scale.set(1, 1, 0.72);
    this.rightBrow.position.set(0.41, 0.59, 0.99);
    this.headGroup.add(this.rightBrow);

    // --- 5. CLEARLY VISIBLE SMALL CUTE 3D NOSE ---
    const noseGroup = new THREE.Group();
    noseGroup.position.set(0, -0.02, 1.09);
    this.headGroup.add(noseGroup);

    const noseBridge = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.072, 20, 18)),
      noseBridgeMat,
    );
    noseBridge.scale.set(1.18, 0.88, 0.82);
    noseBridge.position.set(0, 0.01, -0.015);
    noseGroup.add(noseBridge);

    const noseTip = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.056, 22, 20)),
      noseTipMat,
    );
    noseTip.scale.set(1.22, 0.88, 0.92);
    noseTip.position.set(0, -0.008, 0.028);
    noseTip.castShadow = true;
    noseGroup.add(noseTip);

    // --- 6. CHEEK GLOW PADS ---
    const cheekGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 20, 16));
    const leftCheek = new THREE.Mesh(cheekGeo, this.cheekMat);
    leftCheek.scale.set(1.25, 0.65, 0.28);
    leftCheek.position.set(-0.62, -0.14, 0.94);
    leftCheek.rotation.y = -0.34;
    this.headGroup.add(leftCheek);

    const rightCheek = new THREE.Mesh(cheekGeo, this.cheekMat);
    rightCheek.scale.set(1.25, 0.65, 0.28);
    rightCheek.position.set(0.62, -0.14, 0.94);
    rightCheek.rotation.y = 0.34;
    this.headGroup.add(rightCheek);

    // --- 7. BEAUTIFUL ANIMATED MOUTH WITH 3D UPPER & LOWER LIPS ---
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.32, 1.03);
    this.headGroup.add(mouthGroup);

    const cavityMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x160726,
      }),
    );
    this.mouthCavity = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.21, 28)),
      cavityMat,
    );
    this.mouthCavity.position.set(0, -0.015, -0.015);
    mouthGroup.add(this.mouthCavity);

    const tongueMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        roughness: 0.45,
        metalness: 0.0,
      }),
    );
    this.tongueMesh = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.1, 18, 14)),
      tongueMat,
    );
    this.tongueMesh.scale.set(1.1, 0.45, 0.35);
    this.tongueMesh.position.set(0, -0.05, 0.002);
    mouthGroup.add(this.tongueMesh);

    this.upperLip = createDynamicLip(lipMat, 24, 10);
    this.lowerLip = createDynamicLip(lipMat, 24, 10);
    this.geometries.push(this.upperLip.geometry, this.lowerLip.geometry);
    mouthGroup.add(this.upperLip.mesh);
    mouthGroup.add(this.lowerLip.mesh);

    // Save references for smooth holographic face tinting (preserving exact expressions/lip-sync)
    this.holoIrisMat = irisMat;
    this.holoBrowMat = browMat;
    this.holoLipMat = lipMat;
    this.holoScleraMat = scleraMat;
    this.holoEyelidMat = eyelidShellMat;
    this.holoPupilMat = pupilMat;
    this.holoNoseTipMat = noseTipMat;
    this.holoTongueMat = tongueMat;
    this.holoCavityMat = cavityMat;

    const snapshotMat = (
      mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial,
    ) => {
      const std = mat as THREE.MeshStandardMaterial;
      this.normalMatSnapshots.push({
        mat,
        color: mat.color.clone(),
        emissive: std.emissive ? std.emissive.clone() : undefined,
        emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : undefined,
        transparent: mat.transparent,
        opacity: mat.opacity,
        depthWrite: mat.depthWrite,
      });
    };

    [
      pearlShellMat,
      lavenderTrimMat,
      darkTitaniumMat,
      visorPlateMat,
      eyelidShellMat,
      browMat,
      noseBridgeMat,
      noseTipMat,
      lipMat,
      scleraMat,
      irisMat,
      pupilMat,
      eyeSocketRimMat,
      cavityMat,
      tongueMat,
      this.cheekMat,
      this.earGlowMat,
      this.antennaTipMat,
      this.chestCoreMat,
    ].forEach(snapshotMat);

    // Build mobile-optimized Hologram shaders, neon outlines, emitter rings & GPU particles
    this.buildHologramLayer({
      torsoGroup,
      torsoMesh,
      collarMesh,
      neckMesh,
      craniumMesh,
      visorMesh,
      bezelMesh,
      pearlShellMat,
      lavenderTrimMat,
      darkTitaniumMat,
      visorPlateMat,
    });
  }

  private buildHologramLayer(parts: {
    torsoGroup: THREE.Group;
    torsoMesh: THREE.Mesh;
    collarMesh: THREE.Mesh;
    neckMesh: THREE.Mesh;
    craniumMesh: THREE.Mesh;
    visorMesh: THREE.Mesh;
    bezelMesh: THREE.Mesh;
    pearlShellMat: THREE.Material;
    lavenderTrimMat: THREE.Material;
    darkTitaniumMat: THREE.Material;
    visorPlateMat: THREE.Material;
  }) {
    const createHoloShader = (
      colorA: THREE.Color,
      colorB: THREE.Color,
      baseAlpha: number,
      rimPower: number,
      scanFreq: number,
    ) =>
      this.trackMat(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uBlend: { value: 0 },
            uColorA: { value: colorA.clone() },
            uColorB: { value: colorB.clone() },
            uBaseAlpha: { value: baseAlpha },
            uRimPower: { value: rimPower },
            uScanFreq: { value: scanFreq },
          },
          vertexShader: /* glsl */ `
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            varying vec3 vWorldPos;
            void main() {
              vec4 worldPos = modelMatrix * vec4(position, 1.0);
              vWorldPos = worldPos.xyz;
              vec4 mvPos = viewMatrix * worldPos;
              vViewPos = -mvPos.xyz;
              vNormalView = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * mvPos;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uBlend;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            uniform float uBaseAlpha;
            uniform float uRimPower;
            uniform float uScanFreq;
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            varying vec3 vWorldPos;
            void main() {
              vec3 n = normalize(vNormalView);
              vec3 v = normalize(vViewPos);
              float fresnel = pow(1.0 - abs(dot(n, v)), uRimPower);

              // Crisp horizontal holographic scanlines
              float scan = 0.65 + 0.35 * sin(vWorldPos.y * uScanFreq - uTime * 4.6);

              // Slow upward-traveling holographic sweep band
              float sweepPos = fract(uTime * 0.24) * 3.4 - 1.7;
              float sweep = smoothstep(0.28, 0.0, abs(vWorldPos.y - sweepPos));

              // Gentle flicker (safe, never harsh)
              float flicker = 0.94 + 0.06 * sin(uTime * 19.0 + sin(uTime * 7.3));

              // Smooth cyan <-> violet gradient from bottom to top
              float grad = clamp((vWorldPos.y + 1.35) * 0.42, 0.0, 1.0);
              vec3 baseCol = mix(uColorB, uColorA, grad);
              vec3 finalCol = baseCol * (0.62 + fresnel * 1.35 + sweep * 0.65) * scan * flicker;

              float alpha = (uBaseAlpha + fresnel * 0.72 + sweep * 0.24) * scan * uBlend;
              gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 0.94));
            }
          `,
          transparent: true,
          depthWrite: false,
          side: THREE.FrontSide,
          blending: THREE.AdditiveBlending,
        }),
      );

    // Primary hologram shell (electric cyan -> glowing violet)
    this.holoShellMat = createHoloShader(
      new THREE.Color(0x38bdf8),
      new THREE.Color(0x9333ea),
      0.16,
      2.1,
      44.0,
    );

    // Slightly calmer visor hologram tint so eyes & mouth remain super crisp
    this.holoVisorMat = createHoloShader(
      new THREE.Color(0x22d3ee),
      new THREE.Color(0x6366f1),
      0.08,
      2.6,
      54.0,
    );

    // Register structural shells for smooth material crossfade
    this.holoBodySwaps = [
      { mesh: parts.craniumMesh, normalMat: parts.pearlShellMat, holoMat: this.holoShellMat },
      { mesh: parts.torsoMesh, normalMat: parts.pearlShellMat, holoMat: this.holoShellMat },
      { mesh: parts.collarMesh, normalMat: parts.lavenderTrimMat, holoMat: this.holoShellMat },
      { mesh: parts.neckMesh, normalMat: parts.darkTitaniumMat, holoMat: this.holoShellMat },
      { mesh: parts.bezelMesh, normalMat: parts.lavenderTrimMat, holoMat: this.holoShellMat },
      { mesh: parts.visorMesh, normalMat: parts.visorPlateMat, holoMat: this.holoVisorMat },
    ];

    // Lightweight neon outline edge lines (additive, hidden when OFF)
    this.holoOutlineCyanMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.holoOutlineVioletMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const addNeonOutline = (
      target: THREE.Mesh,
      mat: THREE.LineBasicMaterial,
      thresholdAngle: number,
      scaleBoost = 1.008,
    ) => {
      const edgeGeo = this.trackGeo(new THREE.EdgesGeometry(target.geometry, thresholdAngle));
      const lines = new THREE.LineSegments(edgeGeo, mat);
      lines.scale.setScalar(scaleBoost);
      lines.visible = false;
      target.add(lines);
      this.holoOverlayObjects.push(lines);
    };

    // Subtle crisp wireframe contours on sculpted cranium, visor, and torso (high angle keeps mobile GPU fast)
    addNeonOutline(parts.craniumMesh, this.holoOutlineCyanMat, 17, 1.012);
    addNeonOutline(parts.visorMesh, this.holoOutlineVioletMat, 15, 1.01);
    addNeonOutline(parts.torsoMesh, this.holoOutlineVioletMat, 18, 1.015);
    addNeonOutline(parts.collarMesh, this.holoOutlineCyanMat, 22, 1.02);

    // Floating holographic emitter rings & subtle scan beam below MAX's bust
    this.holoBaseGroup.position.set(0, -1.62, 0);
    this.holoBaseGroup.visible = false;

    this.holoBaseRingMatOuter = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.holoBaseRingMatInner = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.holoBaseRingOuter = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(1.38, 0.018, 8, 56)),
      this.holoBaseRingMatOuter,
    );
    this.holoBaseRingOuter.rotation.x = Math.PI / 2;
    this.holoBaseGroup.add(this.holoBaseRingOuter);

    this.holoBaseRingInner = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.92, 1.02, 48, 1, 0, Math.PI * 1.45)),
      this.holoBaseRingMatInner,
    );
    this.holoBaseRingInner.rotation.x = -Math.PI / 2;
    this.holoBaseRingInner.position.y = 0.02;
    this.holoBaseGroup.add(this.holoBaseRingInner);

    // Sweeping horizontal holographic scan disc around robot mid-line
    this.holoScanDiscMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.holoScanDisc = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(1.18, 1.24, 52)),
      this.holoScanDiscMat,
    );
    this.holoScanDisc.rotation.x = Math.PI / 2;
    this.holoScanDisc.visible = false;
    this.robotRoot.add(this.holoScanDisc);
    this.holoOverlayObjects.push(this.holoScanDisc);

    this.robotRoot.add(this.holoBaseGroup);
    this.holoOverlayObjects.push(this.holoBaseGroup);

    // GPU-animated floating blue & purple hologram particles (zero CPU cost per frame!)
    const isNarrowMobile = Math.max(this.container.clientWidth, 1) < 640;
    const count = this.isSoftwareGl || isNarrowMobile ? 42 : 84;
    const pPositions = new Float32Array(count * 3);
    const pSeeds = new Float32Array(count * 2); // [phase, colorMix]
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.15 + Math.random() * 0.95;
      pPositions[i * 3] = Math.cos(a) * r;
      pPositions[i * 3 + 1] = -1.5 + Math.random() * 3.1;
      pPositions[i * 3 + 2] = Math.sin(a) * r;
      pSeeds[i * 2] = Math.random();
      pSeeds[i * 2 + 1] = Math.random();
    }
    const pGeo = this.trackGeo(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeeds, 2));

    this.holoParticleMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uBlend: { value: 0 },
          uPointScale: { value: this.isSoftwareGl ? 12.0 : 22.0 },
        },
        vertexShader: /* glsl */ `
          attribute vec2 aSeed;
          uniform float uTime;
          uniform float uPointScale;
          varying float vColorMix;
          varying float vAlpha;
          void main() {
            vec3 pos = position;
            float cycle = fract(pos.y * 0.32 + uTime * (0.14 + aSeed.x * 0.14) + aSeed.x);
            pos.y = -1.55 + cycle * 3.25;
            pos.x += sin(uTime * 1.1 + aSeed.x * 6.28) * 0.08;
            pos.z += cos(uTime * 0.9 + aSeed.x * 6.28) * 0.08;
            vColorMix = aSeed.y;
            vAlpha = sin(cycle * 3.14159);
            vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = clamp(uPointScale / -mvPos.z, 2.0, 9.0);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uBlend;
          varying float vColorMix;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float soft = smoothstep(0.5, 0.05, d);
            vec3 cyan = vec3(0.22, 0.74, 0.97);
            vec3 purple = vec3(0.66, 0.33, 0.97);
            vec3 col = mix(cyan, purple, vColorMix);
            gl_FragColor = vec4(col, soft * vAlpha * uBlend * 0.85);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.holoParticles = new THREE.Points(pGeo, this.holoParticleMat);
    this.holoParticles.visible = false;
    this.robotRoot.add(this.holoParticles);
    this.holoOverlayObjects.push(this.holoParticles);
  }

  private updateHologramTransition(dt: number, elapsed: number) {
    const target = this.state.hologramMode ? 1 : 0;
    const wasActive = this.holoBlend > 0.004;

    if (Math.abs(this.holoBlend - target) > 0.001) {
      this.holoBlend = THREE.MathUtils.damp(this.holoBlend, target, 4.8, dt);
      if (Math.abs(this.holoBlend - target) <= 0.003) {
        this.holoBlend = target;
      }
    }

    const b = this.holoBlend;
    const isActive = b > 0.004;

    // Fast path: when OFF and completely settled, restore exact normal materials once and skip work
    if (!isActive) {
      if (wasActive) {
        for (const swap of this.holoBodySwaps) {
          swap.mesh.material = swap.normalMat;
          swap.mesh.castShadow = !this.isSoftwareGl;
        }
        for (const snap of this.normalMatSnapshots) {
          snap.mat.color.copy(snap.color);
          const std = snap.mat as THREE.MeshStandardMaterial;
          if (snap.emissive && std.emissive) std.emissive.copy(snap.emissive);
          if (typeof snap.emissiveIntensity === 'number') {
            std.emissiveIntensity = snap.emissiveIntensity;
          }
          snap.mat.transparent = snap.transparent;
          snap.mat.opacity = snap.opacity;
          snap.mat.depthWrite = snap.depthWrite;
          snap.mat.needsUpdate = true;
        }
        for (const obj of this.holoOverlayObjects) {
          obj.visible = false;
        }
      }
      return;
    }

    // Show hologram shaders, neon outlines, emitter rings & GPU particles
    for (const obj of this.holoOverlayObjects) {
      obj.visible = true;
    }

    // Swap structural body shells smoothly to hologram shader once fade crosses 0.35
    const useHoloShell = b > 0.35;
    for (const swap of this.holoBodySwaps) {
      if (useHoloShell && swap.mesh.material !== swap.holoMat) {
        swap.mesh.material = swap.holoMat;
        swap.mesh.castShadow = false;
      } else if (!useHoloShell && swap.mesh.material !== swap.normalMat) {
        swap.mesh.material = swap.normalMat;
        swap.mesh.castShadow = !this.isSoftwareGl;
      }
    }

    // Update GPU shader uniforms (minimal CPU work)
    this.holoShellMat.uniforms.uTime.value = elapsed;
    this.holoShellMat.uniforms.uBlend.value = b;
    this.holoVisorMat.uniforms.uTime.value = elapsed;
    this.holoVisorMat.uniforms.uBlend.value = b;
    this.holoParticleMat.uniforms.uTime.value = elapsed;
    this.holoParticleMat.uniforms.uBlend.value = b;

    // Fade neon wireframe outlines & emitter base rings
    const flicker = 0.9 + 0.1 * Math.sin(elapsed * 16.0);
    this.holoOutlineCyanMat.opacity = b * 0.42 * flicker;
    this.holoOutlineVioletMat.opacity = b * 0.36 * flicker;
    this.holoBaseRingMatOuter.opacity = b * 0.58 * flicker;
    this.holoBaseRingMatInner.opacity = b * 0.48;
    this.holoBaseRingOuter.rotation.z = elapsed * 0.45;
    this.holoBaseRingInner.rotation.z = -elapsed * 0.72;

    // Traveling horizontal holographic scan ring around MAX
    const scanPhase = (elapsed * 0.34) % 1;
    this.holoScanDisc.position.y = -1.35 + scanPhase * 2.75;
    const scanFade = Math.sin(scanPhase * Math.PI);
    this.holoScanDiscMat.opacity = b * scanFade * 0.42;
    const scanScale = 0.88 + Math.sin(scanPhase * Math.PI) * 0.24;
    this.holoScanDisc.scale.setScalar(scanScale);

    // Subtle pre-swap transparency fade on normal shell materials during transition (0 -> 0.35)
    if (!useHoloShell) {
      const preFade = Math.min(1, b / 0.35);
      for (const snap of this.normalMatSnapshots) {
        if (
          snap.mat === this.holoIrisMat ||
          snap.mat === this.holoScleraMat ||
          snap.mat === this.holoPupilMat
        ) {
          continue;
        }
        snap.mat.transparent = true;
        snap.mat.opacity = THREE.MathUtils.lerp(snap.opacity, 0.52, preFade);
      }
    }

    // Keep MAX's face (eyes, blinking eyelids, brows, lips, nose, mouth) luminous & expressive in Hologram Mode
    const faceTint = (
      mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial,
      baseColorHex: THREE.Color,
      targetCol: THREE.Color,
      targetEmissive?: THREE.Color,
      targetEmissiveIntensity?: number,
    ) => {
      mat.color.copy(baseColorHex).lerp(targetCol, b);
      const std = mat as THREE.MeshStandardMaterial;
      if (targetEmissive && std.emissive) {
        std.emissive.lerp(targetEmissive, Math.min(1, dt * 8));
      }
      if (typeof targetEmissiveIntensity === 'number') {
        std.emissiveIntensity = THREE.MathUtils.lerp(
          std.emissiveIntensity,
          targetEmissiveIntensity,
          Math.min(1, dt * 8),
        );
      }
    };

    const getOrig = (m: THREE.Material) =>
      this.normalMatSnapshots.find((s) => s.mat === m)?.color ?? this.holoCyan;

    faceTint(this.holoScleraMat, getOrig(this.holoScleraMat), this.holoWhiteCyan, this.holoCyan, 0.25 * b);
    faceTint(this.holoIrisMat, getOrig(this.holoIrisMat), this.holoCyan, this.holoCyan, 1.35);
    faceTint(this.holoBrowMat, getOrig(this.holoBrowMat), this.holoCyan, this.holoViolet, 1.2);
    faceTint(this.holoLipMat, getOrig(this.holoLipMat), this.holoCyan, this.holoCyan, 0.95);
    faceTint(this.holoEyelidMat, getOrig(this.holoEyelidMat), this.holoDeepBlue, this.holoViolet, 0.55);
    faceTint(this.holoNoseTipMat, getOrig(this.holoNoseTipMat), this.holoViolet, this.holoViolet, 0.95);
    faceTint(this.holoTongueMat, getOrig(this.holoTongueMat), this.holoViolet, this.holoViolet, 0.5);
    this.holoPupilMat.color.copy(getOrig(this.holoPupilMat)).lerp(this.holoDeepBlue, b * 0.4);
    this.holoCavityMat.color.copy(getOrig(this.holoCavityMat)).lerp(this.holoDeepBlue, b * 0.55);

    this.earGlowMat.color.lerp(this.holoCyan, b * 0.85);
    this.earGlowMat.emissive.lerp(this.holoCyan, b * 0.85);
    this.antennaTipMat.color.lerp(this.holoViolet, b * 0.85);
    this.antennaTipMat.emissive.lerp(this.holoViolet, b * 0.85);
    this.chestCoreMat.color.lerp(this.holoCyan, b * 0.85);
    this.chestCoreMat.emissive.lerp(this.holoCyan, b * 0.85);
    this.cheekMat.color.lerp(this.holoViolet, b * 0.78);
    this.cheekMat.emissive.lerp(this.holoViolet, b * 0.78);
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
  }

  private unbindEvents() {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleContextRestored = () => {
    this.onContextRestored?.();
  };

  private handlePointerMove = (e: PointerEvent) => {
    const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    const ny = -((e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
    this.pointerX = THREE.MathUtils.clamp(nx, -1, 1);
    this.pointerY = THREE.MathUtils.clamp(ny, -1, 1);
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.handlePointerMove(e);
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom
    ) {
      // Trigger a friendly quick blink + joyful bounce when user taps MAX's face area
      const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
      if (relY < 0.72) {
        this.triggerBlink();
        this.tapBounce = 1.0;
      }
    }
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    if (width === this.lastWidth && height === this.lastHeight) return;
    this.lastWidth = width;
    this.lastHeight = height;
    this.updateCameraFraming(width, height);
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75),
    );
  };

  private updateCameraFraming(width: number, height: number) {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;
    // On narrow portrait mobile viewports, pull back slightly so ears + antenna stay cleanly framed
    // while keeping MAX's face large and centered above the bottom controls
    if (aspect < 0.75) {
      this.camera.position.set(0, 0.05, 5.1);
      this.camera.fov = 36;
    } else if (aspect < 1.05) {
      this.camera.position.set(0, 0.08, 4.45);
      this.camera.fov = 35;
    } else {
      this.camera.position.set(0, 0.12, 3.85);
      this.camera.fov = 34;
    }
    this.camera.lookAt(0, 0.04, 0);
    this.camera.updateProjectionMatrix();
  }

  public setState(next: Partial<RobotSceneState>) {
    Object.assign(this.state, next);
  }

  public triggerBlink() {
    if (this.blinkPhase === 0) {
      this.blinkPhase = 0.001;
    }
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl?.fenceSync !== 'function') {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const gl = this.renderer.getContext();
      if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
        return;
      }
      const rawDelta = this.clock.getDelta();
      const dt = Math.min(rawDelta, 0.05);
      const elapsed = this.clock.elapsedTime;

      this.updateAnimation(dt, elapsed);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private updateAnimation(dt: number, elapsed: number) {
    const activeEmotion: RobotEmotion = EXPRESSION_POSES[this.state.emotion]
      ? this.state.emotion
      : 'neutral';
    const pose = EXPRESSION_POSES[activeEmotion];

    // 1. Natural blinking state machine
    this.nextBlinkTimer -= dt;
    if (this.nextBlinkTimer <= 0 && this.blinkPhase === 0) {
      this.blinkPhase = 0.001;
      this.doubleBlinkQueued = Math.random() < 0.22;
      this.nextBlinkTimer = 2.4 + Math.random() * 2.8;
    }

    let blinkAmount = 0;
    if (this.blinkPhase > 0) {
      this.blinkPhase += dt * 5.8; // ~170ms crisp natural blink
      if (this.blinkPhase >= 1) {
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.blinkPhase = 0.001;
        } else {
          this.blinkPhase = 0;
        }
      } else {
        blinkAmount = Math.sin(this.blinkPhase * Math.PI);
      }
    }

    // 2. Smooth eye tracking + thinking/confused gaze shifts
    let targetGazeX = this.pointerX * 0.24;
    let targetGazeY = this.pointerY * 0.16;

    if (this.state.isSearching) {
      // Quick attentive horizontal web-scan saccades
      targetGazeX = Math.sin(elapsed * 4.2) * 0.28;
      targetGazeY = 0.14 + Math.cos(elapsed * 2.1) * 0.05;
    } else if (this.state.isThinking) {
      // Thoughtful upward-right glance with subtle micro-scanning
      targetGazeX = 0.22 + Math.sin(elapsed * 1.4) * 0.06;
      targetGazeY = 0.18 + Math.cos(elapsed * 1.1) * 0.04;
    } else if (this.state.isSpeaking || this.state.isStreaming) {
      // Attentive eye contact with tiny natural micro-saccades
      targetGazeX = this.pointerX * 0.12 + Math.sin(elapsed * 2.3) * 0.025;
      targetGazeY = this.pointerY * 0.08 + Math.cos(elapsed * 1.7) * 0.015;
    }

    this.currentLookX = THREE.MathUtils.damp(this.currentLookX, targetGazeX, 8, dt);
    this.currentLookY = THREE.MathUtils.damp(this.currentLookY, targetGazeY, 8, dt);

    this.leftEyeBall.rotation.y = this.currentLookX;
    this.leftEyeBall.rotation.x = -this.currentLookY;
    this.rightEyeBall.rotation.y = this.currentLookX;
    this.rightEyeBall.rotation.x = -this.currentLookY;

    // 3. Damp expression targets
    const dampSpeed = 9;
    this.curLeftBrowY = THREE.MathUtils.damp(this.curLeftBrowY, pose.leftBrowY, dampSpeed, dt);
    this.curRightBrowY = THREE.MathUtils.damp(this.curRightBrowY, pose.rightBrowY, dampSpeed, dt);
    this.curLeftBrowRot = THREE.MathUtils.damp(this.curLeftBrowRot, pose.leftBrowRot, dampSpeed, dt);
    this.curRightBrowRot = THREE.MathUtils.damp(this.curRightBrowRot, pose.rightBrowRot, dampSpeed, dt);
    this.curUpperLid = THREE.MathUtils.damp(this.curUpperLid, pose.upperLidRest, dampSpeed, dt);
    this.curUpperLidTilt = THREE.MathUtils.damp(this.curUpperLidTilt, pose.upperLidTilt, dampSpeed, dt);
    this.curLowerLid = THREE.MathUtils.damp(this.curLowerLid, pose.lowerLidLift, dampSpeed, dt);
    this.curPupilScale = THREE.MathUtils.damp(this.curPupilScale, pose.pupilScale, dampSpeed, dt);
    this.curCheekGlow = THREE.MathUtils.damp(this.curCheekGlow, pose.cheekGlow, 6, dt);
    this.curHeadTiltZ = THREE.MathUtils.damp(this.curHeadTiltZ, pose.headTiltZ, 6, dt);
    this.curHeadPitchX = THREE.MathUtils.damp(this.curHeadPitchX, pose.headPitchX, 6, dt);

    // Apply pupils
    this.leftPupil.scale.setScalar(this.curPupilScale);
    this.rightPupil.scale.setScalar(this.curPupilScale);

    // Apply eyelids (upper sweeps down over the front of the eyeball, lower lifts up)
    const upperAngle = THREE.MathUtils.lerp(
      -0.68 + this.curUpperLid * 1.05,
      0.88,
      blinkAmount,
    );
    this.leftUpperLidPivot.rotation.x = upperAngle;
    this.rightUpperLidPivot.rotation.x = upperAngle;
    this.leftUpperLidPivot.rotation.z = this.curUpperLidTilt;
    this.rightUpperLidPivot.rotation.z = -this.curUpperLidTilt;

    const lowerAngle = 0.62 - this.curLowerLid * 0.78 - blinkAmount * 0.25;
    this.leftLowerLidPivot.rotation.x = lowerAngle;
    this.rightLowerLidPivot.rotation.x = lowerAngle;

    // Apply eyebrows (with subtle lively bounce when speaking)
    const speakBrowLift = this.state.isSpeaking
      ? Math.sin(elapsed * 6.5) * 0.018 * Math.max(0.3, this.curSpeechLevel)
      : 0;
    this.leftBrow.position.y = this.curLeftBrowY + speakBrowLift;
    this.rightBrow.position.y = this.curRightBrowY + speakBrowLift;
    this.leftBrow.rotation.z = Math.PI / 2 + this.curLeftBrowRot;
    this.rightBrow.rotation.z = Math.PI / 2 + this.curRightBrowRot;

    // 4. Mouth & realistic lip-sync
    const targetLevel = this.state.isSpeaking ? this.state.speechLevel : 0;
    this.curSpeechLevel = THREE.MathUtils.damp(this.curSpeechLevel, targetLevel, 24, dt);
    this.curRoundness = THREE.MathUtils.damp(
      this.curRoundness,
      this.state.speechRoundness,
      14,
      dt,
    );

    const openAmt = this.curSpeechLevel;
    // Modulate width/roundness dynamically for realistic syllables ("ah" wide vs "oo" narrow)
    const targetWidth =
      openAmt > 0.04
        ? THREE.MathUtils.lerp(0.24, 0.145, this.curRoundness) + openAmt * 0.04
        : pose.mouthWidth;
    const targetUpperY =
      openAmt > 0.04
        ? 0.02 + openAmt * 0.048
        : pose.upperLipY;
    const targetLowerY =
      openAmt > 0.04
        ? -0.022 - openAmt * 0.125
        : pose.lowerLipY;
    const targetUpperArc =
      openAmt > 0.04
        ? THREE.MathUtils.lerp(0.06, -0.05, this.curRoundness)
        : pose.upperArc;
    const targetLowerArc =
      openAmt > 0.04
        ? THREE.MathUtils.lerp(0.16, 0.11, this.curRoundness)
        : pose.lowerArc;

    this.curMouthWidth = THREE.MathUtils.damp(this.curMouthWidth, targetWidth, 18, dt);
    this.curUpperLipY = THREE.MathUtils.damp(this.curUpperLipY, targetUpperY, 20, dt);
    this.curLowerLipY = THREE.MathUtils.damp(this.curLowerLipY, targetLowerY, 20, dt);
    this.curUpperArc = THREE.MathUtils.damp(this.curUpperArc, targetUpperArc, 16, dt);
    this.curLowerArc = THREE.MathUtils.damp(this.curLowerArc, targetLowerArc, 16, dt);
    this.curMouthSkew = THREE.MathUtils.damp(
      this.curMouthSkew,
      openAmt > 0.04 ? 0 : pose.mouthSkew,
      14,
      dt,
    );

    this.upperLip.updateCurve(
      this.curMouthWidth,
      this.curUpperLipY,
      this.curUpperArc,
      0.029,
      0.024,
      this.curMouthSkew,
      true,
    );
    this.lowerLip.updateCurve(
      this.curMouthWidth * 0.96,
      this.curLowerLipY,
      this.curLowerArc,
      0.032,
      0.02,
      this.curMouthSkew,
      false,
    );

    // Mouth cavity & tongue visibility scale smoothly with mouth opening
    const cavityOpen = Math.max(0.01, (this.curUpperLipY - this.curLowerLipY) * 3.8);
    const showCavity =
      openAmt > 0.03 ||
      activeEmotion === 'surprised' ||
      activeEmotion === 'happy' ||
      activeEmotion === 'excited';
    const targetCavityScaleY = showCavity
      ? THREE.MathUtils.clamp(cavityOpen, 0.08, 0.72)
      : 0.02;
    this.mouthCavity.scale.set(
      this.curMouthWidth / 0.22,
      targetCavityScaleY,
      1,
    );
    this.mouthCavity.position.y = (this.curUpperLipY + this.curLowerLipY) * 0.5;
    this.tongueMesh.visible = targetCavityScaleY > 0.16;
    this.tongueMesh.position.y = this.curLowerLipY + 0.032;
    this.tongueMesh.scale.set(
      (this.curMouthWidth / 0.24) * 0.95,
      Math.min(0.45, targetCavityScaleY * 0.65),
      0.35,
    );

    // 5. Head, floating breathing, tap bounce & antenna spring (with subtle personality & emotion nuance)
    const personality = this.state.personalityMode || 'friendly';
    const baseHoverAmp =
      personality === 'funny'
        ? 0.044
        : personality === 'professional'
          ? 0.022
          : 0.035;
    const hoverAmp =
      activeEmotion === 'excited'
        ? baseHoverAmp * 1.3
        : activeEmotion === 'sad'
          ? baseHoverAmp * 0.65
          : baseHoverAmp;
    const hoverSpeed =
      activeEmotion === 'excited' ? 2.6 : personality === 'funny' ? 2.15 : 1.8;

    this.tapBounce = THREE.MathUtils.damp(this.tapBounce, 0, 7, dt);
    const hoverY = Math.sin(elapsed * hoverSpeed) * hoverAmp + this.tapBounce * 0.09;
    this.robotRoot.position.y = -0.02 + hoverY;

    const speakNod = this.state.isSpeaking
      ? Math.sin(elapsed * 8.2) * 0.035 * Math.max(0.25, this.curSpeechLevel)
      : 0;
    const listenTilt = this.state.isListening ? 0.08 : 0;
    const personalityTiltZ =
      personality === 'funny'
        ? Math.sin(elapsed * 1.45) * 0.04
        : personality === 'professional'
          ? Math.sin(elapsed * 0.6) * 0.008
          : Math.sin(elapsed * 0.9) * 0.025;
    const personalityTiltScale = personality === 'professional' ? 0.35 : 1;
    const teacherPitch =
      personality === 'teacher' && (this.state.isSpeaking || this.state.isThinking)
        ? Math.sin(elapsed * 2.4) * 0.02
        : 0;

    this.headGroup.rotation.y = THREE.MathUtils.damp(
      this.headGroup.rotation.y,
      this.currentLookX * 0.62,
      6,
      dt,
    );
    this.headGroup.rotation.x = THREE.MathUtils.damp(
      this.headGroup.rotation.x,
      -this.currentLookY * 0.45 + this.curHeadPitchX + speakNod + teacherPitch,
      6,
      dt,
    );
    this.headGroup.rotation.z = THREE.MathUtils.damp(
      this.headGroup.rotation.z,
      this.curHeadTiltZ * personalityTiltScale + listenTilt + personalityTiltZ,
      5,
      dt,
    );

    // Springy antenna sway
    this.antennaGroup.rotation.z =
      -this.headGroup.rotation.z * 1.35 + Math.sin(elapsed * 3.1) * 0.05;
    this.antennaGroup.rotation.x =
      -this.headGroup.rotation.x * 1.2 + Math.cos(elapsed * 2.4) * 0.04;

    // Reactive glow accents (ear-pods, cheek blush, antenna, chest core)
    const cheekMoodOffset =
      personality === 'friendly'
        ? 0.08
        : personality === 'funny'
          ? 0.06
          : personality === 'professional'
            ? -0.08
            : 0;
    const effectiveCheekGlow = THREE.MathUtils.clamp(
      this.curCheekGlow + cheekMoodOffset,
      0.08,
      1,
    );
    this.cheekMat.opacity = 0.25 + effectiveCheekGlow * 0.55;
    this.cheekMat.emissiveIntensity = 0.15 + effectiveCheekGlow * 0.45;

    const activityGlow = this.state.isSpeaking
      ? 0.9 + this.curSpeechLevel * 1.3
      : this.state.isSearching
        ? 1.25 + Math.sin(elapsed * 9) * 0.35
        : this.state.isListening
          ? 1.35
          : this.state.isStreaming
            ? 0.95 + Math.sin(elapsed * 5) * 0.2
            : 0.55;
    this.earGlowMat.emissiveIntensity = activityGlow;
    const earHex = this.state.isListening
      ? 0x34d399
      : this.state.isSearching
        ? 0x22d3ee
        : activeEmotion === 'angry'
          ? 0xfb7185
          : activeEmotion === 'excited'
            ? 0x22d3ee
            : activeEmotion === 'sad'
              ? 0x818cf8
              : 0x38bdf8;
    const earEmissiveHex = this.state.isListening
      ? 0x10b981
      : this.state.isSearching
        ? 0x06b6d4
        : activeEmotion === 'angry'
          ? 0xf43f5e
          : activeEmotion === 'excited'
            ? 0x06b6d4
            : activeEmotion === 'sad'
              ? 0x6366f1
              : 0x38bdf8;
    this.earGlowMat.color.setHex(earHex);
    this.earGlowMat.emissive.setHex(earEmissiveHex);

    this.antennaTipMat.emissiveIntensity = this.state.isSearching
      ? 1.65 + Math.sin(elapsed * 10) * 0.45
      : this.state.isThinking
        ? 1.4 + Math.sin(elapsed * 6) * 0.4
        : activityGlow;
    this.chestCoreMat.emissiveIntensity = activityGlow * 0.85;

    // Smooth Hologram Mode crossfade & GPU shader updates (zero cost when OFF)
    this.updateHologramTransition(dt, elapsed);

    // Gentle cosmic dust drift
    this.starPoints.rotation.y = elapsed * 0.018;
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();

    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
