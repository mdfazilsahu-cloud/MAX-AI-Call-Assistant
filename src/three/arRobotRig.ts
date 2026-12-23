import * as THREE from 'three';
import type { ArRobotAction } from '../types/arCompanion';
import type { RobotEmotion } from '../types/robot';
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

const AR_POSES: Record<RobotEmotion, ExpressionPose> = {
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

export interface ArRobotRigUpdateParams {
  dt: number;
  elapsed: number;
  emotion: RobotEmotion;
  action: ArRobotAction;
  isSpeaking: boolean;
  speechLevel: number;
  speechRoundness: number;
}

export interface ArRobotRigController {
  root: THREE.Group;
  hitProxy: THREE.Mesh;
  triggerTapReaction: () => void;
  update: (params: ArRobotRigUpdateParams) => void;
  dispose: () => void;
}

/**
 * Full-body articulated 3D MAX AR companion robot standing flush at y = 0.
 * Reuses MAX's exact procedural face builders (rounded cranium, sapphire iris
 * texture, eyelids, eyebrows, nose, glowing cheeks, and deformable dynamic lips)
 * paired with a white-pearl / dark-titanium / glowing-cyan humanoid chassis,
 * articulated arms & hands with fingers, pelvis, thighs, knees, shins, and boots.
 */
export function buildArRobotRig(options: {
  maxAnisotropy: number;
  isSoftwareGl: boolean;
}): ArRobotRigController {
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

  const castShadow = !options.isSoftwareGl;
  const receiveShadow = !options.isSoftwareGl;

  // Root sits flush on y = 0 floor plane in real-world AR meters (~1.25m tall at scale 1.0)
  const root = new THREE.Group();
  root.name = 'MAX_AR_Companion';

  // Soft contact shadow decal directly beneath feet
  const contactTex = trackTex(createContactShadowTexture());
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.86, 0.72)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    ),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.004;
  root.add(contactShadow);

  // Invisible tap-target bounding proxy so raycasting is instant on mobile
  const hitProxy = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.68, 1.32, 0.56)),
    trackMat(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    ),
  );
  hitProxy.position.y = 0.66;
  hitProxy.name = 'MAX_AR_HitProxy';
  root.add(hitProxy);

  // Inner rig container scaled into real-world companion height (~1.26m tall)
  const bodyScale = new THREE.Group();
  bodyScale.scale.setScalar(0.28);
  root.add(bodyScale);

  // Materials: Pearl white armor, dark titanium frame, royal blue accents, cyan emissive glow
  const pearlMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf1f5ff,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
    }),
  );
  const darkTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x151b31,
      roughness: 0.42,
      metalness: 0.72,
    }),
  );
  const blueTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.28,
      metalness: 0.68,
    }),
  );
  const visorPlateMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x090e24,
      roughness: 0.2,
      metalness: 0.2,
      clearcoat: 0.7,
      clearcoatRoughness: 0.12,
    }),
  );
  const cyanGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.05,
      roughness: 0.18,
      metalness: 0.2,
    }),
  );
  const antennaTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.15,
      roughness: 0.18,
      metalness: 0.2,
    }),
  );
  const eyelidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263464,
      roughness: 0.36,
      metalness: 0.44,
    }),
  );
  const browMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.32,
      roughness: 0.24,
      metalness: 0.35,
    }),
  );
  const noseBridgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0e7ff,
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
      opacity: 0.58,
    }),
  );

  // Pelvis / hips pivot — mathematically stacked so boots touch y = 0.00
  const hipsGroup = new THREE.Group();
  hipsGroup.position.set(0, 1.32, 0);
  bodyScale.add(hipsGroup);

  const pelvisMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.56, 0.2, 0.36, 3.0, 20)),
    darkTitaniumMat,
  );
  pelvisMesh.castShadow = castShadow;
  pelvisMesh.receiveShadow = receiveShadow;
  hipsGroup.add(pelvisMesh);

  const beltRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.45, 0.036, 10, 28)),
    blueTrimMat,
  );
  beltRing.rotation.x = Math.PI / 2;
  beltRing.position.y = 0.16;
  hipsGroup.add(beltRing);

  const beltAccent = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.06)),
    cyanGlowMat,
  );
  beltAccent.position.set(0, 0.02, 0.36);
  hipsGroup.add(beltAccent);

  // Waist mechanical connector
  const waist = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.26, 20)),
    darkTitaniumMat,
  );
  waist.position.y = 0.26;
  waist.castShadow = castShadow;
  hipsGroup.add(waist);

  // Articulated legs builder (exact height: hip -0.04 -> knee -0.56 -> ankle -0.56 -> boot sole -0.16 = -1.32 -> y = 0.00)
  interface LegRefs {
    hip: THREE.Group;
    knee: THREE.Group;
    ankle: THREE.Group;
  }

  const buildLeg = (side: -1 | 1): LegRefs => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.33, -0.04, 0);
    hipsGroup.add(hip);

    // Hip socket sphere
    const hipJoint = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.17, 14, 14)),
      darkTitaniumMat,
    );
    hip.add(hipJoint);

    // Thigh pearl armor + side trim
    const thigh = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.165, 0.26, 8, 16)),
      pearlMat,
    );
    thigh.position.y = -0.28;
    thigh.castShadow = castShadow;
    thigh.receiveShadow = receiveShadow;
    hip.add(thigh);

    const thighRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.17, 0.022, 8, 22)),
      blueTrimMat,
    );
    thighRing.rotation.x = Math.PI / 2;
    thighRing.position.y = -0.22;
    hip.add(thighRing);

    // Knee pivot
    const knee = new THREE.Group();
    knee.position.set(0, -0.56, 0);
    hip.add(knee);

    const kneeJoint = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.145, 14, 14)),
      darkTitaniumMat,
    );
    knee.add(kneeJoint);

    const kneeGlow = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.11, 0.018, 8, 20)),
      cyanGlowMat,
    );
    kneeGlow.position.z = 0.125;
    knee.add(kneeGlow);

    // Shin pearl armor
    const shin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.145, 0.175, 0.44, 18)),
      pearlMat,
    );
    shin.position.y = -0.27;
    shin.castShadow = castShadow;
    shin.receiveShadow = receiveShadow;
    knee.add(shin);

    const shinStripe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.055, 0.26, 0.04)),
      blueTrimMat,
    );
    shinStripe.position.set(side * 0.16, -0.26, 0.02);
    knee.add(shinStripe);

    // Ankle cuff
    const ankleCuff = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.165, 0.022, 8, 22)),
      cyanGlowMat,
    );
    ankleCuff.rotation.x = Math.PI / 2;
    ankleCuff.position.y = -0.49;
    knee.add(ankleCuff);

    // Ankle pivot & grounded boot
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.56, 0);
    knee.add(ankle);

    const ankleJoint = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.11, 12, 12)),
      darkTitaniumMat,
    );
    ankle.add(ankleJoint);

    // Boot main sole (height 0.06, bottom flush at -0.16)
    const sole = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.52)),
      darkTitaniumMat,
    );
    sole.position.set(0, -0.13, 0.1);
    sole.castShadow = castShadow;
    sole.receiveShadow = receiveShadow;
    ankle.add(sole);

    // Boot pearl toe shell
    const bootUpper = new THREE.Mesh(
      trackGeo(createRoundedRobotHeadGeometry(0.155, 0.1, 0.27, 2.8, 16)),
      pearlMat,
    );
    bootUpper.position.set(0, -0.045, 0.1);
    bootUpper.castShadow = castShadow;
    ankle.add(bootUpper);

    // Boot toe accent bar
    const toeBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 0.028, 0.04)),
      cyanGlowMat,
    );
    toeBar.position.set(0, -0.085, 0.355);
    ankle.add(toeBar);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Torso group pivoted at waist top
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.34, 0);
  hipsGroup.add(torsoGroup);

  const chestShell = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.68, 0.56, 0.44, 3.0, 26)),
    pearlMat,
  );
  chestShell.position.y = 0.48;
  chestShell.castShadow = castShadow;
  chestShell.receiveShadow = receiveShadow;
  torsoGroup.add(chestShell);

  // Dark chest armor plate recess + glowing blue arc core
  const chestPlate = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.46, 0.32, 0.12, 3.2, 20)),
    darkTitaniumMat,
  );
  chestPlate.position.set(0, 0.54, 0.39);
  torsoGroup.add(chestPlate);

  const chestRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.155, 0.026, 10, 28)),
    blueTrimMat,
  );
  chestRing.position.set(0, 0.55, 0.48);
  torsoGroup.add(chestRing);

  const chestCore = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.105, 16, 16)),
    cyanGlowMat,
  );
  chestCore.scale.set(1, 1, 0.42);
  chestCore.position.set(0, 0.55, 0.48);
  torsoGroup.add(chestCore);

  // Compact power backpack on rear torso
  const backpack = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.44, 0.38, 0.18, 3.0, 18)),
    darkTitaniumMat,
  );
  backpack.position.set(0, 0.5, -0.44);
  backpack.castShadow = castShadow;
  torsoGroup.add(backpack);

  const backStripLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.055, 0.34, 0.04)),
    cyanGlowMat,
  );
  backStripLeft.position.set(-0.2, 0.5, -0.61);
  torsoGroup.add(backStripLeft);

  const backStripRight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.055, 0.34, 0.04)),
    cyanGlowMat,
  );
  backStripRight.position.set(0.2, 0.5, -0.61);
  torsoGroup.add(backStripRight);

  // Collar + neck
  const collar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.32, 0.055, 12, 28)),
    blueTrimMat,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.96;
  torsoGroup.add(collar);

  const neck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.19, 0.23, 0.3, 20)),
    darkTitaniumMat,
  );
  neck.position.y = 1.08;
  torsoGroup.add(neck);

  // Articulated arms with elbows, wrists, and hands with fingers
  interface ArmRefs {
    shoulder: THREE.Group;
    elbow: THREE.Group;
    wrist: THREE.Group;
    fingers: THREE.Group;
  }

  const buildArm = (side: -1 | 1): ArmRefs => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.8, 0.78, 0);
    torsoGroup.add(shoulder);

    // Shoulder armor ball
    const shoulderCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.2, 16, 14)),
      blueTrimMat,
    );
    shoulderCap.castShadow = castShadow;
    shoulder.add(shoulderCap);

    // Upper arm
    const upperArm = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.125, 0.32, 8, 14)),
      pearlMat,
    );
    upperArm.position.set(side * 0.04, -0.28, 0);
    upperArm.castShadow = castShadow;
    shoulder.add(upperArm);

    // Elbow pivot
    const elbow = new THREE.Group();
    elbow.position.set(side * 0.04, -0.56, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.12, 12, 12)),
      darkTitaniumMat,
    );
    elbow.add(elbowJoint);

    // Forearm
    const forearm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.115, 0.13, 0.42, 16)),
      pearlMat,
    );
    forearm.position.y = -0.25;
    forearm.castShadow = castShadow;
    elbow.add(forearm);

    const wristCuff = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.13, 0.022, 8, 22)),
      cyanGlowMat,
    );
    wristCuff.rotation.x = Math.PI / 2;
    wristCuff.position.y = -0.44;
    elbow.add(wristCuff);

    // Wrist & articulated hand
    const wrist = new THREE.Group();
    wrist.position.set(0, -0.52, 0);
    elbow.add(wrist);

    const palm = new THREE.Mesh(
      trackGeo(createRoundedRobotHeadGeometry(0.11, 0.125, 0.065, 2.8, 12)),
      darkTitaniumMat,
    );
    palm.position.y = -0.07;
    palm.castShadow = castShadow;
    wrist.add(palm);

    // Thumb
    const thumb = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.026, 0.075, 4, 8)),
      pearlMat,
    );
    thumb.position.set(-side * 0.115, -0.065, 0.04);
    thumb.rotation.z = side * 0.65;
    wrist.add(thumb);

    // Four articulated fingers grouped for wave/curl poses
    const fingers = new THREE.Group();
    fingers.position.set(0, -0.17, 0);
    wrist.add(fingers);

    const fingerOffsets = [-0.072, -0.024, 0.024, 0.072];
    const fingerLengths = [0.088, 0.105, 0.098, 0.074];
    fingerOffsets.forEach((fx, idx) => {
      const f = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(0.021, fingerLengths[idx], 4, 8)),
        pearlMat,
      );
      f.position.set(fx, -fingerLengths[idx] * 0.52, 0.01);
      fingers.add(f);
    });

    return { shoulder, elbow, wrist, fingers };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Head group matching exact MAX face identity & proportions
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.9, 0.02);
  headGroup.scale.setScalar(0.76);
  torsoGroup.add(headGroup);

  const cranium = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(1.16, 0.96, 0.96, 3.3, 36)),
    pearlMat,
  );
  cranium.castShadow = castShadow;
  cranium.receiveShadow = receiveShadow;
  headGroup.add(cranium);

  const visorMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(0.99, 0.78, 0.32, 3.6, 30)),
    visorPlateMat,
  );
  visorMesh.position.set(0, 0.01, 0.76);
  headGroup.add(visorMesh);

  const bezelMesh = new THREE.Mesh(
    trackGeo(createRoundedRobotHeadGeometry(1.03, 0.82, 0.25, 3.6, 30)),
    blueTrimMat,
  );
  bezelMesh.position.set(0, 0.01, 0.74);
  headGroup.add(bezelMesh);

  // Ear pods with glowing cyan rings
  const buildEar = (side: -1 | 1) => {
    const ear = new THREE.Group();
    ear.position.set(side * 1.17, 0.04, 0.02);
    ear.rotation.z = (side * Math.PI) / 2;
    ear.add(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.2, 22)), darkTitaniumMat),
    );
    const cap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.28, 18, 14)),
      blueTrimMat,
    );
    cap.scale.set(1, 0.42, 1);
    cap.position.y = -0.1;
    ear.add(cap);
    const ring = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.27, 0.025, 10, 28)),
      cyanGlowMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.09;
    ear.add(ring);
    headGroup.add(ear);
  };
  buildEar(-1);
  buildEar(1);

  // Curved antenna
  const antennaGroup = new THREE.Group();
  antennaGroup.position.set(0, 0.92, -0.02);
  headGroup.add(antennaGroup);
  antennaGroup.add(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.09, 16)), blueTrimMat),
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
    trackGeo(new THREE.SphereGeometry(0.086, 16, 16)),
    antennaTipMat,
  );
  antennaBobble.position.set(0, 0.36, 0.05);
  antennaGroup.add(antennaBobble);

  // Eyes (exact iris texture & expressive lids from robotFaceBuilder.ts)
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
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.52,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );
  const pupilMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x050711 }));
  const catchMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const socketRimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x162248, roughness: 0.35, metalness: 0.55 }),
  );

  const leftUpperPivot = new THREE.Group();
  const rightUpperPivot = new THREE.Group();
  const leftLowerPivot = new THREE.Group();
  const rightLowerPivot = new THREE.Group();

  const buildEye = (xPos: number, upperPivot: THREE.Group, lowerPivot: THREE.Group): THREE.Mesh => {
    const eyeRoot = new THREE.Group();
    eyeRoot.position.set(xPos, 0.22, 0.83);
    headGroup.add(eyeRoot);

    const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.292, 0.024, 10, 28)), socketRimMat);
    rim.position.z = 0.09;
    eyeRoot.add(rim);

    const r = 0.275;
    eyeRoot.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(r, 24, 20)), scleraMat));

    const irisCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.28, 22, 16, 0, Math.PI * 2, 0, 0.54)),
      irisMat,
    );
    irisCap.rotation.x = Math.PI / 2;
    irisCap.position.z = 0.002;
    eyeRoot.add(irisCap);

    const pupil = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.082, 22)), pupilMat);
    pupil.position.z = r + 0.009;
    eyeRoot.add(pupil);

    const catchLight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.026, 10, 10)), catchMat);
    catchLight.scale.set(1, 1, 0.4);
    catchLight.position.set(-0.056, 0.064, r + 0.013);
    eyeRoot.add(catchLight);

    eyeRoot.add(upperPivot);
    const upperLid = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(r + 0.018, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      eyelidMat,
    );
    upperLid.rotation.x = -Math.PI * 0.05;
    upperPivot.add(upperLid);

    eyeRoot.add(lowerPivot);
    lowerPivot.add(
      new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(r + 0.016, 22, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
        eyelidMat,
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

  // Nose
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

  // Dynamic lip-sync mouth
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.32, 1.03);
  headGroup.add(mouthGroup);

  const mouthCavity = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.21, 20)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x0c1028 })),
  );
  mouthCavity.position.set(0, -0.015, -0.015);
  mouthGroup.add(mouthCavity);

  const upperLip: DynamicLipMesh = createDynamicLip(lipMat, 20, 8);
  const lowerLip: DynamicLipMesh = createDynamicLip(lipMat, 20, 8);
  geometries.push(upperLip.geometry, lowerLip.geometry);
  mouthGroup.add(upperLip.mesh);
  mouthGroup.add(lowerLip.mesh);

  // Smooth expression & animation state
  const currentPose: ExpressionPose = { ...AR_POSES.neutral };
  let blinkTimer = 2.8;
  let blinkPhase = 0; // 0 = open, 1 = closed
  let tapReactionTimer = 0;
  let smoothSpeech = 0;
  let smoothRoundness = 0.35;

  const damp = (curr: number, target: number, lambda: number, dt: number) =>
    THREE.MathUtils.lerp(curr, target, 1 - Math.exp(-lambda * dt));

  const triggerTapReaction = () => {
    tapReactionTimer = 1.6;
    blinkPhase = 1;
  };

  const update = ({
    dt,
    elapsed,
    emotion,
    action,
    isSpeaking,
    speechLevel,
    speechRoundness,
  }: ArRobotRigUpdateParams) => {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    const activeTap = tapReactionTimer > 0;
    if (tapReactionTimer > 0) {
      tapReactionTimer = Math.max(0, tapReactionTimer - safeDt);
    }

    const effectiveAction: ArRobotAction = activeTap
      ? 'wave'
      : isSpeaking && action === 'idle'
        ? 'talk'
        : action;
    const effectiveEmotion: RobotEmotion = activeTap ? 'excited' : emotion;
    const targetPose = AR_POSES[effectiveEmotion] || AR_POSES.neutral;

    // Smooth facial pose damping
    const k = 7.5;
    currentPose.leftBrowY = damp(currentPose.leftBrowY, targetPose.leftBrowY, k, safeDt);
    currentPose.rightBrowY = damp(currentPose.rightBrowY, targetPose.rightBrowY, k, safeDt);
    currentPose.leftBrowRot = damp(currentPose.leftBrowRot, targetPose.leftBrowRot, k, safeDt);
    currentPose.rightBrowRot = damp(currentPose.rightBrowRot, targetPose.rightBrowRot, k, safeDt);
    currentPose.upperLidRest = damp(currentPose.upperLidRest, targetPose.upperLidRest, k, safeDt);
    currentPose.lowerLidLift = damp(currentPose.lowerLidLift, targetPose.lowerLidLift, k, safeDt);
    currentPose.pupilScale = damp(currentPose.pupilScale, targetPose.pupilScale, k, safeDt);
    currentPose.mouthWidth = damp(currentPose.mouthWidth, targetPose.mouthWidth, k, safeDt);
    currentPose.upperLipY = damp(currentPose.upperLipY, targetPose.upperLipY, k, safeDt);
    currentPose.lowerLipY = damp(currentPose.lowerLipY, targetPose.lowerLipY, k, safeDt);
    currentPose.upperArc = damp(currentPose.upperArc, targetPose.upperArc, k, safeDt);
    currentPose.lowerArc = damp(currentPose.lowerArc, targetPose.lowerArc, k, safeDt);
    currentPose.mouthSkew = damp(currentPose.mouthSkew, targetPose.mouthSkew, k, safeDt);
    currentPose.cheekGlow = damp(currentPose.cheekGlow, targetPose.cheekGlow, k, safeDt);
    currentPose.headTiltZ = damp(currentPose.headTiltZ, targetPose.headTiltZ, k, safeDt);
    currentPose.headPitchX = damp(currentPose.headPitchX, targetPose.headPitchX, k, safeDt);

    // Periodic natural blink
    blinkTimer -= safeDt;
    if (blinkTimer <= 0) {
      blinkTimer = 2.6 + Math.random() * 3.1;
      blinkPhase = 1;
    }
    blinkPhase = damp(blinkPhase, 0, blinkPhase > 0.45 ? 18 : 11, safeDt);
    const lidClose = THREE.MathUtils.clamp(currentPose.upperLidRest + blinkPhase * 1.18, -0.25, 1.18);

    leftUpperPivot.rotation.x = -0.95 + lidClose * 1.05;
    rightUpperPivot.rotation.x = -0.95 + lidClose * 1.05;
    leftLowerPivot.rotation.x = 0.72 - currentPose.lowerLidLift * 0.45;
    rightLowerPivot.rotation.x = 0.72 - currentPose.lowerLidLift * 0.45;

    leftPupil.scale.setScalar(currentPose.pupilScale);
    rightPupil.scale.setScalar(currentPose.pupilScale);

    // Subtle eye glance during thinking/idle
    const glanceX =
      effectiveAction === 'think' ? 0.045 : Math.sin(elapsed * 0.7) * 0.015;
    const glanceY = effectiveAction === 'think' ? 0.032 : Math.cos(elapsed * 0.55) * 0.008;
    leftPupil.position.x = glanceX;
    rightPupil.position.x = glanceX;
    leftPupil.position.y = glanceY;
    rightPupil.position.y = glanceY;

    leftBrow.position.y = currentPose.leftBrowY;
    rightBrow.position.y = currentPose.rightBrowY;
    leftBrow.rotation.z = Math.PI / 2 + currentPose.leftBrowRot;
    rightBrow.rotation.z = Math.PI / 2 + currentPose.rightBrowRot;
    cheekMat.opacity = currentPose.cheekGlow * 0.75;

    // Speech amplitude smoothing + natural jaw rhythm
    const speechTarget = isSpeaking ? THREE.MathUtils.clamp(speechLevel, 0.14, 1) : 0;
    smoothSpeech = damp(smoothSpeech, speechTarget, isSpeaking ? 20 : 10, safeDt);
    smoothRoundness = damp(smoothRoundness, speechRoundness, 12, safeDt);
    const syllable = isSpeaking
      ? Math.max(0, 0.55 + Math.sin(elapsed * 18.5) * 0.45) * smoothSpeech
      : 0;

    const mouthOpen = syllable * 0.088;
    const lipWidth = currentPose.mouthWidth * (1 - smoothRoundness * 0.24 * smoothSpeech);
    upperLip.updateCurve(
      lipWidth,
      currentPose.upperLipY + mouthOpen * 0.32,
      currentPose.upperArc,
      0.03,
      0.025,
      currentPose.mouthSkew,
      true,
    );
    lowerLip.updateCurve(
      lipWidth * 0.96,
      currentPose.lowerLipY - mouthOpen * 0.85,
      currentPose.lowerArc,
      0.032,
      0.022,
      currentPose.mouthSkew * 0.6,
      false,
    );
    mouthCavity.scale.set(
      Math.max(0.55, lipWidth * 3.8),
      Math.max(0.18, 0.24 + mouthOpen * 9.5),
      1,
    );

    // Body animation targets based on active action
    let hipsY = 1.32 + Math.sin(elapsed * 2.1) * 0.022;
    let torsoPitch = Math.sin(elapsed * 1.4) * 0.02;
    let torsoYaw = Math.sin(elapsed * 0.65) * 0.05;
    let torsoRoll = 0;

    let lShoulderX = 0.08;
    let lShoulderZ = -0.14;
    let lElbowX = -0.22;
    let lWristZ = 0;

    let rShoulderX = 0.08;
    let rShoulderZ = 0.14;
    let rElbowX = -0.22;
    let rWristZ = 0;

    let lHipX = 0;
    let lKneeX = 0;
    let lAnkleX = 0;
    let rHipX = 0;
    let rKneeX = 0;
    let rAnkleX = 0;

    let headYaw = Math.sin(elapsed * 0.72) * 0.07;
    let headPitch = currentPose.headPitchX + Math.sin(elapsed * 1.2) * 0.025;
    let headRoll = currentPose.headTiltZ;

    if (effectiveAction === 'wave') {
      hipsY = 1.32 + Math.abs(Math.sin(elapsed * 4.5)) * 0.035;
      torsoRoll = -0.05;
      rShoulderX = -0.35;
      rShoulderZ = 2.18;
      rElbowX = -0.45 - Math.sin(elapsed * 10.5) * 0.34;
      rWristZ = Math.sin(elapsed * 10.5) * 0.32;
      lShoulderZ = -0.28;
      headRoll = 0.09;
      headYaw = Math.sin(elapsed * 2.2) * 0.08;
    } else if (effectiveAction === 'walk') {
      const stride = Math.sin(elapsed * 5.2);
      const absStride = Math.abs(Math.cos(elapsed * 5.2));
      hipsY = 1.28 + absStride * 0.07;
      torsoRoll = stride * 0.045;
      torsoYaw = -stride * 0.12;
      torsoPitch = 0.06;

      lHipX = stride * 0.42;
      lKneeX = Math.max(0, -stride) * 0.56;
      lAnkleX = -lHipX * 0.35 - lKneeX * 0.3;

      rHipX = -stride * 0.42;
      rKneeX = Math.max(0, stride) * 0.56;
      rAnkleX = -rHipX * 0.35 - rKneeX * 0.3;

      lShoulderX = -stride * 0.46;
      lElbowX = -0.32 - Math.max(0, -stride) * 0.25;
      rShoulderX = stride * 0.46;
      rElbowX = -0.32 - Math.max(0, stride) * 0.25;
      headPitch = -0.04;
    } else if (effectiveAction === 'think') {
      hipsY = 1.31 + Math.sin(elapsed * 1.4) * 0.014;
      torsoPitch = 0.05;
      rShoulderX = -1.18;
      rShoulderZ = 0.24;
      rElbowX = -1.42;
      lShoulderX = -0.18;
      lShoulderZ = -0.3;
      lElbowX = -0.68;
      headRoll = -0.15;
      headPitch = -0.08;
      headYaw = 0.12;
    } else if (effectiveAction === 'talk') {
      const g = Math.sin(elapsed * 4.4);
      const g2 = Math.cos(elapsed * 3.1);
      torsoPitch = 0.03 + syllable * 0.04;
      lShoulderX = -0.38 - Math.abs(g) * 0.28;
      lShoulderZ = -0.26;
      lElbowX = -0.78 - g * 0.22;
      rShoulderX = -0.45 - Math.abs(g2) * 0.32;
      rShoulderZ = 0.28;
      rElbowX = -0.82 + g2 * 0.24;
      headPitch += Math.sin(elapsed * 6.0) * 0.05 * smoothSpeech;
      headYaw += Math.sin(elapsed * 2.4) * 0.06;
    } else if (effectiveAction === 'happy') {
      const bounce = Math.abs(Math.sin(elapsed * 6.2));
      hipsY = 1.32 + bounce * 0.12;
      torsoPitch = -0.06;
      lShoulderZ = -2.25 - bounce * 0.2;
      lElbowX = -0.25;
      rShoulderZ = 2.25 + bounce * 0.2;
      rElbowX = -0.25;
      lHipX = -bounce * 0.14;
      lKneeX = bounce * 0.28;
      rHipX = -bounce * 0.14;
      rKneeX = bounce * 0.28;
      headPitch = -0.12;
    }

    // Damped joint updates
    const j = 9.0;
    hipsGroup.position.y = damp(hipsGroup.position.y, hipsY, j, safeDt);
    torsoGroup.rotation.x = damp(torsoGroup.rotation.x, torsoPitch, j, safeDt);
    torsoGroup.rotation.y = damp(torsoGroup.rotation.y, torsoYaw, j, safeDt);
    torsoGroup.rotation.z = damp(torsoGroup.rotation.z, torsoRoll, j, safeDt);

    leftArm.shoulder.rotation.x = damp(leftArm.shoulder.rotation.x, lShoulderX, j, safeDt);
    leftArm.shoulder.rotation.z = damp(leftArm.shoulder.rotation.z, lShoulderZ, j, safeDt);
    leftArm.elbow.rotation.x = damp(leftArm.elbow.rotation.x, lElbowX, j, safeDt);
    leftArm.wrist.rotation.z = damp(leftArm.wrist.rotation.z, lWristZ, j, safeDt);

    rightArm.shoulder.rotation.x = damp(rightArm.shoulder.rotation.x, rShoulderX, j, safeDt);
    rightArm.shoulder.rotation.z = damp(rightArm.shoulder.rotation.z, rShoulderZ, j, safeDt);
    rightArm.elbow.rotation.x = damp(rightArm.elbow.rotation.x, rElbowX, j, safeDt);
    rightArm.wrist.rotation.z = damp(rightArm.wrist.rotation.z, rWristZ, j, safeDt);

    leftLeg.hip.rotation.x = damp(leftLeg.hip.rotation.x, lHipX, j, safeDt);
    leftLeg.knee.rotation.x = damp(leftLeg.knee.rotation.x, lKneeX, j, safeDt);
    leftLeg.ankle.rotation.x = damp(leftLeg.ankle.rotation.x, lAnkleX, j, safeDt);

    rightLeg.hip.rotation.x = damp(rightLeg.hip.rotation.x, rHipX, j, safeDt);
    rightLeg.knee.rotation.x = damp(rightLeg.knee.rotation.x, rKneeX, j, safeDt);
    rightLeg.ankle.rotation.x = damp(rightLeg.ankle.rotation.x, rAnkleX, j, safeDt);

    headGroup.rotation.y = damp(headGroup.rotation.y, headYaw, 8.5, safeDt);
    headGroup.rotation.x = damp(headGroup.rotation.x, headPitch, 8.5, safeDt);
    headGroup.rotation.z = damp(headGroup.rotation.z, headRoll, 8.5, safeDt);

    // Subtle antenna bob + chest core pulse synced with speech
    antennaGroup.rotation.z = Math.sin(elapsed * 2.8) * 0.06;
    antennaGroup.rotation.x = Math.cos(elapsed * 2.1) * 0.04;
    cyanGlowMat.emissiveIntensity = isSpeaking
      ? 1.15 + smoothSpeech * 0.9
      : 0.92 + Math.sin(elapsed * 2.5) * 0.16;
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    hitProxy,
    triggerTapReaction,
    update,
    dispose,
  };
}
