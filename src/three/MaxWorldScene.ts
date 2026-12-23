import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { RobotEmotion } from '../types/robot';
import type {
  AiSimParams,
  MaxWorldLandmarkId,
  MaxWorldSettings,
  PhysicsSimParams,
  PlacedWorldObject,
  RoboticsSimParams,
  ScienceSimMode,
  WorldMiniGameStatus,
  WorldMoveInput,
} from '../types/maxWorld';
import {
  MAX_WORLD_ARENA_RADIUS,
  WORLD_LANDMARKS,
  computePhysicsTrajectory,
  getBiomePreset,
  getTimeThemePreset,
  groundHeightAt,
  solveTwoLinkArmIk,
} from '../services/maxWorldData';
import { buildMaxAvatarRig, type MaxWorldAvatarController } from './maxAvatarRig';

export type MaxWorldCameraPreset =
  | 'overview'
  | 'max_close'
  | 'science'
  | 'game'
  | 'builder'
  | 'landmark';

export interface OrbRunnerSnapshot {
  status: WorldMiniGameStatus;
  score: number;
  combo: number;
  orbsCollected: number;
  timeLeft: number;
  hitsTaken: number;
}

export interface MaxWorldSceneCallbacks {
  onSelectLandmark?: (id: MaxWorldLandmarkId) => void;
  onGameSnapshot?: (snapshot: OrbRunnerSnapshot) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface MaxWorldSceneState {
  settings: MaxWorldSettings;
  emotion: RobotEmotion;
  isSpeaking: boolean;
  speechLevel: number;
  speechRoundness: number;
  hologramMode: boolean;
  scienceMode: ScienceSimMode;
  physicsParams: PhysicsSimParams;
  roboticsParams: RoboticsSimParams;
  aiParams: AiSimParams;
}

interface OrbEntity {
  mesh: THREE.Group;
  active: boolean;
  phase: number;
  baseY: number;
}

interface DroneEntity {
  mesh: THREE.Group;
  cx: number;
  cz: number;
  radius: number;
  speed: number;
  phase: number;
}

const ORB_COUNT = 10;
const ORB_GAME_DURATION = 45;
const MAX_ROBOT_HITS = 3;
const SCI_RIG_POS = new THREE.Vector3(-6.4, 0, -1.5);
const SCI_RIG_ROT_Y = 0.62;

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

function createPlazaTexture(maxAnisotropy: number, baseHex: string, accentHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle radial tone shift
    const grad = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.08)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.02)');
    grad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle tile grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.2;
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

    // Concentric circuit rings
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    for (const r of [56, 118, 184, 240]) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cardinal lines
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makeTerrainGeometry(terrainTopHex: string, terrainLowHex: string): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(110, 110, 72, 72);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(terrainLowHex);
  const top = new THREE.Color(terrainTopHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = groundHeightAt(x, z);
    pos.setY(i, h);
    const t = Math.min(1, h / 6.5);
    tmp.copy(low).lerp(top, t);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function recolorTerrainGeometry(geo: THREE.BufferGeometry, terrainTopHex: string, terrainLowHex: string): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colorAttr = geo.attributes.color as THREE.BufferAttribute;
  const low = new THREE.Color(terrainLowHex);
  const top = new THREE.Color(terrainTopHex);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i);
    tmp.copy(low).lerp(top, Math.min(1, h / 6.5));
    colorAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  colorAttr.needsUpdate = true;
}

