import * as THREE from 'three';
import {
  Gender,
  HUMANOID_BONE_NAMES,
  HumanoidBoneName,
} from './types';

export type MeshPartTag =
  | 'torso'
  | 'head'
  | 'eyeL'
  | 'eyeR'
  | 'armL'
  | 'armR'
  | 'legL'
  | 'legR'
  | 'hair'
  | 'hat'
  | 'cloth'
  | 'fingerL_0'
  | 'fingerL_1'
  | 'fingerL_2'
  | 'fingerL_3'
  | 'fingerL_4'
  | 'fingerR_0'
  | 'fingerR_1'
  | 'fingerR_2'
  | 'fingerR_3'
  | 'fingerR_4';

export interface JointPositions {
  hipX: number;
  hipY: number;
  hipZ: number;
  kneeX: number;
  kneeY: number;
  kneeZ: number;
  ankleX: number;
  ankleY: number;
  ankleZ: number;
  shoulderX: number;
  shoulderY: number;
  shoulderZ: number;
  elbowX: number;
  elbowY: number;
  elbowZ: number;
  wristX: number;
  wristY: number;
  wristZ: number;
  neckY: number;
  headY: number;
  eyeX: number;
  eyeY: number;
  eyeZ: number;
}

export function getJointPositions(gender: Gender): JointPositions {
  const isF = gender === 'female';
  return {
    hipX: isF ? 0.098 : 0.096,
    hipY: isF ? 0.91 : 0.95,
    hipZ: 0,
    kneeX: isF ? 0.092 : 0.096,
    kneeY: isF ? 0.48 : 0.50,
    kneeZ: 0.012,
    ankleX: isF ? 0.088 : 0.092,
    ankleY: isF ? 0.078 : 0.082,
    ankleZ: -0.008,
    shoulderX: isF ? 0.174 : 0.202,
    shoulderY: isF ? 1.385 : 1.445,
    shoulderZ: -0.010,
    elbowX: isF ? 0.305 : 0.345,
    elbowY: isF ? 1.155 : 1.205,
    elbowZ: -0.032,
    wristX: isF ? 0.435 : 0.485,
    wristY: isF ? 0.935 : 0.975,
    wristZ: 0.025,
    neckY: isF ? 1.485 : 1.545,
    headY: isF ? 1.566 : 1.642,
    eyeX: isF ? 0.031 : 0.033,
    eyeY: isF ? 1.585 : 1.662,
    eyeZ: isF ? 0.084 : 0.090,
  };
}

export interface FingerSkeletonPositions {
  mcp: THREE.Vector3;
  pip: THREE.Vector3;
  dip: THREE.Vector3;
  tip: THREE.Vector3;
  dir: THREE.Vector3;
}

export interface HandSkeletonKinematics {
  scaleM: number;
  wr: THREE.Vector3;
  T: THREE.Vector3;
  N_palm: THREE.Vector3;
  B_right: THREE.Vector3;
  B_radial: THREE.Vector3;
  fingers: FingerSkeletonPositions[];
  thumb: {
    root: THREE.Vector3;
    mcp: THREE.Vector3;
    ip: THREE.Vector3;
    tip: THREE.Vector3;
  };
}

