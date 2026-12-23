import * as THREE from 'three';
import type { RobotEmotion } from '../types/robot';
import {
  createContactShadowTexture,
  createDynamicLip,
  createIrisTexture,
  createRoundedRobotHeadGeometry,
  type DynamicLipMesh,
} from './robotFaceBuilder';

interface AvatarExpressionPose {
  leftBrowY: number;
  rightBrowY: number;
  leftBrowRot: number;
  rightBrowRot: number;
  upperLidRest: number;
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

const AVATAR_POSES: Record<RobotEmotion, AvatarExpressionPose> = {
  happy: {
    leftBrowY: 0.595, rightBrowY: 0.595, leftBrowRot: 0.14, rightBrowRot: -0.14,
    upperLidRest: 0.04, lowerLidLift: 0.3, pupilScale: 1.08,
    mouthWidth: 0.27, upperLipY: 0.032, lowerLipY: -0.038, upperArc: 0.14, lowerArc: 0.19, mouthSkew: 0,
    cheekGlow: 0.72, headTiltZ: 0.04, headPitchX: -0.02,
  },
  sad: {
    leftBrowY: 0.545, rightBrowY: 0.545, leftBrowRot: 0.28, rightBrowRot: -0.28,
    upperLidRest: 0.32, lowerLidLift: 0.12, pupilScale: 0.92,
    mouthWidth: 0.2, upperLipY: -0.02, lowerLipY: -0.055, upperArc: -0.11, lowerArc: -0.13, mouthSkew: 0,
    cheekGlow: 0.18, headTiltZ: -0.06, headPitchX: 0.1,
  },
  angry: {
    leftBrowY: 0.505, rightBrowY: 0.505, leftBrowRot: -0.36, rightBrowRot: 0.36,
    upperLidRest: 0.28, lowerLidLift: 0.32, pupilScale: 0.85,
    mouthWidth: 0.21, upperLipY: -0.01, lowerLipY: -0.048, upperArc: -0.13, lowerArc: -0.14, mouthSkew: 0,
    cheekGlow: 0.55, headTiltZ: 0, headPitchX: 0.07,
  },
  excited: {
    leftBrowY: 0.648, rightBrowY: 0.648, leftBrowRot: 0.2, rightBrowRot: -0.2,
    upperLidRest: -0.1, lowerLidLift: 0.34, pupilScale: 1.18,
    mouthWidth: 0.3, upperLipY: 0.044, lowerLipY: -0.068, upperArc: 0.16, lowerArc: 0.24, mouthSkew: 0,
    cheekGlow: 0.92, headTiltZ: 0.05, headPitchX: -0.04,
  },
  neutral: {
    leftBrowY: 0.575, rightBrowY: 0.575, leftBrowRot: 0.02, rightBrowRot: -0.02,
    upperLidRest: 0.08, lowerLidLift: 0.08, pupilScale: 1.0,
    mouthWidth: 0.21, upperLipY: 0.014, lowerLipY: -0.016, upperArc: 0.02, lowerArc: 0.02, mouthSkew: 0,
    cheekGlow: 0.34, headTiltZ: 0, headPitchX: 0,
  },
  surprised: {
    leftBrowY: 0.655, rightBrowY: 0.655, leftBrowRot: 0.08, rightBrowRot: -0.08,
    upperLidRest: -0.12, lowerLidLift: 0, pupilScale: 1.18,
    mouthWidth: 0.135, upperLipY: 0.062, lowerLipY: -0.095, upperArc: -0.09, lowerArc: 0.11, mouthSkew: 0,
    cheekGlow: 0.45, headTiltZ: 0, headPitchX: -0.07,
  },
  confused: {
    leftBrowY: 0.625, rightBrowY: 0.525, leftBrowRot: 0.18, rightBrowRot: 0.24,
    upperLidRest: 0.18, lowerLidLift: 0.14, pupilScale: 0.94,
    mouthWidth: 0.21, upperLipY: 0.014, lowerLipY: -0.026, upperArc: 0.02, lowerArc: -0.04, mouthSkew: 0.055,
    cheekGlow: 0.25, headTiltZ: 0.14, headPitchX: 0.02,
  },
  thinking: {
    leftBrowY: 0.585, rightBrowY: 0.545, leftBrowRot: 0.12, rightBrowRot: 0.16,
    upperLidRest: 0.26, lowerLidLift: 0.24, pupilScale: 0.88,
    mouthWidth: 0.175, upperLipY: 0.014, lowerLipY: -0.02, upperArc: 0.03, lowerArc: 0.03, mouthSkew: -0.03,
    cheekGlow: 0.28, headTiltZ: -0.09, headPitchX: -0.05,
  },
};

export interface MaxWorldAvatarController {
  root: THREE.Group;
  update: (params: {
    dt: number;
    elapsed: number;
    emotion: RobotEmotion;
    isSpeaking: boolean;
    speechLevel: number;
    speechRoundness: number;
    hologramMode: boolean;
    moveSpeed: number;
    accentColor: string;
    wavePulse: number;
  }) => void;
  triggerBlink: () => void;
  dispose: () => void;
}

/**
 * Builds the exact MAX robot avatar (matching RobotScene.ts face geometry, textures,
 * palette, ear-pods, antenna, eyebrows, dynamic lips, and Hologram shader) adapted
 * with compact hover arms & contact shadow for navigation inside MAX WORLD.
 */
export function buildMaxAvatarRig(options: {
  maxAnisotropy: number;
  isSoftwareGl: boolean;
}): MaxWorldAvatarController {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Root sits flush on terrain at y = 0 (contact shadow + floating hover body above)
  const root = new THREE.Group();
  root.name = 'MAX_Avatar';

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 1.65;
  bodyPivot.scale.setScalar(0.72);
  root.add(bodyPivot);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.14, 0);
  bodyPivot.add(headGroup);