function disposeGroupResources(group: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geos.add(mesh.geometry);
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => mats.add(m));
      } else {
        mats.add(mesh.material);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

export class MaxWorldSceneController {
  private container: HTMLElement;
  private callbacks: MaxWorldSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private avatar: MaxWorldAvatarController;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private disposed = false;
  private rafId: number | null = null;
  private softTimerId: number | null = null;
  private resizeObserver: ResizeObserver;
  private clock = new THREE.Clock();
  private elapsed = 0;

  // Lighting & Atmosphere
  private skyMat: THREE.ShaderMaterial;
  private fog: THREE.FogExp2;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  // Terrain & Plaza
  private terrainGeo: THREE.BufferGeometry;
  private terrainMesh: THREE.Mesh;
  private plazaMesh: THREE.Mesh;
  private plazaMat: THREE.MeshStandardMaterial;
  private plazaTex: THREE.CanvasTexture;
  private plazaRingMat: THREE.MeshStandardMaterial;
  private rocksMesh: THREE.InstancedMesh;
  private rocksMat: THREE.MeshStandardMaterial;

  // Particles
  private dustMesh: THREE.InstancedMesh;
  private dustMat: THREE.MeshBasicMaterial;
  private dustData: Array<{ x: number; y: number; z: number; s: number; phase: number }> = [];
  private dustCountActive = 120;

  // Landmarks
  private landmarkPickables: THREE.Object3D[] = [];
  private landmarkGroups = new Map<MaxWorldLandmarkId, THREE.Group>();
  private landmarkAccents: THREE.MeshStandardMaterial[] = [];
  private landmarkRingRefs: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  // World Builder custom objects
  private customObjectsGroup = new THREE.Group();
  private placedObjectsSignature = '';

  // Orb Runner mini-game
  private orbGameGroup = new THREE.Group();
  private orbs: OrbEntity[] = [];
  private drones: DroneEntity[] = [];
  private gameStatus: WorldMiniGameStatus = 'idle';
  private gameScore = 0;
  private gameCombo = 0;
  private gameComboTimer = 0;
  private gameOrbsCollected = 0;
  private gameTimeLeft = ORB_GAME_DURATION;
  private gameHitsTaken = 0;
  private gameHitCooldown = 0;
  private lastGameNotifyTime = 0;

  // Science Simulator 3D Rigs
  private sciRoot = new THREE.Group();
  private physicsRig = new THREE.Group();
  private physicsLine: THREE.Line;
  private physicsLineGeo: THREE.BufferGeometry;
  private physicsProbe: THREE.Mesh;
  private physicsMetricsCache = computePhysicsTrajectory({ gravity: 9.8, launchSpeed: 12, launchAngleDeg: 52 });
  private physicsPhase = 0;

  private roboticsRig = new THREE.Group();
  private armShoulderPivot = new THREE.Group();
  private armElbowPivot = new THREE.Group();
  private armTargetMarker: THREE.Mesh;
  private armTargetColorMat: THREE.MeshStandardMaterial;

  private aiRig = new THREE.Group();
  private aiGraphGroup = new THREE.Group();
  private aiPulseMeshes: Array<{ mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; phase: number; layer: number }> = [];
  private aiHiddenCountCache = -1;

  // Shared materials tracked for disposal
  private trackedGeos: THREE.BufferGeometry[] = [];
  private trackedMats: THREE.Material[] = [];

  // Runtime Avatar Navigation
  private avatarPos = new THREE.Vector3(0, 0, 2.2);
  private avatarVel = new THREE.Vector3();
  private avatarY = 0;
  private avatarVy = 0;
  private avatarYaw = 0;
  private moveTarget: THREE.Vector3 | null = null;
  private moveInput: WorldMoveInput = { x: 0, z: 0, jump: false, boost: false };
  private wavePulse = 0;

  // Camera transitions
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;

  // Current synced app state
  private state: MaxWorldSceneState;
  private lastBiomeId = '';
  private lastTimeThemeId = '';
  private lastAccentHex = '';
  private lastParticleDensity = '';

  // Scratch vectors (zero GC in loop)
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _moveDir = new THREE.Vector3();
  private _tmpObj = new THREE.Object3D();
  private _tmpVec = new THREE.Vector3();
  private _tmpVec2 = new THREE.Vector3();
  private _tmpColor = new THREE.Color();

  constructor(
    container: HTMLElement,
    initialState: MaxWorldSceneState,
    callbacks: MaxWorldSceneCallbacks = {},
  ) {
    this.container = container;
    this.state = initialState;
    this.callbacks = callbacks;

    // 1. Renderer setup with software WebGL awareness
    const tempCanvas = document.createElement('canvas');
    const tempGl = tempCanvas.getContext('webgl2') || tempCanvas.getContext('webgl');
    this.isSoftwareGl = tempGl ? detectSoftwareGl(tempGl) : false;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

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

    // 2. Scene, Fog & Sky Dome
    this.scene = new THREE.Scene();
    const biome = getBiomePreset(initialState.settings.biome);
    const timeTheme = getTimeThemePreset(initialState.settings.timeTheme);
    this.fog = new THREE.FogExp2(timeTheme.fogHex, biome.fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(timeTheme.fogHex);

    // IBL Environment (guarded)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRT = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRT.texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Safe fallback if PMREM isn't supported
    }

    const skyGeo = this.trackGeo(new THREE.SphereGeometry(95, 28, 18));
    this.skyMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTop: { value: new THREE.Color(timeTheme.skyTopHex) },
          uMid: { value: new THREE.Color(timeTheme.skyMidHex) },
          uBottom: { value: new THREE.Color(timeTheme.skyBottomHex) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop;
          uniform vec3 uMid;
          uniform vec3 uBottom;
          varying vec3 vLocalPos;
          void main() {
            float y = clamp(vLocalPos.y, -0.2, 1.0);
            vec3 col = mix(uBottom, uMid, smoothstep(-0.05, 0.25, y));
            col = mix(col, uTop, smoothstep(0.22, 0.92, y));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    skyMesh.name = 'SkyDome';
    this.scene.add(skyMesh);

    // 3. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.25, 160);
    this.camera.position.set(0, 7.6, 17.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 36;
    this.controls.target.set(0, 1.8, -0.5);
    this.controls.addEventListener('start', () => {
      // Never fight user dragging
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    // 4. Three-point atmospheric light rig (warm key + cool hemi + cool rim)
    this.hemiLight = new THREE.HemisphereLight(timeTheme.hemiSkyHex, timeTheme.hemiGroundHex, timeTheme.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(timeTheme.keyLightHex, timeTheme.keyIntensity);
    this.keyLight.position.set(14, 24, 16);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 2;
      this.keyLight.shadow.camera.far = 68;
      const d = 22;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x818cf8, 0.95);
    this.rimLight.position.set(-16, 12, -14);
    this.scene.add(this.rimLight);

    // 5. Rolling Terrain + Textured Central Plaza
    this.terrainGeo = this.trackGeo(makeTerrainGeometry(biome.terrainTopHex, biome.terrainLowHex));
    const terrainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.08,
      }),
    );
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, terrainMat);
    this.terrainMesh.receiveShadow = !this.isSoftwareGl;
    this.terrainMesh.name = 'Terrain';
    this.scene.add(this.terrainMesh);

    this.plazaTex = createPlazaTexture(this.maxAnisotropy, biome.plazaHex, initialState.settings.accentColor);
    const plazaGeo = this.trackGeo(new THREE.CylinderGeometry(11.4, 11.9, 0.14, 48));
    this.plazaMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.plazaTex,
        roughness: 0.56,
        metalness: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.plazaMesh = new THREE.Mesh(plazaGeo, this.plazaMat);
    this.plazaMesh.position.y = -0.05;
    this.plazaMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.plazaMesh);

    this.plazaRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: initialState.settings.accentColor,
        emissive: initialState.settings.accentColor,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.4,
      }),
    );
    const outerRim = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(11.45, 0.09, 10, 64)),
      this.plazaRingMat,
    );
    outerRim.rotation.x = Math.PI / 2;
    outerRim.position.y = 0.04;
    this.scene.add(outerRim);

    const innerRim = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(2.6, 0.06, 10, 48)),
      this.plazaRingMat,
    );
    innerRim.rotation.x = Math.PI / 2;
    innerRim.position.y = 0.03;
    this.scene.add(innerRim);

    // 6. Perimeter Rocks InstancedMesh
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.1, 0));
    this.rocksMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: biome.rockHex,
        roughness: 0.86,
        metalness: 0.14,
      }),
    );
    const rockCount = 46;
    this.rocksMesh = new THREE.InstancedMesh(rockGeo, this.rocksMat, rockCount);
    this.rocksMesh.receiveShadow = !this.isSoftwareGl;
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.08;
      const dist = 20 + ((i * 3.7) % 22);
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const sy = 0.7 + ((i * 19) % 20) / 10;
      const sx = 0.9 + ((i * 13) % 18) / 10;
      const h = groundHeightAt(x, z);
      this._tmpObj.position.set(x, h + sy * 0.4, z);
      this._tmpObj.rotation.set((i % 5) * 0.18, angle, (i % 3) * 0.12);
      this._tmpObj.scale.set(sx, sy, sx * 0.85);
      this._tmpObj.updateMatrix();
      this.rocksMesh.setMatrixAt(i, this._tmpObj.matrix);
    }
    this.rocksMesh.instanceMatrix.needsUpdate = true;
    this.rocksMesh.computeBoundingSphere();
    this.scene.add(this.rocksMesh);

    // 7. Ambient Dust / Starfield InstancedMesh
    const dustGeo = this.trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    this.dustMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: initialState.settings.accentColor,
        transparent: true,
        opacity: 0.78,
      }),
    );
    const maxDust = 220;
    this.dustMesh = new THREE.InstancedMesh(dustGeo, this.dustMat, maxDust);
    for (let i = 0; i < maxDust; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 28;
      this.dustData.push({
        x: Math.cos(a) * r,
        y: 1.5 + Math.random() * 14,
        z: Math.sin(a) * r,
        s: 0.45 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.scene.add(this.dustMesh);

    // 8. Build the 6 Interactive Landmarks
    this.buildLandmarks();

    // 9. Build Embedded Existing MAX Avatar
    this.avatar = buildMaxAvatarRig({
      maxAnisotropy: this.maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.avatar.root.position.copy(this.avatarPos);
    this.scene.add(this.avatar.root);

    // 10. Custom World Builder Objects Group
    this.scene.add(this.customObjectsGroup);

    // 11. Orb Runner Entities (initially hidden)
    this.orbGameGroup.visible = false;
    this.scene.add(this.orbGameGroup);
    this.buildOrbGameEntities();

    // 12. Science Simulator 3D Rigs beside the Science Dome
    this.sciRoot.position.copy(SCI_RIG_POS);
    this.sciRoot.rotation.y = SCI_RIG_ROT_Y;
    this.scene.add(this.sciRoot);

    const sciDeck = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(3.2, 3.4, 0.16, 32)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x151d38, roughness: 0.48, metalness: 0.55 })),
    );
    sciDeck.position.y = 0.08;
    sciDeck.receiveShadow = !this.isSoftwareGl;
    this.sciRoot.add(sciDeck);
    const sciDeckRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(3.22, 0.045, 8, 48)),
      this.plazaRingMat,
    );
    sciDeckRing.rotation.x = Math.PI / 2;
    sciDeckRing.position.y = 0.16;
    this.sciRoot.add(sciDeckRing);

    // Physics rig
    this.physicsLineGeo = this.trackGeo(new THREE.BufferGeometry());
    this.physicsLine = new THREE.Line(
      this.physicsLineGeo,
      this.trackMat(new THREE.LineBasicMaterial({ color: 0x2dd4bf, linewidth: 2 })),
    );
    this.physicsRig.add(this.physicsLine);
    this.physicsProbe = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.18, 16, 16)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x2dd4bf,
          emissiveIntensity: 1.0,
          roughness: 0.18,
          metalness: 0.2,
        }),
      ),
    );
    this.physicsRig.add(this.physicsProbe);
    const launcher = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.45, 0.24, 0.45)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 })),
    );
    launcher.position.set(-2.1, 0.22, 0);
    this.physicsRig.add(launcher);
    this.sciRoot.add(this.physicsRig);

    // Robotics IK rig
    const armMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.65 }));
    const jointMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.3, metalness: 0.7 }));
    const armBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.42, 0.56, 0.36, 20)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 })),
    );
    armBase.position.y = 0.34;
    this.roboticsRig.add(armBase);
    this.armShoulderPivot.position.set(0, 0.52, 0);
    this.roboticsRig.add(this.armShoulderPivot);
    const shoulderJoint = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.22, 16, 14)), jointMat);
    this.armShoulderPivot.add(shoulderJoint);
    const link1Mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.65, 0.18, 0.18)), armMat);
    link1Mesh.position.set(0.825, 0, 0);
    this.armShoulderPivot.add(link1Mesh);
    this.armElbowPivot.position.set(1.65, 0, 0);
    this.armShoulderPivot.add(this.armElbowPivot);
    const elbowJoint = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.18, 16, 14)), jointMat);
    this.armElbowPivot.add(elbowJoint);
    const link2Mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.35, 0.14, 0.14)), armMat);
    link2Mesh.position.set(0.675, 0, 0);
    this.armElbowPivot.add(link2Mesh);
    const effector = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.18, 0)),
      this.plazaRingMat,
    );
    effector.position.set(1.35, 0, 0);
    this.armElbowPivot.add(effector);
    this.armTargetColorMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x2dd4bf, emissiveIntensity: 0.9, roughness: 0.25 }),
    );
    this.armTargetMarker = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.22, 0.035, 10, 24)), this.armTargetColorMat);
    this.roboticsRig.add(this.armTargetMarker);
    this.sciRoot.add(this.roboticsRig);

    // AI Neural Network rig
    this.aiRig.add(this.aiGraphGroup);
    this.sciRoot.add(this.aiRig);

    // Sync initial visual state
    this.updateState(initialState);

    // Input & Resize listeners
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);

    // Skip expensive shader pre-compile on software WebGL
    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Non-fatal
      }
    }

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

  private buildLandmarks(): void {
    const darkMetal = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1f2747, roughness: 0.42, metalness: 0.72 }),
    );
    const pearl = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.22 }),
    );

    for (const info of WORLD_LANDMARKS) {
      const group = new THREE.Group();
      group.name = `Landmark_${info.id}`;
      const gy = groundHeightAt(info.x, info.z);
      group.position.set(info.x, gy, info.z);
      group.userData.landmarkId = info.id;

      const accent = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: info.color,
          emissive: info.color,
          emissiveIntensity: 0.75,
          roughness: 0.22,
          metalness: 0.35,
        }),
      );
      this.landmarkAccents.push(accent);

      if (info.id === 'max_hub') {
        const ringA = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(2.05, 0.045, 10, 48)), accent);
        ringA.rotation.x = Math.PI / 2;
        ringA.position.y = 0.06;
        group.add(ringA);
        const pad = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.5, 1.85, 0.09, 32)), darkMetal);
        pad.position.y = 0.04;
        group.add(pad);
      } else if (info.id === 'science_dome') {
        const base = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(2.2, 2.6, 0.45, 24)), darkMetal);
        base.position.y = 0.22;
        base.castShadow = !this.isSoftwareGl;
        group.add(base);
        const dome = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(2.0, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55)),
          this.trackMat(
            new THREE.MeshPhysicalMaterial({
              color: 0x164e63,
              emissive: 0x0f766e,
              emissiveIntensity: 0.25,
              roughness: 0.16,
              metalness: 0.12,
              transparent: true,
              opacity: 0.72,
              clearcoat: 0.8,
            }),
          ),
        );
        dome.position.y = 0.35;
        group.add(dome);
        for (let i = 0; i < 4; i++) {
          const rib = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(2.04, 0.06, 8, 28, Math.PI)), pearl);
          rib.position.y = 0.35;
          rib.rotation.y = (i * Math.PI) / 4;
          group.add(rib);
        }
        const halo = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(1.4, 0.055, 8, 36)), accent);
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 2.75;
        group.add(halo);
        this.landmarkRingRefs.push(halo);
      } else if (info.id === 'game_gate') {
        const base = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 0.26, 1.5)), darkMetal);
        base.position.y = 0.13;
        group.add(base);
        for (const s of [-1, 1]) {
          const pillar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 3.3, 0.65)), pearl);
          pillar.position.set(s * 1.45, 1.75, 0);
          pillar.castShadow = !this.isSoftwareGl;
          group.add(pillar);
        }
        const arch = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(1.45, 0.18, 12, 32, Math.PI)), accent);
        arch.position.set(0, 3.3, 0);
        group.add(arch);
        const portal = new THREE.Mesh(
          this.trackGeo(new THREE.CircleGeometry(1.22, 24)),
          this.trackMat(
            new THREE.MeshBasicMaterial({ color: info.color, transparent: true, opacity: 0.2, side: THREE.DoubleSide }),
          ),
        );
        portal.position.set(0, 1.85, 0);
        group.add(portal);
      } else if (info.id === 'crystal_relay') {
        const base = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.25, 1.65, 0.5, 6)), darkMetal);
        base.position.y = 0.25;
        group.add(base);
        const spire = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.95, 0)), accent);
        spire.scale.set(0.75, 2.35, 0.75);
        spire.position.y = 2.45;
        spire.castShadow = !this.isSoftwareGl;
        group.add(spire);
        const orbit = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(1.45, 0.055, 10, 36)), pearl);
        orbit.position.y = 2.5;
        orbit.rotation.x = 1.1;
        group.add(orbit);
        this.landmarkRingRefs.push(orbit);
      } else if (info.id === 'solar_observatory') {
        const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.5, 1.9, 1.2, 8)), darkMetal);
        plinth.position.y = 0.6;
        group.add(plinth);
        const tower = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.95, 1.2, 2.1, 8)), pearl);
        tower.position.y = 2.2;
        tower.castShadow = !this.isSoftwareGl;
        group.add(tower);
        const dish = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.15, 0.9, 16, 1, true)), accent);
        dish.position.set(0.25, 3.65, 0);
        dish.rotation.z = -0.65;
        group.add(dish);
        const beacon = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.22, 16, 16)), accent);
        beacon.position.y = 4.4;
        group.add(beacon);
        this.landmarkRingRefs.push(dish);
      } else if (info.id === 'builder_pad') {
        const pad = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(2.1, 2.45, 0.34, 8)), darkMetal);
        pad.position.y = 0.17;
        group.add(pad);
        const frame = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(2.05, 0.07, 8, 8)), accent);
        frame.rotation.x = Math.PI / 2;
        frame.position.y = 0.36;
        group.add(frame);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 1.35, 10)), pearl);
          post.position.set(Math.cos(a) * 1.65, 0.95, Math.sin(a) * 1.65);
          group.add(post);
          const cap = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.14, 12, 12)), accent);
          cap.position.set(Math.cos(a) * 1.65, 1.72, Math.sin(a) * 1.65);
          group.add(cap);
        }
      }

      // Click proxy mesh for smooth raycasting
      const proxy = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(2.2, 2.2, 4.4, 12)),
        this.trackMat(new THREE.MeshBasicMaterial({ visible: false })),
      );
      proxy.position.y = 2.0;
      proxy.userData.landmarkId = info.id;
      group.add(proxy);
      this.landmarkPickables.push(proxy);
      this.landmarkGroups.set(info.id, group);
      this.scene.add(group);
    }
  }

  private buildCustomObjectMesh(obj: PlacedWorldObject): THREE.Group {
    const g = new THREE.Group();
    const gy = groundHeightAt(obj.x, obj.z);
    g.position.set(obj.x, gy, obj.z);
    g.rotation.y = obj.rotationY;
    g.scale.setScalar(obj.scale);

    const accentMat = new THREE.MeshStandardMaterial({
      color: obj.color,
      emissive: obj.color,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      metalness: 0.35,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2545, roughness: 0.45, metalness: 0.7 });
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.3, metalness: 0.28 });

    if (obj.type === 'energy_spire') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.78, 0.35, 8), darkMat);
      base.position.y = 0.175;
      g.add(base);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, 2.4, 8), lightMat);
      shaft.position.y = 1.45;
      g.add(shaft);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 24), accentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.0;
      g.add(ring);
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), accentMat);
      tip.position.y = 2.95;
      g.add(tip);
    } else if (obj.type === 'holo_tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 1.55, 10), darkMat);
      trunk.position.y = 0.775;
      g.add(trunk);
      const crownA = new THREE.Mesh(new THREE.IcosahedronGeometry(0.76, 0), accentMat);
      crownA.position.y = 1.95;
      g.add(crownA);
      const crownB = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), lightMat);
      crownB.position.set(0.46, 1.65, 0.2);
      g.add(crownB);
    } else if (obj.type === 'solar_arch') {
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.7, 0.3), darkMat);
        leg.position.set(s * 0.85, 0.85, 0);
        g.add(leg);
      }
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.14, 10, 24, Math.PI), accentMat);
      arc.position.y = 1.7;
      g.add(arc);
      const crest = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), lightMat);
      crest.position.y = 2.75;
      g.add(crest);
    } else if (obj.type === 'hover_beacon') {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 0.18, 12), darkMat);
      pad.position.y = 0.09;
      g.add(pad);
      const floatCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), accentMat);
      floatCore.position.y = 1.35;
      g.add(floatCore);
      const finRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 8, 24), lightMat);
      finRing.rotation.x = Math.PI / 2;
      finRing.position.y = 1.35;
      g.add(finRing);
    } else {
      // crystal_cluster
      const offsets: Array<[number, number, number, number]> = [
        [0, 0, 1.65, 0.36],
        [-0.38, 0.15, 1.05, 0.26],
        [0.42, -0.1, 1.25, 0.28],
        [0.12, 0.38, 0.82, 0.22],
      ];
      offsets.forEach(([ox, oz, h, r], idx) => {
        const shard = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), idx === 0 ? accentMat : lightMat);
        shard.position.set(ox, h * 0.45, oz);
        shard.rotation.set((idx - 1.5) * 0.14, idx * 0.9, (idx % 2 === 0 ? 1 : -1) * 0.12);
        g.add(shard);
      });
    }
    return g;
  }

  private buildOrbGameEntities(): void {
    const orbCoreGeo = this.trackGeo(new THREE.OctahedronGeometry(0.42, 0));
    const orbRingGeo = this.trackGeo(new THREE.TorusGeometry(0.62, 0.045, 8, 24));
    const orbCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.15, roughness: 0.15 }),
    );
    const orbRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.95, roughness: 0.2 }),
    );

    for (let i = 0; i < ORB_COUNT; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(orbCoreGeo, orbCoreMat));
      const r = new THREE.Mesh(orbRingGeo, orbRingMat);
      g.add(r);
      this.orbGameGroup.add(g);
      this.orbs.push({ mesh: g, active: true, phase: i * 0.7, baseY: 1.25 });
    }

    const droneBodyGeo = this.trackGeo(new THREE.SphereGeometry(0.44, 14, 12));
    const droneRingGeo = this.trackGeo(new THREE.TorusGeometry(0.62, 0.06, 8, 20));
    const droneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.95, roughness: 0.25, metalness: 0.4 }),
    );
    const droneConfigs: Array<[number, number, number, number, number]> = [
      [0, 0, 5.8, 0.85, 0],
      [-2.5, 2.0, 4.4, -1.05, 2.2],
      [2.5, -1.5, 4.6, 0.95, 4.1],
    ];
    for (const [cx, cz, radius, speed, phase] of droneConfigs) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(droneBodyGeo, droneMat));
      const ring = new THREE.Mesh(droneRingGeo, droneMat);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      this.orbGameGroup.add(g);
      this.drones.push({ mesh: g, cx, cz, radius, speed, phase });
    }
  }

  private respawnOrb(orb: OrbEntity): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.2 + Math.random() * 8.2;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const gy = groundHeightAt(x, z);
    orb.baseY = gy + 1.2 + Math.random() * 0.45;
    orb.mesh.position.set(x, orb.baseY, z);
    orb.active = true;
    orb.mesh.visible = true;
  }

  public startOrbRunner(): void {
    this.gameStatus = 'playing';
    this.gameScore = 0;
    this.gameCombo = 0;
    this.gameComboTimer = 0;
    this.gameOrbsCollected = 0;
    this.gameTimeLeft = ORB_GAME_DURATION;
    this.gameHitsTaken = 0;
    this.gameHitCooldown = 0;
    this.avatarPos.set(0, 0, 0);
    this.avatarY = 0;
    this.avatarVy = 0;
    this.moveTarget = null;
    this.orbGameGroup.visible = true;
    for (const orb of this.orbs) {
      this.respawnOrb(orb);
    }
    this.setCameraPreset('game');
    this.emitGameSnapshot(true);
  }

  public stopOrbRunner(): void {
    this.gameStatus = 'idle';
    this.orbGameGroup.visible = false;
    this.emitGameSnapshot(true);
  }

  private emitGameSnapshot(force = false): void {
    if (!this.callbacks.onGameSnapshot) return;
    if (!force && this.elapsed - this.lastGameNotifyTime < 0.14) return;
    this.lastGameNotifyTime = this.elapsed;
    this.callbacks.onGameSnapshot({
      status: this.gameStatus,
      score: this.gameScore,
      combo: this.gameCombo,
      orbsCollected: this.gameOrbsCollected,
      timeLeft: Math.max(0, Math.ceil(this.gameTimeLeft)),
      hitsTaken: this.gameHitsTaken,
    });
  }

  public setMoveInput(input: WorldMoveInput): void {
    this.moveInput = input;
    if (Math.abs(input.x) > 0.05 || Math.abs(input.z) > 0.05) {
      this.moveTarget = null;
    }
  }

  public triggerWave(): void {
    this.wavePulse = 1.0;
    this.avatar.triggerBlink();
  }

  public setCameraPreset(preset: MaxWorldCameraPreset, landmarkId?: MaxWorldLandmarkId): void {
    if (preset === 'overview') {
      this.camGoalPos = new THREE.Vector3(0, 7.6, 17.5);
      this.camGoalTarget = new THREE.Vector3(0, 1.8, -0.5);
    } else if (preset === 'max_close') {
      this.camGoalPos = new THREE.Vector3(this.avatarPos.x, this.avatarY + 2.55, this.avatarPos.z + 5.2);
      this.camGoalTarget = new THREE.Vector3(this.avatarPos.x, this.avatarY + 1.55, this.avatarPos.z);
    } else if (preset === 'science') {
      this.camGoalPos = new THREE.Vector3(-1.8, 4.4, 4.2);
      this.camGoalTarget = new THREE.Vector3(SCI_RIG_POS.x, 1.55, SCI_RIG_POS.z);
    } else if (preset === 'game') {
      this.camGoalPos = new THREE.Vector3(0, 13.5, 16.2);
      this.camGoalTarget = new THREE.Vector3(0, 0.8, 0);
    } else if (preset === 'builder') {
      this.camGoalPos = new THREE.Vector3(10.5, 11.2, 13.5);
      this.camGoalTarget = new THREE.Vector3(0, 1.2, -1.5);
    } else if (preset === 'landmark' && landmarkId) {
      const info = WORLD_LANDMARKS.find((l) => l.id === landmarkId);
      if (info) {
        const gy = groundHeightAt(info.x, info.z);
        const dir = new THREE.Vector3(info.x, 0, info.z);
        if (dir.lengthSq() < 0.1) dir.set(0, 0, 1);
        dir.normalize();
        this.camGoalTarget = new THREE.Vector3(info.x, gy + 1.8, info.z);
        this.camGoalPos = new THREE.Vector3(info.x + dir.x * 6.8 + 2.4, gy + 4.4, info.z + dir.z * 6.8 + 2.4);
        // Glide MAX over next to the landmark (without overlapping)
        if (info.id !== 'max_hub') {
          this.moveTarget = new THREE.Vector3(info.x - dir.x * 2.8, 0, info.z - dir.z * 2.8);
        } else {
          this.moveTarget = new THREE.Vector3(0, 0, 2.2);
        }
      }
    }
  }

  private rebuildAiNetworkRig(hiddenNodes: number): void {
    disposeGroupResources(this.aiGraphGroup);
    this.aiGraphGroup.clear();
    this.aiPulseMeshes = [];

    const layers = [3, Math.max(2, Math.min(6, Math.round(hiddenNodes))), 2];
    const xCoords = [-1.9, 0, 1.9];
    const positions: THREE.Vector3[][] = [];
    const nodeColors = [0x38bdf8, 0xa855f7, 0x2dd4bf];

    layers.forEach((count, li) => {
      const col: THREE.Vector3[] = [];
      const mat = new THREE.MeshStandardMaterial({
        color: nodeColors[li],
        emissive: nodeColors[li],
        emissiveIntensity: 0.72,
        roughness: 0.2,
      });
      const geo = new THREE.SphereGeometry(0.18, 14, 14);
      for (let i = 0; i < count; i++) {
        const y = 1.65 + (i - (count - 1) / 2) * 0.56;
        const v = new THREE.Vector3(xCoords[li], y, 0);
        col.push(v);
        const node = new THREE.Mesh(geo, mat);
        node.position.copy(v);
        this.aiGraphGroup.add(node);
      }
      positions.push(col);
    });

    const linePts: number[] = [];
    const pulseGeo = new THREE.SphereGeometry(0.065, 8, 8);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let li = 0; li < positions.length - 1; li++) {
      for (let i = 0; i < positions[li].length; i++) {
        for (let j = 0; j < positions[li + 1].length; j++) {
          const a = positions[li][i];
          const b = positions[li + 1][j];
          linePts.push(a.x, a.y, a.z, b.x, b.y, b.z);
          if ((i + j) % 2 === 0 && this.aiPulseMeshes.length < 18) {
            const p = new THREE.Mesh(pulseGeo, pulseMat);
            this.aiGraphGroup.add(p);
            this.aiPulseMeshes.push({
              mesh: p,
              from: a,
              to: b,
              phase: (i * 0.37 + j * 0.21 + li * 0.5) % 1,
              layer: li,
            });
          }
        }
      }
    }
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45 });
    this.aiGraphGroup.add(new THREE.LineSegments(edgeGeo, edgeMat));
    this.aiHiddenCountCache = layers[1];
  }

  public updateState(next: MaxWorldSceneState): void {
    this.state = next;
    const { biome, timeTheme, accentColor, particleDensity, placedObjects } = next.settings;

    if (biome !== this.lastBiomeId || timeTheme !== this.lastTimeThemeId || accentColor !== this.lastAccentHex) {
      const b = getBiomePreset(biome);
      const t = getTimeThemePreset(timeTheme);
      this.skyMat.uniforms.uTop.value.set(t.skyTopHex);
      this.skyMat.uniforms.uMid.value.set(t.skyMidHex);
      this.skyMat.uniforms.uBottom.value.set(t.skyBottomHex);
      this.fog.color.set(t.fogHex);
      this.fog.density = b.fogDensity;
      (this.scene.background as THREE.Color).set(t.fogHex);
      this.keyLight.color.set(t.keyLightHex);
      this.keyLight.intensity = t.keyIntensity;
      this.hemiLight.color.set(t.hemiSkyHex);
      this.hemiLight.groundColor.set(t.hemiGroundHex);
      this.hemiLight.intensity = t.hemiIntensity;

      recolorTerrainGeometry(this.terrainGeo, b.terrainTopHex, b.terrainLowHex);
      this.rocksMat.color.set(b.rockHex);

      this.plazaTex.dispose();
      this.plazaTex = createPlazaTexture(this.maxAnisotropy, b.plazaHex, accentColor);
      this.plazaMat.map = this.plazaTex;
      this.plazaMat.needsUpdate = true;

      this.plazaRingMat.color.set(accentColor);
      this.plazaRingMat.emissive.set(accentColor);
      this.dustMat.color.set(accentColor);

      this.lastBiomeId = biome;
      this.lastTimeThemeId = timeTheme;
      this.lastAccentHex = accentColor;
    }

    if (particleDensity !== this.lastParticleDensity) {
      this.dustCountActive = particleDensity === 'low' ? 60 : particleDensity === 'high' ? 220 : 125;
      this.dustMesh.count = this.dustCountActive;
      this.lastParticleDensity = particleDensity;
    }

    const sig = placedObjects.map((o) => `${o.id}:${o.type}:${o.color}:${o.x}:${o.z}`).join('|');
    if (sig !== this.placedObjectsSignature) {
      this.placedObjectsSignature = sig;
      disposeGroupResources(this.customObjectsGroup);
      this.customObjectsGroup.clear();
      for (const obj of placedObjects) {
        this.customObjectsGroup.add(this.buildCustomObjectMesh(obj));
      }
    }

    // Science Simulator updates
    this.physicsRig.visible = next.scienceMode === 'physics';
    this.roboticsRig.visible = next.scienceMode === 'robotics';
    this.aiRig.visible = next.scienceMode === 'ai';

    if (next.scienceMode === 'physics') {
      this.physicsMetricsCache = computePhysicsTrajectory(next.physicsParams);
      const pts: number[] = [];
      const scaleX = 4.2 / Math.max(4, this.physicsMetricsCache.range);
      const scaleY = 2.6 / Math.max(2, this.physicsMetricsCache.maxHeight);
      const fitScale = Math.min(scaleX, scaleY, 0.35);
      for (const p of this.physicsMetricsCache.points) {
        pts.push(-2.1 + p.x * fitScale, 0.35 + p.y * fitScale, 0);
      }
      this.physicsLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    }

    if (next.scienceMode === 'ai' && this.aiHiddenCountCache !== Math.round(next.aiParams.hiddenNodes)) {
      this.rebuildAiNetworkRig(next.aiParams.hiddenNodes);
    }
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
    const hits = this.raycaster.intersectObjects(this.landmarkPickables, false);
    this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 8) return; // Drag orbit, not a click
    this.updatePointerNdc(ev);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.landmarkPickables, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.landmarkId as MaxWorldLandmarkId | undefined;
      if (id) {
        this.triggerWave();
        this.setCameraPreset('landmark', id);
        this.callbacks.onSelectLandmark?.(id);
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
      }, 33);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.004, this.clock.getDelta()));
    this.elapsed += dt;

    // 1. Avatar movement (camera-relative keyboard/touch OR click-to-visit landmark)
    const speed = (this.moveInput.boost ? 9.6 : 6.2);
    if (Math.abs(this.moveInput.x) > 0.04 || Math.abs(this.moveInput.z) > 0.04) {
      this.camera.getWorldDirection(this._forward);
      this._forward.y = 0;
      if (this._forward.lengthSq() < 0.001) this._forward.set(0, 0, -1);
      this._forward.normalize();
      this._right.crossVectors(this._forward, THREE.Object3D.DEFAULT_UP).normalize();
      this._moveDir
        .set(0, 0, 0)
        .addScaledVector(this._right, this.moveInput.x)
        .addScaledVector(this._forward, -this.moveInput.z);
      if (this._moveDir.lengthSq() > 1) this._moveDir.normalize();
      this.avatarVel.x = THREE.MathUtils.damp(this.avatarVel.x, this._moveDir.x * speed, 10, dt);
      this.avatarVel.z = THREE.MathUtils.damp(this.avatarVel.z, this._moveDir.z * speed, 10, dt);
    } else if (this.moveTarget) {
      const dx = this.moveTarget.x - this.avatarPos.x;
      const dz = this.moveTarget.z - this.avatarPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) {
        this.moveTarget = null;
        this.avatarVel.set(0, 0, 0);
      } else {
        const s = Math.min(5.2, dist * 2.2);
        this.avatarVel.x = (dx / dist) * s;
        this.avatarVel.z = (dz / dist) * s;
      }
    } else {
      this.avatarVel.x = THREE.MathUtils.damp(this.avatarVel.x, 0, 10, dt);
      this.avatarVel.z = THREE.MathUtils.damp(this.avatarVel.z, 0, 10, dt);
    }

    this.avatarPos.x += this.avatarVel.x * dt;
    this.avatarPos.z += this.avatarVel.z * dt;
    const r = Math.hypot(this.avatarPos.x, this.avatarPos.z);
    if (r > MAX_WORLD_ARENA_RADIUS) {
      const k = MAX_WORLD_ARENA_RADIUS / r;
      this.avatarPos.x *= k;
      this.avatarPos.z *= k;
    }

    // Jump physics
    const groundY = groundHeightAt(this.avatarPos.x, this.avatarPos.z);
    if (this.moveInput.jump && this.avatarY <= groundY + 0.04) {
      this.avatarVy = 7.4;
    }
    this.avatarVy -= 19.5 * dt;
    this.avatarY = Math.max(groundY, this.avatarY + this.avatarVy * dt);
    if (this.avatarY <= groundY) this.avatarVy = 0;

    this.avatar.root.position.set(this.avatarPos.x, this.avatarY, this.avatarPos.z);

    const moveSpeed = Math.hypot(this.avatarVel.x, this.avatarVel.z);
    if (moveSpeed > 0.35) {
      const desiredYaw = Math.atan2(this.avatarVel.x, this.avatarVel.z);
      let diff = desiredYaw - this.avatarYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.avatarYaw += diff * Math.min(1, dt * 8);
    } else if (!this.moveTarget && this.gameStatus !== 'playing') {
      // Gently face toward the camera so MAX's expressive face always greets the user
      const desiredYaw = Math.atan2(this.camera.position.x - this.avatarPos.x, this.camera.position.z - this.avatarPos.z);
      let diff = desiredYaw - this.avatarYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.avatarYaw += diff * Math.min(1, dt * 2.2);
    }
    this.avatar.root.rotation.y = this.avatarYaw;

    this.wavePulse = Math.max(0, this.wavePulse - dt * 0.75);
    this.avatar.update({
      dt,
      elapsed: this.elapsed,
      emotion: this.state.emotion,
      isSpeaking: this.state.isSpeaking,
      speechLevel: this.state.speechLevel,
      speechRoundness: this.state.speechRoundness,
      hologramMode: this.state.hologramMode,
      moveSpeed,
      accentColor: this.state.settings.accentColor,
      wavePulse: this.wavePulse,
    });

    // 2. Landmark idle motion
    if (this.landmarkRingRefs[0]) this.landmarkRingRefs[0].rotation.z = this.elapsed * 0.85;
    if (this.landmarkRingRefs[1]) this.landmarkRingRefs[1].rotation.y = this.elapsed * 0.6;
    if (this.landmarkRingRefs[2]) this.landmarkRingRefs[2].rotation.y = Math.sin(this.elapsed * 0.45) * 0.55;

    // 3. Ambient floating dust
    for (let i = 0; i < this.dustCountActive; i++) {
      const d = this.dustData[i];
      this._tmpObj.position.set(
        d.x + Math.sin(this.elapsed * 0.25 + d.phase) * 0.45,
        d.y + Math.cos(this.elapsed * 0.4 + d.phase) * 0.55,
        d.z,
      );
      this._tmpObj.rotation.set(this.elapsed * 0.4 + d.phase, this.elapsed * 0.3, 0);
      this._tmpObj.scale.setScalar(d.s);
      this._tmpObj.updateMatrix();
      this.dustMesh.setMatrixAt(i, this._tmpObj.matrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;

    // 4. Energy Orb Runner Mini-Game Loop
    if (this.gameStatus === 'playing') {
      this.gameTimeLeft -= dt;
      if (this.gameComboTimer > 0) {
        this.gameComboTimer -= dt;
        if (this.gameComboTimer <= 0) this.gameCombo = 0;
      }
      if (this.gameHitCooldown > 0) this.gameHitCooldown -= dt;

      for (const orb of this.orbs) {
        if (!orb.active) continue;
        orb.mesh.rotation.y = this.elapsed * 2.2 + orb.phase;
        orb.mesh.position.y = orb.baseY + Math.sin(this.elapsed * 3.0 + orb.phase) * 0.22;
        const d = Math.hypot(orb.mesh.position.x - this.avatarPos.x, orb.mesh.position.z - this.avatarPos.z);
        if (d < 1.55) {
          this.gameCombo = Math.min(5, this.gameCombo + 1);
          this.gameComboTimer = 4.0;
          this.gameOrbsCollected += 1;
          this.gameScore += 10 + (this.gameCombo - 1) * 5;
          this.wavePulse = 0.5;
          this.respawnOrb(orb);
          this.emitGameSnapshot(true);
        }
      }

      for (const drone of this.drones) {
        const a = this.elapsed * drone.speed + drone.phase;
        const dx = drone.cx + Math.cos(a) * drone.radius;
        const dz = drone.cz + Math.sin(a) * drone.radius;
        drone.mesh.position.set(dx, groundHeightAt(dx, dz) + 1.15 + Math.sin(this.elapsed * 3 + drone.phase) * 0.14, dz);
        drone.mesh.rotation.y = -a;
        const dist = Math.hypot(dx - this.avatarPos.x, dz - this.avatarPos.z);
        if (dist < 1.3 && this.avatarY < groundHeightAt(dx, dz) + 1.0 && this.gameHitCooldown <= 0) {
          this.gameHitsTaken += 1;
          this.gameCombo = 0;
          this.gameHitCooldown = 1.6;
          this.emitGameSnapshot(true);
          if (this.gameHitsTaken >= MAX_ROBOT_HITS) {
            this.gameStatus = 'gameover';
            this.emitGameSnapshot(true);
          }
        }
      }

      if (this.gameTimeLeft <= 0 && this.gameStatus === 'playing') {
        this.gameStatus = 'won';
        this.emitGameSnapshot(true);
      } else {
        this.emitGameSnapshot(false);
      }
    }

    // 5. Live Science Simulator Animation
    if (this.state.scienceMode === 'physics') {
      const m = this.physicsMetricsCache;
      const ft = Math.max(0.4, m.flightTime);
      this.physicsPhase = (this.physicsPhase + dt * 0.72) % 1;
      const scaleX = 4.2 / Math.max(4, m.range);
      const scaleY = 2.6 / Math.max(2, m.maxHeight);
      const fitScale = Math.min(scaleX, scaleY, 0.35);
      const idx = Math.min(m.points.length - 1, Math.floor(this.physicsPhase * (m.points.length - 1)));
      const pt = m.points[idx];
      this.physicsProbe.position.set(-2.1 + pt.x * fitScale, 0.35 + pt.y * fitScale, 0);
      this.physicsProbe.rotation.y = this.elapsed * (3 / Math.max(0.5, ft * 0.4));
    } else if (this.state.scienceMode === 'robotics') {
      const tx = this.state.roboticsParams.autoSweep
        ? 1.55 + Math.cos(this.elapsed * 0.9) * 0.75
        : this.state.roboticsParams.targetX;
      const ty = this.state.roboticsParams.autoSweep
        ? 1.35 + Math.sin(this.elapsed * 1.4) * 0.68
        : this.state.roboticsParams.targetY;
      const ik = solveTwoLinkArmIk({ targetX: tx, targetY: ty, autoSweep: false });
      this.armShoulderPivot.rotation.z = (ik.shoulderDeg * Math.PI) / 180;
      this.armElbowPivot.rotation.z = (ik.elbowDeg * Math.PI) / 180;
      this.armTargetMarker.position.set(tx, 0.52 + ty, 0);
      this.armTargetMarker.rotation.y = this.elapsed * 2.0;
      this._tmpColor.set(ik.reachable ? 0x2dd4bf : 0xfb7185);
      this.armTargetColorMat.color.copy(this._tmpColor);
      this.armTargetColorMat.emissive.copy(this._tmpColor);
    } else if (this.state.scienceMode === 'ai') {
      const spd = Math.max(0.3, this.state.aiParams.signalSpeed);
      for (const p of this.aiPulseMeshes) {
        const t = (this.elapsed * 0.55 * spd + p.phase) % 1;
        this._tmpVec.copy(p.from);
        this._tmpVec2.copy(p.to);
        p.mesh.position.lerpVectors(this._tmpVec, this._tmpVec2, t);
      }
    }

    // 6. Smooth damped camera presets (cancelled immediately if user drags)
    if (this.camGoalPos && this.camGoalTarget) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, 4.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, 5.2, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, 5.2, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, 5.2, dt);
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
    this.avatar.dispose();
    disposeGroupResources(this.customObjectsGroup);
    disposeGroupResources(this.aiGraphGroup);
    this.plazaTex.dispose();
    for (const g of this.trackedGeos) g.dispose();
    for (const m of this.trackedMats) m.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