export function computeHandSkeletonKinematics(
  gender: Gender,
  side: 1 | -1,
): HandSkeletonKinematics {
  const isF = gender === 'female';
  const j = getJointPositions(gender);
  const scaleM = isF ? 0.88 : 1.0;

  const el = new THREE.Vector3(side * j.elbowX, j.elbowY, j.elbowZ);
  const wr = new THREE.Vector3(side * j.wristX, j.wristY, j.wristZ);
  const T = new THREE.Vector3().subVectors(wr, el).normalize();
  const palmFaceTarget = new THREE.Vector3(-side * 0.88, -0.26, 0.39).normalize();
  const N_palm = palmFaceTarget.clone().addScaledVector(T, -palmFaceTarget.dot(T)).normalize();
  const B_right = new THREE.Vector3().crossVectors(T, N_palm).normalize();
  const B_radial = B_right.z >= 0 ? B_right.clone() : B_right.clone().negate();

  const fingerSpecs = [
    { bOff: 0.029 * scaleM, tOff: 0.002 * scaleM, len: 0.072 * scaleM, splay: 0.055, curl: 0.18 },
    { bOff: 0.010 * scaleM, tOff: 0.005 * scaleM, len: 0.080 * scaleM, splay: 0.005, curl: 0.24 },
    { bOff: -0.010 * scaleM, tOff: 0.001 * scaleM, len: 0.074 * scaleM, splay: -0.040, curl: 0.30 },
    { bOff: -0.028 * scaleM, tOff: -0.007 * scaleM, len: 0.058 * scaleM, splay: -0.095, curl: 0.37 },
  ];

  const fingers: FingerSkeletonPositions[] = fingerSpecs.map((f) => {
    const dir = T.clone().addScaledVector(B_radial, f.splay).normalize();
    const mcp = wr
      .clone()
      .addScaledVector(T, 0.082 * scaleM + f.tOff)
      .addScaledVector(B_radial, f.bOff)
      .addScaledVector(N_palm, -0.001 * scaleM);
    const pip = mcp.clone().addScaledVector(dir, f.len * 0.45).addScaledVector(N_palm, f.len * f.curl * 0.24);
    const dip = pip.clone().addScaledVector(dir, f.len * 0.32).addScaledVector(N_palm, f.len * f.curl * 0.44);
    const tip = dip.clone().addScaledVector(dir, f.len * 0.23).addScaledVector(N_palm, f.len * f.curl * 0.44);
    return { mcp, pip, dip, tip, dir };
  });

  const thumbRoot = wr
    .clone()
    .addScaledVector(T, 0.018 * scaleM)
    .addScaledVector(B_radial, 0.023 * scaleM)
    .addScaledVector(N_palm, 0.006 * scaleM);
  const thumbDir1 = T.clone().multiplyScalar(0.74).addScaledVector(B_radial, 0.58).addScaledVector(N_palm, 0.33).normalize();
  const thumbDir2 = T.clone().multiplyScalar(0.88).addScaledVector(B_radial, 0.28).addScaledVector(N_palm, 0.38).normalize();
  const thumbMcp = thumbRoot.clone().addScaledVector(thumbDir1, 0.031 * scaleM);
  const thumbIp = thumbMcp.clone().addScaledVector(thumbDir1, 0.024 * scaleM).addScaledVector(thumbDir2, 0.007 * scaleM);
  const thumbTip = thumbIp.clone().addScaledVector(thumbDir2, 0.026 * scaleM);

  return {
    scaleM,
    wr,
    T,
    N_palm,
    B_right,
    B_radial,
    fingers,
    thumb: { root: thumbRoot, mcp: thumbMcp, ip: thumbIp, tip: thumbTip },
  };
}

export interface HumanoidRigResult {
  rootBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  bonesByName: Record<HumanoidBoneName, THREE.Bone>;
  boneIndexByName: Record<HumanoidBoneName, number>;
}

interface BoneSpec {
  parent: HumanoidBoneName | null;
  worldPos: THREE.Vector3;
}

