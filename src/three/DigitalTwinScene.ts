import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SimulationScenarioId, SimulationStateSnapshot, SimulationStatus } from '../types/digitalTwin';
import {
  createContactShadowTexture,
  createIrisTexture,
  createRoundedRobotHeadGeometry,
} from './robotFaceBuilder';

export interface DigitalTwinSceneState {
  scenarioId: SimulationScenarioId;
  status: SimulationStatus;
  visual: SimulationStateSnapshot['visual'];
  progress: number;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _scale = new THREE.Vector3();

function createLabGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090e24';
  ctx.fillRect(0, 0, size, size);

  // Subtle radial glow center
  const rad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size * 0.55);
  rad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  rad.addColorStop(0.55, 'rgba(99, 102, 241, 0.08)');
  rad.addColorStop(1, 'rgba(7, 11, 26, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Fine grid lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Major cross grid lines
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.30)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i <= size; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWindowFacadeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f1734';
  ctx.fillRect(0, 0, w, h);

  const cols = 6;
  const rows = 16;
  const padX = 5;
  const padY = 5;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = Math.sin((r * 17.3 + c * 31.7) * 1.43) * 0.5 + 0.5;
      if (seed > 0.34) {
        ctx.fillStyle =
          seed > 0.82
            ? 'rgba(56, 189, 248, 0.92)'
            : seed > 0.62
              ? 'rgba(167, 139, 250, 0.78)'
              : 'rgba(191, 219, 254, 0.52)';
      } else {
        ctx.fillStyle = 'rgba(20, 30, 62, 0.9)';
      }
      ctx.fillRect(
        c * cellW + padX,
        r * cellH + padY,
        cellW - padX * 2,
        cellH - padY * 2,
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

interface EvCarItem {
  mesh: THREE.Group;
  lane: number;
  offset: number;
  speed: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
}

interface SparkParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ExhaustParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

export class DigitalTwinSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private clock = new THREE.Clock();

  private onContextLost?: () => void;
  private onContextRestored?: () => void;

  private state: DigitalTwinSceneState = {
    scenarioId: 'smart_city',
    status: 'ready',
    visual: {},
    progress: 0,
  };

  // Camera transition targets (cleared on arrival or user OrbitControls 'start')
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;

  // Shared hero MAX robot refs
  private maxRoot = new THREE.Group();
  private maxHead = new THREE.Group();
  private maxLeftArm = new THREE.Group();
  private maxRightArm = new THREE.Group();
  private maxEyeLeftLid!: THREE.Mesh;
  private maxEyeRightLid!: THREE.Mesh;
  private maxChestRing!: THREE.Mesh;
  private maxHoverRing!: THREE.Mesh;
  private nextBlinkTimer = 2.4;
  private blinkPhase = 0;
  private robotYBase = 0;

  // Lab environment refs
  private labScanRing!: THREE.Mesh;
  private holoFloorRing!: THREE.Mesh;
  private stageBaseGlow!: THREE.Mesh;
  private ambientStars!: THREE.Points;

  // Scenario groups
  private smartCityGroup = new THREE.Group();
  private robotBuildGroup = new THREE.Group();
  private spaceLaunchGroup = new THREE.Group();

  // Smart City animated elements
  private windRotors: THREE.Group[] = [];
  private evCars: EvCarItem[] = [];
  private cityCleanArc!: THREE.Mesh;
  private cityWindowMat!: THREE.MeshStandardMaterial;
  private cityEnergyRings: THREE.Mesh[] = [];

  // Robot Building animated elements
  private buildTurntable = new THREE.Group();
  private arm1Base = new THREE.Group();
  private arm1Upper = new THREE.Group();
  private arm1Fore = new THREE.Group();
  private arm2Base = new THREE.Group();
  private arm2Upper = new THREE.Group();
  private arm2Fore = new THREE.Group();
  private miniRobotParts: THREE.Object3D[] = [];
  private weldTipLight!: THREE.PointLight;
  private weldSparkMesh!: THREE.InstancedMesh;
  private sparks: SparkParticle[] = [];
  private qaHaloRing!: THREE.Mesh;
  private buildProgressRing!: THREE.Mesh;

  // Space Launch animated elements
  private rocketRoot = new THREE.Group();
  private boosterGroup = new THREE.Group();
  private upperStageGroup = new THREE.Group();
  private flameCone!: THREE.Mesh;
  private flameInner!: THREE.Mesh;
  private exhaustLight!: THREE.PointLight;
  private exhaustMesh!: THREE.InstancedMesh;
  private exhaustParticles: ExhaustParticle[] = [];
  private gantryArmGroup = new THREE.Group();
  private starfieldMat!: THREE.PointsMaterial;
  private currentRocketY = 0;
  private currentRocketPitch = 0;
  private currentBoosterSep = 0;

  // Smoothly damped visuals
  private elapsed = 0;
  private stageScaleCity = 1;
  private stageScaleRobot = 0.001;
  private stageScaleSpace = 0.001;

  // Disposable textures
  private texturesToDispose: THREE.Texture[] = [];

  constructor(
    container: HTMLElement,
    callbacks?: { onContextLost?: () => void; onContextRestored?: () => void },
  ) {
    this.container = container;
    this.onContextLost = callbacks?.onContextLost;
    this.onContextRestored = callbacks?.onContextRestored;

    this.isSoftwareGl = this.detectSoftwareGl();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a1c);
    this.scene.fog = new THREE.FogExp2(0x070b20, 0.036);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 120);
    this.camera.position.set(1.2, 4.4, 10.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(-0.3, 1.35, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 19;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.2;
    this.controls.enablePan = false;
    this.controls.update();

    // Cancel any scripted camera transition immediately when the user grabs the camera
    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    // Studio PBR environment reflections (works on every device)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Proceed safely with direct 3-point lights
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.setupLighting();
    this.buildVirtualLab(maxAniso);
    this.buildMaxRobot(maxAniso);
    this.buildSmartCityStage(maxAniso);
    this.buildRobotAssemblyStage();
    this.buildSpaceLaunchStage();

    this.smartCityGroup.position.set(1.15, 0.18, 0);
    this.robotBuildGroup.position.set(1.15, 0.18, 0);
    this.spaceLaunchGroup.position.set(1.15, 0.18, 0);
    this.robotBuildGroup.visible = false;
    this.spaceLaunchGroup.visible = false;

    this.scene.add(this.smartCityGroup);
    this.scene.add(this.robotBuildGroup);
    this.scene.add(this.spaceLaunchGroup);

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Proceed with lazy compile
      }
    }

    this.bindEvents();
    this.clock.start();
    this.tick();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private setupLighting(): void {
    // Cool sky / deep violet ground fill
    const hemi = new THREE.HemisphereLight(0xa5c9ff, 0x1e1345, 0.9);
    this.scene.add(hemi);

    // Warm key directional light
    const key = new THREE.DirectionalLight(0xfff1dc, 2.25);
    key.position.set(6.5, 11, 7.5);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 30;
      key.shadow.camera.left = -9;
      key.shadow.camera.right = 9;
      key.shadow.camera.top = 9;
      key.shadow.camera.bottom = -9;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.scene.add(key);

    // Neon cyan rim light for futuristic MAX silhouette
    const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rimCyan.position.set(-7, 5.5, -5.5);
    this.scene.add(rimCyan);

    // Subtle purple accent bounce from behind lab bay
    const rimViolet = new THREE.PointLight(0x8b5cf6, 16, 18, 1.6);
    rimViolet.position.set(4.5, 3.6, -4.5);
    this.scene.add(rimViolet);
  }

  private buildVirtualLab(maxAniso: number): void {
    const gridTex = createLabGridTexture(maxAniso);
    this.texturesToDispose.push(gridTex);

    // Wide lab floor plane
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 0.14, 48),
      new THREE.MeshStandardMaterial({
        map: gridTex,
        color: 0x121936,
        roughness: 0.58,
        metalness: 0.35,
      }),
    );
    floor.position.y = -0.07;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Central raised circular simulation bay pedestal
    const bayOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(3.25, 3.5, 0.18, 48),
      new THREE.MeshStandardMaterial({
        color: 0x161d3f,
        roughness: 0.42,
        metalness: 0.72,
      }),
    );
    bayOuter.position.set(1.15, 0.09, 0);
    bayOuter.receiveShadow = true;
    this.scene.add(bayOuter);

    // Neon ring framing simulation bay
    this.holoFloorRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.3, 0.032, 12, 72),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    this.holoFloorRing.rotation.x = Math.PI / 2;
    this.holoFloorRing.position.set(1.15, 0.19, 0);
    this.scene.add(this.holoFloorRing);

    // Outer subtle rotating scan arc ring
    this.labScanRing = new THREE.Mesh(
      new THREE.RingGeometry(3.55, 3.68, 64, 1, 0, Math.PI * 1.4),
      new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.labScanRing.rotation.x = -Math.PI / 2;
    this.labScanRing.position.set(1.15, 0.02, 0);
    this.scene.add(this.labScanRing);

    // Soft glow disc underneath simulation stage (anti-z-fight offset)
    this.stageBaseGlow = new THREE.Mesh(
      new THREE.CircleGeometry(3.15, 48),
      new THREE.MeshBasicMaterial({
        color: 0x1d4ed8,
        transparent: true,
        opacity: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.stageBaseGlow.rotation.x = -Math.PI / 2;
    this.stageBaseGlow.position.set(1.15, 0.185, 0);
    this.scene.add(this.stageBaseGlow);

    // MAX command plinth to the left of the simulation stage
    const maxPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.32, 0.18, 8),
      new THREE.MeshStandardMaterial({
        color: 0x1a1e47,
        roughness: 0.35,
        metalness: 0.78,
      }),
    );
    maxPlinth.position.set(-3.35, 0.09, 0.35);
    maxPlinth.receiveShadow = true;
    this.scene.add(maxPlinth);

    const maxPlinthRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.16, 0.025, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa }),
    );
    maxPlinthRing.rotation.x = Math.PI / 2;
    maxPlinthRing.position.set(-3.35, 0.19, 0.35);
    this.scene.add(maxPlinthRing);

    // Subtle arched lab back ribs to frame depth without enclosing outdoor sky
    const archMat = new THREE.MeshStandardMaterial({
      color: 0x161d3f,
      roughness: 0.5,
      metalness: 0.65,
    });
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x6366f1 });
    for (let i = 0; i < 3; i++) {
      const angle = (i - 1) * 0.52;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.2, 0.42), archMat);
      pillar.position.set(Math.sin(angle) * 8.2, 2.6, -Math.cos(angle) * 7.8);
      pillar.rotation.y = -angle;
      this.scene.add(pillar);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 4.4, 0.05), stripMat);
      led.position.set(0, 0, 0.22);
      pillar.add(led);
    }

    // Starfield dome particles (reveal brightly during Space Launch!)
    const starCount = 420;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.85 + 0.15);
      const r = 24 + Math.random() * 20;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi) + 1.5;
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starfieldMat = new THREE.PointsMaterial({
      color: 0xe0f2fe,
      size: 0.16,
      transparent: true,
      opacity: 0.32,
      sizeAttenuation: true,
    });
    this.ambientStars = new THREE.Points(starGeo, this.starfieldMat);
    this.scene.add(this.ambientStars);

    // Subtle energy tether curve between MAX's plinth and the sim stage
    const tetherCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-2.35, 0.24, 0.25),
      new THREE.Vector3(-1.35, 0.72, 0.1),
      new THREE.Vector3(-1.8 + 0.1, 0.24, 0),
    );
    tetherCurve.v2.set(-2.05 + 0.3, 0.22, 0.0);
    const arcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.22, 0.22, 0.28),
      new THREE.Vector3(-1.92, 0.34, 0.16),
      new THREE.Vector3(-1.75, 0.22, 0.04),
    ]);
    const arcGeo = new THREE.TubeGeometry(arcCurve, 16, 0.018, 6, false);
    const arcMesh = new THREE.Mesh(
      arcGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 }),
    );
    this.scene.add(arcMesh);
  }

  private buildMaxRobot(maxAniso: number): void {
    const shadowTex = createContactShadowTexture();
    const irisTex = createIrisTexture(maxAniso);
    this.texturesToDispose.push(shadowTex, irisTex);

    this.maxRoot.position.set(-3.35, 0.18, 0.35);
    this.maxRoot.rotation.y = 0.78; // Face slightly toward the central simulation bay & camera

    // Soft contact shadow directly on the plinth
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 1.85),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.01;
    this.maxRoot.add(contactShadow);

    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef2ff,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: 0x1e254d,
      roughness: 0.52,
      metalness: 0.78,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x6366f1,
      roughness: 0.32,
      metalness: 0.55,
    });
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x090d22,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    });
    const glowCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Hover thruster ring beneath pelvis
    this.maxHoverRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.032, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 }),
    );
    this.maxHoverRing.rotation.x = Math.PI / 2;
    this.maxHoverRing.position.y = 0.44;
    this.maxRoot.add(this.maxHoverRing);

    // Lower chassis / thruster cone (grounded hover)
    const lowerBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.22, 0.42, 24),
      jointMat,
    );
    lowerBody.position.y = 0.78;
    lowerBody.castShadow = true;
    this.maxRoot.add(lowerBody);

    // Sculpted waist band
    const waist = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.36, 0.16, 24),
      accentMat,
    );
    waist.position.y = 1.05;
    this.maxRoot.add(waist);

    // Articulated chest torso
    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.45, 0.32, 10, 24),
      pearlMat,
    );
    torso.scale.set(1.06, 0.96, 0.78);
    torso.position.y = 1.52;
    torso.castShadow = true;
    this.maxRoot.add(torso);

    // Chest holographic arc core
    this.maxChestRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.025, 10, 28),
      glowCyanMat,
    );
    this.maxChestRing.position.set(0, 1.52, 0.36);
    this.maxRoot.add(this.maxChestRing);

    const chestCore = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 20),
      new THREE.MeshBasicMaterial({ color: 0x8b5cf6 }),
    );
    chestCore.position.set(0, 1.52, 0.355);
    this.maxRoot.add(chestCore);

    // Neck cylinder
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.18, 16),
      jointMat,
    );
    neck.position.y = 2.02;
    this.maxRoot.add(neck);

    // Shoulders & articulated arms
    const buildArm = (side: -1 | 1, armGroup: THREE.Group) => {
      armGroup.position.set(side * 0.6, 1.72, 0);
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), accentMat);
      pauldron.castShadow = true;
      armGroup.add(pauldron);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.32, 8, 14), pearlMat);
      upper.position.set(side * 0.06, -0.26, 0.02);
      upper.rotation.z = side * 0.14;
      upper.castShadow = true;
      armGroup.add(upper);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), jointMat);
      elbow.position.set(side * 0.11, -0.5, 0.06);
      armGroup.add(elbow);

      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 8, 14), pearlMat);
      fore.position.set(side * 0.14, -0.7, 0.2);
      fore.rotation.x = -0.58;
      fore.castShadow = true;
      armGroup.add(fore);

      const handGlow = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), glowCyanMat);
      handGlow.position.set(side * 0.14, -0.82, 0.36);
      armGroup.add(handGlow);
      this.maxRoot.add(armGroup);
    };
    buildArm(-1, this.maxLeftArm);
    buildArm(1, this.maxRightArm);

    // Iconic MAX sculpted head shell (reusing robotFaceBuilder!)
    this.maxHead.position.y = 2.48;
    const headShell = new THREE.Mesh(
      createRoundedRobotHeadGeometry(0.62, 0.48, 0.48, 3.2, 28),
      pearlMat,
    );
    headShell.castShadow = true;
    this.maxHead.add(headShell);

    // Side ear pods / antennas
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 20), accentMat);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(side * 0.61, 0.02, -0.02);
      this.maxHead.add(ear);

      const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 8, 24), glowCyanMat);
      earRing.rotation.y = Math.PI / 2;
      earRing.position.set(side * 0.665, 0.02, -0.02);
      this.maxHead.add(earRing);
    }

    // Obsidian curved visor
    const visor = new THREE.Mesh(
      createRoundedRobotHeadGeometry(0.51, 0.34, 0.22, 3.4, 24),
      visorMat,
    );
    visor.position.set(0, 0.01, 0.32);
    this.maxHead.add(visor);

    // Glossy sapphire-cyan eyes using existing procedural iris texture
    const eyeMat = new THREE.MeshBasicMaterial({ map: irisTex });
    const buildEye = (side: -1 | 1): THREE.Mesh => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.19, 0.05, 0.515);

      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.105, 24), eyeMat);
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(
        new THREE.CircleGeometry(0.044, 16),
        new THREE.MeshBasicMaterial({ color: 0x060814 }),
      );
      pupil.position.z = 0.004;
      eyeGroup.add(pupil);

      const glint = new THREE.Mesh(
        new THREE.CircleGeometry(0.022, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      glint.position.set(-0.032, 0.038, 0.008);
      eyeGroup.add(glint);

      const lid = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.22),
        new THREE.MeshBasicMaterial({ color: 0x090d22 }),
      );
      lid.position.set(0, 0.22, 0.012);
      eyeGroup.add(lid);

      this.maxHead.add(eyeGroup);
      return lid;
    };
    this.maxEyeLeftLid = buildEye(-1);
    this.maxEyeRightLid = buildEye(1);

    // Friendly glowing curved smile
    const smileCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.12, -0.1, 0.505),
      new THREE.Vector3(0, -0.165, 0.525),
      new THREE.Vector3(0.12, -0.1, 0.505),
    );
    const smile = new THREE.Mesh(
      new THREE.TubeGeometry(smileCurve, 14, 0.014, 6, false),
      glowCyanMat,
    );
    this.maxHead.add(smile);

    // Top tiny antenna fin
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.22, 12), accentMat);
    fin.position.set(0, 0.56, -0.05);
    this.maxHead.add(fin);
    const finTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), glowCyanMat);
    finTip.position.set(0, 0.69, -0.05);
    this.maxHead.add(finTip);

    this.maxRoot.add(this.maxHead);
    this.robotYBase = 0.18;
    this.scene.add(this.maxRoot);
  }

  private buildSmartCityStage(maxAniso: number): void {
    const winTex = createWindowFacadeTexture(maxAniso);
    this.texturesToDispose.push(winTex);

    // City asphalt deck
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.98, 2.98, 0.08, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0d1329,
        roughness: 0.78,
        metalness: 0.18,
      }),
    );
    deck.position.y = 0.04;
    deck.receiveShadow = true;
    this.smartCityGroup.add(deck);

    // Glowing road cross & ring lanes
    const roadMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35,
    });
    const roadRing = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.88, 48), new THREE.MeshStandardMaterial({ color: 0x161f3a, roughness: 0.85 }));
    roadRing.rotation.x = -Math.PI / 2;
    roadRing.position.y = 0.085;
    this.smartCityGroup.add(roadRing);

    const laneDash = new THREE.Mesh(new THREE.RingGeometry(1.69, 1.715, 48), roadMat);
    laneDash.rotation.x = -Math.PI / 2;
    laneDash.position.y = 0.088;
    this.smartCityGroup.add(laneDash);

    // Shared city building window facade material
    this.cityWindowMat = new THREE.MeshStandardMaterial({
      color: 0x1e2b58,
      emissive: 0x38bdf8,
      emissiveMap: winTex,
      emissiveIntensity: 0.8,
      roughness: 0.32,
      metalness: 0.6,
    });
    const roofCapMat = new THREE.MeshStandardMaterial({
      color: 0x263262,
      roughness: 0.45,
      metalness: 0.7,
    });

    // Procedural skyscrapers inside central ring + outer skyline arc
    const specs: Array<{ x: number; z: number; w: number; d: number; h: number }> = [
      { x: 0, z: 0, w: 0.62, d: 0.62, h: 2.35 },
      { x: -0.78, z: -0.35, w: 0.48, d: 0.48, h: 1.72 },
      { x: 0.72, z: -0.45, w: 0.45, d: 0.45, h: 1.55 },
      { x: -0.58, z: 0.62, w: 0.42, d: 0.42, h: 1.18 },
      { x: 0.56, z: 0.6, w: 0.44, d: 0.42, h: 1.38 },
      { x: 0.04, z: -0.88, w: 0.48, d: 0.4, h: 1.92 },
      { x: 0.02, z: 0.88, w: 0.46, d: 0.38, h: 0.92 },
      { x: -1.9, z: -1.1, w: 0.42, d: 0.42, h: 1.05 },
      { x: -2.2, z: 0.2, w: 0.38, d: 0.42, h: 0.84 },
      { x: 2.0, z: -0.85, w: 0.4, d: 0.42, h: 1.24 },
      { x: 2.15, z: 0.45, w: 0.38, d: 0.38, h: 0.78 },
      { x: -0.95, z: -2.05, w: 0.46, d: 0.4, h: 1.12 },
      { x: 0.85, z: -2.05, w: 0.42, d: 0.42, h: 1.48 },
      { x: 1.5, z: 1.65, w: 0.38, d: 0.38, h: 0.7 },
    ];

    for (const s of specs) {
      const bGroup = new THREE.Group();
      bGroup.position.set(s.x, 0.08, s.z);

      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(s.w, s.h, s.d),
        this.cityWindowMat,
      );
      tower.position.y = s.h / 2;
      tower.castShadow = true;
      bGroup.add(tower);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(s.w * 0.76, 0.09, s.d * 0.76),
        roofCapMat,
      );
      cap.position.y = s.h + 0.045;
      bGroup.add(cap);

      // Spire beacon on taller towers
      if (s.h > 1.5) {
        const spire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.03, 0.42, 8),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
        );
        spire.position.y = s.h + 0.28;
        bGroup.add(spire);
      }

      this.smartCityGroup.add(bGroup);
    }

    // Wind turbines (clean renewable energy!)
    const turbinePositions: Array<[number, number]> = [
      [-1.55, 1.55],
      [-2.1, 1.1],
      [1.82, -1.55],
    ];
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.3 });
    for (const [tx, tz] of turbinePositions) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.048, 1.25, 10), whiteMat);
      mast.position.set(tx, 0.7, tz);
      this.smartCityGroup.add(mast);

      const rotor = new THREE.Group();
      rotor.position.set(tx, 1.32, tz + 0.045);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.46, 0.015), whiteMat);
        blade.position.y = 0.23;
        const pivot = new THREE.Group();
        pivot.rotation.z = (b * Math.PI * 2) / 3;
        pivot.add(blade);
        rotor.add(pivot);
      }
      this.windRotors.push(rotor);
      this.smartCityGroup.add(rotor);
    }

    // Angled solar farm panels on the south-west block
    const panelMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d4ed8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.25,
      roughness: 0.14,
      metalness: 0.85,
      clearcoat: 1,
    });
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.22), panelMat);
        panel.position.set(-0.95 + c * 0.42, 0.22, 2.0 + r * 0.32);
        panel.rotation.x = 0.42;
        this.smartCityGroup.add(panel);
      }
    }

    // Instanced park trees around the city plaza
    const treeCount = 24;
    const canopyGeo = new THREE.ConeGeometry(0.11, 0.3, 7);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.82 });
    const treeMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    for (let i = 0; i < treeCount; i++) {
      const a = (i / treeCount) * Math.PI * 2;
      const r = i % 2 === 0 ? 1.32 : 2.38;
      _vec3.set(Math.cos(a) * r, 0.24, Math.sin(a) * r);
      const s = 0.85 + (i % 4) * 0.12;
      _scale.set(s, s, s);
      _quat.identity();
      _mat4.compose(_vec3, _quat, _scale);
      treeMesh.setMatrixAt(i, _mat4);
      _color.setHex(i % 3 === 0 ? 0x34d399 : 0x10b981);
      treeMesh.setColorAt(i, _color);
    }
    treeMesh.computeBoundingSphere();
    this.smartCityGroup.add(treeMesh);

    // Autonomous EV vehicles circling the illuminated smart ring road
    const carBodyGeo = new THREE.BoxGeometry(0.12, 0.055, 0.22);
    for (let i = 0; i < 12; i++) {
      const car = new THREE.Group();
      const isCyan = i % 2 === 0;
      const body = new THREE.Mesh(
        carBodyGeo,
        new THREE.MeshStandardMaterial({
          color: isCyan ? 0x38bdf8 : 0xa78bfa,
          emissive: isCyan ? 0x0ea5e9 : 0x7c3aed,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.7,
        }),
      );
      body.position.y = 0.035;
      car.add(body);
      this.evCars.push({
        mesh: car,
        lane: isCyan ? 1.6 : 1.8,
        offset: (i / 12) * Math.PI * 2,
        speed: isCyan ? 0.55 : -0.45,
        axis: 'x',
        dir: isCyan ? 1 : -1,
      });
      this.smartCityGroup.add(car);
    }

    // Floating holographic clean-energy rings above the central spire
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.65 + i * 0.28, 0.015, 8, 48),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0x38bdf8 : 0xa78bfa,
          transparent: true,
          opacity: 0.65,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.6 + i * 0.16;
      this.cityEnergyRings.push(ring);
      this.smartCityGroup.add(ring);
    }

    this.cityCleanArc = new THREE.Mesh(
      new THREE.TorusGeometry(2.65, 0.025, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.55 }),
    );
    this.cityCleanArc.rotation.x = Math.PI / 2;
    this.cityCleanArc.position.y = 0.12;
    this.smartCityGroup.add(this.cityCleanArc);
  }

  private buildRobotAssemblyStage(): void {
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.98, 2.98, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x0d142c, roughness: 0.62, metalness: 0.42 }),
    );
    deck.position.y = 0.04;
    deck.receiveShadow = true;
    this.robotBuildGroup.add(deck);

    // Central rotating turntable
    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.32, 0.22, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e264f, roughness: 0.35, metalness: 0.8 }),
    );
    table.position.y = 0.11;
    this.buildTurntable.add(table);

    this.buildProgressRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.24, 0.028, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    this.buildProgressRing.rotation.x = Math.PI / 2;
    this.buildProgressRing.position.y = 0.225;
    this.buildTurntable.add(this.buildProgressRing);

    // Mini robot being assembled step-by-step on the turntable (5 progressive parts!)
    const pearl = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.2, clearcoat: 0.8 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x26315e, roughness: 0.48, metalness: 0.78 });
    const violet = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.32, metalness: 0.55 });

    // Phase 0: Base Chassis Frame
    const framePart = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.52, 16), darkMetal);
    framePart.position.y = 0.48;
    this.buildTurntable.add(framePart);
    this.miniRobotParts.push(framePart);

    // Phase 1: Limbs & Servos
    const limbsPart = new THREE.Group();
    for (const side of [-1, 1] as const) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), violet);
      shoulder.position.set(side * 0.52, 1.18, 0);
      limbsPart.add(shoulder);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.45, 6, 12), pearl);
      arm.position.set(side * 0.58, 0.88, 0);
      limbsPart.add(arm);
    }
    this.buildTurntable.add(limbsPart);
    this.miniRobotParts.push(limbsPart);

    // Phase 2: Torso Shell & AI Core
    const torsoPart = new THREE.Group();
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.24, 10, 20), pearl);
    chest.scale.set(1.05, 0.92, 0.82);
    chest.position.y = 1.12;
    torsoPart.add(chest);
    const core = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 24), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    core.position.set(0, 1.12, 0.35);
    torsoPart.add(core);
    this.buildTurntable.add(torsoPart);
    this.miniRobotParts.push(torsoPart);

    // Phase 3: Head & Glowing Visor
    const headPart = new THREE.Group();
    headPart.position.y = 1.82;
    const hShell = new THREE.Mesh(createRoundedRobotHeadGeometry(0.42, 0.32, 0.34, 3.2, 22), pearl);
    headPart.add(hShell);
    const hVisor = new THREE.Mesh(createRoundedRobotHeadGeometry(0.35, 0.22, 0.16, 3.4, 20), new THREE.MeshPhysicalMaterial({ color: 0x090d22, roughness: 0.1, clearcoat: 1 }));
    hVisor.position.set(0, 0.01, 0.22);
    headPart.add(hVisor);
    for (const s of [-1, 1] as const) {
      const eye = new THREE.Mesh(new THREE.CircleGeometry(0.065, 16), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      eye.position.set(s * 0.12, 0.03, 0.365);
      headPart.add(eye);
    }
    this.buildTurntable.add(headPart);
    this.miniRobotParts.push(headPart);

    // Phase 4: QA Calibration Halo
    this.qaHaloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.022, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x34d399 }),
    );
    this.qaHaloRing.rotation.x = Math.PI / 2;
    this.qaHaloRing.position.y = 1.25;
    this.buildTurntable.add(this.qaHaloRing);
    this.miniRobotParts.push(this.qaHaloRing);

    this.robotBuildGroup.add(this.buildTurntable);

    // Two articulated 3-joint industrial robotic arms flanking the turntable
    const armMetal = new THREE.MeshStandardMaterial({ color: 0x3b4880, roughness: 0.32, metalness: 0.85 });
    const armAccent = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.28, metalness: 0.55 });
    const setupArm = (
      xPos: number,
      base: THREE.Group,
      upper: THREE.Group,
      fore: THREE.Group,
    ) => {
      base.position.set(xPos, 0.08, 0.15);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.42, 16), darkMetal);
      ped.position.y = 0.21;
      base.add(ped);

      upper.position.y = 0.42;
      const limb1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.38, 0.16), armMetal);
      limb1.position.y = 0.69;
      upper.add(limb1);
      const joint1 = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 14), armAccent);
      upper.add(joint1);

      fore.position.y = 1.34;
      const limb2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.12, 0.12), armMetal);
      limb2.position.y = 0.56;
      fore.add(limb2);
      const joint2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), armAccent);
      fore.add(joint2);
      const nozzle = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 0.2, 10),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      nozzle.position.y = 1.18;
      fore.add(nozzle);

      upper.add(fore);
      base.add(upper);
      this.robotBuildGroup.add(base);
    };

    setupArm(-1.95, this.arm1Base, this.arm1Upper, this.arm1Fore);
    setupArm(1.95, this.arm2Base, this.arm2Upper, this.arm2Fore);

    // Welding point light & instanced sparks
    this.weldTipLight = new THREE.PointLight(0x38bdf8, 0, 5, 1.8);
    this.weldTipLight.position.set(0, 1.3, 0.3);
    this.robotBuildGroup.add(this.weldTipLight);

    const sparkCount = 42;
    this.weldSparkMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.032, 0.032, 0.085),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
      sparkCount,
    );
    this.weldSparkMesh.frustumCulled = false;
    for (let i = 0; i < sparkCount; i++) {
      this.sparks.push({
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(0, 0, 0),
        life: 0,
        maxLife: 0.4 + Math.random() * 0.4,
      });
    }
    this.robotBuildGroup.add(this.weldSparkMesh);
  }

  private buildSpaceLaunchStage(): void {
    // Concrete launchpad base
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.98, 2.98, 0.14, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e2438, roughness: 0.85, metalness: 0.18 }),
    );
    pad.position.y = 0.07;
    pad.receiveShadow = true;
    this.spaceLaunchGroup.add(pad);

    // Flame trench blast ring
    const trench = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.96, 32),
      new THREE.MeshStandardMaterial({ color: 0x0b1024, roughness: 0.92 }),
    );
    trench.rotation.x = -Math.PI / 2;
    trench.position.y = 0.145;
    this.spaceLaunchGroup.add(trench);

    // Steel launch gantry umbilical tower
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.48, metalness: 0.78 });
    for (const [cx, cz] of [
      [-1.02, -0.58],
      [-0.64, -0.58],
      [-1.02, -0.2],
      [-0.64, -0.2],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.85, 0.06), towerMat);
      col.position.set(cx, 2.0, cz);
      this.spaceLaunchGroup.add(col);
    }
    for (let y = 0.6; y <= 3.6; y += 0.6) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.42), towerMat);
      brace.position.set(-0.83, y, -0.39);
      this.spaceLaunchGroup.add(brace);
    }

    // Swinging umbilical access arm
    this.gantryArmGroup.position.set(-0.66, 2.35, -0.38);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75, roughness: 0.4 }));
    arm.position.set(0.32, 0, 0.18);
    this.gantryArmGroup.add(arm);
    this.spaceLaunchGroup.add(this.gantryArmGroup);

    // Composite multi-stage rocket
    this.rocketRoot.position.set(0.15, 0.2, 0);
    const whiteShell = new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.26, metalness: 0.18, clearcoat: 0.72 });
    const darkBand = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.72 });
    const violetBand = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.3, metalness: 0.6 });

    // Booster (Stage 1)
    const stage1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.85, 24), whiteShell);
    stage1.position.y = 1.05;
    stage1.castShadow = true;
    this.boosterGroup.add(stage1);

    const engineSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.22, 20), darkBand);
    engineSkirt.position.y = 0.11;
    this.boosterGroup.add(engineSkirt);

    // 4 delta stabilizing fins
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.04), darkBand);
      const a = (f * Math.PI) / 2;
      fin.position.set(Math.cos(a) * 0.34, 0.32, Math.sin(a) * 0.34);
      fin.rotation.y = -a;
      this.boosterGroup.add(fin);
    }

    // Ignition flame cones (outer orange-blue + inner white-cyan)
    this.flameCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 1.45, 16),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 }),
    );
    this.flameCone.rotation.x = Math.PI;
    this.flameCone.position.y = -0.68;
    this.flameCone.visible = false;
    this.boosterGroup.add(this.flameCone);

    this.flameInner = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.9, 12),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.95 }),
    );
    this.flameInner.rotation.x = Math.PI;
    this.flameInner.position.y = -0.45;
    this.flameInner.visible = false;
    this.boosterGroup.add(this.flameInner);

    this.exhaustLight = new THREE.PointLight(0x38bdf8, 0, 12, 1.6);
    this.exhaustLight.position.y = -0.5;
    this.boosterGroup.add(this.exhaustLight);

    this.rocketRoot.add(this.boosterGroup);

    // Stage 2 + Payload Fairing
    const interstage = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.26, 24), darkBand);
    interstage.position.y = 2.08;
    this.upperStageGroup.add(interstage);

    const stage2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.96, 24), whiteShell);
    stage2.position.y = 2.68;
    this.upperStageGroup.add(stage2);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.284, 0.284, 0.14, 24), violetBand);
    stripe.position.y = 2.86;
    this.upperStageGroup.add(stripe);

    const fairing = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.82, 24), whiteShell);
    fairing.position.y = 3.57;
    this.upperStageGroup.add(fairing);

    this.rocketRoot.add(this.upperStageGroup);
    this.spaceLaunchGroup.add(this.rocketRoot);

    // Exhaust plume particles (pooled InstancedMesh)
    const plumeCount = 64;
    this.exhaustMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.42 }),
      plumeCount,
    );
    this.exhaustMesh.frustumCulled = false;
    for (let i = 0; i < plumeCount; i++) {
      this.exhaustParticles.push({
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(0, 0, 0),
        life: 0,
        maxLife: 1.0 + Math.random() * 0.9,
        scale: 0.5 + Math.random() * 1.1,
      });
    }
    this.spaceLaunchGroup.add(this.exhaustMesh);
  }

  public setState(next: DigitalTwinSceneState): void {
    const scenarioChanged = next.scenarioId !== this.state.scenarioId;
    this.state = next;
    if (scenarioChanged) {
      this.smartCityGroup.visible = true;
      this.robotBuildGroup.visible = true;
      this.spaceLaunchGroup.visible = true;
      if (next.scenarioId === 'smart_city') {
        this.camGoalPos = new THREE.Vector3(1.1, 4.6, 10.2);
        this.camGoalTarget = new THREE.Vector3(-0.2, 1.25, 0);
      } else if (next.scenarioId === 'robot_building') {
        this.camGoalPos = new THREE.Vector3(0.9, 3.6, 9.2);
        this.camGoalTarget = new THREE.Vector3(-0.15, 1.35, 0);
      } else {
        this.camGoalPos = new THREE.Vector3(1.6, 3.9, 10.8);
        this.camGoalTarget = new THREE.Vector3(-0.1, 1.9, 0);
      }
    }
  }

  public resetCamera(): void {
    this.camGoalPos = new THREE.Vector3(1.2, 4.4, 10.6);
    this.camGoalTarget = new THREE.Vector3(-0.3, 1.35, 0);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h, false);
      }
    });
    this.resizeObserver.observe(this.container);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.onContextRestored?.();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.06);
    const active = this.state.status === 'running';
    this.elapsed += dt;

    // Smooth camera preset damping
    if (this.camGoalPos && this.camGoalTarget) {
      const k = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(this.camGoalPos, k);
      this.controls.target.lerp(this.camGoalTarget, k);
      if (
        this.camera.position.distanceTo(this.camGoalPos) < 0.05 &&
        this.controls.target.distanceTo(this.camGoalTarget) < 0.05
      ) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }
    this.controls.update();

    // Update MAX hero robot breathing, blinking & presenting gestures
    const bob = Math.sin(this.elapsed * 2.1) * 0.06;
    this.maxRoot.position.y = this.robotYBase + bob;
    this.maxHead.rotation.y = Math.sin(this.elapsed * 0.85) * 0.14 + (active ? 0.12 : 0);
    this.maxHead.rotation.x = Math.sin(this.elapsed * 1.1) * 0.04;
    this.maxRightArm.rotation.x = active
      ? -0.58 + Math.sin(this.elapsed * 2.4) * 0.14
      : -0.22 + Math.sin(this.elapsed * 1.5) * 0.06;
    this.maxLeftArm.rotation.x = Math.sin(this.elapsed * 1.4 + 1) * 0.08;
    const chestPulse = 0.96 + Math.sin(this.elapsed * 3.2) * 0.045;
    this.maxChestRing.scale.set(chestPulse, chestPulse, 1);
    this.maxHoverRing.scale.set(
      1 + Math.sin(this.elapsed * 3.5) * 0.04,
      1 + Math.sin(this.elapsed * 3.5) * 0.04,
      1,
    );

    // Natural eye blinking
    if (this.blinkPhase > 0) {
      this.blinkPhase += dt * 7.2;
      const closure = Math.sin(Math.min(this.blinkPhase, Math.PI));
      const lidY = THREE.MathUtils.lerp(0.22, 0.0, closure);
      this.maxEyeLeftLid.position.y = lidY;
      this.maxEyeRightLid.position.y = lidY;
      if (this.blinkPhase >= Math.PI) {
        this.blinkPhase = 0;
        this.maxEyeLeftLid.position.y = 0.22;
        this.maxEyeRightLid.position.y = 0.22;
      }
    } else {
      this.nextBlinkTimer -= dt;
      if (this.nextBlinkTimer <= 0) {
        this.blinkPhase = 0.001;
        this.nextBlinkTimer = 2.6 + Math.random() * 2.8;
      }
    }

    // Rotate subtle lab scan arc
    this.labScanRing.rotation.z += dt * (active ? 0.52 : 0.15);

    // Smoothly transition between the 3 simulation stages
    this.stageScaleCity = THREE.MathUtils.damp(
      this.stageScaleCity,
      this.state.scenarioId === 'smart_city' ? 1 : 0.001,
      6.5,
      dt,
    );
    this.stageScaleRobot = THREE.MathUtils.damp(
      this.stageScaleRobot,
      this.state.scenarioId === 'robot_building' ? 1 : 0.001,
      6.5,
      dt,
    );
    this.stageScaleSpace = THREE.MathUtils.damp(
      this.stageScaleSpace,
      this.state.scenarioId === 'space_launch' ? 1 : 0.001,
      6.5,
      dt,
    );

    this.smartCityGroup.scale.setScalar(this.stageScaleCity);
    this.smartCityGroup.visible = this.stageScaleCity > 0.02;

    this.robotBuildGroup.scale.setScalar(this.stageScaleRobot);
    this.robotBuildGroup.visible = this.stageScaleRobot > 0.02;

    this.spaceLaunchGroup.scale.setScalar(this.stageScaleSpace);
    this.spaceLaunchGroup.visible = this.stageScaleSpace > 0.02;

    // Color-code holo ring slightly by active simulation
    const ringMat = this.holoFloorRing.material as THREE.MeshBasicMaterial;
    if (this.state.scenarioId === 'smart_city') {
      _color.setHex(0x34d399);
    } else if (this.state.scenarioId === 'robot_building') {
      _color.setHex(0x38bdf8);
    } else {
      _color.setHex(0xa78bfa);
    }
    ringMat.color.lerp(_color, 1 - Math.exp(-5 * dt));

    // Scenario-specific real-time animation updates
    if (this.smartCityGroup.visible) {
      this.updateSmartCity(dt, active);
    }
    if (this.robotBuildGroup.visible) {
      this.updateRobotBuilding(dt, active);
    }
    if (this.spaceLaunchGroup.visible) {
      this.updateSpaceLaunch(dt, active);
    }

    // Starfield brightens smoothly with space altitude
    const alt = this.state.scenarioId === 'space_launch' ? (this.state.visual.altitudeKm ?? 0) : 0;
    this.starfieldMat.opacity = THREE.MathUtils.damp(
      this.starfieldMat.opacity,
      this.state.scenarioId === 'space_launch' ? 0.45 + Math.min(alt / 260, 0.52) : 0.28,
      3.5,
      dt,
    );

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateSmartCity(dt: number, active: boolean): void {
    const flow = this.state.visual.trafficFlowFactor ?? 0.9;
    const clean = this.state.visual.cleanPowerRatio ?? 0.6;
    const motionScale = active ? 1.0 : 0.28;

    // Wind turbines spin faster as renewable share increases
    for (let i = 0; i < this.windRotors.length; i++) {
      this.windRotors[i].rotation.z -= dt * (1.2 + clean * 2.8) * motionScale;
    }

    // Autonomous EV vehicles smoothly cruise the circular ring road
    for (const car of this.evCars) {
      car.offset += dt * car.speed * flow * motionScale;
      const x = Math.cos(car.offset) * car.lane;
      const z = Math.sin(car.offset) * car.lane;
      car.mesh.position.set(x, 0.088, z);
      car.mesh.rotation.y = -car.offset + (car.dir > 0 ? 0 : Math.PI);
    }

    // Subtle energy rings hover & rotate
    for (let i = 0; i < this.cityEnergyRings.length; i++) {
      const r = this.cityEnergyRings[i];
      r.rotation.z += dt * (i === 0 ? 0.6 : -0.45) * motionScale;
      r.position.y = 2.6 + i * 0.16 + Math.sin(this.elapsed * 2 + i) * 0.06;
    }

    // Window emissive shifts toward crisp emerald-cyan with higher renewable grid
    this.cityWindowMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 1.05, clean);
    const arcMat = this.cityCleanArc.material as THREE.MeshBasicMaterial;
    _color.setHex(clean > 0.55 ? 0x34d399 : clean > 0.35 ? 0x38bdf8 : 0xf59e0b);
    arcMat.color.lerp(_color, 1 - Math.exp(-4 * dt));
  }

  private updateRobotBuilding(dt: number, active: boolean): void {
    const phase = this.state.visual.buildPhase ?? 0;
    const armSpeed = (this.state.visual.armCycleSpeed ?? 1) * (active ? 1.0 : 0.18);
    const welding = active && Boolean(this.state.visual.activeWeld);

    // Turntable slowly turns so every angle of the build is visible
    this.buildTurntable.rotation.y += dt * (active ? 0.55 : 0.14);

    // Show progressive robot assembly phases cleanly
    for (let i = 0; i < this.miniRobotParts.length; i++) {
      const visible = i <= phase || (this.state.status === 'ready' && i <= 2);
      const targetScale = visible ? 1 : 0.001;
      const part = this.miniRobotParts[i];
      const next = THREE.MathUtils.damp(part.scale.x, targetScale, 8, dt);
      part.scale.setScalar(next);
      part.visible = next > 0.02;
    }

    // Articulated welding arms dance toward the active build height
    const aimY = 0.25 + phase * 0.12;
    this.arm1Base.rotation.y = Math.sin(this.elapsed * 1.15 * armSpeed) * 0.28 + 0.2;
    this.arm1Upper.rotation.z = -0.52 + Math.sin(this.elapsed * 2.2 * armSpeed) * 0.18 - aimY * 0.22;
    this.arm1Fore.rotation.z = -0.82 + Math.cos(this.elapsed * 2.6 * armSpeed) * 0.22;

    this.arm2Base.rotation.y = -Math.sin(this.elapsed * 1.05 * armSpeed) * 0.28 - 0.2;
    this.arm2Upper.rotation.z = 0.52 + Math.cos(this.elapsed * 2.0 * armSpeed) * 0.18 + aimY * 0.22;
    this.arm2Fore.rotation.z = 0.82 + Math.sin(this.elapsed * 2.4 * armSpeed) * 0.22;

    // QA halo spins bright green when done
    this.qaHaloRing.rotation.z += dt * 1.1;
    const pScale = 0.92 + (this.state.progress / 100) * 0.12;
    this.buildProgressRing.scale.set(pScale, pScale, 1);

    // Welding flash & sparks
    this.weldTipLight.intensity = welding ? 2.5 + Math.sin(this.elapsed * 28) * 1.8 : 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        if (welding && Math.random() < 0.45) {
          const side = Math.random() > 0.5 ? 0.55 : -0.55;
          sp.pos.set(side, 0.9 + phase * 0.22, (Math.random() - 0.5) * 0.45);
          sp.vel.set(
            (Math.random() - 0.5) * 2.8,
            1.2 + Math.random() * 2.2,
            (Math.random() - 0.5) * 2.4,
          );
          sp.life = sp.maxLife;
        } else {
          sp.pos.set(0, -10, 0);
        }
      } else {
        sp.vel.y -= 7.8 * dt;
        sp.pos.addScaledVector(sp.vel, dt);
      }
      _quat.identity();
      _vec3b.setScalar(sp.life > 0 ? (sp.life / sp.maxLife) * 1.1 : 0.001);
      _mat4.compose(sp.pos, _quat, _vec3b);
      this.weldSparkMesh.setMatrixAt(i, _mat4);
    }
    this.weldSparkMesh.instanceMatrix.needsUpdate = true;
  }

  private updateSpaceLaunch(dt: number, active: boolean): void {
    const v = this.state.visual;
    const launched = Boolean(v.launched);
    const altitudeKm = v.altitudeKm ?? 0;
    const thrust = v.thrustLevel ?? 0;
    const stageSep = Boolean(v.stageSeparated);

    // Visual ascent clamped smoothly inside the lab hologram frame (0 -> 4.2m)
    const targetY = launched ? Math.min(altitudeKm / 62, 4.1) : 0;
    this.currentRocketY = THREE.MathUtils.damp(this.currentRocketY, targetY, 4.2, dt);
    this.currentRocketPitch = THREE.MathUtils.damp(
      this.currentRocketPitch,
      launched ? (v.pitchRad ?? 0) : 0,
      3.8,
      dt,
    );
    this.currentBoosterSep = THREE.MathUtils.damp(
      this.currentBoosterSep,
      stageSep ? 1.0 : 0.0,
      2.6,
      dt,
    );

    const shake = thrust > 0 && active && !stageSep ? (Math.sin(this.elapsed * 55) * 0.015) : 0;
    this.rocketRoot.position.set(0.15 + shake, 0.2 + this.currentRocketY, shake * 0.6);
    this.rocketRoot.rotation.z = -this.currentRocketPitch;

    // Gantry umbilical arm swings clear during ignition/launch
    const armTargetRot = this.state.progress > 3 ? 1.15 : 0;
    this.gantryArmGroup.rotation.y = THREE.MathUtils.damp(
      this.gantryArmGroup.rotation.y,
      armTargetRot,
      4.5,
      dt,
    );

    // Booster separation visual
    this.boosterGroup.position.y = -this.currentBoosterSep * 1.15;
    this.boosterGroup.position.x = -this.currentBoosterSep * 0.42;
    this.boosterGroup.rotation.z = this.currentBoosterSep * 0.28;

    // Engine flame flicker
    const showFlame = thrust > 0 && this.state.status !== 'ready' && this.state.status !== 'completed';
    this.flameCone.visible = showFlame;
    this.flameInner.visible = showFlame;
    if (showFlame) {
      const flicker = 0.88 + Math.sin(this.elapsed * 42) * 0.16;
      const thrustScale = Math.max(0.55, thrust) * flicker;
      this.flameCone.scale.set(1, thrustScale, 1);
      this.flameInner.scale.set(1, thrustScale * 0.92, 1);
      this.exhaustLight.intensity = 6 * thrustScale;
    } else {
      this.exhaustLight.intensity = 0;
    }

    // Pooled exhaust smoke plume
    for (let i = 0; i < this.exhaustParticles.length; i++) {
      const p = this.exhaustParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (showFlame && Math.random() < 0.65) {
          p.pos.set(
            this.rocketRoot.position.x + (Math.random() - 0.5) * 0.36,
            Math.max(0.18, this.rocketRoot.position.y - 0.12),
            this.rocketRoot.position.z + (Math.random() - 0.5) * 0.36,
          );
          p.vel.set(
            (Math.random() - 0.5) * 1.4,
            -0.6 - Math.random() * 1.2,
            (Math.random() - 0.5) * 1.4,
          );
          p.life = p.maxLife;
        } else {
          p.pos.set(0, -10, 0);
        }
      } else {
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.16) {
          p.pos.y = 0.16;
          p.vel.x *= 1.04;
          p.vel.z *= 1.04;
          p.vel.y = 0.25;
        }
      }
      const lifeRatio = p.life > 0 ? p.life / p.maxLife : 0;
      const s = lifeRatio > 0 ? p.scale * (1.2 - lifeRatio * 0.55) : 0.001;
      _euler.set(this.elapsed * 0.5 + i, i * 0.4, 0);
      _quat.setFromEuler(_euler);
      _vec3b.setScalar(s);
      _mat4.compose(p.pos, _quat, _vec3b);
      this.exhaustMesh.setMatrixAt(i, _mat4);
    }
    this.exhaustMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    this.resizeObserver?.disconnect();
    this.controls.dispose();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else {
          mat?.dispose();
        }
      }
    });

    for (const tex of this.texturesToDispose) {
      tex.dispose();
    }
    this.texturesToDispose = [];

    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
