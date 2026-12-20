import * as THREE from 'three';
import {
  buildBaseCharacter,
  BuiltCharacter,
} from '../character/characterBuilder';
import {
  computeHandSkeletonKinematics,
  getJointPositions,
  HandSkeletonKinematics,
} from '../character/rig';
import {
  CharacterConfig,
  createEmptyLoadout,
  DEFAULT_MORPHS,
  HumanoidBoneName,
} from '../character/types';
import { computeHandFingerAngles, HandFingerAngles } from './handPose76';
import type { FirstPersonHandState } from './models';
import type { WeaponAssetTemplate } from './assets';
import type { FirearmId, WeaponId } from './types';

export interface CharacterRig76UpdateParams {
  dt: number;
  timeSec: number;
  mode: 'first_person' | 'third_person_foot' | 'hidden';
  camera: THREE.PerspectiveCamera;
  fpState: FirstPersonHandState;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  playerPitch: number;
  walkDist: number;
  speedRatio: number;
  isSprinting: boolean;
  grounded: boolean;
  airVelY: number;
  climbProgress: number;
  attackProgress: number;
  attackSide: number;
  reloadProgress: number;
  weapon: WeaponId;
  aiming: boolean;
  recoilKick: number;
  strafeInput: number;
}

export interface CharacterRig76Controller {
  root: THREE.Group;
  built: BuiltCharacter;
  setThirdPersonWeapons: (
    batProto: THREE.Group,
    crowbarProto: THREE.Group,
    firearms: Record<FirearmId, WeaponAssetTemplate>,
  ) => void;
  update: (params: CharacterRig76UpdateParams) => void;
  dispose: () => void;
}

const DEFAULT_HERO_CONFIG: CharacterConfig = {
  gender: 'male',
  skinToneId: 'warm',
  eyeColorId: 'hazel',
  baseFinish: 'underwear',
  morphs: { ...DEFAULT_MORPHS, bodyType: 'athletic', heightScale: 1.0 },
  hairStyle: 'short',
  beardStyle: 'stubble',
  mustacheStyle: 'none',
  hairColorHex: '#1e1a18',
  clothing: (() => {
    const c = createEmptyLoadout();
    c.shirt = { styleId: 'tshirt', colorHex: '#252a34', materialId: 'cotton' };
    c.pants = { styleId: 'jeans', colorHex: '#263a54', materialId: 'denim' };
    c.shoes = { styleId: 'sneakers', colorHex: '#1f232b', materialId: 'leather' };
    return c;
  })(),
};

// Scratch math objects to guarantee zero per-frame GC allocations
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();
const _qD = new THREE.Quaternion();
const _qE = new THREE.Quaternion();
const _mA = new THREE.Matrix4();
const _mB = new THREE.Matrix4();
const _invRootQuat = new THREE.Quaternion();
const _invRootMat = new THREE.Matrix4();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function buildHandAlignQuaternion(
  hk: HandSkeletonKinematics,
  charSide: 1 | -1,
): THREE.Quaternion {
  // Character hand rest basis (right-handed: B_right = cross(T, N_palm))
  _mA.makeBasis(hk.T, hk.N_palm, hk.B_right);
  _qA.setFromRotationMatrix(_mA);

  // Both hands have B_right = (-1, 0, 0) in wristPivot space:
  // Right (charSide=-1): B_right = +B_radial -> thumb at -X.
  // Left  (charSide=+1): B_right = -B_radial -> thumb at +X.
  void charSide;
  const targetB = _vA.set(-1, 0, 0);
  _vB.set(0, 0, -1); // T -> -Z
  _vC.set(0, -1, 0); // N_palm -> -Y
  _mB.makeBasis(_vB, _vC, targetB);
  _qB.setFromRotationMatrix(_mB);

  // qOffset maps character rest frame -> wristPivot frame: qOffset * qRest = qTarget
  return _qB.clone().multiply(_qA.clone().invert());
}

/**
 * Sets a bone's local orientation from a desired character-space rotation delta
 * around its rest identity frame, compensating for its parent's current rotation.
 */
function rotateBoneTowardLocalDir(
  bone: THREE.Bone,
  restDirChar: THREE.Vector3,
  targetDirChar: THREE.Vector3,
  parentWorldQuatChar: THREE.Quaternion,
  outWorldQuatChar: THREE.Quaternion,
): void {
  _vD.copy(targetDirChar).normalize();
  _qC.setFromUnitVectors(restDirChar, _vD); // char-space rotation taking restDir -> targetDir
  // local = parent^-1 * desiredChar
  _qD.copy(parentWorldQuatChar).invert().multiply(_qC);
  bone.quaternion.copy(_qD);
  outWorldQuatChar.copy(_qC);
}

/**
 * Analytical 2-bone limb IK solver operating in character-root space.
 * Drives UpperLimb -> LowerLimb cleanly toward `targetPosChar` with `poleDirChar` bend hint,
 * preserving natural limb lengths and keeping elbows/knees from ever flipping backward.
 */
function solveTwoBoneIKChar(
  upperBone: THREE.Bone,
  lowerBone: THREE.Bone,
  upperRestDir: THREE.Vector3,
  lowerRestDir: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  parentWorldQuatChar: THREE.Quaternion,
  shoulderPosChar: THREE.Vector3,
  targetPosChar: THREE.Vector3,
  poleDirChar: THREE.Vector3,
  outLowerWorldQuatChar: THREE.Quaternion,
): void {
  const toTarget = _vE.subVectors(targetPosChar, shoulderPosChar);
  const maxReach = (upperLen + lowerLen) * 0.992;
  const minReach = Math.max(0.06, Math.abs(upperLen - lowerLen) + 0.04);
  const rawDist = toTarget.length();
  const dist = clamp(rawDist, minReach, maxReach);
  const dir = rawDist > 1e-5 ? toTarget.multiplyScalar(1 / rawDist) : _vE.set(0, -1, 0);

  // Law of cosines for upper-limb pitch away from target ray
  const cosAngle = clamp(
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist),
    -1,
    1,
  );
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Orthonormal bend direction perpendicular to `dir` leaning toward `poleDirChar`
  const poleProj = _vF.copy(poleDirChar).addScaledVector(dir, -poleDirChar.dot(dir));
  if (poleProj.lengthSq() < 1e-5) {
    poleProj.set(0, -1, 0).addScaledVector(dir, dir.y);
  }
  poleProj.normalize();

  // Elbow / knee position in character space
  const midX = shoulderPosChar.x + dir.x * (upperLen * cosAngle) + poleProj.x * (upperLen * sinAngle);
  const midY = shoulderPosChar.y + dir.y * (upperLen * cosAngle) + poleProj.y * (upperLen * sinAngle);
  const midZ = shoulderPosChar.z + dir.z * (upperLen * cosAngle) + poleProj.z * (upperLen * sinAngle);

  const upperDir = new THREE.Vector3(midX - shoulderPosChar.x, midY - shoulderPosChar.y, midZ - shoulderPosChar.z).normalize();
  const tgtX = shoulderPosChar.x + dir.x * dist;
  const tgtY = shoulderPosChar.y + dir.y * dist;
  const tgtZ = shoulderPosChar.z + dir.z * dist;
  const lowerDir = new THREE.Vector3(tgtX - midX, tgtY - midY, tgtZ - midZ).normalize();

  const upperWorldQuat = new THREE.Quaternion();
  rotateBoneTowardLocalDir(upperBone, upperRestDir, upperDir, parentWorldQuatChar, upperWorldQuat);

  // Compute lower limb rotation relative to rotated upperRestDir -> lowerDir
  const restLowerAfterUpper = _vC.copy(lowerRestDir).applyQuaternion(upperWorldQuat);
  _qC.setFromUnitVectors(restLowerAfterUpper, lowerDir).multiply(upperWorldQuat);
  lowerBone.quaternion.copy(_qD.copy(upperWorldQuat).invert().multiply(_qC));
  outLowerWorldQuatChar.copy(_qC);
}

