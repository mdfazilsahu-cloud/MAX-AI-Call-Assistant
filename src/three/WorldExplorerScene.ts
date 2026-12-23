import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  latLonToVector3,
  SOLAR_BODIES,
  WORLD_PLACES,
} from '../services/worldExplorerData';
import type { SolarBody, WorldPlace } from '../types/ultimateHub';

export type WorldExplorerViewMode = 'globe' | 'space';

export interface WorldExplorerCallbacks {
  onSelectPlace?: (place: WorldPlace) => void;
  onSelectBody?: (body: SolarBody) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

const _vec3 = new THREE.Vector3();
const _targetVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Generates an equirectangular stylized Earth texture procedurally on canvas
 * (zero external image hosts or 404 risk).
 */
function createEarthTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep ocean gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
  oceanGrad.addColorStop(0, '#0f274a');
  oceanGrad.addColorStop(0.2, '#0a3362');
  oceanGrad.addColorStop(0.5, '#072a54');
  oceanGrad.addColorStop(0.8, '#0a3362');
  oceanGrad.addColorStop(1, '#102a4e');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle lat/lon graticule
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
  ctx.lineWidth = 1;
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Approximate stylized landmass polygons in [lon, lat]
  const drawPoly = (coords: Array<[number, number]>, fill: string, stroke: string) => {
    ctx.beginPath();
    coords.forEach(([lon, lat], i) => {
      const x = ((lon + 180) / 360) * w;
      const y = ((90 - lat) / 180) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };

  const land = '#1f5e5b';
  const rim = '#34d39966';

  // North America
  drawPoly(
    [
      [-168, 66], [-140, 70], [-115, 70], [-85, 68], [-62, 58], [-55, 48],
      [-70, 42], [-80, 26], [-85, 21], [-97, 25], [-105, 19], [-83, 9],
      [-78, 9], [-92, 14], [-114, 24], [-125, 42], [-134, 56], [-162, 58],
    ],
    land,
    rim,
  );
  // Greenland
  drawPoly(
    [[-52, 60], [-42, 62], [-20, 73], [-24, 82], [-56, 82], [-66, 74]],
    '#2c4d6e',
    '#93c5fd66',
  );
  // South America
  drawPoly(
    [
      [-78, 10], [-62, 10], [-50, 1], [-35, -6], [-38, -20], [-48, -27],
      [-57, -38], [-67, -55], [-74, -52], [-72, -30], [-81, -6],
    ],
    land,
    rim,
  );
  // Europe
  drawPoly(
    [
      [-10, 36], [-9, 44], [-4, 48], [6, 54], [12, 58], [18, 69],
      [32, 70], [44, 66], [42, 46], [28, 41], [20, 39], [10, 44], [0, 37],
    ],
    land,
    rim,
  );
  // UK & Iceland accents
  drawPoly([[-6, 50], [2, 51], [0, 58], [-6, 58]], land, rim);
  drawPoly([[-24, 64], [-14, 64], [-15, 66], [-23, 66]], '#2c4d6e', '#93c5fd66');
  // Africa
  drawPoly(
    [
      [-17, 15], [-10, 31], [10, 37], [32, 32], [43, 12], [51, 11],
      [41, -3], [40, -17], [32, -29], [20, -35], [13, -18], [9, 4], [-8, 5],
    ],
    land,
    rim,
  );
  // Asia
  drawPoly(
    [
      [27, 41], [44, 44], [52, 66], [85, 74], [135, 72], [170, 66],
      [158, 54], [142, 46], [130, 36], [122, 31], [116, 22], [104, 10],
      [98, 17], [88, 22], [79, 8], [72, 20], [61, 25], [48, 30], [36, 36],
    ],
    land,
    rim,
  );
  // Japan
  drawPoly([[130, 31], [138, 35], [145, 44], [140, 43], [134, 36]], land, rim);
  // Indonesia / SE Asia islands
  drawPoly([[96, 5], [106, -6], [119, -8], [115, 0], [103, 2]], land, rim);
  // Australia
  drawPoly(
    [[114, -22], [128, -14], [142, -11], [153, -24], [150, -37], [138, -36], [116, -34]],
    land,
    rim,
  );
  // Antarctica
  drawPoly(
    [[-180, -70], [-110, -72], [-60, -64], [0, -70], [70, -68], [140, -67], [180, -72], [180, -90], [-180, -90]],
    '#2a4668',
    '#bae6fd55',
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPlanetTexture(hexColor: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, accentHex);
  grad.addColorStop(0.3, hexColor);
  grad.addColorStop(0.55, accentHex);
  grad.addColorStop(0.8, hexColor);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle horizontal cloud/surface bands
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 6; i += 1) {
    ctx.fillRect(0, 14 + i * 19, 256, 5 + (i % 2) * 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WorldExplorerSceneController {
  private container: HTMLElement;
  private callbacks: WorldExplorerCallbacks;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private resizeObserver: ResizeObserver;
  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;

  private mode: WorldExplorerViewMode = 'globe';
  private isSoftwareGl: boolean;

  private globeGroup = new THREE.Group();
  private spaceGroup = new THREE.Group();
  private pinMeshes: Array<{ mesh: THREE.Mesh; place: WorldPlace }> = [];
  private bodyMeshes: Array<{
    pivot: THREE.Group;
    mesh: THREE.Mesh;
    body: SolarBody;
    angle: number;
  }> = [];

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private cameraLerpActive = false;
  private cameraGoalPos = new THREE.Vector3(0, 1.3, 6.2);
  private controlsGoalTarget = new THREE.Vector3(0, 0, 0);

  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];
  private disposableTexs: THREE.Texture[] = [];

  private selectedPlaceId: string | null = null;
  private selectedBodyId: string | null = null;
  private autoRotate = true;

  constructor(container: HTMLElement, callbacks: WorldExplorerCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060917');

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 180);
    this.camera.position.set(0, 1.2, 6.1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.1;
    this.controls.maxDistance = 34;

    this.buildLightsAndStars();
    this.buildGlobe();
    this.buildSolarSystem();

    this.scene.add(this.globeGroup);
    this.scene.add(this.spaceGroup);
    this.spaceGroup.visible = false;

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = () => {
    this.callbacks.onContextRestored?.();
  };

  private buildLightsAndStars(): void {
    const ambient = new THREE.AmbientLight('#b8c7ff', 0.85);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight('#ffffff', 1.7);
    key.position.set(8, 6, 9);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#6366f1', 0.7);
    rim.position.set(-8, -4, -6);
    this.scene.add(rim);

    // Procedural starfield
    const count = 700;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const r = 45 + Math.random() * 45;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#dbeafe',
      size: 0.22,
      transparent: true,
      opacity: 0.8,
    });
    this.disposableGeos.push(starGeo);
    this.disposableMats.push(starMat);
    this.scene.add(new THREE.Points(starGeo, starMat));
  }

  private buildGlobe(): void {
    const radius = 2.0;
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy?.() || 1, 4);
    const earthTex = createEarthTexture(maxAniso);
    this.disposableTexs.push(earthTex);

    const globeGeo = new THREE.SphereGeometry(radius, 48, 36);
    const globeMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.65,
      metalness: 0.12,
    });
    this.disposableGeos.push(globeGeo);
    this.disposableMats.push(globeMat);

    const globeMesh = new THREE.Mesh(globeGeo, globeMat);
    this.globeGroup.add(globeMesh);

    // Subtle atmospheric Fresnel glow halo
    const atmoGeo = new THREE.SphereGeometry(radius * 1.07, 40, 32);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color('#38bdf8') } },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.8);
          gl_FragColor = vec4(glowColor, max(0.0, intensity * 0.72));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.disposableGeos.push(atmoGeo);
    this.disposableMats.push(atmoMat);
    this.globeGroup.add(new THREE.Mesh(atmoGeo, atmoMat));

    // Clickable glowing pins for countries, cities & landmarks
    const pinGeo = new THREE.SphereGeometry(0.068, 12, 12);
    this.disposableGeos.push(pinGeo);
    for (const place of WORLD_PLACES) {
      const mat = new THREE.MeshStandardMaterial({
        color: place.color,
        emissive: place.color,
        emissiveIntensity: 1.0,
        roughness: 0.25,
      });
      this.disposableMats.push(mat);
      const pin = new THREE.Mesh(pinGeo, mat);
      const pos = latLonToVector3(place.lat, place.lon, radius + 0.035);
      pin.position.set(pos.x, pos.y, pos.z);
      pin.userData.placeId = place.id;
      this.globeGroup.add(pin);
      this.pinMeshes.push({ mesh: pin, place });
    }
  }

  private buildSolarSystem(): void {
    const sunLight = new THREE.PointLight('#fff3c4', 2.4, 55, 0.6);
    this.spaceGroup.add(sunLight);

    const orbitMat = new THREE.LineBasicMaterial({
      color: '#4f46e5',
      transparent: true,
      opacity: 0.35,
    });
    this.disposableMats.push(orbitMat);

    SOLAR_BODIES.forEach((body, idx) => {
      const pivot = new THREE.Group();
      this.spaceGroup.add(pivot);

      const tex = createPlanetTexture(body.color, body.id === 'sun' ? '#fef08a' : '#1e293b');
      this.disposableTexs.push(tex);
      const geo = new THREE.SphereGeometry(body.radiusScale, 28, 22);
      const mat =
        body.id === 'sun'
          ? new THREE.MeshBasicMaterial({ map: tex, color: '#fbbf24' })
          : new THREE.MeshStandardMaterial({
              map: tex,
              roughness: 0.72,
              metalness: 0.08,
            });
      this.disposableGeos.push(geo);
      this.disposableMats.push(mat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.bodyId = body.id;

      if (body.ring) {
        const ringGeo = new THREE.RingGeometry(body.radiusScale * 1.32, body.radiusScale * 2.1, 40);
        const ringMat = new THREE.MeshBasicMaterial({
          color: '#fde68a',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
        });
        this.disposableGeos.push(ringGeo);
        this.disposableMats.push(ringMat);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2.3;
        mesh.add(ring);
      }

      if (body.orbitRadius > 0) {
        const segments = 64;
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= segments; i += 1) {
          const a = (i / segments) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * body.orbitRadius, 0, Math.sin(a) * body.orbitRadius));
        }
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        this.disposableGeos.push(lineGeo);
        this.spaceGroup.add(new THREE.Line(lineGeo, orbitMat));
      }

      const startAngle = idx * 0.9;
      mesh.position.set(
        Math.cos(startAngle) * body.orbitRadius,
        0,
        Math.sin(startAngle) * body.orbitRadius,
      );
      pivot.add(mesh);
      this.bodyMeshes.push({ pivot, mesh, body, angle: startAngle });
    });
  }

  public setMode(mode: WorldExplorerViewMode): void {
    this.mode = mode;
    this.globeGroup.visible = mode === 'globe';
    this.spaceGroup.visible = mode === 'space';
    this.controlsGoalTarget.set(0, 0, 0);
    if (mode === 'globe') {
      this.controls.minDistance = 3.1;
      this.controls.maxDistance = 12;
      this.cameraGoalPos.set(0, 1.2, 6.1);
    } else {
      this.controls.minDistance = 5;
      this.controls.maxDistance = 36;
      this.cameraGoalPos.set(0, 12.5, 22.5);
    }
    this.cameraLerpActive = true;
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
  }

  public focusPlace(place: WorldPlace): void {
    this.selectedPlaceId = place.id;
    this.autoRotate = false;
    const pos = latLonToVector3(place.lat, place.lon, 5.2);
    this.cameraGoalPos.set(pos.x, pos.y, pos.z);
    this.controlsGoalTarget.set(0, 0, 0);
    // Reset globe rotation so lat/lon aligns directly with focused camera
    this.globeGroup.rotation.y = 0;
    this.cameraLerpActive = true;
  }

  public focusBody(body: SolarBody): void {
    this.selectedBodyId = body.id;
    const entry = this.bodyMeshes.find((b) => b.body.id === body.id);
    if (!entry) return;
    entry.mesh.getWorldPosition(_vec3);
    this.controlsGoalTarget.copy(_vec3);
    const dist = Math.max(2.6, body.radiusScale * 5.4);
    this.cameraGoalPos.set(_vec3.x + dist * 0.65, _vec3.y + dist * 0.45, _vec3.z + dist * 0.85);
    this.cameraLerpActive = true;
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.cameraLerpActive = false;
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return; // Ignore orbit drag

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (this.mode === 'globe') {
      const hits = this.raycaster.intersectObjects(this.pinMeshes.map((p) => p.mesh));
      if (hits.length > 0) {
        const id = hits[0].object.userData.placeId as string;
        const found = WORLD_PLACES.find((p) => p.id === id);
        if (found) {
          this.focusPlace(found);
          this.callbacks.onSelectPlace?.(found);
        }
      }
    } else {
      const hits = this.raycaster.intersectObjects(this.bodyMeshes.map((b) => b.mesh));
      if (hits.length > 0) {
        const id = hits[0].object.userData.bodyId as string;
        const found = SOLAR_BODIES.find((b) => b.id === id);
        if (found) {
          this.focusBody(found);
          this.callbacks.onSelectBody?.(found);
        }
      }
    }
  };

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.mode === 'globe') {
      if (this.autoRotate) {
        this.globeGroup.rotation.y += dt * 0.14;
      }
      const pulse = 1 + Math.sin(this.clock.elapsedTime * 3.8) * 0.22;
      for (const p of this.pinMeshes) {
        const selected = p.place.id === this.selectedPlaceId;
        p.mesh.scale.setScalar(selected ? 1.55 * pulse : 1.0);
      }
    } else {
      for (const b of this.bodyMeshes) {
        if (b.body.orbitRadius > 0) {
          b.angle += dt * b.body.orbitSpeed * 0.28;
          b.mesh.position.set(
            Math.cos(b.angle) * b.body.orbitRadius,
            0,
            Math.sin(b.angle) * b.body.orbitRadius,
          );
        }
        b.mesh.rotation.y += dt * 0.35;
        if (this.selectedBodyId === b.body.id) {
          b.mesh.getWorldPosition(_targetVec);
          this.controlsGoalTarget.lerp(_targetVec, 0.08);
        }
      }
    }

    if (this.cameraLerpActive) {
      this.camera.position.lerp(this.cameraGoalPos, 0.08);
      this.controls.target.lerp(this.controlsGoalTarget, 0.1);
      if (
        this.camera.position.distanceTo(this.cameraGoalPos) < 0.08 &&
        this.controls.target.distanceTo(this.controlsGoalTarget) < 0.05
      ) {
        this.cameraLerpActive = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
    this.disposableTexs.forEach((t) => t.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