function getRigBoneSpecs(gender: Gender): Record<HumanoidBoneName, BoneSpec> {
  const isF = gender === 'female';
  const j = getJointPositions(gender);
  const yStart = isF ? 0.77 : 0.81;
  const yTop = isF ? 1.520 : 1.588;
  const span = yTop - yStart;
  const hkL = computeHandSkeletonKinematics(gender, 1);
  const hkR = computeHandSkeletonKinematics(gender, -1);

  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const specs: Record<HumanoidBoneName, BoneSpec> = {
    Hips: { parent: null, worldPos: v(0, j.hipY, j.hipZ) },
    Spine: { parent: 'Hips', worldPos: v(0, yStart + span * 0.22, 0) },
    Spine1: { parent: 'Spine', worldPos: v(0, yStart + span * 0.42, 0) },
    Chest: { parent: 'Spine1', worldPos: v(0, yStart + span * 0.62, 0) },
    UpperChest: { parent: 'Chest', worldPos: v(0, yStart + span * 0.78, 0) },
    Neck: { parent: 'UpperChest', worldPos: v(0, j.neckY, -0.004) },
    NeckUpper: { parent: 'Neck', worldPos: v(0, j.neckY + 0.042, 0) },
    Head: { parent: 'NeckUpper', worldPos: v(0, j.headY, 0.004) },
    Jaw: { parent: 'Head', worldPos: v(0, j.headY - 0.045, 0.025) },
    LeftEye: { parent: 'Head', worldPos: v(j.eyeX, j.eyeY, j.eyeZ) },
    RightEye: { parent: 'Head', worldPos: v(-j.eyeX, j.eyeY, j.eyeZ) },
    LeftBrow: { parent: 'Head', worldPos: v(j.eyeX, j.eyeY + 0.020, j.eyeZ + 0.004) },
    RightBrow: { parent: 'Head', worldPos: v(-j.eyeX, j.eyeY + 0.020, j.eyeZ + 0.004) },
    LeftEyelid: { parent: 'Head', worldPos: v(j.eyeX, j.eyeY + 0.005, j.eyeZ + 0.002) },
    RightEyelid: { parent: 'Head', worldPos: v(-j.eyeX, j.eyeY + 0.005, j.eyeZ + 0.002) },
    LeftPec: { parent: 'Chest', worldPos: v(0.065, yStart + span * 0.62, 0.085) },
    RightPec: { parent: 'Chest', worldPos: v(-0.065, yStart + span * 0.62, 0.085) },
    BackRigSocket: { parent: 'Chest', worldPos: v(0, yStart + span * 0.64, -0.115) },

    LeftShoulder: { parent: 'UpperChest', worldPos: v(j.shoulderX * 0.56, j.shoulderY - 0.017, j.shoulderZ) },
    LeftUpperArm: { parent: 'LeftShoulder', worldPos: v(j.shoulderX * 0.90, j.shoulderY - 0.013, j.shoulderZ) },
    LeftUpperArmTwist: {
      parent: 'LeftUpperArm',
      worldPos: v(
        THREE.MathUtils.lerp(j.shoulderX * 0.90, j.elbowX, 0.5),
        THREE.MathUtils.lerp(j.shoulderY - 0.013, j.elbowY, 0.5),
        THREE.MathUtils.lerp(j.shoulderZ, j.elbowZ, 0.5),
      ),
    },
    LeftLowerArm: { parent: 'LeftUpperArm', worldPos: v(j.elbowX, j.elbowY, j.elbowZ) },
    LeftLowerArmTwist: {
      parent: 'LeftLowerArm',
      worldPos: v(
        THREE.MathUtils.lerp(j.elbowX, j.wristX, 0.5),
        THREE.MathUtils.lerp(j.elbowY, j.wristY, 0.5),
        THREE.MathUtils.lerp(j.elbowZ, j.wristZ, 0.5),
      ),
    },
    LeftHand: { parent: 'LeftLowerArm', worldPos: v(j.wristX, j.wristY, j.wristZ) },
    WeaponGripL: {
      parent: 'LeftHand',
      worldPos: hkL.wr.clone().addScaledVector(hkL.T, 0.048 * hkL.scaleM).addScaledVector(hkL.N_palm, 0.018 * hkL.scaleM),
    },

    RightShoulder: { parent: 'UpperChest', worldPos: v(-j.shoulderX * 0.56, j.shoulderY - 0.017, j.shoulderZ) },
    RightUpperArm: { parent: 'RightShoulder', worldPos: v(-j.shoulderX * 0.90, j.shoulderY - 0.013, j.shoulderZ) },
    RightUpperArmTwist: {
      parent: 'RightUpperArm',
      worldPos: v(
        THREE.MathUtils.lerp(-j.shoulderX * 0.90, -j.elbowX, 0.5),
        THREE.MathUtils.lerp(j.shoulderY - 0.013, j.elbowY, 0.5),
        THREE.MathUtils.lerp(j.shoulderZ, j.elbowZ, 0.5),
      ),
    },
    RightLowerArm: { parent: 'RightUpperArm', worldPos: v(-j.elbowX, j.elbowY, j.elbowZ) },
    RightLowerArmTwist: {
      parent: 'RightLowerArm',
      worldPos: v(
        THREE.MathUtils.lerp(-j.elbowX, -j.wristX, 0.5),
        THREE.MathUtils.lerp(j.elbowY, j.wristY, 0.5),
        THREE.MathUtils.lerp(j.elbowZ, j.wristZ, 0.5),
      ),
    },
    RightHand: { parent: 'RightLowerArm', worldPos: v(-j.wristX, j.wristY, j.wristZ) },
    WeaponGripR: {
      parent: 'RightHand',
      worldPos: hkR.wr.clone().addScaledVector(hkR.T, 0.048 * hkR.scaleM).addScaledVector(hkR.N_palm, 0.018 * hkR.scaleM),
    },

    LeftThumb1: { parent: 'LeftHand', worldPos: hkL.thumb.root.clone() },
    LeftThumb2: { parent: 'LeftThumb1', worldPos: hkL.thumb.mcp.clone() },
    LeftThumb3: { parent: 'LeftThumb2', worldPos: hkL.thumb.ip.clone() },
    LeftIndex1: { parent: 'LeftHand', worldPos: hkL.fingers[0].mcp.clone() },
    LeftIndex2: { parent: 'LeftIndex1', worldPos: hkL.fingers[0].pip.clone() },
    LeftIndex3: { parent: 'LeftIndex2', worldPos: hkL.fingers[0].dip.clone() },
    LeftMiddle1: { parent: 'LeftHand', worldPos: hkL.fingers[1].mcp.clone() },
    LeftMiddle2: { parent: 'LeftMiddle1', worldPos: hkL.fingers[1].pip.clone() },
    LeftMiddle3: { parent: 'LeftMiddle2', worldPos: hkL.fingers[1].dip.clone() },
    LeftRing1: { parent: 'LeftHand', worldPos: hkL.fingers[2].mcp.clone() },
    LeftRing2: { parent: 'LeftRing1', worldPos: hkL.fingers[2].pip.clone() },
    LeftRing3: { parent: 'LeftRing2', worldPos: hkL.fingers[2].dip.clone() },
    LeftPinky1: { parent: 'LeftHand', worldPos: hkL.fingers[3].mcp.clone() },
    LeftPinky2: { parent: 'LeftPinky1', worldPos: hkL.fingers[3].pip.clone() },
    LeftPinky3: { parent: 'LeftPinky2', worldPos: hkL.fingers[3].dip.clone() },

    RightThumb1: { parent: 'RightHand', worldPos: hkR.thumb.root.clone() },
    RightThumb2: { parent: 'RightThumb1', worldPos: hkR.thumb.mcp.clone() },
    RightThumb3: { parent: 'RightThumb2', worldPos: hkR.thumb.ip.clone() },
    RightIndex1: { parent: 'RightHand', worldPos: hkR.fingers[0].mcp.clone() },
    RightIndex2: { parent: 'RightIndex1', worldPos: hkR.fingers[0].pip.clone() },
    RightIndex3: { parent: 'RightIndex2', worldPos: hkR.fingers[0].dip.clone() },
    RightMiddle1: { parent: 'RightHand', worldPos: hkR.fingers[1].mcp.clone() },
    RightMiddle2: { parent: 'RightMiddle1', worldPos: hkR.fingers[1].pip.clone() },
    RightMiddle3: { parent: 'RightMiddle2', worldPos: hkR.fingers[1].dip.clone() },
    RightRing1: { parent: 'RightHand', worldPos: hkR.fingers[2].mcp.clone() },
    RightRing2: { parent: 'RightRing1', worldPos: hkR.fingers[2].pip.clone() },
    RightRing3: { parent: 'RightRing2', worldPos: hkR.fingers[2].dip.clone() },
    RightPinky1: { parent: 'RightHand', worldPos: hkR.fingers[3].mcp.clone() },
    RightPinky2: { parent: 'RightPinky1', worldPos: hkR.fingers[3].pip.clone() },
    RightPinky3: { parent: 'RightPinky2', worldPos: hkR.fingers[3].dip.clone() },

    LeftUpperLeg: { parent: 'Hips', worldPos: v(j.hipX, j.hipY, j.hipZ) },
    LeftUpperLegTwist: {
      parent: 'LeftUpperLeg',
      worldPos: v(THREE.MathUtils.lerp(j.hipX, j.kneeX, 0.5), THREE.MathUtils.lerp(j.hipY, j.kneeY, 0.5), j.kneeZ * 0.5),
    },
    LeftLowerLeg: { parent: 'LeftUpperLeg', worldPos: v(j.kneeX, j.kneeY, j.kneeZ) },
    LeftLowerLegTwist: {
      parent: 'LeftLowerLeg',
      worldPos: v(THREE.MathUtils.lerp(j.kneeX, j.ankleX, 0.5), THREE.MathUtils.lerp(j.kneeY, j.ankleY, 0.5), THREE.MathUtils.lerp(j.kneeZ, j.ankleZ, 0.5)),
    },
    LeftFoot: { parent: 'LeftLowerLeg', worldPos: v(j.ankleX, j.ankleY, j.ankleZ) },
    LeftHeel: { parent: 'LeftFoot', worldPos: v(j.ankleX, 0.02, -0.048) },
    LeftToes: { parent: 'LeftFoot', worldPos: v(j.ankleX, 0.02, 0.115) },

    RightUpperLeg: { parent: 'Hips', worldPos: v(-j.hipX, j.hipY, j.hipZ) },
    RightUpperLegTwist: {
      parent: 'RightUpperLeg',
      worldPos: v(-THREE.MathUtils.lerp(j.hipX, j.kneeX, 0.5), THREE.MathUtils.lerp(j.hipY, j.kneeY, 0.5), j.kneeZ * 0.5),
    },
    RightLowerLeg: { parent: 'RightUpperLeg', worldPos: v(-j.kneeX, j.kneeY, j.kneeZ) },
    RightLowerLegTwist: {
      parent: 'RightLowerLeg',
      worldPos: v(-THREE.MathUtils.lerp(j.kneeX, j.ankleX, 0.5), THREE.MathUtils.lerp(j.kneeY, j.ankleY, 0.5), THREE.MathUtils.lerp(j.kneeZ, j.ankleZ, 0.5)),
    },
    RightFoot: { parent: 'RightLowerLeg', worldPos: v(-j.ankleX, j.ankleY, j.ankleZ) },
    RightHeel: { parent: 'RightFoot', worldPos: v(-j.ankleX, 0.02, -0.048) },
    RightToes: { parent: 'RightFoot', worldPos: v(-j.ankleX, 0.02, 0.115) },
  };

  return specs;
}