  const antennaGroup = new THREE.Group();
  antennaGroup.position.set(0, 0.92, -0.02);
  headGroup.add(antennaGroup);

  // Core MAX materials (matching RobotScene.ts)
  const pearlShellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf1f4ff,
      roughness: 0.18,
      metalness: 0.06,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
    }),
  );
  const lavenderTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      roughness: 0.28,
      metalness: 0.72,
    }),
  );
  const darkTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2240,
      roughness: 0.45,
      metalness: 0.68,
    }),
  );
  const visorPlateMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1029,
      roughness: 0.22,
      metalness: 0.18,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
    }),
  );
  const eyelidShellMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b356e,
      roughness: 0.36,
      metalness: 0.42,
    }),
  );
  const browMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d0ff,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.28,
      roughness: 0.26,
      metalness: 0.35,
    }),
  );
  const noseBridgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xddd6fe,
      roughness: 0.25,
      metalness: 0.2,
    }),
  );
  const noseTipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfb7185,
      emissive: 0xf43f5e,
      emissiveIntensity: 0.2,
      roughness: 0.2,
      metalness: 0.12,
      clearcoat: 0.7,
    }),
  );
  const lipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf472b6,
      emissive: 0xdb2777,
      emissiveIntensity: 0.16,
      roughness: 0.26,
      metalness: 0.08,
      clearcoat: 0.58,
      clearcoatRoughness: 0.2,
    }),
  );
  const cheekMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xf43f5e,
      emissiveIntensity: 0.38,
      roughness: 0.55,
      metalness: 0,
      transparent: true,
      opacity: 0.62,
    }),
  );
  const glowAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.25,
    }),
  );
  const antennaTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      emissive: 0x8b5cf6,
      emissiveIntensity: 0.95,
      roughness: 0.18,
      metalness: 0.2,
    }),
  );

  // Contact shadow grounded at y = 0.03
  const shadowTex = trackTex(createContactShadowTexture());
  const shadowPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.2, 2.2)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.62,
      }),
    ),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  // Torso, collar, neck, chest core & anti-grav hover ring
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, -1.16, -0.04);
  bodyPivot.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.76, 0.56, 0.54, 3.0, 28)),
    pearlShellMat,
  );
  torsoMesh.castShadow = !options.isSoftwareGl;
  torsoMesh.receiveShadow = !options.isSoftwareGl;
  torsoGroup.add(torsoMesh);

  const collarMesh = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.37, 0.055, 12, 32)),
    lavenderTrimMat,
  );
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.44;
  torsoGroup.add(collarMesh);

  const neckMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 24)),
    darkTitaniumMat,
  );
  neckMesh.position.y = 0.56;
  torsoGroup.add(neckMesh);

  const chestRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.145, 0.022, 10, 28)),
    darkTitaniumMat,
  );
  chestRing.position.set(0, 0.06, 0.52);
  torsoGroup.add(chestRing);

  const chestCore = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.105, 16, 16)),
    glowAccentMat,
  );
  chestCore.scale.set(1, 1, 0.45);
  chestCore.position.set(0, 0.06, 0.52);
  torsoGroup.add(chestCore);

  // Hover thruster pod underneath torso
  const thrusterCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.26, 0.24, 24)),
    darkTitaniumMat,
  );
  thrusterCone.position.y = -0.58;
  torsoGroup.add(thrusterCone);

  const hoverRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.56, 0.032, 10, 36)),
    glowAccentMat,
  );
  hoverRing.rotation.x = Math.PI / 2;
  hoverRing.position.y = -0.78;
  torsoGroup.add(hoverRing);

  // Cute articulated hover arms
  const buildArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.96, 0.16, 0.0);
    const shoulder = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.16, 14, 14)),
      lavenderTrimMat,
    );
    pivot.add(shoulder);
    const limb = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.11, 0.38, 8, 14)),
      pearlShellMat,
    );
    limb.position.set(side * 0.08, -0.32, 0.04);
    limb.rotation.z = side * 0.2;
    limb.castShadow = !options.isSoftwareGl;
    pivot.add(limb);
    const cuff = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.115, 0.02, 8, 20)),
      glowAccentMat,
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(side * 0.11, -0.49, 0.04);
    pivot.add(cuff);
    torsoGroup.add(pivot);
    return pivot;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Main head cranium, visor, bezel
  const craniumMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(1.16, 0.96, 0.96, 3.3, 36)),
    pearlShellMat,
  );
  craniumMesh.castShadow = !options.isSoftwareGl;
  craniumMesh.receiveShadow = !options.isSoftwareGl;
  headGroup.add(craniumMesh);

  const visorMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.99, 0.78, 0.32, 3.6, 32)),
    visorPlateMat,
  );
  visorMesh.position.set(0, 0.01, 0.76);
  headGroup.add(visorMesh);

  const bezelMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(1.03, 0.82, 0.25, 3.6, 32)),
    lavenderTrimMat,
  );
  bezelMesh.position.set(0, 0.01, 0.74);
  headGroup.add(bezelMesh);

  // Ear pods
  const buildEar = (side: -1 | 1) => {
    const ear = new THREE.Group();
    ear.position.set(side * 1.17, 0.04, 0.02);
    ear.rotation.z = (side * Math.PI) / 2;
    ear.add(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.2, 22)), darkTitaniumMat),
    );
    const cap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.28, 18, 14)),
      lavenderTrimMat,
    );
    cap.scale.set(1, 0.42, 1);
    cap.position.y = -0.1;
    ear.add(cap);
    const glow = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.27, 0.025, 10, 28)),
      glowAccentMat,
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.y = -0.09;
    ear.add(glow);
    headGroup.add(ear);
  };
  buildEar(-1);
  buildEar(1);

  // Curved antenna
  antennaGroup.add(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.09, 16)), lavenderTrimMat),
  );
  const antennaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(0.04, 0.18, 0.02),
    new THREE.Vector3(0.0, 0.34, 0.05),
  ]);
  antennaGroup.add(
    new THREE.Mesh(trackGeo(new THREE.TubeGeometry(antennaCurve, 14, 0.024, 8, false)), darkTitaniumMat),
  );
  const antennaBobble = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.084, 16, 16)),
    antennaTipMat,
  );
  antennaBobble.position.set(0, 0.36, 0.05);
  antennaGroup.add(antennaBobble);

  // Eyes (exact textures & proportions from robotFaceBuilder.ts)
  const irisTex = trackTex(createIrisTexture(options.maxAnisotropy));
  const scleraMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.14,
      metalness: 0,
      clearcoat: 0.85,
    }),
  );
  const irisMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: irisTex,
      emissiveMap: irisTex,
      emissive: new THREE.Color(0x6366f1),
      emissiveIntensity: 0.48,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );
  const pupilMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x050711 }));
  const catchMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const eyeSocketRimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1a2048, roughness: 0.35, metalness: 0.55 }),
  );

  const leftUpperPivot = new THREE.Group();
  const rightUpperPivot = new THREE.Group();
  const leftLowerPivot = new THREE.Group();
  const rightLowerPivot = new THREE.Group();

  const buildEye = (xPos: number, upperPivot: THREE.Group, lowerPivot: THREE.Group): THREE.Mesh => {
    const eyeRoot = new THREE.Group();
    eyeRoot.position.set(xPos, 0.22, 0.83);
    headGroup.add(eyeRoot);

    const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.292, 0.024, 10, 28)), eyeSocketRimMat);
    rim.position.z = 0.09;
    eyeRoot.add(rim);

    const eyeRadius = 0.275;
    eyeRoot.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(eyeRadius, 24, 20)), scleraMat));

    const irisCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.28, 22, 16, 0, Math.PI * 2, 0, 0.54)),
      irisMat,
    );
    irisCap.rotation.x = Math.PI / 2;
    irisCap.position.z = 0.002;
    eyeRoot.add(irisCap);

    const pupil = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.082, 22)), pupilMat);
    pupil.position.z = eyeRadius + 0.009;
    eyeRoot.add(pupil);

    const catchMain = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.026, 10, 10)), catchMat);
    catchMain.scale.set(1, 1, 0.4);
    catchMain.position.set(-0.056, 0.064, eyeRadius + 0.013);
    eyeRoot.add(catchMain);

    eyeRoot.add(upperPivot);
    const upperLid = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(eyeRadius + 0.018, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      eyelidShellMat,
    );
    upperLid.rotation.x = -Math.PI * 0.05;
    upperPivot.add(upperLid);

    eyeRoot.add(lowerPivot);
    lowerPivot.add(
      new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(eyeRadius + 0.016, 22, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
        eyelidShellMat,
      ),
    );
    return pupil;
  };

  const leftPupil = buildEye(-0.41, leftUpperPivot, leftLowerPivot);
  const rightPupil = buildEye(0.41, rightUpperPivot, rightLowerPivot);

  // Eyebrows
  const browGeo = trackGeo(new THREE.CapsuleGeometry(0.036, 0.22, 8, 14));
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.rotation.z = Math.PI / 2;
  leftBrow.scale.set(1, 1, 0.72);
  leftBrow.position.set(-0.41, 0.59, 0.99);
  headGroup.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.rotation.z = Math.PI / 2;
  rightBrow.scale.set(1, 1, 0.72);
  rightBrow.position.set(0.41, 0.59, 0.99);
  headGroup.add(rightBrow);

  // Cute Nose
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.02, 1.09);
  headGroup.add(noseGroup);
  const noseBridge = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.072, 16, 14)), noseBridgeMat);
  noseBridge.scale.set(1.18, 0.88, 0.82);
  noseGroup.add(noseBridge);
  const noseTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.056, 16, 14)), noseTipMat);
  noseTip.scale.set(1.22, 0.88, 0.92);
  noseTip.position.set(0, -0.008, 0.028);
  noseGroup.add(noseTip);

  // Cheek glow pads
  const cheekGeo = trackGeo(new THREE.SphereGeometry(0.11, 14, 12));
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.scale.set(1.25, 0.65, 0.28);
  leftCheek.position.set(-0.62, -0.14, 0.94);
  leftCheek.rotation.y = -0.34;
  headGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
  rightCheek.scale.set(1.25, 0.65, 0.28);
  rightCheek.position.set(0.62, -0.14, 0.94);
  rightCheek.rotation.y = 0.34;
  headGroup.add(rightCheek);

  // Dynamic 3D Lips
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.32, 1.03);
  headGroup.add(mouthGroup);
  const mouthCavity = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.21, 20)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x160726 })),
  );
  mouthCavity.position.set(0, -0.015, -0.015);
  mouthGroup.add(mouthCavity);

  const upperLip: DynamicLipMesh = createDynamicLip(lipMat, 20, 8);
  const lowerLip: DynamicLipMesh = createDynamicLip(lipMat, 20, 8);
  geometries.push(upperLip.geometry, lowerLip.geometry);
  mouthGroup.add(upperLip.mesh);
  mouthGroup.add(lowerLip.mesh);

  // Hologram translucent shell shader (reusing exact MAX blue/purple aesthetic)
  const holoMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.72 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vViewPos = -mv.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        void main() {
          float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 2.0);
          float scan = 0.65 + 0.35 * sin(vWorldPos.y * 42.0 - uTime * 5.0);
          vec3 col = mix(vec3(0.58, 0.2, 0.92), vec3(0.22, 0.74, 0.97), clamp(vWorldPos.y * 0.4, 0.0, 1.0));
          gl_FragColor = vec4(col * (0.65 + fresnel * 1.4) * scan, clamp((0.2 + fresnel * 0.75) * uOpacity * scan, 0.0, 0.92));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const outlineMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const craniumLines = new THREE.LineSegments(
    trackGeo(new THREE.EdgesGeometry(craniumMesh.geometry, 18)),
    outlineMat,
  );
  craniumLines.scale.setScalar(1.015);
  craniumLines.visible = false;
  craniumMesh.add(craniumLines);

  const swapTargets: Array<{ mesh: THREE.Mesh; normal: THREE.Material }> = [
    { mesh: craniumMesh, normal: pearlShellMat },
    { mesh: torsoMesh, normal: pearlShellMat },
    { mesh: collarMesh, normal: lavenderTrimMat },
    { mesh: bezelMesh, normal: lavenderTrimMat },
  ];

  // Runtime pose interpolation
  let cur = { ...AVATAR_POSES.happy };
  let blinkTimer = 2.4;
  let blinkPhase = 0;
  let curSpeech = 0;
  let wasHolo = false;
  const _accent = new THREE.Color('#38bdf8');

  return {
    root,
    triggerBlink: () => {
      if (blinkPhase === 0) blinkPhase = 0.001;
    },
    update: ({ dt, elapsed, emotion, isSpeaking, speechLevel, speechRoundness, hologramMode, moveSpeed, accentColor, wavePulse }) => {
      const target = AVATAR_POSES[emotion] ?? AVATAR_POSES.happy;
      const damp = (a: number, b: number, speed = 8) => THREE.MathUtils.damp(a, b, speed, dt);

      cur.leftBrowY = damp(cur.leftBrowY, target.leftBrowY);
      cur.rightBrowY = damp(cur.rightBrowY, target.rightBrowY);
      cur.leftBrowRot = damp(cur.leftBrowRot, target.leftBrowRot);
      cur.rightBrowRot = damp(cur.rightBrowRot, target.rightBrowRot);
      cur.upperLidRest = damp(cur.upperLidRest, target.upperLidRest);
      cur.lowerLidLift = damp(cur.lowerLidLift, target.lowerLidLift);
      cur.pupilScale = damp(cur.pupilScale, target.pupilScale);
      cur.mouthWidth = damp(cur.mouthWidth, target.mouthWidth);
      cur.upperLipY = damp(cur.upperLipY, target.upperLipY);
      cur.lowerLipY = damp(cur.lowerLipY, target.lowerLipY);
      cur.upperArc = damp(cur.upperArc, target.upperArc);
      cur.lowerArc = damp(cur.lowerArc, target.lowerArc);
      cur.mouthSkew = damp(cur.mouthSkew, target.mouthSkew);
      cur.cheekGlow = damp(cur.cheekGlow, target.cheekGlow);
      cur.headTiltZ = damp(cur.headTiltZ, target.headTiltZ);
      cur.headPitchX = damp(cur.headPitchX, target.headPitchX);

      // Update hologram swap cleanly
      if (hologramMode !== wasHolo) {
        wasHolo = hologramMode;
        for (const s of swapTargets) {
          s.mesh.material = hologramMode ? holoMat : s.normal;
        }
        craniumLines.visible = hologramMode;
      }
      if (hologramMode) {
        holoMat.uniforms.uTime.value = elapsed;
      }

      // Apply world accent tint to MAX's glowing rings & chest core
      _accent.set(accentColor);
      glowAccentMat.color.copy(_accent);
      glowAccentMat.emissive.copy(_accent);

      // Hover bounce & forward lean during movement
      const hoverY = 1.65 + Math.sin(elapsed * 2.6) * 0.08;
      bodyPivot.position.y = hoverY;
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, Math.min(0.24, moveSpeed * 0.03), 8, dt);

      headGroup.rotation.z = cur.headTiltZ + Math.sin(elapsed * 1.4) * 0.025;
      headGroup.rotation.x = cur.headPitchX + Math.sin(elapsed * 1.1) * 0.02;
      antennaGroup.rotation.z = Math.sin(elapsed * 3.1) * 0.06 + Math.sin(elapsed * 7) * (moveSpeed > 0.5 ? 0.05 : 0);

      // Subtle arm float + wave gesture when speaking or interacting
      leftArm.rotation.x = Math.sin(elapsed * 2.2) * 0.12 - moveSpeed * 0.04;
      const waveAngle = wavePulse > 0 ? Math.sin(elapsed * 11) * 0.45 * wavePulse : 0;
      rightArm.rotation.x = -Math.sin(elapsed * 2.2) * 0.12 - moveSpeed * 0.04;
      rightArm.rotation.z = wavePulse > 0 ? 1.85 + waveAngle : 0;

      // Blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 0.001;
        blinkTimer = 2.6 + Math.random() * 2.6;
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase += dt * 5.8;
        if (blinkPhase >= 1) {
          blinkPhase = 0;
        } else {
          blinkAmount = Math.sin(blinkPhase * Math.PI);
        }
      }

      const upperLidRot = cur.upperLidRest * 0.42 + blinkAmount * 1.18;
      const lowerLidRot = -(cur.lowerLidLift * 0.3 + blinkAmount * 0.42);
      leftUpperPivot.rotation.x = upperLidRot;
      rightUpperPivot.rotation.x = upperLidRot;
      leftLowerPivot.rotation.x = lowerLidRot;
      rightLowerPivot.rotation.x = lowerLidRot;

      leftPupil.scale.setScalar(cur.pupilScale);
      rightPupil.scale.setScalar(cur.pupilScale);

      // Eyebrows & cheeks
      leftBrow.position.y = cur.leftBrowY;
      rightBrow.position.y = cur.rightBrowY;
      leftBrow.rotation.z = Math.PI / 2 + cur.leftBrowRot;
      rightBrow.rotation.z = Math.PI / 2 + cur.rightBrowRot;
      cheekMat.opacity = Math.max(0.1, cur.cheekGlow * 0.72);
      cheekMat.emissiveIntensity = cur.cheekGlow * 0.65;

      // Real lip-sync deformation (reusing DynamicLipMesh)
      const targetSpeech = isSpeaking ? Math.max(0.12, Math.min(1, speechLevel || 0.35 + Math.abs(Math.sin(elapsed * 14)) * 0.45)) : 0;
      curSpeech = THREE.MathUtils.damp(curSpeech, targetSpeech, 16, dt);
      const widthScale = THREE.MathUtils.lerp(1.06, 0.78, speechRoundness);
      const openDrop = curSpeech * 0.088;
      const openLift = curSpeech * 0.022;

      upperLip.updateCurve(
        cur.mouthWidth * widthScale,
        cur.upperLipY + openLift,
        cur.upperArc,
        0.028,
        0.02,
        cur.mouthSkew,
        true,
      );
      lowerLip.updateCurve(
        cur.mouthWidth * widthScale,
        cur.lowerLipY - openDrop,
        cur.lowerArc,
        0.032,
        0.018,
        cur.mouthSkew,
        false,
      );
      mouthCavity.visible = curSpeech > 0.08 || emotion === 'excited' || emotion === 'surprised';
      mouthCavity.scale.set(
        THREE.MathUtils.clamp((cur.mouthWidth * widthScale) / 0.24, 0.55, 1.35),
        THREE.MathUtils.clamp(0.18 + openDrop * 4.4, 0.14, 1.05),
        1,
      );
      hoverRing.rotation.z = elapsed * (1.2 + moveSpeed * 0.35);
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