/**
 * Helper to compute a bone's resting world direction toward its child bone.
 */
function getRestDir(parent: THREE.Bone, child: THREE.Bone): THREE.Vector3 {
  const dir = child.position.clone();
  if (dir.lengthSq() < 1e-8) return new THREE.Vector3(0, -1, 0);
  return dir.normalize();
}

export function createCharacterRig76(opts: {
  isMobile: boolean;
  anisotropy: number;
}): CharacterRig76Controller {
  const atlasSize = opts.isMobile ? 512 : 1024;
  const built = buildBaseCharacter(DEFAULT_HERO_CONFIG, opts.anisotropy, atlasSize);
  // Subtle lower envMapIntensity keeps fingers, knuckles, and palm creases crisply shaded
  built.material.envMapIntensity = 0.36;
  built.material.bumpScale = 0.0028;
  const root = built.group;
  root.name = 'HeroRig76Root';

  // Ensure skinned meshes cast soft shadow in 3P and never disappear during extreme punch extensions
  const setMeshFlags = (obj: THREE.Object3D | null) => {
    if (!obj) return;
    obj.frustumCulled = false;
    if (obj instanceof THREE.SkinnedMesh) {
      obj.castShadow = !opts.isMobile;
      obj.receiveShadow = true;
    }
  };
  setMeshFlags(built.skinnedMesh);
  Object.values(built.modularMeshes).forEach((m) => setMeshFlags(m));

  // Build quick bone lookup dictionary
  const bones = {} as Record<HumanoidBoneName, THREE.Bone>;
  for (const b of built.skeleton.bones) {
    bones[b.name as HumanoidBoneName] = b;
  }

  const j = getJointPositions(DEFAULT_HERO_CONFIG.gender);
  const hkL = computeHandSkeletonKinematics(DEFAULT_HERO_CONFIG.gender, 1);
  const hkR = computeHandSkeletonKinematics(DEFAULT_HERO_CONFIG.gender, -1);

  // Precompute exact finger flexion axes (cross(T, N_palm) curls fingers INWARD into palm!)
  const flexAxisL = new THREE.Vector3().crossVectors(hkL.T, hkL.N_palm).normalize();
  const flexAxisR = new THREE.Vector3().crossVectors(hkR.T, hkR.N_palm).normalize();

  // Calibrated thumb opposition axes wrapping cleanly across curled index/middle knuckles
  const computeThumbAxes = (hk: HandSkeletonKinematics) => {
    const d1 = new THREE.Vector3().subVectors(hk.thumb.mcp, hk.thumb.root).normalize();
    const d2 = new THREE.Vector3().subVectors(hk.thumb.ip, hk.thumb.mcp).normalize();
    const acrossFingers = hk.N_palm.clone().multiplyScalar(0.42).addScaledVector(hk.B_radial, -0.90).normalize();
    return {
      axis1: new THREE.Vector3().crossVectors(d1, acrossFingers).normalize(),
      axis2: new THREE.Vector3().crossVectors(d2, acrossFingers).normalize(),
    };
  };
  const thumbAxesL = computeThumbAxes(hkL);
  const thumbAxesR = computeThumbAxes(hkR);

  const handOffsetL = buildHandAlignQuaternion(hkL, 1);
  const handOffsetR = buildHandAlignQuaternion(hkR, -1);

  // Rest left-hand orthonormal basis inverse for exact 3P two-hand forend IK
  _mA.makeBasis(hkL.T, hkL.N_palm, hkL.B_right);
  const qRestHandLInv = new THREE.Quaternion().setFromRotationMatrix(_mA).invert();

  // Exact WeaponGripR mounting bases in RightHand space:
  // 1) Firearms (OBJ template: -Z barrel fwd, +Y sights up, +X gun right):
  //    Barrel aims forward along forearm+thumb cant (~18 deg up from T), sights up along +B_radial, right side -N_palm
  const gunFwdR = new THREE.Vector3()
    .addScaledVector(hkR.T, 0.95)
    .addScaledVector(hkR.B_radial, 0.31)
    .normalize();
  const gunZ = gunFwdR.clone().negate();
  const gunX = new THREE.Vector3().crossVectors(hkR.B_radial, gunZ).normalize();
  const gunY = new THREE.Vector3().crossVectors(gunZ, gunX).normalize();
  _mA.makeBasis(gunX, gunY, gunZ);
  const qMountGun = new THREE.Quaternion().setFromRotationMatrix(_mA);
  const qMountGunInv = qMountGun.clone().invert();
  const gunSeatOffset = new THREE.Vector3()
    .addScaledVector(hkR.B_radial, 0.008)
    .addScaledVector(hkR.T, 0.006)
    .addScaledVector(hkR.N_palm, 0.010);

  // 2) Melee (bat / crowbar: +Y shaft up, -Z front claw/face):
  //    Shaft erupts up-forward through thumb/index web, front claw faces forward along hkR.T
  const meleeY = new THREE.Vector3()
    .addScaledVector(hkR.B_radial, 0.80)
    .addScaledVector(hkR.T, 0.60)
    .normalize();
  const meleeZnegTarget = hkR.T.clone().negate();
  const meleeX = new THREE.Vector3().crossVectors(meleeY, meleeZnegTarget).normalize();
  const meleeZ = new THREE.Vector3().crossVectors(meleeX, meleeY).normalize();
  _mA.makeBasis(meleeX, meleeY, meleeZ);
  const qMountMelee = new THREE.Quaternion().setFromRotationMatrix(_mA);
  const qMountMeleeInv = qMountMelee.clone().invert();
  const meleeSeatOffset = new THREE.Vector3()
    .addScaledVector(hkR.B_radial, -0.004)
    .addScaledVector(hkR.N_palm, 0.010);

  // Precompute arm lengths & resting unit vectors
  const upperArmRestL = getRestDir(bones.LeftUpperArm, bones.LeftLowerArm);
  const lowerArmRestL = getRestDir(bones.LeftLowerArm, bones.LeftHand);
  const upperArmRestR = getRestDir(bones.RightUpperArm, bones.RightLowerArm);
  const lowerArmRestR = getRestDir(bones.RightLowerArm, bones.RightHand);
  const upperArmLenL = bones.LeftLowerArm.position.length();
  const lowerArmLenL = bones.LeftHand.position.length();
  const upperArmLenR = bones.RightLowerArm.position.length();
  const lowerArmLenR = bones.RightHand.position.length();
  // Exact A-pose outward flare angle (radians from vertical -Y) so 3P arms drop naturally to sides
  const armRestFlareRad = Math.atan2(
    Math.abs(upperArmRestL.x),
    Math.max(0.05, -upperArmRestL.y),
  );
  const naturalHangAdduct = Math.max(0.28, armRestFlareRad - 0.14);

  // Third-person weapon grip holder (mounted on WeaponGripR bone)
  const tpWeaponHolder = new THREE.Group();
  tpWeaponHolder.name = 'TPWeaponHolder';
  bones.WeaponGripR.add(tpWeaponHolder);
  const tpWeaponMeshes: Partial<Record<WeaponId, THREE.Group>> = {};
  const tpForendSockets: Partial<Record<FirearmId, THREE.Object3D>> = {};
  const TP_FOREND_BASE_POS: Record<FirearmId, [number, number, number]> = {
    pistol: [-0.024, -0.032, -0.028],
    revolver: [-0.014, -0.032, -0.010],
    smg: [-0.006, -0.020, -0.130],
    shotgun: [-0.005, -0.018, -0.235],
    rifle: [-0.012, -0.006, -0.244],
  };

  const setThirdPersonWeapons: CharacterRig76Controller['setThirdPersonWeapons'] = (
    batProto,
    crowbarProto,
    firearms,
  ) => {
    while (tpWeaponHolder.children.length > 0) {
      tpWeaponHolder.remove(tpWeaponHolder.children[0]);
    }
    Object.keys(tpForendSockets).forEach((k) => {
      delete tpForendSockets[k as FirearmId];
    });

    const batWrap = new THREE.Group();
    batWrap.visible = false;
    batWrap.quaternion.copy(qMountMelee);
    batWrap.position.copy(meleeSeatOffset);
    const batClone = batProto.clone();
    batClone.visible = true;
    batClone.rotation.set(0, 0, 0);
    batClone.position.set(0, 0, 0);
    batWrap.add(batClone);
    tpWeaponHolder.add(batWrap);
    tpWeaponMeshes.bat = batWrap;

    const crowWrap = new THREE.Group();
    crowWrap.visible = false;
    crowWrap.quaternion.copy(qMountMelee);
    crowWrap.position.copy(meleeSeatOffset);
    const crowClone = crowbarProto.clone();
    crowClone.visible = true;
    crowClone.rotation.set(0, 0, 0);
    crowClone.position.set(0, 0, 0);
    crowWrap.add(crowClone);
    tpWeaponHolder.add(crowWrap);
    tpWeaponMeshes.crowbar = crowWrap;

    (Object.keys(firearms) as FirearmId[]).forEach((id) => {
      const gunWrap = new THREE.Group();
      gunWrap.visible = false;
      gunWrap.quaternion.copy(qMountGun);
      gunWrap.position.copy(gunSeatOffset);
      const clone = firearms[id].group.clone();
      clone.visible = true;
      clone.rotation.set(0, 0, 0);
      clone.position.set(0, 0, 0);
      const sock = new THREE.Object3D();
      sock.name = `TPForend_${id}`;
      const bp = TP_FOREND_BASE_POS[id];
      sock.position.set(bp[0], bp[1], bp[2]);
      clone.add(sock);
      tpForendSockets[id] = sock;
      gunWrap.add(clone);
      tpWeaponHolder.add(gunWrap);
      tpWeaponMeshes[id] = gunWrap;
    });
  };

  // Smooth spring/state tracking for organic 3P landing cushion and mode transitions
  let wasGrounded = true;
  let landDip = 0;
  let prevMode: CharacterRig76UpdateParams['mode'] = 'hidden';

  const applyFingerAngles = (
    side: 'left' | 'right',
    angles: HandFingerAngles,
  ) => {
    const pfx = side === 'left' ? 'Left' : 'Right';
    const charSide = side === 'left' ? 1 : -1;
    const hk = side === 'left' ? hkL : hkR;
    const flexAxis = side === 'left' ? flexAxisL : flexAxisR;

    const fingerList: ReadonlyArray<{ name: 'Index' | 'Middle' | 'Ring' | 'Pinky'; idx: number; values: [number, number, number] }> = [
      { name: 'Index', idx: 0, values: angles.index },
      { name: 'Middle', idx: 1, values: angles.middle },
      { name: 'Ring', idx: 2, values: angles.ring },
      { name: 'Pinky', idx: 3, values: angles.pinky },
    ];

    // Splay spread distribution across the 4 fingers (Index spreads toward thumb, Pinky outward)
    const splayWeights = [0.75, 0.15, -0.35, -0.95];

    for (const f of fingerList) {
      const b1 = bones[`${pfx}${f.name}1` as HumanoidBoneName];
      const b2 = bones[`${pfx}${f.name}2` as HumanoidBoneName];
      const b3 = bones[`${pfx}${f.name}3` as HumanoidBoneName];

      // MCP: flexion around flexAxis + subtle splay around palm normal
      _qA.setFromAxisAngle(flexAxis, f.values[0]);
      const splayRad = charSide * angles.splay * splayWeights[f.idx];
      _qB.setFromAxisAngle(hk.N_palm, splayRad);
      b1.quaternion.copy(_qB.multiply(_qA));

      // PIP & DIP: clean uniaxial flexion curling fingertips snugly inside palm
      b2.quaternion.setFromAxisAngle(flexAxis, f.values[1]);
      b3.quaternion.setFromAxisAngle(flexAxis, f.values[2]);
    }

    // Thumb: oppose/fold inward directly across index & middle knuckles
    const thumbAxes = side === 'left' ? thumbAxesL : thumbAxesR;
    const t1 = bones[`${pfx}Thumb1` as HumanoidBoneName];
    const t2 = bones[`${pfx}Thumb2` as HumanoidBoneName];
    const t3 = bones[`${pfx}Thumb3` as HumanoidBoneName];
    t1.quaternion.setFromAxisAngle(thumbAxes.axis1, angles.thumb[0]);
    t2.quaternion.setFromAxisAngle(thumbAxes.axis2, angles.thumb[1]);
    t3.quaternion.setFromAxisAngle(thumbAxes.axis2, angles.thumb[2]);

    // Leave morph target hand_grip_r at 0 because all 30 real finger bones drive exact flexion
    const dict = built.skinnedMesh.morphTargetDictionary;
    const inf = built.skinnedMesh.morphTargetInfluences;
    if (dict && inf && dict.hand_grip_r !== undefined) {
      inf[dict.hand_grip_r] = 0;
    }
  };

  const baseLeftShoulderPos = bones.LeftShoulder.position.clone();
  const baseRightShoulderPos = bones.RightShoulder.position.clone();

  const resetAllBonesToRest = () => {
    for (const b of built.skeleton.bones) {
      b.quaternion.identity();
      b.scale.setScalar(1);
    }
    bones.Hips.position.set(0, j.hipY, 0);
    bones.LeftShoulder.position.copy(baseLeftShoulderPos);
    bones.RightShoulder.position.copy(baseRightShoulderPos);
  };

  const setHeadVisible = (visible: boolean) => {
    const hair = built.modularMeshes.hair;
    const beard = built.modularMeshes.beard;
    const mustache = built.modularMeshes.mustache;
    const hat = built.modularMeshes.hat;
    if (hair) hair.visible = visible;
    if (beard) beard.visible = visible;
    if (mustache) mustache.visible = visible;
    if (hat) hat.visible = visible;
    bones.Neck.scale.setScalar(visible ? 1 : 0.0001);
    bones.Head.scale.setScalar(visible ? 1 : 0.0001);
  };

  const updateFirstPerson = (p: CharacterRig76UpdateParams) => {
    setHeadVisible(false);
    tpWeaponHolder.visible = false;
    p.camera.updateMatrixWorld(true);

    // Position character root seamlessly behind & below the camera lens facing -Z
    root.position.copy(p.camera.position);
    root.quaternion.copy(p.camera.quaternion);
    // Offset in camera-local frame so eyeY matches lens and shoulders sit cleanly behind near plane
    _vA.set(0, -(j.eyeY - 0.08), 0.16).applyQuaternion(p.camera.quaternion);
    root.position.add(_vA);
    // Turn character to face camera forward (-Z) instead of +Z
    _qE.setFromAxisAngle(_yAxis, Math.PI);
    root.quaternion.multiply(_qE);
    root.updateMatrixWorld(true);

    resetAllBonesToRest();
    bones.Neck.scale.setScalar(0.0001);
    bones.Head.scale.setScalar(0.0001);
    // Slight forward athletic hunch so shoulders feel broad and arms reach smoothly into frame
    bones.Spine.quaternion.setFromAxisAngle(_xAxis, 0.08);
    bones.UpperChest.quaternion.setFromAxisAngle(_xAxis, 0.06);
    root.updateMatrixWorld(true);

    // Dedicated non-aliased inverse transforms (never overwritten by applyFingerAngles scratch vars)
    _invRootQuat.copy(root.quaternion).invert();
    _invRootMat.copy(root.matrixWorld).invert();

    // Update target sockets world matrices from FirstPersonRig
    p.fpState.leftWrist.updateWorldMatrix(true, false);
    p.fpState.rightWrist.updateWorldMatrix(true, false);

    // Solve both arms to hit V23's exact wrist positions & ergonomic weapon grip orientations
    const solve1PArm = (
      side: 'left' | 'right',
      wristObj: THREE.Object3D,
      baseCurl: number,
    ) => {
      const isLeft = side === 'left';
      const charSide: 1 | -1 = isLeft ? 1 : -1;
      const shoulderBone = isLeft ? bones.LeftShoulder : bones.RightShoulder;
      const upperBone = isLeft ? bones.LeftUpperArm : bones.RightUpperArm;
      const upperTwist = isLeft ? bones.LeftUpperArmTwist : bones.RightUpperArmTwist;
      const lowerBone = isLeft ? bones.LeftLowerArm : bones.RightLowerArm;
      const lowerTwist = isLeft ? bones.LeftLowerArmTwist : bones.RightLowerArmTwist;
      const handBone = isLeft ? bones.LeftHand : bones.RightHand;
      const upperRestDir = isLeft ? upperArmRestL : upperArmRestR;
      const lowerRestDir = isLeft ? lowerArmRestL : lowerArmRestR;
      const upperLen = isLeft ? upperArmLenL : upperArmLenR;
      const lowerLen = isLeft ? lowerArmLenL : lowerArmLenR;
      const handOffset = isLeft ? handOffsetL : handOffsetR;

      // Convert wrist target position into character-root local space
      const tgtWorldPos = new THREE.Vector3();
      const tgtWorldQuat = new THREE.Quaternion();
      wristObj.getWorldPosition(tgtWorldPos);
      wristObj.getWorldQuaternion(tgtWorldQuat);

      // Rotate right palm cleanly inward (-X, thumb +Y up) whenever holding a weapon (even while climbing!)
      const wp = p.fpState.weapon;
      let gripRollZ = 0;
      if (!isLeft && wp !== 'fists') {
        if (wp === 'bat' || wp === 'crowbar') {
          gripRollZ = -1.16;
          _vB.set(0.026, 0.011, 0.012).applyQuaternion(tgtWorldQuat);
          tgtWorldPos.add(_vB);
        } else if (wp === 'pistol' || wp === 'rifle') {
          // Precision seat for upgraded pistol & AK-47: seat palm behind grip backstrap & outside right flank
          gripRollZ = -1.04;
          _vB.set(0.033, -0.002, 0.012).applyQuaternion(tgtWorldQuat);
          tgtWorldPos.add(_vB);
        } else {
          // Other firearms: keep palm pressed against right side of grip so thicker fingers wrap outside mesh
          gripRollZ = -1.10;
          _vB.set(0.025, 0.020, 0.006).applyQuaternion(tgtWorldQuat);
          tgtWorldPos.add(_vB);
        }
      } else if (isLeft && !p.fpState.isClimbing && !p.fpState.isReloading && (wp === 'pistol' || wp === 'smg' || wp === 'shotgun' || wp === 'rifle')) {
        // Seat left support palm cleanly under handguard / Weaver grip without piercing into barrel/receiver
        if (wp === 'pistol') {
          _vB.set(-0.014, -0.016, 0.004).applyQuaternion(tgtWorldQuat);
        } else if (wp === 'rifle') {
          _vB.set(0.002, -0.032, 0.008).applyQuaternion(tgtWorldQuat);
        } else {
          _vB.set(0.005, -0.010, 0.011).applyQuaternion(tgtWorldQuat);
        }
        tgtWorldPos.add(_vB);
      }

      const tgtPosChar = tgtWorldPos.clone().applyMatrix4(_invRootMat);
      const shoulderPosWorld = new THREE.Vector3();
      upperBone.getWorldPosition(shoulderPosWorld);
      const shoulderPosChar = shoulderPosWorld.applyMatrix4(_invRootMat);

      // Dynamic shoulder protraction & forward reach for:
      // 1) Full-extension boxing punches to crosshair
      // 2) Forward bat/crowbar swings striking straight through center crosshair
      // 3) Two-hand firearms (SMG/shotgun/rifle/pistol) AND ADS right-hand extension so grip locks identically during ADS
      // 4) Parkour ledge climbing reach so hands reach onto wall surfaces without weapon or hand drift
      const isPunchingThisHand =
        wp === 'fists' &&
        p.fpState.isAttacking &&
        p.fpState.attackSide === side;
      const isMeleeStrikeRight =
        !isLeft &&
        !p.fpState.isClimbing &&
        (wp === 'bat' || wp === 'crowbar') &&
        p.fpState.isAttacking;
      const isSupportGunHand =
        isLeft &&
        !p.fpState.isClimbing &&
        (wp === 'pistol' || wp === 'smg' || wp === 'shotgun' || wp === 'rifle');
      const isRightGunReach =
        !isLeft &&
        !p.fpState.isClimbing &&
        (wp === 'pistol' || wp === 'revolver' || wp === 'smg' || wp === 'shotgun' || wp === 'rifle') &&
        (p.fpState.aiming || shoulderPosChar.distanceTo(tgtPosChar) > (upperLen + lowerLen) * 0.96);
      const isClimbingReach =
        p.fpState.isClimbing && (isLeft || wp === 'fists');
      if (isPunchingThisHand || isMeleeStrikeRight || isSupportGunHand || isRightGunReach || isClimbingReach) {
        const reachWeight = isPunchingThisHand || isMeleeStrikeRight
          ? Math.sin(clamp(p.fpState.attackProgress / 0.42, 0, 1) * Math.PI * 0.5) *
            (1 - smoothstep(0.45, 0.95, p.fpState.attackProgress))
          : isClimbingReach
          ? 0.92
          : isRightGunReach
          ? 0.55
          : 0.85;
        shoulderBone.quaternion.setFromAxisAngle(_yAxis, -charSide * 0.28 * reachWeight);
        shoulderBone.updateMatrixWorld(true);
        upperBone.getWorldPosition(shoulderPosWorld);
        shoulderPosChar.copy(shoulderPosWorld).applyMatrix4(_invRootMat);

        const maxArmReach = (upperLen + lowerLen) * 0.96;
        const neededDist = shoulderPosChar.distanceTo(tgtPosChar);
        if (neededDist > maxArmReach) {
          const lunge = Math.min(0.48, neededDist - maxArmReach);
          const lungeDir = _vD.subVectors(tgtPosChar, shoulderPosChar).normalize();
          shoulderBone.position.addScaledVector(lungeDir, lunge);
          shoulderBone.updateMatrixWorld(true);
          upperBone.getWorldPosition(shoulderPosWorld);
          shoulderPosChar.copy(shoulderPosWorld).applyMatrix4(_invRootMat);
        }
      }

      // Parent world quat in character space
      const parentQuatWorld = new THREE.Quaternion();
      shoulderBone.getWorldQuaternion(parentQuatWorld);
      const parentQuatChar = _invRootQuat.clone().multiply(parentQuatWorld);

      // Natural outward-downward elbow pole vector in character space (+Z is forward!)
      const poleChar = new THREE.Vector3(charSide * 0.85, -0.78, -0.10).normalize();

      const lowerWorldQuatChar = new THREE.Quaternion();
      solveTwoBoneIKChar(
        upperBone,
        lowerBone,
        upperRestDir,
        lowerRestDir,
        upperLen,
        lowerLen,
        parentQuatChar,
        shoulderPosChar,
        tgtPosChar,
        poleChar,
        lowerWorldQuatChar,
      );

      // Orient 76-bone Hand bone to match V23 wristPivot orientation (+ ergonomic palm roll)
      const tgtQuatChar = _invRootQuat.clone().multiply(tgtWorldQuat);
      if (gripRollZ !== 0) {
        _qA.setFromAxisAngle(_zAxis, gripRollZ);
        tgtQuatChar.multiply(_qA);
      }
      const desiredHandChar = tgtQuatChar.multiply(handOffset);
      handBone.quaternion.copy(lowerWorldQuatChar.clone().invert().multiply(desiredHandChar));

      // Distribute natural forearm pronation/supination twist smoothly across forearm radius/ulna
      upperTwist.quaternion.identity();
      lowerTwist.quaternion.slerpQuaternions(
        _qE.identity(),
        handBone.quaternion,
        gripRollZ !== 0 ? 0.44 : 0.38,
      );

      // Animate all 15 finger bones on this hand!
      const angles = computeHandFingerAngles({
        side,
        weaponId: p.fpState.weapon,
        baseCurl,
        isAttacking: p.fpState.isAttacking,
        attackProgress: p.fpState.attackProgress,
        attackSide: p.fpState.attackSide,
        recoilKick: p.fpState.recoilKick,
        isClimbing: p.fpState.isClimbing,
        isReloading: p.fpState.isReloading,
        reloadProgress: p.fpState.reloadProgress,
        time: p.timeSec,
        moveSpeed: p.fpState.speedRatio,
      });
      applyFingerAngles(side, angles);
    };

    solve1PArm('left', p.fpState.leftWrist, p.fpState.leftCurl);
    solve1PArm('right', p.fpState.rightWrist, p.fpState.rightCurl);
    root.updateMatrixWorld(true);
  };

  const updateThirdPerson = (p: CharacterRig76UpdateParams) => {
    setHeadVisible(true);
    tpWeaponHolder.visible = true;

    // Show active weapon clone on right hand
    (Object.keys(tpWeaponMeshes) as WeaponId[]).forEach((k) => {
      const m = tpWeaponMeshes[k];
      if (m) m.visible = k === p.weapon;
    });

    // Landing cushion impulse
    if (p.grounded && !wasGrounded) {
      landDip = Math.min(0.18, Math.abs(p.airVelY) * 0.018 + 0.06);
    }
    wasGrounded = p.grounded;
    landDip *= Math.exp(-p.dt * 12);

    // Place grounded character at player coordinates facing camera yaw (+Z is character front)
    root.position.set(p.playerX, p.playerY, p.playerZ);
    root.rotation.set(0, p.playerYaw + Math.PI, 0);

    resetAllBonesToRest();

    const move = clamp(p.speedRatio, 0, 1);
    const sprint = p.isSprinting ? move : 0;
    const phase = p.walkDist * 2.15;
    const idleWave = p.timeSec * 1.9;
    const isClimbing = p.climbProgress >= 0 && p.climbProgress <= 1;
    const isAttacking = p.attackProgress >= 0 && p.attackProgress <= 1;
    const isReloading = p.reloadProgress >= 0 && p.reloadProgress <= 1;
    const reloadP = isReloading ? clamp(p.reloadProgress, 0, 1) : 0;
    const attackHand: 'left' | 'right' | null = isAttacking ? (p.attackSide === 0 ? 'left' : 'right') : null;
    const isGun =
      p.weapon === 'pistol' ||
      p.weapon === 'revolver' ||
      p.weapon === 'smg' ||
      p.weapon === 'shotgun' ||
      p.weapon === 'rifle';
    const isMelee = p.weapon === 'bat' || p.weapon === 'crowbar';

    // Update shotgun pump slide socket in sync with fire/pump cycle
    const shotgunSock = tpForendSockets.shotgun;
    if (shotgunSock) {
      const pumpSlide =
        p.weapon === 'shotgun' && isAttacking && p.attackProgress >= 0.22 && p.attackProgress <= 0.82
          ? Math.sin(((p.attackProgress - 0.22) / 0.6) * Math.PI) * 0.082
          : 0;
      shotgunSock.position.set(-0.005, -0.018, -0.235 + pumpSlide);
    }

    // Vertical & lateral hip bob, lean, and contrapposto sway
    const idleBob = Math.sin(idleWave) * 0.008 * (1 - move);
    const walkBob = Math.abs(Math.sin(phase)) * 0.042 * move + Math.pow(Math.sin(phase), 2) * 0.018 * sprint;
    const hipSwayX = Math.sin(phase) * 0.022 * move + 0.014 * (1 - move);
    const hipYaw = -Math.sin(phase) * 0.14 * move;
    const hipRoll = Math.sin(phase) * 0.055 * move - 0.025 * (1 - move);

    let hipYOffset = idleBob + walkBob - landDip;
    let spinePitch = 0.04 + 0.14 * move + 0.12 * sprint;
    let spineYaw = Math.sin(phase) * 0.16 * move;
    let spineRoll = -hipRoll * 0.7;

    // Apply punch full-body kinetic chain (hip snap -> torso twist -> shoulder drive!)
    let punchReachL = 0;
    let punchReachR = 0;
    if (p.weapon === 'fists' && isAttacking) {
      const pr = p.attackProgress;
      const snap =
        pr < 0.16
          ? -0.35 * smoothstep(0, 0.16, pr) // coil back
          : pr < 0.42
            ? -0.35 + 1.35 * smoothstep(0.16, 0.36, pr) // explosive cross/jab!
            : 1.0 - smoothstep(0.42, 1.0, pr); // retract
      const sideSign = attackHand === 'left' ? 1 : -1;
      spineYaw += sideSign * -0.44 * snap;
      spinePitch += 0.14 * Math.max(0, snap);
      if (attackHand === 'left') punchReachL = snap;
      else punchReachR = snap;
    } else if (isMelee && isAttacking) {
      // Torso winds right then whips left through melee cleave!
      const pr = p.attackProgress;
      const wind = pr < 0.22 ? smoothstep(0, 0.22, pr) : 1 - smoothstep(0.22, 0.45, pr);
      const cleave = pr < 0.22 ? 0 : pr < 0.56 ? smoothstep(0.22, 0.46, pr) : 1 - smoothstep(0.56, 1.0, pr);
      spineYaw = spineYaw * 0.3 - 0.32 * wind + 0.44 * cleave;
      spinePitch += 0.16 * cleave;
    } else if (isGun && (p.aiming || move < 0.3)) {
      // Subtle bladed firing stance aligns right shoulder cleanly behind sightline
      spineYaw -= 0.14;
    }

    // Parkour climb / vault full-body pose
    if (isClimbing) {
      const c = p.climbProgress;
      const arch = Math.sin(c * Math.PI);
      hipYOffset = -0.10 * arch;
      spinePitch = 0.38 * arch;
      spineYaw = 0;
    }

    bones.Hips.position.set(hipSwayX, j.hipY + hipYOffset, 0);
    _euler.set(0, hipYaw, hipRoll);
    bones.Hips.quaternion.setFromEuler(_euler);

    _euler.set(spinePitch * 0.45, spineYaw * 0.5, spineRoll);
    bones.Spine.quaternion.setFromEuler(_euler);
    _euler.set(spinePitch * 0.55 + Math.sin(idleWave) * 0.015, spineYaw * 0.5, 0);
    bones.UpperChest.quaternion.setFromEuler(_euler);

    // Subtle head pitch following player look
    const headPitch = clamp(-p.playerPitch * 0.45, -0.42, 0.42);
    _euler.set(headPitch, -spineYaw * 0.45, 0);
    bones.Head.quaternion.setFromEuler(_euler);

    // Legs: grounded gait / airborne tuck / parkour climb / landing crouch
    const swingL = Math.sin(phase);
    const swingR = -swingL;

    const applyLeg = (side: 1 | -1, swing: number) => {
      const pfx = side === 1 ? 'Left' : 'Right';
      const uLeg = bones[`${pfx}UpperLeg` as HumanoidBoneName];
      const lLeg = bones[`${pfx}LowerLeg` as HumanoidBoneName];
      const foot = bones[`${pfx}Foot` as HumanoidBoneName];

      let hipX = 0;
      let kneeX = 0;
      let ankleX = 0;

      if (isClimbing) {
        const c = p.climbProgress;
        const lead = side === 1 ? smoothstep(0.1, 0.65, c) : smoothstep(0.25, 0.85, c);
        hipX = -1.15 * lead + 0.15 * (1 - lead);
        kneeX = 1.35 * lead + 0.25 * (1 - lead);
        ankleX = -0.25 * lead;
      } else if (!p.grounded) {
        const tuck = side === 1 ? 0.55 : -0.25;
        hipX = -0.42 - tuck * 0.45;
        kneeX = side === 1 ? 0.85 : 0.42;
        ankleX = -0.25;
      } else if (move > 0.03) {
        const amp = 0.52 * move + 0.34 * sprint;
        hipX = -swing * amp - landDip * 2.2;
        const swingLift = Math.max(0, swing);
        kneeX = 0.12 * move + swingLift * (0.72 * move + 0.45 * sprint) + landDip * 3.8;
        ankleX = clamp(-hipX * 0.25 - kneeX * 0.35 + (swing < 0 ? 0.18 * move : -0.10 * move), -0.5, 0.5);
      } else {
        hipX = side === 1 ? -0.05 : 0.03;
        kneeX = side === 1 ? 0.09 : 0.04;
        hipX -= landDip * 2.2;
        kneeX += landDip * 3.8;
      }

      uLeg.quaternion.setFromAxisAngle(_xAxis, hipX);
      lLeg.quaternion.setFromAxisAngle(_xAxis, kneeX);
      foot.quaternion.setFromAxisAngle(_xAxis, ankleX);
    };

    applyLeg(1, swingL);
    applyLeg(-1, swingR);

    // Helper: solves 3P arm IK in character-root space to exact wrist target + desired Hand bone quaternion
    const solve3PArmIK = (
      side: 1 | -1,
      targetPosChar: THREE.Vector3,
      desiredHandChar: THREE.Quaternion,
      poleChar: THREE.Vector3,
    ) => {
      const isLeft = side === 1;
      const shoulderBone = isLeft ? bones.LeftShoulder : bones.RightShoulder;
      const upperBone = isLeft ? bones.LeftUpperArm : bones.RightUpperArm;
      const upperTwist = isLeft ? bones.LeftUpperArmTwist : bones.RightUpperArmTwist;
      const lowerBone = isLeft ? bones.LeftLowerArm : bones.RightLowerArm;
      const lowerTwist = isLeft ? bones.LeftLowerArmTwist : bones.RightLowerArmTwist;
      const handBone = isLeft ? bones.LeftHand : bones.RightHand;
      const upperRestDir = isLeft ? upperArmRestL : upperArmRestR;
      const lowerRestDir = isLeft ? lowerArmRestL : lowerArmRestR;
      const upperLen = isLeft ? upperArmLenL : upperArmLenR;
      const lowerLen = isLeft ? lowerArmLenL : lowerArmLenR;

      root.updateMatrixWorld(true);
      _invRootQuat.copy(root.quaternion).invert();
      _invRootMat.copy(root.matrixWorld).invert();

      const shoulderPosWorld = new THREE.Vector3();
      upperBone.getWorldPosition(shoulderPosWorld);
      const shoulderPosChar = shoulderPosWorld.applyMatrix4(_invRootMat);

      const parentQuatWorld = new THREE.Quaternion();
      shoulderBone.getWorldQuaternion(parentQuatWorld);
      const parentQuatChar = _invRootQuat.clone().multiply(parentQuatWorld);

      const lowerWorldQuatChar = new THREE.Quaternion();
      solveTwoBoneIKChar(
        upperBone,
        lowerBone,
        upperRestDir,
        lowerRestDir,
        upperLen,
        lowerLen,
        parentQuatChar,
        shoulderPosChar,
        targetPosChar,
        poleChar,
        lowerWorldQuatChar,
      );

      handBone.quaternion.copy(lowerWorldQuatChar.clone().invert().multiply(desiredHandChar));
      upperTwist.quaternion.identity();
      lowerTwist.quaternion.slerpQuaternions(_qE.identity(), handBone.quaternion, 0.40);
    };

    const apply3PFingers = (side: 1 | -1) => {
      const sideName: 'left' | 'right' = side === 1 ? 'left' : 'right';
      const angles = computeHandFingerAngles({
        side: sideName,
        weaponId: p.weapon,
        baseCurl: p.weapon === 'fists' && (isAttacking || p.aiming) ? 0.96 : 0.45,
        isAttacking,
        attackProgress: isAttacking ? p.attackProgress : 0,
        attackSide: attackHand,
        recoilKick: p.recoilKick,
        isClimbing,
        isReloading,
        reloadProgress: reloadP,
        time: p.timeSec,
        moveSpeed: move,
      });
      applyFingerAngles(sideName, angles);
    };

    // Standard Euler fallback arm solver (climbing, fists walk/sprint/guard, revolver/melee offhand)
    const applyTPEulerArm = (side: 1 | -1) => {
      const pfx = side === 1 ? 'Left' : 'Right';
      const uArm = bones[`${pfx}UpperArm` as HumanoidBoneName];
      const lArm = bones[`${pfx}LowerArm` as HumanoidBoneName];
      const hand = bones[`${pfx}Hand` as HumanoidBoneName];
      const punchReach = side === 1 ? punchReachL : punchReachR;

      const baseAdductZ = -side * naturalHangAdduct;
      let pitchX = 0.04;
      let yawY = 0;
      let rollZ = baseAdductZ;
      let elbowX = -0.20;

      if (isClimbing) {
        const c = p.climbProgress;
        const reachUp = Math.sin(c * Math.PI);
        pitchX = -2.15 * reachUp - 0.5 * (1 - reachUp);
        elbowX = -0.55 - 0.65 * smoothstep(0.35, 0.85, c);
        rollZ = -side * 0.22;
      } else if (p.weapon === 'fists' && (isAttacking || p.aiming)) {
        pitchX = -1.02 - 0.14 * (isAttacking ? 1 : 0);
        yawY = side * 0.22;
        rollZ = -side * 0.28;
        elbowX = -1.68;
        if (punchReach !== 0) {
          const ext = Math.max(0, punchReach);
          pitchX = -1.02 - 0.54 * ext + 0.26 * Math.max(0, -punchReach);
          elbowX = -1.68 * (1 - ext * 0.94);
          yawY = side * (0.22 * (1 - ext));
          rollZ = -side * (0.28 - 0.12 * ext);
          hand.quaternion.setFromAxisAngle(_yAxis, -side * 0.42 * ext);
        }
      } else if (side === 1 && p.weapon === 'revolver') {
        // Ready offhand at belt/side for single-hand duelist revolver
        pitchX = -0.18 + swingR * 0.28 * move;
        yawY = 0.12;
        rollZ = baseAdductZ;
        elbowX = -0.45 - Math.abs(swingR) * 0.18 * move;
      } else if (side === 1 && isMelee) {
        const oppSw = isAttacking ? Math.sin(p.attackProgress * Math.PI) * 0.28 : 0;
        pitchX = -0.42 - oppSw + swingR * 0.34 * move;
        yawY = 0.18;
        rollZ = baseAdductZ + 0.08;
        elbowX = -0.58 - Math.abs(swingR) * 0.2 * move;
      } else {
        const oppSwing = side === 1 ? swingR : swingL;
        pitchX = -oppSwing * (0.44 * move + 0.38 * sprint) + 0.04 * Math.sin(idleWave + side);
        elbowX = -0.16 - Math.max(0, oppSwing) * (0.38 * move + 0.52 * sprint) - 0.10 * sprint;
        rollZ = baseAdductZ + side * (0.04 * move);
      }

      _euler.set(pitchX, yawY, rollZ);
      uArm.quaternion.setFromEuler(_euler);
      _euler.set(elbowX, 0, 0);
      lArm.quaternion.setFromEuler(_euler);
    };

    if (!isClimbing && isGun) {
      // Exact 3P Firearm Aiming & Reloading via IK + exact WeaponGripR basis!
      const isLongGun = p.weapon === 'smg' || p.weapon === 'shotgun' || p.weapon === 'rifle';
      const recoil = clamp(p.recoilKick, 0, 1);
      const aimElev = clamp(p.playerPitch, -0.92, 0.92);
      const aimPitchOffset = Math.sin(aimElev);
      const aimHorizLen = Math.cos(aimElev);
      const sprintDrop = p.isSprinting && !p.aiming && !isReloading ? 0.08 * move : 0;

      // Compute exact right wrist anchor in character space (+Z forward, +Y up, -X right)
      const rightWristTgt = new THREE.Vector3(
        isLongGun ? (p.aiming ? -0.140 : -0.175) : (p.aiming ? -0.115 : -0.180),
        (isLongGun ? (p.aiming ? 1.43 : 1.35) : (p.aiming ? 1.44 : 1.33)) +
          aimPitchOffset * 0.28 +
          recoil * 0.025 -
          sprintDrop,
        (isLongGun ? (p.aiming ? 0.36 : 0.36) : (p.aiming ? 0.43 : 0.40)) - recoil * 0.045,
      );

      // Desired firearm aim direction in character space (+Z forward, -X right, +Y up)
      let cantRoll = 0;
      let yawOffset = isLongGun ? (p.aiming ? 0.04 : 0.12) : 0;
      let barrelPitchUp = aimElev + recoil * (isLongGun ? 0.16 : 0.24);

      if (isReloading) {
        const cantEnv = Math.sin(clamp(reloadP / 0.9, 0, 1) * Math.PI);
        rightWristTgt.set(-0.145, 1.32 + cantEnv * 0.04, 0.32);
        yawOffset = 0.28 * cantEnv;
        barrelPitchUp = 0.36 * cantEnv;
        cantRoll = 0.52 * cantEnv;
      } else if (sprintDrop > 0.02) {
        yawOffset = 0.48 * move;
        barrelPitchUp = -0.22 * move;
      }

      const bFwdX = -Math.sin(yawOffset) * aimHorizLen;
      const bFwdY = Math.sin(barrelPitchUp);
      const bFwdZ = Math.cos(yawOffset) * aimHorizLen;
      const desGunZ = _vA.set(-bFwdX, -bFwdY, -bFwdZ).normalize();
      const upRef = _vB.set(Math.sin(cantRoll), Math.cos(cantRoll), 0);
      const desGunX = _vC.crossVectors(upRef, desGunZ).normalize();
      const desGunY = _vD.crossVectors(desGunZ, desGunX).normalize();
      _mA.makeBasis(desGunX, desGunY, desGunZ);
      const desGunQuat = new THREE.Quaternion().setFromRotationMatrix(_mA);
      const desRightHandChar = desGunQuat.clone().multiply(qMountGunInv);

      solve3PArmIK(
        -1,
        rightWristTgt,
        desRightHandChar,
        new THREE.Vector3(-0.88, -0.68, -0.24).normalize(),
      );
      bones.UpperChest.updateMatrixWorld(true);

      // Left arm in 3P: multi-phase reload OR exact forend/Weaver IK (or duelist offhand for revolver)
      if (isReloading) {
        const beltPos = new THREE.Vector3(0.18, 1.03, 0.16);
        const sock = tpForendSockets[p.weapon as FirearmId];
        const magPos = new THREE.Vector3(0.0, 1.24, 0.30);
        const slidePos = new THREE.Vector3(-0.02, 1.37, 0.28);
        if (sock) {
          root.updateMatrixWorld(true);
          _invRootMat.copy(root.matrixWorld).invert();
          sock.getWorldPosition(magPos).applyMatrix4(_invRootMat);
          slidePos.copy(magPos).add(new THREE.Vector3(0.04, 0.06, -0.02));
          magPos.add(new THREE.Vector3(0.03, -0.08, 0.06));
        }
        const leftTarget = new THREE.Vector3();
        if (reloadP < 0.24) {
          leftTarget.lerpVectors(magPos, beltPos, smoothstep(0, 0.24, reloadP));
        } else if (reloadP < 0.60) {
          leftTarget.lerpVectors(beltPos, magPos, smoothstep(0.24, 0.56, reloadP));
        } else if (reloadP < 0.86) {
          const rackK = Math.sin(smoothstep(0.60, 0.86, reloadP) * Math.PI);
          leftTarget.lerpVectors(magPos, slidePos, smoothstep(0.60, 0.72, reloadP));
          leftTarget.z -= rackK * 0.07;
        } else {
          leftTarget.lerpVectors(slidePos, magPos, smoothstep(0.86, 1.0, reloadP));
        }

        const relT = new THREE.Vector3(-0.70, 0.28, 0.65).normalize();
        const relN = new THREE.Vector3(-0.72, 0.55, -0.42).normalize();
        const relB = new THREE.Vector3().crossVectors(relT, relN).normalize();
        relN.crossVectors(relB, relT).normalize();
        _mA.makeBasis(relT, relN, relB);
        const desLeftHandChar = new THREE.Quaternion().setFromRotationMatrix(_mA).multiply(qRestHandLInv);
        const leftWristTgt = leftTarget.addScaledVector(relT, -0.056).addScaledVector(relN, -0.018);

        solve3PArmIK(
          1,
          leftWristTgt,
          desLeftHandChar,
          new THREE.Vector3(0.75, -0.82, -0.25).normalize(),
        );
      } else if (p.weapon !== 'revolver' && tpForendSockets[p.weapon as FirearmId]) {
        const sock = tpForendSockets[p.weapon as FirearmId]!;
        root.updateMatrixWorld(true);
        _invRootMat.copy(root.matrixWorld).invert();
        const forendChar = new THREE.Vector3();
        sock.getWorldPosition(forendChar).applyMatrix4(_invRootMat);

        // Build ergonomic left hand wrap basis around pistol Weaver grip vs long-gun handguard
        const supT =
          p.weapon === 'pistol'
            ? new THREE.Vector3(-0.34, 0.14, 0.93).normalize()
            : new THREE.Vector3(-0.56, -0.24, 0.79).normalize();
        const supN =
          p.weapon === 'pistol'
            ? new THREE.Vector3(-0.92, 0.16, -0.35).normalize()
            : new THREE.Vector3(-0.68, 0.72, -0.14).normalize();
        const supB = new THREE.Vector3().crossVectors(supT, supN).normalize();
        supN.crossVectors(supB, supT).normalize();
        _mA.makeBasis(supT, supN, supB);
        const desLeftHandChar = new THREE.Quaternion().setFromRotationMatrix(_mA).multiply(qRestHandLInv);

        // Shift wrist target backward from palm center along supT + supN so palm seats snugly on forend
        const leftWristTgt = forendChar
          .clone()
          .addScaledVector(supT, -0.058)
          .addScaledVector(supN, -0.018);

        solve3PArmIK(
          1,
          leftWristTgt,
          desLeftHandChar,
          new THREE.Vector3(0.78, -0.78, -0.25).normalize(),
        );
      } else {
        applyTPEulerArm(1);
      }
    } else if (!isClimbing && isMelee) {
      // Exact 3P Melee Carry & Explosive Forward-Center Strike IK for Bat & Crowbar!
      const idleMeleePos = new THREE.Vector3(-0.26, 1.18 + Math.abs(Math.sin(phase)) * 0.025 * move, 0.30);
      const idleShaft = new THREE.Vector3(-0.22, 0.68, 0.70).normalize();
      const idleBladeFwd = new THREE.Vector3(-0.20, -0.35, 0.91).normalize();

      const meleePos = idleMeleePos.clone();
      const shaftAxis = idleShaft.clone();
      const bladeFwd = idleBladeFwd.clone();

      if (isAttacking) {
        const pr = p.attackProgress;
        const windPos = new THREE.Vector3(-0.34, 1.24, 0.24);
        const windShaft = new THREE.Vector3(-0.52, 0.62, 0.58).normalize();
        const windBladeFwd = new THREE.Vector3(-0.18, -0.25, 0.95).normalize();

        const apexPos = new THREE.Vector3(-0.04, 1.22, 0.46);
        const apexShaft = new THREE.Vector3(0.38, 0.04, 0.92).normalize();
        const apexBladeFwd = new THREE.Vector3(0.28, -0.42, 0.86).normalize();

        if (pr < 0.20) {
          const k = smoothstep(0, 0.20, pr);
          meleePos.lerpVectors(idleMeleePos, windPos, k);
          shaftAxis.lerpVectors(idleShaft, windShaft, k).normalize();
          bladeFwd.lerpVectors(idleBladeFwd, windBladeFwd, k).normalize();
        } else if (pr < 0.48) {
          const k = smoothstep(0.20, 0.44, pr);
          meleePos.lerpVectors(windPos, apexPos, k);
          shaftAxis.lerpVectors(windShaft, apexShaft, k).normalize();
          bladeFwd.lerpVectors(windBladeFwd, apexBladeFwd, k).normalize();
        } else {
          const k = smoothstep(0.48, 1.0, pr);
          meleePos.lerpVectors(apexPos, idleMeleePos, k);
          shaftAxis.lerpVectors(apexShaft, idleShaft, k).normalize();
          bladeFwd.lerpVectors(apexBladeFwd, idleBladeFwd, k).normalize();
        }
      }

      const mY = shaftAxis;
      const mX = _vC.crossVectors(mY, _vB.copy(bladeFwd).negate()).normalize();
      const mZ = _vD.crossVectors(mX, mY).normalize();
      _mA.makeBasis(mX, mY, mZ);
      const desRightHandChar = new THREE.Quaternion().setFromRotationMatrix(_mA).multiply(qMountMeleeInv);

      solve3PArmIK(
        -1,
        meleePos,
        desRightHandChar,
        new THREE.Vector3(-0.85, -0.75, -0.22).normalize(),
      );
      applyTPEulerArm(1);
    } else {
      applyTPEulerArm(1);
      applyTPEulerArm(-1);
    }

    apply3PFingers(1);
    apply3PFingers(-1);
    root.updateMatrixWorld(true);
  };

  const update: CharacterRig76Controller['update'] = (params) => {
    if (params.mode === 'hidden') {
      root.visible = false;
      prevMode = 'hidden';
      return;
    }

    root.visible = true;
    if (params.mode === 'first_person') {
      updateFirstPerson(params);
    } else {
      updateThirdPerson(params);
    }
    if (prevMode !== params.mode) {
      prevMode = params.mode;
    }
  };

  const dispose = () => {
    built.dispose();
  };

  return {
    root,
    built,
    setThirdPersonWeapons,
    update,
    dispose,
  };
}