export function createHumanoidRig(gender: Gender): HumanoidRigResult {
  const specs = getRigBoneSpecs(gender);
  const bones: THREE.Bone[] = [];
  const bonesByName = {} as Record<HumanoidBoneName, THREE.Bone>;
  const boneIndexByName = {} as Record<HumanoidBoneName, number>;

  HUMANOID_BONE_NAMES.forEach((name, idx) => {
    const b = new THREE.Bone();
    b.name = name;
    bones.push(b);
    bonesByName[name] = b;
    boneIndexByName[name] = idx;
  });

  for (const name of HUMANOID_BONE_NAMES) {
    const spec = specs[name];
    const bone = bonesByName[name];
    if (spec.parent) {
      const parentBone = bonesByName[spec.parent];
      parentBone.add(bone);
      bone.position.copy(spec.worldPos).sub(specs[spec.parent].worldPos);
    } else {
      bone.position.copy(spec.worldPos);
    }
  }

  const rootBone = bonesByName.Hips;
  rootBone.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  return {
    rootBone,
    skeleton,
    bonesByName,
    boneIndexByName,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function segParam(
  px: number,
  py: number,
  pz: number,
  a: THREE.Vector3,
  b: THREE.Vector3,
): { t: number; along: number; len: number; dist: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  const len = Math.sqrt(lenSq) || 1;
  const t = clamp01(((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / (lenSq || 1));
  const dx = px - (a.x + abx * t);
  const dy = py - (a.y + aby * t);
  const dz = pz - (a.z + abz * t);
  return { t, along: t * len, len, dist: Math.hypot(dx, dy, dz) };
}

export function computeVertexSkinWeights(
  positions: Float32Array,
  partTags: MeshPartTag[],
  gender: Gender,
): { skinIndices: Uint16Array; skinWeights: Float32Array } {
  const vCount = positions.length / 3;
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const specs = getRigBoneSpecs(gender);
  const hkL = computeHandSkeletonKinematics(gender, 1);
  const hkR = computeHandSkeletonKinematics(gender, -1);
  const j = getJointPositions(gender);
  const yStart = gender === 'female' ? 0.77 : 0.81;
  const yTop = gender === 'female' ? 1.520 : 1.588;

  const idxOf = {} as Record<HumanoidBoneName, number>;
  HUMANOID_BONE_NAMES.forEach((n, i) => {
    idxOf[n] = i;
  });

  const write4 = (
    vi: number,
    i0: number,
    w0: number,
    i1 = 0,
    w1 = 0,
    i2 = 0,
    w2 = 0,
    i3 = 0,
    w3 = 0,
  ) => {
    const sum = w0 + w1 + w2 + w3 || 1;
    const o = vi * 4;
    skinIndices[o] = i0;
    skinIndices[o + 1] = i1;
    skinIndices[o + 2] = i2;
    skinIndices[o + 3] = i3;
    skinWeights[o] = w0 / sum;
    skinWeights[o + 1] = w1 / sum;
    skinWeights[o + 2] = w2 / sum;
    skinWeights[o + 3] = w3 / sum;
  };

  const assignTorso = (vi: number, y: number) => {
    const t = clamp01((y - yStart) / (yTop - yStart));
    if (t < 0.24) {
      const k = smooth(0.06, 0.24, t);
      write4(vi, idxOf.Hips, 1 - k, idxOf.Spine, k);
    } else if (t < 0.46) {
      const k = smooth(0.24, 0.46, t);
      write4(vi, idxOf.Spine, 1 - k, idxOf.Spine1, k);
    } else if (t < 0.66) {
      const k = smooth(0.46, 0.66, t);
      write4(vi, idxOf.Spine1, 1 - k, idxOf.Chest, k);
    } else if (t < 0.80) {
      const k = smooth(0.66, 0.80, t);
      write4(vi, idxOf.Chest, 1 - k, idxOf.UpperChest, k);
    } else if (t < 0.92) {
      const k = smooth(0.80, 0.92, t);
      write4(vi, idxOf.UpperChest, 1 - k, idxOf.Neck, k);
    } else {
      const k = smooth(0.92, 1.0, t);
      write4(vi, idxOf.Neck, 1 - k * 0.85, idxOf.Head, k * 0.85);
    }
  };

  const assignArm = (vi: number, x: number, y: number, z: number, side: 1 | -1) => {
    const pfx = side > 0 ? 'Left' : 'Right';
    const shIn = specs[`${pfx}Shoulder`].worldPos;
    const sh = specs[`${pfx}UpperArm`].worldPos;
    const el = specs[`${pfx}LowerArm`].worldPos;
    const wr = specs[`${pfx}Hand`].worldPos;

    const pShoulder = segParam(x, y, z, shIn, sh);
    const pUpper = segParam(x, y, z, sh, el);
    const pLower = segParam(x, y, z, el, wr);
    const hk = side > 0 ? hkL : hkR;
    const wristDist = (x - wr.x) * hk.T.x + (y - wr.y) * hk.T.y + (z - wr.z) * hk.T.z;

    if (wristDist >= 0.008) {
      write4(vi, idxOf[`${pfx}Hand`], 1);
      return;
    }

    if (wristDist >= -0.016) {
      const k = smooth(-0.016, 0.008, wristDist);
      write4(vi, idxOf[`${pfx}LowerArmTwist`], 1 - k, idxOf[`${pfx}Hand`], k);
      return;
    }

    if (pShoulder.along < pShoulder.len * 0.88 && pShoulder.dist <= pUpper.dist + 0.01) {
      const k = smooth(0.15, 0.90, pShoulder.t);
      write4(vi, idxOf.UpperChest, 1 - k * 0.65, idxOf[`${pfx}Shoulder`], k * 0.65);
      return;
    }

    if (pUpper.dist <= pLower.dist) {
      if (pUpper.t < 0.20) {
        const k = smooth(0.0, 0.20, pUpper.t);
        write4(vi, idxOf[`${pfx}Shoulder`], 1 - k, idxOf[`${pfx}UpperArm`], k);
      } else if (pUpper.t < 0.82) {
        const tw = smooth(0.25, 0.78, pUpper.t);
        write4(vi, idxOf[`${pfx}UpperArm`], 1 - tw * 0.55, idxOf[`${pfx}UpperArmTwist`], tw * 0.55);
      } else {
        const k = smooth(0.82, 1.0, pUpper.t);
        write4(vi, idxOf[`${pfx}UpperArm`], 1 - k * 0.45, idxOf[`${pfx}LowerArm`], k * 0.45);
      }
    } else {
      if (pLower.t < 0.16) {
        const k = smooth(0.0, 0.16, pLower.t);
        write4(vi, idxOf[`${pfx}UpperArm`], 0.55 * (1 - k), idxOf[`${pfx}LowerArm`], 0.45 + 0.55 * k);
      } else if (pLower.t < 0.85) {
        const tw = smooth(0.18, 0.80, pLower.t);
        write4(vi, idxOf[`${pfx}LowerArm`], 1 - tw * 0.82, idxOf[`${pfx}LowerArmTwist`], tw * 0.82);
      } else {
        const k = smooth(0.85, 1.0, pLower.t);
        write4(vi, idxOf[`${pfx}LowerArmTwist`], 1 - k, idxOf[`${pfx}Hand`], k);
      }
    }
  };

  const assignFinger = (
    vi: number,
    x: number,
    y: number,
    z: number,
    side: 1 | -1,
    fi: number,
  ) => {
    const pfx = side > 0 ? 'Left' : 'Right';
    const hk = side > 0 ? hkL : hkR;

    if (fi === 4) {
      const s1 = segParam(x, y, z, hk.thumb.root, hk.thumb.mcp);
      const s2 = segParam(x, y, z, hk.thumb.mcp, hk.thumb.ip);
      const s3 = segParam(x, y, z, hk.thumb.ip, hk.thumb.tip);
      const b1 = idxOf[`${pfx}Thumb1`];
      const b2 = idxOf[`${pfx}Thumb2`];
      const b3 = idxOf[`${pfx}Thumb3`];
      const hand = idxOf[`${pfx}Hand`];
      if (s1.dist <= s2.dist && s1.dist <= s3.dist) {
        if (s1.t < 0.25) write4(vi, hand, 1 - s1.t * 4, b1, s1.t * 4);
        else write4(vi, b1, 1);
      } else if (s2.dist <= s3.dist) {
        const k = smooth(0.0, 0.25, s2.t);
        write4(vi, b1, 1 - k, b2, k);
      } else {
        const k = smooth(0.0, 0.25, s3.t);
        write4(vi, b2, 1 - k, b3, k);
      }
      return;
    }

    const fNames = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
    const fn = fNames[fi];
    const fSpec = hk.fingers[fi];
    const s1 = segParam(x, y, z, fSpec.mcp, fSpec.pip);
    const s2 = segParam(x, y, z, fSpec.pip, fSpec.dip);
    const s3 = segParam(x, y, z, fSpec.dip, fSpec.tip);
    const b1 = idxOf[`${pfx}${fn}1` as HumanoidBoneName];
    const b2 = idxOf[`${pfx}${fn}2` as HumanoidBoneName];
    const b3 = idxOf[`${pfx}${fn}3` as HumanoidBoneName];
    const hand = idxOf[`${pfx}Hand`];

    if (s1.dist <= s2.dist && s1.dist <= s3.dist) {
      const k = smooth(0.0, 0.20, s1.t);
      write4(vi, hand, 1 - k, b1, k);
    } else if (s2.dist <= s3.dist) {
      const k = smooth(0.0, 0.22, s2.t);
      write4(vi, b1, 1 - k, b2, k);
    } else {
      const k = smooth(0.0, 0.22, s3.t);
      write4(vi, b2, 1 - k, b3, k);
    }
  };

  const assignLeg = (vi: number, y: number, z: number, side: 1 | -1) => {
    const pfx = side > 0 ? 'Left' : 'Right';
    if (y > j.hipY - 0.04) {
      const k = smooth(j.hipY - 0.04, j.hipY + 0.03, y);
      write4(vi, idxOf[`${pfx}UpperLeg`], 1 - k * 0.65, idxOf.Hips, k * 0.65);
    } else if (y >= j.kneeY) {
      const t = clamp01((j.hipY - y) / Math.max(0.1, j.hipY - j.kneeY));
      if (t > 0.85) {
        const k = smooth(0.85, 1.0, t);
        write4(vi, idxOf[`${pfx}UpperLeg`], 1 - k * 0.48, idxOf[`${pfx}LowerLeg`], k * 0.48);
      } else {
        const tw = smooth(0.25, 0.75, t);
        write4(vi, idxOf[`${pfx}UpperLeg`], 1 - tw * 0.4, idxOf[`${pfx}UpperLegTwist`], tw * 0.4);
      }
    } else if (y >= j.ankleY) {
      const t = clamp01((j.kneeY - y) / Math.max(0.1, j.kneeY - j.ankleY));
      if (t < 0.14) {
        const k = smooth(0.0, 0.14, t);
        write4(vi, idxOf[`${pfx}UpperLeg`], 0.52 * (1 - k), idxOf[`${pfx}LowerLeg`], 0.48 + 0.52 * k);
      } else if (t > 0.85) {
        const k = smooth(0.85, 1.0, t);
        write4(vi, idxOf[`${pfx}LowerLeg`], 1 - k * 0.85, idxOf[`${pfx}Foot`], k * 0.85);
      } else {
        const tw = smooth(0.25, 0.75, t);
        write4(vi, idxOf[`${pfx}LowerLeg`], 1 - tw * 0.45, idxOf[`${pfx}LowerLegTwist`], tw * 0.45);
      }
    } else {
      const toeW = smooth(0.085, 0.135, z);
      write4(vi, idxOf[`${pfx}Foot`], 1 - toeW, idxOf[`${pfx}Toes`], toeW);
    }
  };

  for (let vi = 0; vi < vCount; vi++) {
    const x = positions[vi * 3];
    const y = positions[vi * 3 + 1];
    const z = positions[vi * 3 + 2];
    const tag = partTags[vi];

    if (tag === 'torso') {
      assignTorso(vi, y);
    } else if (tag === 'head' || tag === 'hair' || tag === 'hat') {
      if (y < j.neckY + 0.03) {
        const k = smooth(j.neckY - 0.02, j.neckY + 0.05, y);
        write4(vi, idxOf.Neck, 1 - k, idxOf.Head, k);
      } else {
        write4(vi, idxOf.Head, 1);
      }
    } else if (tag === 'eyeL') {
      write4(vi, idxOf.LeftEye, 1);
    } else if (tag === 'eyeR') {
      write4(vi, idxOf.RightEye, 1);
    } else if (tag === 'armL') {
      assignArm(vi, x, y, z, 1);
    } else if (tag === 'armR') {
      assignArm(vi, x, y, z, -1);
    } else if (tag === 'legL') {
      assignLeg(vi, y, z, 1);
    } else if (tag === 'legR') {
      assignLeg(vi, y, z, -1);
    } else if (tag.startsWith('fingerL_')) {
      const fi = parseInt(tag.slice(8), 10) || 0;
      assignFinger(vi, x, y, z, 1, fi);
    } else if (tag.startsWith('fingerR_')) {
      const fi = parseInt(tag.slice(8), 10) || 0;
      assignFinger(vi, x, y, z, -1, fi);
    } else {
      // 'cloth': spatial fallback across torso, arms, and legs
      if (y >= j.hipY - 0.04) {
        if (Math.abs(x) > j.shoulderX * 0.85 && y > j.wristY - 0.12 && y < j.shoulderY + 0.08) {
          assignArm(vi, x, y, z, x >= 0 ? 1 : -1);
        } else {
          assignTorso(vi, y);
        }
      } else {
        assignLeg(vi, y, z, x >= 0 ? 1 : -1);
      }
    }
  }

  return { skinIndices, skinWeights };
}
