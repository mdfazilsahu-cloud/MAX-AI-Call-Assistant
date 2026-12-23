import * as THREE from 'three';

// Pre-allocated scratch vectors for zero-GC lip geometry updates
const _p = new THREE.Vector3();
const _next = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _binormal = new THREE.Vector3();
const _up = new THREE.Vector3(0, 0, 1);

export interface DynamicLipMesh {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  segments: number;
  radialSegments: number;
  updateCurve: (
    width: number,
    yCenter: number,
    arcCurve: number,
    thickness: number,
    protrusion: number,
    skew: number,
    isUpper: boolean,
  ) => void;
}

/**
 * Creates a smooth sculpted 3D rounded superellipsoid head shell so MAX looks
 * like a high-craft futuristic toy robot rather than a primitive cube or sphere.
 */
export function createRoundedRobotHeadGeometry(
  rx: number,
  ry: number,
  rz: number,
  power = 3.2,
  segments = 40,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segments, segments);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const sx = Math.sign(x);
    const sy = Math.sign(y);
    const sz = Math.sign(z);
    const nx = sx * Math.pow(Math.abs(x), 2 / power);
    const ny = sy * Math.pow(Math.abs(y), 2 / power);
    const nz = sz * Math.pow(Math.abs(z), 2 / power);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    // Slight cute cheek fullness lower down
    const cheekBoost = ny < 0 ? 1 + Math.abs(ny) * 0.05 : 1;
    pos.setXYZ(
      i,
      (nx / len) * rx * cheekBoost,
      (ny / len) * ry,
      (nz / len) * rz,
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a procedural glossy iris texture with rich sapphire-violet-cyan radial depth
 * and fine radial iris fibers.
 */
export function createIrisTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2;

  // Deep limbal ring background
  const grad = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius);
  grad.addColorStop(0.0, '#1e1b4b');
  grad.addColorStop(0.32, '#38bdf8');
  grad.addColorStop(0.62, '#6366f1');
  grad.addColorStop(0.84, '#312e81');
  grad.addColorStop(1.0, '#0f172a');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle radial iris fibers
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 96; i++) {
    const angle = (i / 96) * Math.PI * 2;
    const inner = radius * (0.28 + (i % 3) * 0.04);
    const outer = radius * (0.78 + ((i * 7) % 5) * 0.02);
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(186, 230, 253, 0.22)' : 'rgba(167, 139, 250, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // Inner bright glow ring around pupil
  const innerGlow = ctx.createRadialGradient(cx, cy, radius * 0.22, cx, cy, radius * 0.45);
  innerGlow.addColorStop(0, 'rgba(125, 211, 252, 0.55)');
  innerGlow.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = innerGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.45, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Creates a soft radial contact shadow texture for grounding MAX.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(3, 5, 16, 0.72)');
  grad.addColorStop(0.55, 'rgba(8, 10, 28, 0.35)');
  grad.addColorStop(1, 'rgba(8, 10, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Creates a pre-allocated deformable 3D lip mesh (zero GC per frame)
 * with tapered ends and a smooth tubular cross-section.
 */
export function createDynamicLip(
  material: THREE.Material,
  segments = 24,
  radialSegments = 10,
): DynamicLipMesh {
  const vertexCount = (segments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(indices);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;

  const evalPoint = (
    u: number,
    width: number,
    yCenter: number,
    arcCurve: number,
    protrusion: number,
    skew: number,
    isUpper: boolean,
    out: THREE.Vector3,
  ) => {
    // u in [-1, 1]
    const x = u * width;
    // Smooth parabolic + cupid's bow for upper lip
    const archBase = (1 - u * u);
    const cupid = isUpper ? Math.cos(u * Math.PI * 2.2) * 0.012 * archBase : 0;
    const y = yCenter + arcCurve * (u * u - 0.5) + cupid + u * skew;
    // Wrap gently around the face curvature in Z
    const z = protrusion - (u * u) * 0.055;
    out.set(x, y, z);
  };

  const updateCurve = (
    width: number,
    yCenter: number,
    arcCurve: number,
    thickness: number,
    protrusion: number,
    skew: number,
    isUpper: boolean,
  ) => {
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const step = 0.02;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const u = t * 2 - 1; // -1..1

      evalPoint(u, width, yCenter, arcCurve, protrusion, skew, isUpper, _p);
      evalPoint(Math.min(1, u + step), width, yCenter, arcCurve, protrusion, skew, isUpper, _next);
      evalPoint(Math.max(-1, u - step), width, yCenter, arcCurve, protrusion, skew, isUpper, _prev);

      _tangent.subVectors(_next, _prev).normalize();
      _normal.crossVectors(_up, _tangent).normalize();
      _binormal.crossVectors(_tangent, _normal).normalize();

      // Taper smoothly at the mouth corners so lips pinch nicely
      const cornerTaper = Math.pow(Math.max(0.08, Math.sin(t * Math.PI)), 0.55);
      // Slight fullness in the middle of the lip
      const centerPlump = isUpper
        ? 1 + 0.16 * Math.exp(-u * u * 6)
        : 1 + 0.24 * Math.exp(-u * u * 5);
      const r = thickness * cornerTaper * centerPlump;

      for (let j = 0; j <= radialSegments; j++) {
        const theta = (j / radialSegments) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Slightly flatter front-to-back, plumper vertically
        const rx = r * 0.85 * cosT;
        const ry = r * 1.1 * sinT;

        const idx = (i * (radialSegments + 1) + j) * 3;
        arr[idx] = _p.x + _normal.x * ry + _binormal.x * rx;
        arr[idx + 1] = _p.y + _normal.y * ry + _binormal.y * rx;
        arr[idx + 2] = _p.z + _normal.z * ry + _binormal.z * rx;
      }
    }

    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();
  };

  // Initialize neutral shape
  updateCurve(0.24, 0, 0.05, 0.032, 0.02, 0, true);

  return {
    mesh,
    geometry,
    segments,
    radialSegments,
    updateCurve,
  };
}
