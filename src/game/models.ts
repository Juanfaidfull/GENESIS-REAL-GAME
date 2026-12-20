import * as THREE from 'three';
import type { WeaponAssetTemplate } from './assets';
import { FirearmId, isFirearmWeapon, WeaponId } from './types';

export interface HandPoseState {
  upperX: number;
  upperY: number;
  upperZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  elbowX: number;
  elbowY: number;
  elbowZ: number;
  wristX: number;
  wristY: number;
  wristZ: number;
  fingerCurl: number; // 0 open, 1 tight fist/grip
  thumbCurl: number;
}

export interface ArticulatedArm {
  root: THREE.Group;
  forearmPivot: THREE.Group;
  wristPivot: THREE.Group;
  fingers: THREE.Group[];
  fingerMids: THREE.Group[];
  thumb: THREE.Group;
  thumbTip: THREE.Group;
  weaponSocket: THREE.Group;
}

export interface FirstPersonRagdollAnim {
  phase: 'none' | 'tumbling' | 'getting_up';
  progress: number;
  bodyPitch: number;
  bodyRoll: number;
  impactPulse: number;
  velY: number;
}

export interface FirstPersonHandState {
  weapon: WeaponId;
  leftCurl: number;
  rightCurl: number;
  isAttacking: boolean;
  attackProgress: number;
  attackSide: 'left' | 'right' | null;
  isClimbing: boolean;
  isReloading: boolean;
  reloadProgress: number;
  recoilKick: number;
  aiming: boolean;
  walkDist: number;
  speedRatio: number;
  leftWrist: THREE.Object3D;
  rightWrist: THREE.Object3D;
  leftSocket: THREE.Object3D;
  rightSocket: THREE.Object3D;
}

export interface FirstPersonRig {
  root: THREE.Group;
  leftArm: ArticulatedArm;
  rightArm: ArticulatedArm;
  batMesh: THREE.Group;
  crowbarMesh: THREE.Group;
  spareMag: THREE.Mesh;
  muzzleFlash: THREE.Group;
  setFirearmTemplates: (weapons: Record<FirearmId, WeaponAssetTemplate>) => void;
  setActiveWeapon: (weapon: WeaponId) => void;
  setArmMeshesVisible: (visible: boolean) => void;
  getHandState: () => FirstPersonHandState;
  updateAnimation: (params: {
    weapon: WeaponId;
    walkDist: number;
    speedRatio: number;
    isSprinting: boolean;
    aiming: boolean;
    grounded: boolean;
    airVelY: number;
    attackProgress: number; // -1 if idle, 0..1 during swing/shot
    attackSide: number; // 0 left, 1 right
    reloadProgress: number; // -1 if not reloading, 0..1 during reload
    climbProgress: number; // -1 if not climbing, 0..1 during mantle
    climbGrip?: ClimbGrip | null; // camera-local grip points on the ledge (for IK)
    ragdoll?: FirstPersonRagdollAnim | null;
    recoilKick: number;
    swayX: number;
    swayY: number;
    muzzleTimer: number;
    dt: number;
    cameraAspect?: number;
  }) => void;
}

function buildArm(isRight: boolean): ArticulatedArm {
  const side = isRight ? 1 : -1;
  const root = new THREE.Group();

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x252b34,
    roughness: 0.85,
    metalness: 0.05,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.72,
    metalness: 0.06,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x15191f,
    roughness: 0.92,
    metalness: 0.05,
  });
  const innerShirtMat = new THREE.MeshStandardMaterial({
    color: 0xd6d1c6,
    roughness: 0.88,
    metalness: 0.02,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f25,
    roughness: 0.72,
    metalness: 0.02,
  });
  const nailMat = new THREE.MeshStandardMaterial({
    color: 0xe3baa0,
    roughness: 0.55,
    metalness: 0.04,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    roughness: 0.76,
    metalness: 0.08,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: 0x2d323b,
    roughness: 0.58,
    metalness: 0.16,
  });

  const shoulderCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.074, 10, 10),
    sleeveMat
  );
  shoulderCap.position.set(0, 0, 0.04);
  root.add(shoulderCap);

  const forearmPivot = new THREE.Group();
  root.add(forearmPivot);

  const sleeveGeo = new THREE.CylinderGeometry(0.052, 0.074, 0.50, 10);
  sleeveGeo.rotateX(Math.PI / 2);
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.set(0, 0, -0.12);
  forearmPivot.add(sleeve);

  const sleeveStripe = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.44), stripeMat);
  sleeveStripe.position.set(side * 0.056, 0.01, -0.135);
  sleeveStripe.rotation.z = side * -0.25;
  forearmPivot.add(sleeveStripe);

  const cuffGeo = new THREE.CylinderGeometry(0.049, 0.053, 0.044, 10);
  cuffGeo.rotateX(Math.PI / 2);
  const cuff = new THREE.Mesh(cuffGeo, cuffMat);
  cuff.position.set(0, 0, -0.322);
  forearmPivot.add(cuff);

  const shirtPeek = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.046, 0.018, 10),
    innerShirtMat
  );
  shirtPeek.rotation.x = Math.PI / 2;
  shirtPeek.position.set(0, 0, -0.344);
  forearmPivot.add(shirtPeek);

  const wristSkinGeo = new THREE.CylinderGeometry(0.039, 0.044, 0.056, 10);
  wristSkinGeo.rotateX(Math.PI / 2);
  const wristSkin = new THREE.Mesh(wristSkinGeo, skinMat);
  wristSkin.position.set(0, 0, -0.36);
  forearmPivot.add(wristSkin);

  if (!isRight) {
    const watchBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.043, 0.043, 0.02, 10),
      new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.32, metalness: 0.78 })
    );
    watchBand.rotation.x = Math.PI / 2;
    watchBand.position.set(0, 0, -0.355);
    forearmPivot.add(watchBand);

    const watchBezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.033, 0.012, 0.034),
      new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.25, metalness: 0.85 })
    );
    watchBezel.position.set(0, 0.042, -0.355);
    forearmPivot.add(watchBezel);

    const watchScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.005, 0.024),
      new THREE.MeshStandardMaterial({
        color: 0x162426,
        emissive: 0x1c4a48,
        emissiveIntensity: 0.7,
        roughness: 0.18,
      })
    );
    watchScreen.position.set(0, 0.047, -0.355);
    forearmPivot.add(watchScreen);
  } else {
    const wristStrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.016, 10),
      strapMat
    );
    wristStrap.rotation.x = Math.PI / 2;
    wristStrap.position.set(0, 0, -0.356);
    forearmPivot.add(wristStrap);
  }

  const wristPivot = new THREE.Group();
  wristPivot.rotation.order = 'ZYX';
  wristPivot.position.set(0, 0, -0.388);
  forearmPivot.add(wristPivot);

  const gloveStrap = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.045, 0.024), strapMat);
  gloveStrap.position.set(0, 0, -0.006);
  wristPivot.add(gloveStrap);

  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.04, 0.088), gloveMat);
  palm.position.set(0, 0, -0.048);
  wristPivot.add(palm);

  const palmPad = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.064), strapMat);
  palmPad.position.set(0, -0.02, -0.046);
  wristPivot.add(palmPad);

  const knuckleGuard = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.018, 0.024), strapMat);
  knuckleGuard.position.set(0, 0.015, -0.082);
  wristPivot.add(knuckleGuard);

  const fingers: THREE.Group[] = [];
  const fingerMids: THREE.Group[] = [];
  const fingerWidths = [0.017, 0.018, 0.017, 0.015];
  const fingerLengths = [0.036, 0.04, 0.037, 0.03];
  for (let i = 0; i < 4; i++) {
    const fGroup = new THREE.Group();
    const xOff = side * (-0.028 + i * 0.019);
    fGroup.position.set(xOff, 0.008, -0.092);

    const knuckle = new THREE.Mesh(
      new THREE.SphereGeometry(fingerWidths[i] * 0.56, 6, 6),
      strapMat
    );
    fGroup.add(knuckle);

    const prox = new THREE.Mesh(
      new THREE.BoxGeometry(fingerWidths[i], 0.017, fingerLengths[i]),
      gloveMat
    );
    prox.position.set(0, -0.003, -fingerLengths[i] * 0.5);
    fGroup.add(prox);

    const midPivot = new THREE.Group();
    midPivot.position.set(0, -0.004, -fingerLengths[i]);
    fGroup.add(midPivot);
    fingerMids.push(midPivot);

    const mid = new THREE.Mesh(
      new THREE.BoxGeometry(fingerWidths[i] * 0.92, 0.0155, fingerLengths[i] * 0.72),
      skinMat
    );
    mid.position.set(0, 0, -fingerLengths[i] * 0.36);
    midPivot.add(mid);

    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(fingerWidths[i] * 0.84, 0.014, fingerLengths[i] * 0.56),
      skinMat
    );
    tip.position.set(0, -0.007, -fingerLengths[i] * 0.9);
    tip.rotation.x = -0.58;
    midPivot.add(tip);

    const nail = new THREE.Mesh(
      new THREE.BoxGeometry(fingerWidths[i] * 0.56, 0.003, fingerLengths[i] * 0.28),
      nailMat
    );
    nail.position.set(0, 0.002, -fingerLengths[i] * 0.98);
    nail.rotation.x = -0.58;
    midPivot.add(nail);

    wristPivot.add(fGroup);
    fingers.push(fGroup);
  }

  const thumb = new THREE.Group();
  thumb.position.set(-side * 0.042, -0.002, -0.036);
  const thumbProx = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.019, 0.04), gloveMat);
  thumbProx.position.set(-side * 0.006, 0, -0.02);
  thumb.add(thumbProx);

  const thumbTip = new THREE.Group();
  thumbTip.position.set(-side * 0.007, -0.002, -0.04);
  thumb.add(thumbTip);

  const thumbDistal = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.016, 0.034), skinMat);
  thumbDistal.position.set(0, 0, -0.017);
  thumbTip.add(thumbDistal);
  wristPivot.add(thumb);

  const weaponSocket = new THREE.Group();
  weaponSocket.position.set(0, -0.008, -0.062);
  wristPivot.add(weaponSocket);

  return {
    root,
    forearmPivot,
    wristPivot,
    fingers,
    fingerMids,
    thumb,
    thumbTip,
    weaponSocket,
  };
}

function buildBaseballBat(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc28e54, roughness: 0.55, metalness: 0.05 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.9, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8f241e, roughness: 0.6, metalness: 0.1 });

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.02, 10), tapeMat);
  knob.position.y = -0.14;
  g.add(knob);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.24, 10), tapeMat);
  grip.position.y = -0.01;
  g.add(grip);

  const taper = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.017, 0.36, 12), woodMat);
  taper.position.y = 0.29;
  g.add(taper);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0345, 0.033, 0.04, 12), stripeMat);
  stripe.position.y = 0.44;
  g.add(stripe);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.28, 12), woodMat);
  barrel.position.y = 0.6;
  g.add(barrel);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), woodMat);
  cap.position.y = 0.74;
  g.add(cap);

  g.rotation.x = -0.12;
  return g;
}

function buildCrowbar(): THREE.Group {
  const g = new THREE.Group();
  const redSteel = new THREE.MeshStandardMaterial({ color: 0xa82820, roughness: 0.40, metalness: 0.62 });
  const tipSteel = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.24, metalness: 0.88 });

  // Main hexagonal red painted pry-bar shaft (y = -0.10 .. +0.44)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.54, 6), redSteel);
  shaft.position.y = 0.17;
  g.add(shaft);

  // Seamless curved forged gooseneck continuing directly out of shaft top into forward hook
  const neckShape = new THREE.Shape();
  neckShape.moveTo(-0.0125, 0.405);
  neckShape.quadraticCurveTo(0.002, 0.485, 0.050, 0.514);
  neckShape.lineTo(0.088, 0.510);
  neckShape.lineTo(0.082, 0.484);
  neckShape.quadraticCurveTo(0.036, 0.482, 0.0125, 0.435);
  neckShape.lineTo(0.0125, 0.405);
  neckShape.closePath();

  const neckGeo = new THREE.ExtrudeGeometry(neckShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 2,
    curveSegments: 10,
  });
  neckGeo.translate(0, 0, -0.011);
  neckGeo.rotateY(Math.PI / 2); // +shapeX -> -Z forward
  const neck = new THREE.Mesh(neckGeo, redSteel);
  g.add(neck);

  // Forged steel collar welded flush around gooseneck end (zero floating gap)
  const collarShape = new THREE.Shape();
  collarShape.moveTo(0.068, 0.482);
  collarShape.lineTo(0.098, 0.482);
  collarShape.lineTo(0.102, 0.512);
  collarShape.lineTo(0.072, 0.512);
  collarShape.closePath();
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  collarGeo.translate(0, 0, -0.013);
  collarGeo.rotateY(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, tipSteel);
  g.add(collar);

  // Twin beveled sharp chisel prongs (split nail-puller claw) extending seamlessly from steel collar
  const prongShape = new THREE.Shape();
  prongShape.moveTo(0.088, 0.511);
  prongShape.quadraticCurveTo(0.138, 0.506, 0.174, 0.432); // crisp sharp tip edge
  prongShape.lineTo(0.171, 0.430);
  prongShape.quadraticCurveTo(0.132, 0.482, 0.086, 0.484);
  prongShape.closePath();

  const prongGeo = new THREE.ExtrudeGeometry(prongShape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0015,
    bevelSegments: 2,
    curveSegments: 10,
  });
  prongGeo.translate(0, 0, -0.0045);
  prongGeo.rotateY(Math.PI / 2);
  const leftProng = new THREE.Mesh(prongGeo, tipSteel);
  leftProng.position.x = -0.0082;
  const rightProng = new THREE.Mesh(prongGeo, tipSteel);
  rightProng.position.x = 0.0082;
  g.add(leftProng, rightProng);

  // Seamless sharp tapered bottom pry-chisel wedge welded into base of red shaft
  const heelShape = new THREE.Shape();
  heelShape.moveTo(-0.012, -0.086);
  heelShape.lineTo(0.012, -0.086);
  heelShape.quadraticCurveTo(-0.002, -0.128, -0.030, -0.164); // razor-thin bottom wedge tip
  heelShape.lineTo(-0.032, -0.162);
  heelShape.quadraticCurveTo(-0.014, -0.126, -0.012, -0.086);
  heelShape.closePath();

  const heelGeo = new THREE.ExtrudeGeometry(heelShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 8,
  });
  heelGeo.translate(0, 0, -0.012);
  heelGeo.rotateY(Math.PI / 2);
  const wedge = new THREE.Mesh(heelGeo, tipSteel);
  g.add(wedge);

  return g;
}

function buildMuzzleFlash(): THREE.Group {
  const muzzleFlash = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffc84a,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), flashMat);
  muzzleFlash.add(core);
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.085, 5), flashMat);
    spike.rotation.z = (i * Math.PI) / 2 + 0.35;
    spike.position.set(Math.cos(spike.rotation.z) * 0.032, Math.sin(spike.rotation.z) * 0.032, 0);
    muzzleFlash.add(spike);
  }
  muzzleFlash.visible = false;
  return muzzleFlash;
}

const ARM_REACH = 0.39;

export interface ClimbGrip {
  left: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
}

export function armIK(
  side: number,
  w: { x: number; y: number; z: number }
): { px: number; py: number; pz: number; rx: number; ry: number } {
  const sx = side * 0.2;
  const sy = -0.24;
  const sz = 0.05;
  let dx = w.x - sx;
  let dy = w.y - sy;
  let dz = w.z - sz;
  const len = Math.max(0.05, Math.hypot(dx, dy, dz));
  dx /= len;
  dy /= len;
  dz /= len;
  return {
    px: w.x - dx * ARM_REACH,
    py: w.y - dy * ARM_REACH,
    pz: w.z - dz * ARM_REACH,
    rx: Math.atan2(dy, -dz),
    ry: Math.asin(Math.max(-1, Math.min(1, -dx))),
  };
}

function buildReloadProps(): {
  spareMag: THREE.Mesh;
  pistolMag: THREE.Mesh;
  smgMag: THREE.Mesh;
  akMag: THREE.Group;
  shotgunShell: THREE.Group;
  speedLoader: THREE.Group;
  hideAll: () => void;
} {
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.35, metalness: 0.8 });
  const bakelite = new THREE.MeshStandardMaterial({ color: 0x7d361d, roughness: 0.55, metalness: 0.12 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a841, roughness: 0.28, metalness: 0.88 });
  const redHull = new THREE.MeshStandardMaterial({ color: 0xb81d18, roughness: 0.48, metalness: 0.1 });

  // Slim pistol 9mm magazine
  const pistolMag = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.03), darkSteel);
  pistolMag.position.set(0, 0.02, -0.01);
  pistolMag.rotation.x = 0.22;

  // Long stick SMG magazine
  const smgMag = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.18, 0.026), darkSteel);
  smgMag.position.set(0, 0.04, -0.01);
  smgMag.rotation.x = 0.08;

  // Curved AK-style banana magazine
  const akMag = new THREE.Group();
  const akUpper = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.042), bakelite);
  akUpper.position.set(0, 0.02, -0.01);
  const akLower = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.042), bakelite);
  akLower.position.set(0, -0.055, -0.024);
  akLower.rotation.x = 0.32;
  akMag.add(akUpper, akLower);

  // Vivid 12-gauge red shotgun shell with brass base
  const shotgunShell = new THREE.Group();
  const hullGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.042, 8);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, redHull);
  hull.position.set(0, 0, -0.025);
  const brassGeo = new THREE.CylinderGeometry(0.0116, 0.0124, 0.015, 8);
  brassGeo.rotateX(Math.PI / 2);
  const brass = new THREE.Mesh(brassGeo, brassMat);
  brass.position.set(0, 0, 0.002);
  shotgunShell.add(hull, brass);

  // 6-round revolver speedloader
  const speedLoader = new THREE.Group();
  const puckGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.022, 10);
  puckGeo.rotateX(Math.PI / 2);
  const puck = new THREE.Mesh(puckGeo, darkSteel);
  speedLoader.add(puck);
  const roundGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.026, 6);
  roundGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const round = new THREE.Mesh(roundGeo, brassMat);
    round.position.set(Math.cos(a) * 0.013, Math.sin(a) * 0.013, -0.02);
    speedLoader.add(round);
  }

  const hideAll = () => {
    pistolMag.visible = false;
    smgMag.visible = false;
    akMag.visible = false;
    shotgunShell.visible = false;
    speedLoader.visible = false;
  };
  hideAll();

  return {
    spareMag: pistolMag,
    pistolMag,
    smgMag,
    akMag,
    shotgunShell,
    speedLoader,
    hideAll,
  };
}

// Reusable math scratch objects (zero per-frame allocations)
const _fkPos = new THREE.Vector3();
const _fkQuat = new THREE.Quaternion();
const _UNIT_SCALE = new THREE.Vector3(1, 1, 1);
const _fkOutScale = new THREE.Vector3(1, 1, 1);
const _fkEuler = new THREE.Euler();
const _fkMatRoot = new THREE.Matrix4();
const _fkMatWrist = new THREE.Matrix4();
const _fkMatSock = new THREE.Matrix4();
const _fkMatFull = new THREE.Matrix4();
const _sockPos = new THREE.Vector3();
const _sockQuat = new THREE.Quaternion();
const _vLocal = new THREE.Vector3();
const _vCamPalm = new THREE.Vector3();
const _vCamWrist = new THREE.Vector3();
const _vPalmOff = new THREE.Vector3();
const _qRelHand = new THREE.Quaternion();
const _qDesHand = new THREE.Quaternion();
const _qLeftRoot = new THREE.Quaternion();
const _qLeftWrist = new THREE.Quaternion();
const _eLeftWrist = new THREE.Euler(0, 0, 0, 'ZYX');

export interface ArmPoseTarget {
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  curl: number;
  wrx: number;
  wry: number;
  wrz: number;
}

export function lerpArmPose(a: ArmPoseTarget, b: ArmPoseTarget, k: number): ArmPoseTarget {
  const t = Math.max(0, Math.min(1, k));
  return {
    px: a.px + (b.px - a.px) * t,
    py: a.py + (b.py - a.py) * t,
    pz: a.pz + (b.pz - a.pz) * t,
    rx: a.rx + (b.rx - a.rx) * t,
    ry: a.ry + (b.ry - a.ry) * t,
    rz: a.rz + (b.rz - a.rz) * t,
    curl: a.curl + (b.curl - a.curl) * t,
    wrx: a.wrx + (b.wrx - a.wrx) * t,
    wry: a.wry + (b.wry - a.wry) * t,
    wrz: a.wrz + (b.wrz - a.wrz) * t,
  };
}

export function computeFistsPose(params: {
  walkDist: number;
  speedRatio: number;
  grounded: boolean;
  guardBlend: number;
  fistSpread: number;
  timeSec: number;
}): { left: ArmPoseTarget; right: ArmPoseTarget } {
  const { walkDist, speedRatio, grounded, guardBlend, fistSpread, timeSec } = params;
  const bobMult = grounded ? 1 : 0.22;
  const walkWave = walkDist * 2.1;
  const swing = Math.sin(walkWave) * speedRatio * bobMult;
  const counterLift = (1 - Math.cos(walkWave * 2)) * 0.5 * speedRatio * bobMult;

  const breathA = Math.sin(timeSec * 2.1);
  const breathB = Math.sin(timeSec * 3.4 + 1.15);
  const idleFactor = Math.max(0, 1 - speedRatio * 1.4);

  // Relaxed lowered stance: separated laterally and positioned so BOTH hands remain clearly visible on mobile & desktop
  const relaxedL: ArmPoseTarget = {
    px: -0.315 * fistSpread - Math.abs(swing) * 0.008,
    py: -0.258 + breathA * 0.007 * idleFactor + counterLift * 0.012 + Math.max(-0.008, swing * 0.022),
    pz: 0.015 - swing * 0.068 + breathB * 0.004 * idleFactor,
    rx: 0.205 + swing * 0.115 + breathA * 0.016 * idleFactor,
    ry: -0.055 + swing * 0.035,
    rz: -0.11 - swing * 0.03,
    curl: 0.64 + Math.abs(swing) * 0.08,
    wrx: 0.04 + swing * 0.05,
    wry: -0.05,
    wrz: 0.16 - swing * 0.04,
  };

  const relaxedR: ArmPoseTarget = {
    px: 0.315 * fistSpread + Math.abs(swing) * 0.008,
    py: -0.258 + breathA * 0.007 * idleFactor + counterLift * 0.012 + Math.max(-0.008, -swing * 0.022),
    pz: 0.015 + swing * 0.068 - breathB * 0.004 * idleFactor,
    rx: 0.205 - swing * 0.115 + breathA * 0.016 * idleFactor,
    ry: 0.055 + swing * 0.035,
    rz: 0.11 - swing * 0.03,
    curl: 0.64 + Math.abs(swing) * 0.08,
    wrx: 0.04 - swing * 0.05,
    wry: 0.05,
    wrz: -0.16 - swing * 0.04,
  };

  if (guardBlend <= 0.001) {
    return { left: relaxedL, right: relaxedR };
  }

  // Active boxing guard (used briefly when punching), arms clearly separated and ready to hook
  const guardL: ArmPoseTarget = {
    px: -0.295 * fistSpread,
    py: -0.228 + breathA * 0.005 + counterLift * 0.01,
    pz: 0.018 - swing * 0.03,
    rx: 0.28 + swing * 0.05,
    ry: -0.06,
    rz: -0.16,
    curl: 0.98,
    wrx: 0.07,
    wry: 0,
    wrz: 0.22,
  };
  const guardR: ArmPoseTarget = {
    px: 0.295 * fistSpread,
    py: -0.228 + breathA * 0.005 + counterLift * 0.01,
    pz: 0.018 + swing * 0.03,
    rx: 0.28 - swing * 0.05,
    ry: 0.06,
    rz: 0.16,
    curl: 0.98,
    wrx: 0.07,
    wry: 0,
    wrz: -0.22,
  };

  return {
    left: lerpArmPose(relaxedL, guardL, guardBlend),
    right: lerpArmPose(relaxedR, guardR, guardBlend),
  };
}

/**
 * Computes realistic straight-to-center fist punch poses (one arm at a time)
 * extending straight along the aim ray toward the center reticle using armIK.
 */
export function computeFistPunchPoses(params: {
  attackProgress: number;
  attackSide: number;
  baseLeft: ArmPoseTarget;
  baseRight: ArmPoseTarget;
  fistSpread: number;
}): { left: ArmPoseTarget; right: ArmPoseTarget } {
  const { attackProgress, attackSide, baseLeft, baseRight, fistSpread } = params;
  const p = Math.max(0, Math.min(1, attackProgress));
  const smooth = (a: number, b: number) => {
    const t = Math.max(0, Math.min(1, (p - a) / Math.max(0.001, b - a)));
    return t * t * (3 - 2 * t);
  };
  const lerp3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, k: number) => ({
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
  });

  const isLeft = attackSide === 0;
  const side = isLeft ? -1 : 1;
  const basePunch = isLeft ? baseLeft : baseRight;
  const baseGuard = isLeft ? baseRight : baseLeft;

  // Approximate current wrist start from base shoulder pose
  const startWrist = {
    x: basePunch.px - Math.sin(basePunch.ry) * ARM_REACH * 0.72,
    y: basePunch.py + Math.sin(basePunch.rx) * ARM_REACH * 0.85,
    z: basePunch.pz - Math.cos(basePunch.rx) * Math.cos(basePunch.ry) * ARM_REACH,
  };
  // Tight shoulder chamber slightly back/high before launching straight forward
  const chamberWrist = {
    x: side * 0.21 * fistSpread,
    y: -0.14,
    z: -0.22,
  };
  // Extended straight punch: wrist aligned right along the center crosshair so knuckles drive dead center
  const impactWrist = {
    x: side * 0.002,
    y: 0.024,
    z: -0.66,
  };

  const ikChamber = armIK(side, chamberWrist);
  const chamberPose: ArmPoseTarget = {
    px: ikChamber.px,
    py: ikChamber.py,
    pz: ikChamber.pz,
    rx: ikChamber.rx,
    ry: ikChamber.ry,
    rz: -side * 0.28,
    curl: 1.0,
    wrx: 0.04,
    wry: side * 0.06,
    wrz: -side * 0.14,
  };

  const ikImpact = armIK(side, impactWrist);
  const impactPose: ArmPoseTarget = {
    px: ikImpact.px,
    py: ikImpact.py,
    pz: ikImpact.pz,
    rx: ikImpact.rx,
    ry: ikImpact.ry,
    rz: side * 0.14, // natural forearm pronation turning knuckles flat into impact
    curl: 1.0,
    wrx: 0.02,
    wry: -side * 0.04,
    wrz: side * 0.08,
  };

  const tightGuardPose: ArmPoseTarget = {
    px: -side * 0.255 * fistSpread,
    py: -0.19,
    pz: 0.015,
    rx: 0.34,
    ry: -side * 0.12,
    rz: -side * 0.18,
    curl: 0.98,
    wrx: 0.07,
    wry: 0,
    wrz: side * 0.22,
  };

  let punchPose: ArmPoseTarget;
  let otherPose: ArmPoseTarget;

  if (p < 0.16) {
    const k = smooth(0, 0.16);
    const w = lerp3(startWrist, chamberWrist, k);
    const ik = armIK(side, w);
    punchPose = {
      px: ik.px,
      py: ik.py,
      pz: ik.pz,
      rx: ik.rx,
      ry: ik.ry,
      rz: basePunch.rz + (chamberPose.rz - basePunch.rz) * k,
      curl: basePunch.curl + (1.0 - basePunch.curl) * k,
      wrx: basePunch.wrx + (chamberPose.wrx - basePunch.wrx) * k,
      wry: basePunch.wry + (chamberPose.wry - basePunch.wry) * k,
      wrz: basePunch.wrz + (chamberPose.wrz - basePunch.wrz) * k,
    };
    otherPose = lerpArmPose(baseGuard, tightGuardPose, k);
  } else if (p < 0.4) {
    // Fast explosive drive along straight line to center crosshair
    const raw = Math.max(0, Math.min(1, (p - 0.16) / 0.24));
    const snap = 1 - Math.pow(1 - raw, 2.35);
    const w = lerp3(chamberWrist, impactWrist, snap);
    const ik = armIK(side, w);
    punchPose = {
      px: ik.px,
      py: ik.py,
      pz: ik.pz,
      rx: ik.rx,
      ry: ik.ry,
      rz: chamberPose.rz + (impactPose.rz - chamberPose.rz) * snap,
      curl: 1.0,
      wrx: chamberPose.wrx + (impactPose.wrx - chamberPose.wrx) * snap,
      wry: chamberPose.wry + (impactPose.wry - chamberPose.wry) * snap,
      wrz: chamberPose.wrz + (impactPose.wrz - chamberPose.wrz) * snap,
    };
    otherPose = tightGuardPose;
  } else if (p < 0.54) {
    // Brief impact follow-through settle so punch lands with tangible weight
    const k = smooth(0.4, 0.54);
    const settleW = lerp3(impactWrist, { x: impactWrist.x, y: impactWrist.y - 0.008, z: impactWrist.z + 0.03 }, k);
    const ik = armIK(side, settleW);
    punchPose = {
      ...impactPose,
      px: ik.px,
      py: ik.py,
      pz: ik.pz,
      rx: ik.rx,
      ry: ik.ry,
    };
    otherPose = tightGuardPose;
  } else {
    // Weighted human retraction back to stance
    const k = smooth(0.54, 1.0);
    const settleW = { x: impactWrist.x, y: impactWrist.y - 0.008, z: impactWrist.z + 0.03 };
    const w = lerp3(settleW, startWrist, k);
    const ik = armIK(side, w);
    punchPose = {
      px: basePunch.px * k + ik.px * (1 - k),
      py: basePunch.py * k + ik.py * (1 - k),
      pz: basePunch.pz * k + ik.pz * (1 - k),
      rx: basePunch.rx * k + ik.rx * (1 - k),
      ry: basePunch.ry * k + ik.ry * (1 - k),
      rz: impactPose.rz + (basePunch.rz - impactPose.rz) * k,
      curl: 1.0 + (basePunch.curl - 1.0) * k,
      wrx: impactPose.wrx + (basePunch.wrx - impactPose.wrx) * k,
      wry: impactPose.wry + (basePunch.wry - impactPose.wry) * k,
      wrz: impactPose.wrz + (basePunch.wrz - impactPose.wrz) * k,
    };
    otherPose = lerpArmPose(tightGuardPose, baseGuard, k);
  }

  return isLeft ? { left: punchPose, right: otherPose } : { left: otherPose, right: punchPose };
}

export function stepSprintFireBlend(params: {
  isSprinting: boolean;
  speedRatio: number;
  grounded: boolean;
  attackProgress: number;
  reloadProgress: number;
  climbProgress: number;
  fireHoldTimer: number;
  sprintBlend: number;
  dt: number;
}): { fireHoldTimer: number; sprintBlend: number } {
  const safeDt = Math.max(0.0001, params.dt);
  let fireHoldTimer = Math.max(0, params.fireHoldTimer - safeDt);
  if (params.attackProgress >= 0) {
    fireHoldTimer = 0.32;
  }

  const wantsSprintCarry =
    params.isSprinting &&
    params.speedRatio > 0.35 &&
    params.grounded &&
    fireHoldTimer <= 0 &&
    params.reloadProgress < 0 &&
    params.climbProgress < 0;

  const target = wantsSprintCarry ? 1 : 0;
  const rate = target > params.sprintBlend ? 9.5 : 13.5;
  const k = 1 - Math.exp(-rate * safeDt);
  const sprintBlend = params.sprintBlend + (target - params.sprintBlend) * k;

  return { fireHoldTimer, sprintBlend };
}

function computeSocketTransform(p: ArmPoseTarget, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
  _fkEuler.set(p.rx, p.ry, p.rz, 'XYZ');
  _fkQuat.setFromEuler(_fkEuler);
  _fkPos.set(p.px, p.py, p.pz);
  _fkMatRoot.compose(_fkPos, _fkQuat, _UNIT_SCALE);

  _fkEuler.set(p.wrx, p.wry, p.wrz, 'ZYX');
  _fkQuat.setFromEuler(_fkEuler);
  _fkPos.set(0, 0, -0.388);
  _fkMatWrist.compose(_fkPos, _fkQuat, _UNIT_SCALE);

  _fkPos.set(0, -0.008, -0.062);
  _fkQuat.identity();
  _fkMatSock.compose(_fkPos, _fkQuat, _UNIT_SCALE);

  _fkMatFull.multiplyMatrices(_fkMatRoot, _fkMatWrist).multiply(_fkMatSock);
  _fkMatFull.decompose(outPos, outQuat, _fkOutScale);
}

/**
 * Computes exact left-arm shoulder+wrist pose so the left palm grips `localPt` in rightArm.weaponSocket space.
 */
function solveLeftHandOnSocket(
  rightPose: ArmPoseTarget,
  localPt: { x: number; y: number; z: number },
  handRelEuler: { rx: number; ry: number; rz: number },
  curl = 0.92,
  elbowRoll = 0.08
): ArmPoseTarget {
  computeSocketTransform(rightPose, _sockPos, _sockQuat);
  _vLocal.set(localPt.x, localPt.y, localPt.z).applyQuaternion(_sockQuat);
  _vCamPalm.copy(_sockPos).add(_vLocal);

  _fkEuler.set(handRelEuler.rx, handRelEuler.ry, handRelEuler.rz, 'ZYX');
  _qRelHand.setFromEuler(_fkEuler);
  _qDesHand.multiplyQuaternions(_sockQuat, _qRelHand);

  // Palm center sits ~0.048 forward (-Z) and ~0.012 down (-Y) from leftArm.wristPivot
  _vPalmOff.set(0, -0.012, -0.048).applyQuaternion(_qDesHand);
  _vCamWrist.copy(_vCamPalm).sub(_vPalmOff);

  const ik = armIK(-1, _vCamWrist);
  _fkEuler.set(ik.rx, ik.ry, elbowRoll, 'XYZ');
  _qLeftRoot.setFromEuler(_fkEuler);
  _qLeftWrist.copy(_qLeftRoot).invert().multiply(_qDesHand);
  _eLeftWrist.setFromQuaternion(_qLeftWrist, 'ZYX');

  return {
    px: ik.px,
    py: ik.py,
    pz: ik.pz,
    rx: ik.rx,
    ry: ik.ry,
    rz: elbowRoll,
    curl,
    wrx: _eLeftWrist.x,
    wry: _eLeftWrist.y,
    wrz: _eLeftWrist.z,
  };
}

export function createFirstPersonRig(): FirstPersonRig {
  const root = new THREE.Group();
  const leftArm = buildArm(false);
  const rightArm = buildArm(true);
  root.add(leftArm.root, rightArm.root);

  const batMesh = buildBaseballBat();
  const crowbarMesh = buildCrowbar();
  const muzzleFlash = buildMuzzleFlash();

  const firearmHolder = new THREE.Group();
  rightArm.weaponSocket.add(batMesh, crowbarMesh, firearmHolder, muzzleFlash);

  const firearmMeshes: Partial<Record<FirearmId, THREE.Group>> = {};
  const firearmSightY: Record<FirearmId, number> = {
    pistol: 0.094,
    revolver: 0.09,
    smg: 0.129,
    shotgun: 0.075,
    rifle: 0.106,
  };
  const firearmMuzzles: Record<FirearmId, THREE.Vector3> = {
    pistol: new THREE.Vector3(0, 0.07, -0.179),
    revolver: new THREE.Vector3(0, 0.071, -0.241),
    smg: new THREE.Vector3(0, 0.084, -0.3),
    shotgun: new THREE.Vector3(0, 0.043, -0.533),
    rifle: new THREE.Vector3(0, 0.065, -0.476),
  };

  const reloadProps = buildReloadProps();
  leftArm.weaponSocket.add(
    reloadProps.pistolMag,
    reloadProps.smgMag,
    reloadProps.akMag,
    reloadProps.shotgunShell,
    reloadProps.speedLoader
  );

  let currentWeapon: WeaponId = 'fists';
  let twoHandBlend = 0;
  let fireHoldTimer = 0;
  let sprintBlend = 0;
  let combatGuardTimer = 0;
  let equipTimer = 0;
  let animTimeSec = 0;
  let lastAttackProgress = -1;
  let lastAttackSide = 0;
  let lastClimbProgress = -1;
  let lastReloadProgress = -1;
  let lastRecoilKick = 0;
  let lastAiming = false;
  let lastWalkDist = 0;
  let lastSpeedRatio = 0;

  const isDescendantOf = (obj: THREE.Object3D, ancestor: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  };

  const setArmMeshesVisible = (visible: boolean) => {
    const toggleArm = (arm: ArticulatedArm) => {
      arm.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !isDescendantOf(obj, arm.weaponSocket)) {
          obj.visible = visible;
        }
      });
    };
    toggleArm(leftArm);
    toggleArm(rightArm);
  };

  const setFirearmTemplates = (weapons: Record<FirearmId, WeaponAssetTemplate>) => {
    while (firearmHolder.children.length > 0) {
      firearmHolder.remove(firearmHolder.children[0]);
    }
    (Object.keys(weapons) as FirearmId[]).forEach((id) => {
      const tpl = weapons[id];
      const clone = tpl.group.clone();
      clone.visible = currentWeapon === id;
      firearmHolder.add(clone);
      firearmMeshes[id] = clone;
      firearmSightY[id] = tpl.sightLocalY;
      firearmMuzzles[id] = tpl.muzzleLocal.clone();
    });
    if (isFirearmWeapon(currentWeapon)) {
      muzzleFlash.position.copy(firearmMuzzles[currentWeapon]);
    }
  };

  const setActiveWeapon = (weapon: WeaponId) => {
    const changed = currentWeapon !== weapon;
    currentWeapon = weapon;
    twoHandBlend = 0;
    fireHoldTimer = 0;
    combatGuardTimer = 0;
    if (changed) {
      equipTimer = 0.24;
    }
    batMesh.visible = weapon === 'bat';
    crowbarMesh.visible = weapon === 'crowbar';
    (Object.keys(firearmMeshes) as FirearmId[]).forEach((id) => {
      const g = firearmMeshes[id];
      if (g) g.visible = weapon === id;
    });
    if (isFirearmWeapon(weapon)) {
      muzzleFlash.position.copy(firearmMuzzles[weapon]);
    }
    leftArm.root.visible = true;
    rightArm.root.visible = true;
    reloadProps.hideAll();
    muzzleFlash.visible = false;
  };
  setActiveWeapon('fists');

  const curLeft: ArmPoseTarget = {
    px: -0.315, py: -0.258, pz: 0.015, rx: 0.205, ry: -0.055, rz: -0.11, curl: 0.64,
    wrx: 0.04, wry: -0.05, wrz: 0.16,
  };
  const curRight: ArmPoseTarget = {
    px: 0.315, py: -0.258, pz: 0.015, rx: 0.205, ry: 0.055, rz: 0.11, curl: 0.64,
    wrx: 0.04, wry: 0.05, wrz: -0.16,
  };
  const velLeft: ArmPoseTarget = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, curl: 0, wrx: 0, wry: 0, wrz: 0 };
  const velRight: ArmPoseTarget = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, curl: 0, wrx: 0, wry: 0, wrz: 0 };

  const stepSpring = (cur: number, vel: number, target: number, omega: number, dt: number): [number, number] => {
    const n1 = vel - (cur - target) * (omega * omega * dt);
    const n2 = 1 + omega * dt;
    const nextVel = n1 / (n2 * n2);
    const nextCur = cur + nextVel * dt;
    return [nextCur, nextVel];
  };

  const applyArmPose = (
    arm: ArticulatedArm,
    p: ArmPoseTarget,
    vel: ArmPoseTarget,
    target: ArmPoseTarget,
    dt: number,
    poseSpeed = 18
  ) => {
    const isFinitePose = (pose: ArmPoseTarget) =>
      Number.isFinite(pose.px) &&
      Number.isFinite(pose.py) &&
      Number.isFinite(pose.pz) &&
      Number.isFinite(pose.rx) &&
      Number.isFinite(pose.ry) &&
      Number.isFinite(pose.rz) &&
      Number.isFinite(pose.curl) &&
      Number.isFinite(pose.wrx) &&
      Number.isFinite(pose.wry) &&
      Number.isFinite(pose.wrz);

    if (!isFinitePose(target)) return;

    if (poseSpeed >= 95 || !isFinitePose(p) || !isFinitePose(vel)) {
      p.px = target.px; p.py = target.py; p.pz = target.pz;
      p.rx = target.rx; p.ry = target.ry; p.rz = target.rz;
      p.curl = target.curl;
      p.wrx = target.wrx; p.wry = target.wry; p.wrz = target.wrz;
      vel.px = vel.py = vel.pz = vel.rx = vel.ry = vel.rz = vel.curl = vel.wrx = vel.wry = vel.wrz = 0;
    } else {
      const totalDt = Math.min(0.16, Math.max(0.001, dt));
      const steps = Math.max(1, Math.ceil(totalDt / 0.022));
      const subDt = totalDt / steps;
      const omega = poseSpeed;
      for (let s = 0; s < steps; s++) {
        [p.px, vel.px] = stepSpring(p.px, vel.px, target.px, omega, subDt);
        [p.py, vel.py] = stepSpring(p.py, vel.py, target.py, omega, subDt);
        [p.pz, vel.pz] = stepSpring(p.pz, vel.pz, target.pz, omega, subDt);
        [p.rx, vel.rx] = stepSpring(p.rx, vel.rx, target.rx, omega, subDt);
        [p.ry, vel.ry] = stepSpring(p.ry, vel.ry, target.ry, omega, subDt);
        [p.rz, vel.rz] = stepSpring(p.rz, vel.rz, target.rz, omega, subDt);
        [p.curl, vel.curl] = stepSpring(p.curl, vel.curl, target.curl, omega * 1.1, subDt);
        [p.wrx, vel.wrx] = stepSpring(p.wrx, vel.wrx, target.wrx, omega, subDt);
        [p.wry, vel.wry] = stepSpring(p.wry, vel.wry, target.wry, omega, subDt);
        [p.wrz, vel.wrz] = stepSpring(p.wrz, vel.wrz, target.wrz, omega, subDt);
      }
    }

    arm.root.position.set(p.px, p.py, p.pz);
    arm.root.rotation.set(p.rx, p.ry, p.rz);
    arm.wristPivot.rotation.set(p.wrx, p.wry, p.wrz);

    for (let i = 0; i < arm.fingers.length; i++) {
      const f = arm.fingers[i];
      const mid = arm.fingerMids[i];
      const slightSpread = (i - 1.5) * 0.038 * (1 - p.curl);
      f.rotation.set(-p.curl * 0.92, slightSpread, 0);
      mid.rotation.x = -p.curl * 0.88;
    }
    arm.thumb.rotation.x = -p.curl * 0.62;
    arm.thumb.rotation.z = (arm === rightArm ? 1 : -1) * p.curl * 0.58;
    arm.thumbTip.rotation.x = -p.curl * 0.55;
  };

  const updateAnimation: FirstPersonRig['updateAnimation'] = ({
    weapon,
    walkDist,
    speedRatio,
    isSprinting,
    aiming,
    grounded,
    airVelY,
    attackProgress,
    attackSide,
    reloadProgress,
    climbProgress,
    climbGrip,
    ragdoll,
    recoilKick,
    swayX,
    swayY,
    muzzleTimer,
    dt,
    cameraAspect = 1.6,
  }) => {
    lastAttackProgress = attackProgress;
    lastAttackSide = attackSide;
    lastClimbProgress = climbProgress;
    lastReloadProgress = reloadProgress;
    lastRecoilKick = recoilKick;
    lastAiming = aiming;
    lastWalkDist = walkDist;
    lastSpeedRatio = speedRatio;
    const springDt = Math.min(0.16, Math.max(0.001, dt));
    const safeDt = Math.min(0.06, springDt);
    animTimeSec += safeDt;

    const bobMult = grounded ? 1 : 0.18;
    const walkWave = walkDist * 2.1;
    const bobX = Math.cos(walkWave) * 0.013 * speedRatio * bobMult;
    const bobY = Math.pow(Math.sin(walkWave), 2) * 0.015 * speedRatio * bobMult;
    const walkSwing = Math.sin(walkWave) * speedRatio * bobMult;
    const idleBreath = Math.sin(animTimeSec * 2.4) * 0.0042;
    const airLagY = !grounded ? Math.max(-0.045, Math.min(0.045, -airVelY * 0.006)) : 0;

    if (weapon === 'fists' && attackProgress >= 0) {
      combatGuardTimer = 0.85;
    } else {
      combatGuardTimer = Math.max(0, combatGuardTimer - safeDt);
    }

    if (equipTimer > 0) {
      equipTimer = Math.max(0, equipTimer - safeDt);
    }

    const sf = stepSprintFireBlend({
      isSprinting,
      speedRatio,
      grounded,
      attackProgress,
      reloadProgress,
      climbProgress,
      fireHoldTimer,
      sprintBlend,
      dt: safeDt,
    });
    fireHoldTimer = sf.fireHoldTimer;
    sprintBlend = sf.sprintBlend;

    let tL: ArmPoseTarget = {
      px: -0.36, py: -0.26, pz: 0.06, rx: 0.24, ry: 0.28, rz: -0.18, curl: 0.9, wrx: 0, wry: 0, wrz: 0.28,
    };
    let tR: ArmPoseTarget = {
      px: 0.36, py: -0.26, pz: 0.06, rx: 0.24, ry: -0.28, rz: 0.18, curl: 0.9, wrx: 0, wry: 0, wrz: -0.28,
    };

    const isGun = isFirearmWeapon(weapon);
    const canAimNow = isGun && aiming && !isSprinting && reloadProgress < 0 && climbProgress < 0;
    const runAndGunActive = isGun && isSprinting && speedRatio > 0.35 && grounded && fireHoldTimer > 0 && reloadProgress < 0 && climbProgress < 0;

    let lockLeftToGun = false;
    let forendLocal = { x: 0, y: 0, z: -0.2 };
    let forendHandEuler = { rx: 0.12, ry: -0.68, rz: 2.02 };
    let forendCurl = 0.92;

    const fistSpread = cameraAspect < 1.15 ? Math.max(0.8, cameraAspect * 1.12) : 1.0;

    if (weapon === 'fists') {
      const guardBlend = Math.min(1, combatGuardTimer * 2.4);
      const fistsPose = computeFistsPose({
        walkDist,
        speedRatio,
        grounded,
        guardBlend,
        fistSpread,
        timeSec: animTimeSec,
      });
      tL = fistsPose.left;
      tR = fistsPose.right;
    } else if (weapon === 'bat') {
      tL = {
        px: -0.35, py: -0.32 + Math.abs(walkSwing) * 0.012, pz: 0.06 - walkSwing * 0.065,
        rx: 0.14 + walkSwing * 0.13, ry: 0.28, rz: -0.14, curl: 0.72, wrx: 0.04, wry: 0, wrz: 0.18,
      };
      tR = {
        px: 0.29, py: -0.24, pz: 0.04 + walkSwing * 0.018,
        rx: 0.08 - walkSwing * 0.035, ry: 0.12, rz: -0.08, curl: 0.96, wrx: -0.36, wry: 0.14, wrz: 0.22,
      };
    } else if (weapon === 'crowbar') {
      tL = {
        px: -0.355, py: -0.32 + Math.abs(walkSwing) * 0.012, pz: 0.06 - walkSwing * 0.065,
        rx: 0.12 + walkSwing * 0.13, ry: 0.26, rz: -0.14, curl: 0.72, wrx: 0.04, wry: 0, wrz: 0.18,
      };
      tR = {
        px: 0.29, py: -0.24, pz: 0.04 + walkSwing * 0.018,
        rx: 0.02 - walkSwing * 0.035, ry: 0.18, rz: -0.06, curl: 0.96, wrx: -0.58, wry: 0.18, wrz: 0.24,
      };
    } else if (isGun) {
      const sightY = firearmSightY[weapon];
      const isLongGun = weapon === 'smg' || weapon === 'shotgun' || weapon === 'rifle';

      if (weapon === 'revolver') {
        if (canAimNow) {
          const rIk = armIK(1, { x: 0, y: -sightY - 0.012, z: -0.47 });
          tR = {
            px: rIk.px, py: rIk.py, pz: rIk.pz, rx: rIk.rx, ry: rIk.ry, rz: 0,
            curl: 0.98, wrx: -rIk.rx, wry: -rIk.ry, wrz: 0,
          };
          tL = {
            px: -0.3, py: -0.36, pz: 0.08, rx: 0.08, ry: 0.12, rz: -0.1,
            curl: 0.45, wrx: 0, wry: 0, wrz: 0.15,
          };
        } else {
          tR = {
            px: 0.185, py: -0.205, pz: 0.012, rx: 0.035, ry: 0.055, rz: 0.01,
            curl: 0.97, wrx: 0.03, wry: 0, wrz: 0,
          };
          tL = {
            px: -0.31,
            py: -0.33 + Math.abs(walkSwing) * 0.018,
            pz: 0.065 - walkSwing * 0.075,
            rx: 0.16 + walkSwing * 0.16,
            ry: 0.1,
            rz: -0.14,
            curl: 0.5,
            wrx: 0.04,
            wry: 0,
            wrz: 0.18,
          };
        }
      } else {
        lockLeftToGun = true;
        if (weapon === 'pistol') {
          forendLocal = { x: -0.026, y: -0.038, z: -0.038 };
          forendHandEuler = { rx: 0.14, ry: -0.84, rz: 1.50 };
          forendCurl = 0.86;
        } else if (weapon === 'smg') {
          forendLocal = { x: -0.006, y: -0.016, z: -0.128 };
          forendHandEuler = { rx: 0.12, ry: -0.66, rz: 1.98 };
          forendCurl = 0.92;
        } else if (weapon === 'shotgun') {
          const pumpSlide =
            attackProgress >= 0.22 && attackProgress <= 0.82
              ? Math.sin(((attackProgress - 0.22) / 0.6) * Math.PI) * 0.082
              : 0;
          forendLocal = { x: -0.005, y: -0.014, z: -0.232 + pumpSlide };
          forendHandEuler = { rx: 0.14, ry: -0.58, rz: 2.08 };
          forendCurl = 0.92;
        } else {
          forendLocal = { x: -0.018, y: -0.020, z: -0.244 };
          forendHandEuler = { rx: 0.08, ry: -0.66, rz: 2.08 };
          forendCurl = 0.82;
        }

        if (canAimNow) {
          const aimDist = isLongGun ? -0.43 : -0.46;
          const rIk = armIK(1, { x: 0, y: -sightY - 0.012, z: aimDist });
          tR = {
            px: rIk.px,
            py: rIk.py,
            pz: rIk.pz,
            rx: rIk.rx,
            ry: rIk.ry,
            rz: 0,
            curl: 0.98,
            wrx: -rIk.rx,
            wry: -rIk.ry,
            wrz: 0,
          };
          if (weapon === 'pistol') {
            forendLocal = { x: -0.026, y: -0.040, z: -0.040 };
          } else {
            forendLocal.y -= 0.012;
          }
        } else if (weapon === 'pistol') {
          tR = { px: 0.16, py: -0.2, pz: 0.02, rx: 0.03, ry: 0.06, rz: 0.02, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        } else if (weapon === 'smg') {
          tR = { px: 0.155, py: -0.2, pz: 0.055, rx: 0.025, ry: 0.055, rz: 0.02, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        } else if (weapon === 'shotgun') {
          const pumpTilt =
            attackProgress >= 0.22 && attackProgress <= 0.82
              ? Math.sin(((attackProgress - 0.22) / 0.6) * Math.PI)
              : 0;
          tR = {
            px: 0.175,
            py: -0.215 - pumpTilt * 0.012,
            pz: 0.055 + pumpTilt * 0.02,
            rx: 0.04 + pumpTilt * 0.07,
            ry: 0.075,
            rz: -0.03 + pumpTilt * 0.14,
            curl: 0.97,
            wrx: 0.03,
            wry: 0,
            wrz: 0,
          };
        } else {
          tR = { px: 0.16, py: -0.2, pz: 0.05, rx: 0.02, ry: 0.05, rz: 0.02, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        }

        // Smooth grounded locomotion roll while run-and-gunning (eliminates SMG sprint-fire snap)
        if (runAndGunActive) {
          const runStep = walkDist * 2.2;
          tR.px += Math.cos(runStep) * 0.009;
          tR.py += Math.pow(Math.sin(runStep), 2) * 0.011 - 0.008;
          tR.pz += 0.01;
          tR.rz += Math.cos(runStep) * 0.035 + 0.04;
        }
      }
    }

    // Continuous Sprint Blend (prevents abrupt pose snaps when starting/stopping sprint or firing mid-sprint)
    if (sprintBlend > 0.005 && reloadProgress < 0 && climbProgress < 0) {
      const sp = walkDist * 2.3;
      const swing = Math.sin(sp);
      const lift = Math.cos(sp) * Math.cos(sp);
      let sL: ArmPoseTarget = tL;
      let sR: ArmPoseTarget = tR;

      if (weapon === 'fists') {
        // Keep both arms clearly framed in lower corners while running instead of dropping back-swing off-screen
        sL = {
          px: -0.29 * fistSpread,
          py: -0.232 + swing * 0.032 + lift * 0.01,
          pz: 0.01 - swing * 0.082,
          rx: 0.27 + swing * 0.15,
          ry: -0.06,
          rz: -0.14,
          curl: 0.94,
          wrx: 0.06 + swing * 0.05,
          wry: -0.03,
          wrz: 0.2,
        };
        sR = {
          px: 0.29 * fistSpread,
          py: -0.232 - swing * 0.032 + lift * 0.01,
          pz: 0.01 + swing * 0.082,
          rx: 0.27 - swing * 0.15,
          ry: 0.06,
          rz: 0.14,
          curl: 0.94,
          wrx: 0.06 - swing * 0.05,
          wry: 0.03,
          wrz: -0.2,
        };
      } else if (weapon === 'bat' || weapon === 'crowbar') {
        sL = {
          px: -0.275, py: -0.23 + swing * 0.06, pz: 0.05 - swing * 0.1,
          rx: 0.3 + swing * 0.15, ry: 0.14, rz: -0.16, curl: 0.92, wrx: 0.1, wry: 0, wrz: 0.25,
        };
        sR = {
          px: 0.265, py: -0.25 + lift * 0.012, pz: 0.04 + swing * 0.03,
          rx: 0.24 - swing * 0.07, ry: -0.1, rz: -0.34 + lift * 0.04, curl: 1.0, wrx: 0.14, wry: 0, wrz: 0.22,
        };
      } else if (weapon === 'revolver') {
        sR = {
          px: 0.185,
          py: -0.185 + lift * 0.022,
          pz: 0.03 + swing * 0.025,
          rx: 0.34 + swing * 0.06,
          ry: 0.16,
          rz: -0.15,
          curl: 0.97,
          wrx: 0.04,
          wry: 0,
          wrz: 0,
        };
        sL = {
          px: -0.265,
          py: -0.24 + swing * 0.065,
          pz: 0.04 - swing * 0.095,
          rx: 0.28 + swing * 0.22,
          ry: 0.12,
          rz: -0.14,
          curl: 0.55,
          wrx: 0.08,
          wry: 0,
          wrz: 0.22,
        };
      } else if (weapon === 'pistol') {
        sR = {
          px: 0.138,
          py: -0.225 + lift * 0.018,
          pz: 0.03 + swing * 0.018,
          rx: -0.22 + swing * 0.04,
          ry: 0.28,
          rz: 0.14,
          curl: 0.97,
          wrx: 0.04,
          wry: 0,
          wrz: 0,
        };
      } else if (weapon === 'smg') {
        // Smoother, tighter CQB high-port sprint for SMG so transitioning to/from firing feels fluid
        sR = {
          px: 0.142,
          py: -0.214 + lift * 0.016,
          pz: 0.048 + swing * 0.016,
          rx: -0.05 + swing * 0.035,
          ry: 0.33,
          rz: 0.15,
          curl: 0.97,
          wrx: 0.035,
          wry: 0,
          wrz: 0,
        };
      } else if (weapon === 'shotgun') {
        sR = {
          px: 0.148,
          py: -0.228 + lift * 0.02,
          pz: 0.05 + swing * 0.018,
          rx: 0.07 + swing * 0.038,
          ry: 0.46,
          rz: 0.2,
          curl: 0.97,
          wrx: 0.04,
          wry: 0,
          wrz: 0,
        };
      } else if (weapon === 'rifle') {
        sR = {
          px: 0.144,
          py: -0.222 + lift * 0.02,
          pz: 0.046 + swing * 0.018,
          rx: -0.07 + swing * 0.038,
          ry: 0.48,
          rz: 0.21,
          curl: 0.97,
          wrx: 0.04,
          wry: 0,
          wrz: 0,
        };
      }

      tL = lerpArmPose(tL, sL, sprintBlend);
      tR = lerpArmPose(tR, sR, sprintBlend);
    }

    reloadProps.hideAll();
    reloadProps.pistolMag.scale.setScalar(1);
    reloadProps.smgMag.scale.setScalar(1);
    reloadProps.akMag.scale.setScalar(1);
    reloadProps.shotgunShell.scale.setScalar(1);
    reloadProps.speedLoader.scale.setScalar(1);

    if (climbProgress >= 0 && climbGrip) {
      lockLeftToGun = false;
      const t = climbProgress;
      const hasWeapon = weapon !== 'fists';
      const sm = (v: number) => {
        const c = Math.max(0, Math.min(1, v));
        return c * c * (3 - 2 * c);
      };
      const lerp3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, k: number) => ({
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        z: a.z + (b.z - a.z) * k,
      });

      // Left hand: reaches forward palm-down and hooks fingers downward over ledge to pull body up
      const restL = { x: -0.20, y: -0.26, z: -0.28 };
      const grabL = hasWeapon
        ? { x: climbGrip.left.x + 0.10, y: climbGrip.left.y, z: climbGrip.left.z }
        : climbGrip.left;
      const wristL = t < 0.25 ? lerp3(restL, grabL, sm(t / 0.25)) : t < 0.80 ? grabL : lerp3(grabL, restL, sm((t - 0.80) / 0.20));
      const ikL = armIK(-1, wristL);
      const curlL = t < 0.25 ? 0.42 + sm(t / 0.25) * 0.44 : t < 0.80 ? 0.86 : 0.86 - sm((t - 0.80) / 0.20) * 0.42;
      const wrxClimb =
        t < 0.25
          ? -0.30 - sm(t / 0.25) * 0.28
          : t < 0.80
            ? -0.58 - sm((t - 0.25) / 0.55) * 0.30
            : -0.88 + sm((t - 0.80) / 0.20) * 0.45;
      tL = {
        px: ikL.px, py: ikL.py, pz: ikL.pz, rx: ikL.rx, ry: ikL.ry, rz: 0,
        curl: curlL, wrx: wrxClimb, wry: 0.06, wrz: 0.06,
      };

      if (!hasWeapon) {
        // Bare fists: both hands hook palm-down onto the wall edge!
        const restR = { x: 0.20, y: -0.26, z: -0.28 };
        const wristR = t < 0.25 ? lerp3(restR, climbGrip.right, sm(t / 0.25)) : t < 0.80 ? climbGrip.right : lerp3(climbGrip.right, restR, sm((t - 0.80) / 0.20));
        const ikR = armIK(1, wristR);
        tR = {
          px: ikR.px, py: ikR.py, pz: ikR.pz, rx: ikR.rx, ry: ikR.ry, rz: 0,
          curl: curlL, wrx: wrxClimb, wry: -0.06, wrz: -0.06,
        };
      } else {
        // Armed climb: right hand keeps holding the equipped weapon tucked cleanly at side-ready while left hand climbs!
        const heave = Math.sin(t * Math.PI);
        if (weapon === 'bat' || weapon === 'crowbar') {
          tR = {
            px: 0.25,
            py: -0.24 + heave * 0.035,
            pz: 0.03,
            rx: -0.06 + heave * 0.14,
            ry: 0.22,
            rz: -0.10,
            curl: 0.98,
            wrx: -0.48,
            wry: 0.18,
            wrz: 0.22,
          };
        } else {
          tR = {
            px: 0.20,
            py: -0.22 + heave * 0.035,
            pz: 0.035,
            rx: -0.26 + heave * 0.16,
            ry: 0.34,
            rz: 0.16,
            curl: 0.98,
            wrx: -0.16,
            wry: 0.12,
            wrz: -0.08,
          };
        }
      }
    } else if (climbProgress >= 0) {
      lockLeftToGun = false;
      const t = climbProgress;
      const hasWeapon = weapon !== 'fists';
      const sm = (v: number) => {
        const c = Math.max(0, Math.min(1, v));
        return c * c * (3 - 2 * c);
      };
      const reach = sm(t / 0.3);
      const pull = sm((t - 0.3) / 0.5);
      const push = sm((t - 0.8) / 0.2);
      let py: number;
      let pz: number;
      let rx: number;
      let curl: number;
      if (t < 0.3) {
        py = -0.09 + reach * 0.24;
        pz = -0.05 - reach * 0.12;
        rx = 0.22 - reach * 0.44;
        curl = 0.45 + reach * 0.45;
      } else if (t < 0.8) {
        py = 0.15 - pull * 0.38;
        pz = -0.17 + pull * 0.1;
        rx = -0.22 + pull * 0.54;
        curl = 0.92;
      } else {
        py = -0.23 - push * 0.05;
        pz = -0.07 + push * 0.1;
        rx = 0.32 + push * 0.08;
        curl = 0.92 - push * 0.45;
      }
      tL = { px: hasWeapon ? -0.12 : -0.2, py, pz, rx, ry: 0.12, rz: 0.05, curl, wrx: -0.74, wry: 0.08, wrz: 0.06 };
      if (!hasWeapon) {
        tR = { px: 0.2, py, pz, rx, ry: -0.12, rz: -0.05, curl, wrx: -0.74, wry: -0.08, wrz: -0.06 };
      } else {
        const heave = Math.sin(t * Math.PI);
        tR =
          weapon === 'bat' || weapon === 'crowbar'
            ? { px: 0.27, py: -0.24 + heave * 0.035, pz: 0.03, rx: -0.06 + heave * 0.14, ry: 0.22, rz: -0.10, curl: 0.98, wrx: -0.48, wry: 0.18, wrz: 0.22 }
            : { px: 0.21, py: -0.22 + heave * 0.035, pz: 0.035, rx: -0.26 + heave * 0.16, ry: 0.34, rz: 0.16, curl: 0.98, wrx: -0.16, wry: 0.12, wrz: -0.08 };
      }
    } else if (reloadProgress >= 0 && isGun) {
      // Five C1-continuous, realistic multi-stage firearm reload animations
      lockLeftToGun = false;
      const p = reloadProgress;
      const smooth = (a: number, b: number) => {
        const t = Math.max(0, Math.min(1, (p - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };

      if (weapon === 'pistol') {
        const startR: ArmPoseTarget = { px: 0.16, py: -0.2, pz: 0.02, rx: 0.03, ry: 0.06, rz: 0.02, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const cantR: ArmPoseTarget = { px: 0.13, py: -0.16, pz: 0.02, rx: 0.31, ry: 0.4, rz: 0.46, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const rackEndR: ArmPoseTarget = { px: 0.145, py: -0.16, pz: 0.02, rx: 0.16, ry: 0.2, rz: 0.11, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const startL = solveLeftHandOnSocket(startR, { x: -0.016, y: -0.028, z: -0.008 }, { rx: 0.06, ry: -0.82, rz: 1.42 }, 0.94);
        const reachMagL = solveLeftHandOnSocket(cantR, { x: -0.01, y: -0.19, z: 0.035 }, { rx: 0.1, ry: -0.75, rz: 1.3 }, 0.62);
        const seatMagL = solveLeftHandOnSocket(cantR, { x: -0.01, y: -0.04, z: 0.01 }, { rx: 0.1, ry: -0.75, rz: 1.3 }, 0.88);
        const grabSlideL = solveLeftHandOnSocket(cantR, { x: -0.015, y: 0.085, z: -0.075 }, { rx: -0.2, ry: -0.85, rz: 0.3 }, 0.78);

        if (p < 0.24) {
          const k = smooth(0, 0.24);
          tR = lerpArmPose(startR, cantR, k);
          tR.rz += Math.sin(k * Math.PI) * 0.06;
          tL = lerpArmPose(startL, reachMagL, k);
          tL.py -= Math.sin(k * Math.PI) * 0.07;
        } else if (p < 0.6) {
          const k = smooth(0.24, 0.6);
          const seatBump = k > 0.78 ? Math.sin(((k - 0.78) / 0.22) * Math.PI) * 0.022 : 0;
          reloadProps.pistolMag.visible = k < 0.92;
          reloadProps.pistolMag.scale.setScalar(Math.min(1, k * 3.5));
          tR = { ...cantR, py: cantR.py + seatBump, rx: cantR.rx + seatBump * 1.1 };
          tL = lerpArmPose(reachMagL, seatMagL, smooth(0.24, 0.56));
          if (k > 0.78) tL.py += seatBump;
        } else if (p < 0.7) {
          // Smooth hand transition from magwell heel up onto rear slide serrations
          const k = smooth(0.6, 0.7);
          tR = { ...cantR };
          tL = lerpArmPose(seatMagL, grabSlideL, k);
        } else if (p < 0.86) {
          const k = smooth(0.7, 0.86);
          const pull = Math.sin(k * Math.PI);
          tR = lerpArmPose(cantR, rackEndR, k);
          tR.py -= pull * 0.014;
          tR.pz += pull * 0.026;
          tL = solveLeftHandOnSocket(
            tR,
            { x: -0.015, y: 0.085, z: -0.075 + pull * 0.072 },
            { rx: -0.2, ry: -0.85, rz: 0.3 },
            0.94
          );
        } else {
          const s = smooth(0.86, 1.0);
          tR = lerpArmPose(rackEndR, startR, s);
          tL = solveLeftHandOnSocket(tR, { x: -0.016, y: -0.028, z: -0.008 }, { rx: 0.06, ry: -0.82, rz: 1.42 }, 0.94);
        }
      } else if (weapon === 'revolver') {
        const startR: ArmPoseTarget = { px: 0.185, py: -0.205, pz: 0.012, rx: 0.035, ry: 0.055, rz: 0.01, curl: 0.97, wrx: 0.03, wry: 0, wrz: 0 };
        const dumpR: ArmPoseTarget = { px: 0.15, py: -0.14, pz: 0.02, rx: 0.58, ry: 0.32, rz: 0.55, curl: 0.97, wrx: 0.03, wry: 0, wrz: 0 };
        const loadR: ArmPoseTarget = { px: 0.14, py: -0.16, pz: 0.03, rx: -0.28, ry: 0.42, rz: 0.58, curl: 0.97, wrx: 0.03, wry: 0, wrz: 0 };
        const restL: ArmPoseTarget = { px: -0.31, py: -0.33, pz: 0.065, rx: 0.16, ry: 0.1, rz: -0.14, curl: 0.5, wrx: 0.04, wry: 0, wrz: 0.18 };
        const readyL: ArmPoseTarget = { px: -0.26, py: -0.38, pz: 0.07, rx: -0.18, ry: 0.14, rz: -0.14, curl: 0.65, wrx: 0.04, wry: 0, wrz: 0.18 };
        const feedStartL = solveLeftHandOnSocket(loadR, { x: -0.045, y: 0.035, z: -0.035 }, { rx: 0.05, ry: -0.5, rz: 1.1 }, 0.8);
        const feedInL = solveLeftHandOnSocket(loadR, { x: -0.015, y: 0.035, z: -0.11 }, { rx: 0.05, ry: -0.5, rz: 1.1 }, 0.86);

        if (p < 0.24) {
          // Swing cylinder out & tilt skyward to dump brass
          const k = smooth(0, 0.24);
          tR = lerpArmPose(startR, dumpR, k);
          tL = lerpArmPose(restL, readyL, k);
        } else if (p < 0.38) {
          // Continuous dip from dump angle down to speedloader angle (fixes jump at 0.26)
          const k = smooth(0.24, 0.38);
          tR = lerpArmPose(dumpR, loadR, k);
          tL = lerpArmPose(readyL, feedStartL, k);
        } else if (p < 0.68) {
          const k = smooth(0.38, 0.68);
          reloadProps.speedLoader.visible = k < 0.9;
          reloadProps.speedLoader.scale.setScalar(Math.min(1, k * 3));
          const pushIn = k > 0.65 ? Math.sin(((k - 0.65) / 0.35) * Math.PI) : 0;
          tR = { ...loadR, py: loadR.py - pushIn * 0.012, rx: loadR.rx - pushIn * 0.05 };
          tL = lerpArmPose(feedStartL, feedInL, smooth(0.38, 0.66));
        } else if (p < 0.86) {
          // Crisp wrist flick to snap cylinder shut while left hand retracts smoothly
          const k = smooth(0.68, 0.86);
          const flick = Math.sin(k * Math.PI);
          tR = lerpArmPose(loadR, startR, k);
          tR.py -= flick * 0.016;
          tR.rz -= flick * 0.72;
          tR.wrz -= flick * 0.14;
          tL = lerpArmPose(feedInL, restL, k);
        } else {
          const s = smooth(0.86, 1.0);
          tR = lerpArmPose(tR, startR, 1);
          tR.pz += (1 - s) * 0.012;
          tL = restL;
        }
      } else if (weapon === 'smg') {
        const startR: ArmPoseTarget = { px: 0.155, py: -0.2, pz: 0.055, rx: 0.025, ry: 0.055, rz: 0.02, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const cantR: ArmPoseTarget = { px: 0.14, py: -0.16, pz: 0.05, rx: 0.185, ry: 0.415, rz: 0.38, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const rackEndR: ArmPoseTarget = { px: 0.145, py: -0.16, pz: 0.05, rx: 0.085, ry: 0.215, rz: 0.16, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const magSeatedL = solveLeftHandOnSocket(cantR, { x: -0.01, y: -0.05, z: -0.11 }, { rx: 0.1, ry: -0.68, rz: 1.8 }, 0.84);
        const magDropL = solveLeftHandOnSocket(cantR, { x: -0.01, y: -0.24, z: -0.11 }, { rx: 0.08, ry: -0.68, rz: 1.75 }, 0.72);
        const grabBoltL = solveLeftHandOnSocket(cantR, { x: -0.045, y: 0.065, z: -0.16 }, { rx: -0.1, ry: -0.5, rz: 0.6 }, 0.92);

        if (p < 0.28) {
          const k = smooth(0, 0.28);
          tR = lerpArmPose(startR, cantR, k);
          tL = solveLeftHandOnSocket(
            tR,
            { x: -0.01, y: -0.04 - k * 0.2, z: -0.12 + k * 0.01 },
            { rx: 0.1, ry: -0.68, rz: 1.8 },
            0.78
          );
        } else if (p < 0.6) {
          const k = smooth(0.28, 0.6);
          const slap = k > 0.78 ? Math.sin(((k - 0.78) / 0.22) * Math.PI) * 0.018 : 0;
          reloadProps.smgMag.visible = k < 0.92;
          reloadProps.smgMag.scale.setScalar(Math.min(1, k * 3.5));
          tR = { ...cantR, py: cantR.py + slap };
          tL = lerpArmPose(magDropL, magSeatedL, smooth(0.28, 0.56));
        } else if (p < 0.69) {
          // Smooth slide up to left charging handle
          tR = { ...cantR };
          tL = lerpArmPose(magSeatedL, grabBoltL, smooth(0.6, 0.69));
        } else if (p < 0.86) {
          const k = smooth(0.69, 0.86);
          const pull = Math.sin(k * Math.PI);
          tR = lerpArmPose(cantR, rackEndR, k);
          tR.py -= pull * 0.011;
          tR.pz += pull * 0.022;
          tL = solveLeftHandOnSocket(
            tR,
            { x: -0.045, y: 0.065, z: -0.16 + pull * 0.075 },
            { rx: -0.1, ry: -0.5, rz: 0.6 },
            0.94
          );
        } else {
          const s = smooth(0.86, 1.0);
          tR = lerpArmPose(rackEndR, startR, s);
          tL = solveLeftHandOnSocket(tR, { x: -0.006, y: -0.016, z: -0.128 }, { rx: 0.12, ry: -0.66, rz: 1.98 }, 0.92);
        }
      } else if (weapon === 'shotgun') {
        const startR: ArmPoseTarget = { px: 0.175, py: -0.215, pz: 0.055, rx: 0.04, ry: 0.075, rz: -0.03, curl: 0.97, wrx: 0.03, wry: 0, wrz: 0 };
        const cantR: ArmPoseTarget = { px: 0.14, py: -0.17, pz: 0.055, rx: 0.28, ry: 0.475, rz: 0.75, curl: 0.97, wrx: 0.03, wry: 0, wrz: 0 };
        const pumpReadyR: ArmPoseTarget = { px: 0.17, py: -0.205, pz: 0.055, rx: 0.06, ry: 0.115, rz: 0.03, curl: 0.97, wrx: 0.03, wry: 0, wrz: 0 };
        const portL = solveLeftHandOnSocket(cantR, { x: -0.015, y: -0.18, z: -0.05 }, { rx: 0.18, ry: -0.68, rz: 1.5 }, 0.76);
        const pumpGrabL = solveLeftHandOnSocket(cantR, { x: -0.005, y: -0.014, z: -0.232 }, { rx: 0.14, ry: -0.58, rz: 2.08 }, 0.94);

        if (p < 0.18) {
          const k = smooth(0, 0.18);
          tR = lerpArmPose(startR, cantR, k);
          tL = solveLeftHandOnSocket(
            tR,
            { x: -0.005 - k * 0.01, y: -0.014 - k * 0.166, z: -0.232 + k * 0.182 },
            { rx: 0.14 + k * 0.04, ry: -0.58 - k * 0.1, rz: 2.08 - k * 0.58 },
            0.92 - k * 0.16
          );
        } else if (p < 0.7) {
          reloadProps.shotgunShell.visible = true;
          const phase = (p - 0.18) / 0.52;
          const cycle = (phase * 3) % 1;
          const pushBump = cycle > 0.6 ? Math.sin(((cycle - 0.6) / 0.4) * Math.PI) : 0;
          const yFeed = cycle < 0.45 ? -0.18 + (cycle / 0.45) * 0.06 : -0.12 + ((cycle - 0.45) / 0.55) * 0.115;
          const zFeed = cycle < 0.45 ? -0.05 : -0.05 - ((cycle - 0.45) / 0.55) * 0.055;
          reloadProps.shotgunShell.scale.setScalar(cycle < 0.85 ? 1 : 0.6);
          tR = {
            ...cantR,
            py: cantR.py + pushBump * 0.014,
            rx: cantR.rx + pushBump * 0.03,
            rz: cantR.rz - pushBump * 0.08,
          };
          tL = solveLeftHandOnSocket(tR, { x: -0.015, y: yFeed, z: zFeed }, { rx: 0.18, ry: -0.68, rz: 1.5 }, 0.86);
        } else if (p < 0.77) {
          tR = { ...cantR };
          tL = lerpArmPose(portL, pumpGrabL, smooth(0.7, 0.77));
        } else if (p < 0.91) {
          const k = smooth(0.77, 0.91);
          const rack = Math.sin(k * Math.PI);
          tR = lerpArmPose(cantR, pumpReadyR, k);
          tR.pz += rack * 0.025;
          tL = solveLeftHandOnSocket(
            tR,
            { x: -0.005, y: -0.014, z: -0.232 + rack * 0.09 },
            { rx: 0.14, ry: -0.58, rz: 2.08 },
            0.94
          );
        } else {
          const s = smooth(0.91, 1.0);
          tR = lerpArmPose(pumpReadyR, startR, s);
          tL = solveLeftHandOnSocket(tR, { x: -0.005, y: -0.014, z: -0.232 }, { rx: 0.14, ry: -0.58, rz: 2.08 }, 0.92);
        }
      } else {
        // 5. RIFLE (AK): rock banana mag out forward, rock fresh AK mag back/up into magwell, pull charging handle!
        const startR: ArmPoseTarget = { px: 0.16, py: -0.2, pz: 0.05, rx: 0.02, ry: 0.05, rz: 0.02, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const cantR: ArmPoseTarget = { px: 0.14, py: -0.17, pz: 0.05, rx: 0.18, ry: 0.49, rz: 0.42, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const boltEndR: ArmPoseTarget = { px: 0.145, py: -0.17, pz: 0.05, rx: 0.08, ry: 0.17, rz: -0.26, curl: 0.96, wrx: 0.03, wry: 0, wrz: 0 };
        const magOutL = solveLeftHandOnSocket(cantR, { x: -0.008, y: -0.23, z: -0.19 }, { rx: 0.45, ry: -0.62, rz: 1.85 }, 0.78);
        const magInL = solveLeftHandOnSocket(cantR, { x: -0.008, y: -0.05, z: -0.14 }, { rx: 0.12, ry: -0.62, rz: 1.9 }, 0.9);
        const grabHandleL = solveLeftHandOnSocket(cantR, { x: 0.028, y: 0.068, z: -0.165 }, { rx: -0.12, ry: -0.75, rz: 0.55 }, 0.94);

        if (p < 0.28) {
          const k = smooth(0, 0.28);
          tR = lerpArmPose(startR, cantR, k);
          tL = solveLeftHandOnSocket(
            tR,
            { x: -0.008, y: -0.05 - k * 0.18, z: -0.14 - k * 0.05 },
            { rx: 0.14 + k * 0.31, ry: -0.62, rz: 1.9 },
            0.84
          );
        } else if (p < 0.6) {
          const k = smooth(0.28, 0.6);
          const lockBump = k > 0.78 ? Math.sin(((k - 0.78) / 0.22) * Math.PI) * 0.02 : 0;
          reloadProps.akMag.visible = k < 0.92;
          reloadProps.akMag.scale.setScalar(Math.min(1, k * 3.5));
          tR = { ...cantR, py: cantR.py + lockBump, rx: cantR.rx + lockBump * 0.5 };
          tL = lerpArmPose(magOutL, magInL, smooth(0.28, 0.56));
        } else if (p < 0.68) {
          tR = { ...cantR };
          tL = lerpArmPose(magInL, grabHandleL, smooth(0.6, 0.68));
        } else if (p < 0.86) {
          const k = smooth(0.68, 0.86);
          const pull = Math.sin(k * Math.PI);
          tR = lerpArmPose(cantR, boltEndR, k);
          tR.py -= pull * 0.012;
          tR.pz += pull * 0.028;
          tL = solveLeftHandOnSocket(
            tR,
            { x: 0.028, y: 0.068, z: -0.165 + pull * 0.088 },
            { rx: -0.12, ry: -0.75, rz: 0.55 },
            0.94
          );
        } else {
          const s = smooth(0.86, 1.0);
          tR = lerpArmPose(boltEndR, startR, s);
          tL = solveLeftHandOnSocket(tR, { x: -0.006, y: -0.008, z: -0.212 }, { rx: 0.12, ry: -0.62, rz: 2.04 }, 0.9);
        }
      }
    }

    // Attack / Shot animations
    if (attackProgress >= 0 && climbProgress < 0 && (!ragdoll || ragdoll.phase === 'none')) {
      if (weapon === 'fists') {
        const punched = computeFistPunchPoses({
          attackProgress,
          attackSide,
          baseLeft: tL,
          baseRight: tR,
          fistSpread,
        });
        tL = punched.left;
        tR = punched.right;
      } else if (weapon === 'bat' || weapon === 'crowbar') {
        const idleR = { ...tR };
        const p = Math.max(0, Math.min(1, attackProgress));
        const sm = (a: number, b: number) => {
          const t = Math.max(0, Math.min(1, (p - a) / Math.max(0.001, b - a)));
          return t * t * (3 - 2 * t);
        };
        const windIk = armIK(1, { x: 0.30, y: -0.12, z: -0.28 });
        const windR: ArmPoseTarget = {
          px: windIk.px, py: windIk.py, pz: windIk.pz, rx: windIk.rx, ry: windIk.ry, rz: -0.18,
          curl: 0.98, wrx: 0.04, wry: -0.18, wrz: -0.22,
        };
        // Smash straight onto center crosshair (wrist at +0.08,-0.11,-0.58 puts bat/crowbar head at 0,0,-0.91)
        const hitIk = armIK(1, { x: 0.08, y: -0.11, z: -0.58 });
        const hitR: ArmPoseTarget = {
          px: hitIk.px, py: hitIk.py, pz: hitIk.pz, rx: hitIk.rx, ry: hitIk.ry, rz: 0.10,
          curl: 1.0, wrx: -1.26, wry: 0.14, wrz: 0.24,
        };
        const followIk = armIK(1, { x: -0.06, y: -0.16, z: -0.48 });
        const followR: ArmPoseTarget = {
          px: followIk.px, py: followIk.py, pz: followIk.pz, rx: followIk.rx, ry: followIk.ry, rz: 0.18,
          curl: 0.98, wrx: -0.96, wry: 0.24, wrz: 0.46,
        };

        // Keep left balance hand tucked cleanly low during swing instead of lifting upward
        const swingGuardL: ArmPoseTarget = {
          px: -0.34, py: -0.33, pz: 0.08, rx: 0.16, ry: 0.22, rz: -0.16, curl: 0.82, wrx: 0.06, wry: 0, wrz: 0.18,
        };

        if (p < 0.22) {
          const k = sm(0, 0.22);
          tR = lerpArmPose(idleR, windR, k);
          tL = lerpArmPose(tL, swingGuardL, k);
        } else if (p < 0.46) {
          const raw = (p - 0.22) / 0.24;
          const snap = 1 - Math.pow(1 - raw, 2.2);
          tR = lerpArmPose(windR, hitR, snap);
          tL = swingGuardL;
        } else if (p < 0.62) {
          tR = lerpArmPose(hitR, followR, sm(0.46, 0.62));
          tL = swingGuardL;
        } else {
          const k = sm(0.62, 1.0);
          tR = lerpArmPose(followR, idleR, k);
          tL = lerpArmPose(swingGuardL, tL, k);
        }
      } else if (isGun) {
        const kick = Math.max(0, 1 - attackProgress * 2.2);
        const kickMult = canAimNow ? 0.55 : 1.0;
        const heavy = weapon === 'shotgun' || weapon === 'revolver' ? 1.45 : 0.85;
        tR.pz += kick * 0.05 * kickMult * heavy;
        tR.rx += kick * 0.19 * kickMult * heavy;
      }
    }

    // First-person ragdoll arms override: flail & brace while tumbling, push off ground while getting up
    if (ragdoll && ragdoll.phase !== 'none') {
      lockLeftToGun = false;
      const flailWave = Math.sin(animTimeSec * 14.5);
      const braceWave = Math.cos(animTimeSec * 11.2);
      const airLift = Math.max(-0.14, Math.min(0.24, -ragdoll.velY * 0.018));
      const braceDrop = -ragdoll.impactPulse * 0.14;

      const ragdollTumbleL: ArmPoseTarget = {
        px: -0.28 * fistSpread - Math.abs(flailWave) * 0.05,
        py: -0.09 + airLift + braceDrop + flailWave * 0.075,
        pz: -0.06 - braceWave * 0.06,
        rx: 0.46 + flailWave * 0.24 - ragdoll.bodyPitch * 0.18,
        ry: 0.18 - braceWave * 0.22 - ragdoll.bodyRoll * 0.2,
        rz: -0.34 + flailWave * 0.16,
        curl: 0.38 + ragdoll.impactPulse * 0.35,
        wrx: 0.18,
        wry: -0.12,
        wrz: 0.32,
      };
      const ragdollTumbleR: ArmPoseTarget = {
        px: 0.28 * fistSpread + Math.abs(braceWave) * 0.05,
        py: -0.09 + airLift + braceDrop - flailWave * 0.075,
        pz: -0.06 + braceWave * 0.06,
        rx: 0.46 - flailWave * 0.24 - ragdoll.bodyPitch * 0.18,
        ry: -0.18 - braceWave * 0.22 - ragdoll.bodyRoll * 0.2,
        rz: 0.34 - flailWave * 0.16,
        curl: 0.38 + ragdoll.impactPulse * 0.35,
        wrx: 0.18,
        wry: 0.12,
        wrz: -0.32,
      };

      if (ragdoll.phase === 'tumbling') {
        tL = ragdollTumbleL;
        tR = ragdollTumbleR;
      } else {
        // Quick push-up off ground then snap smoothly back into ready weapon pose
        const u = Math.max(0, Math.min(1, ragdoll.progress));
        const pushArch = Math.sin(Math.min(1, u * 1.45) * Math.PI);
        const pushPoseL: ArmPoseTarget = {
          px: -0.24 * fistSpread,
          py: -0.25 - pushArch * 0.09,
          pz: -0.09,
          rx: 0.08 - pushArch * 0.36,
          ry: 0.14,
          rz: -0.18,
          curl: 0.25,
          wrx: 0.45,
          wry: 0,
          wrz: 0.18,
        };
        const pushPoseR: ArmPoseTarget = {
          px: 0.24 * fistSpread,
          py: -0.25 - pushArch * 0.09,
          pz: -0.09,
          rx: 0.08 - pushArch * 0.36,
          ry: -0.14,
          rz: 0.18,
          curl: 0.25,
          wrx: 0.45,
          wry: 0,
          wrz: -0.18,
        };
        if (u < 0.45) {
          const k = u / 0.45;
          tL = lerpArmPose(ragdollTumbleL, pushPoseL, k * k * (3 - 2 * k));
          tR = lerpArmPose(ragdollTumbleR, pushPoseR, k * k * (3 - 2 * k));
        } else {
          const k = (u - 0.45) / 0.55;
          const ease = k * k * (3 - 2 * k);
          tL = lerpArmPose(pushPoseL, tL, ease);
          tR = lerpArmPose(pushPoseR, tR, ease);
        }
      }
    }

    // Smooth weapon draw-in arc on swap
    if (equipTimer > 0 && (!ragdoll || ragdoll.phase === 'none')) {
      const e = equipTimer / 0.24;
      const e2 = e * e;
      tR.py -= e2 * 0.13;
      tR.rx -= e2 * 0.24;
      tR.rz += e2 * 0.12;
      if (!lockLeftToGun) {
        tL.py -= e2 * 0.11;
        tL.rx -= e2 * 0.18;
      }
    }

    const swayAmt = canAimNow ? 0.32 : ragdoll && ragdoll.phase !== 'none' ? 0.15 : 1.0;
    const bobAmt = canAimNow ? 0.32 : ragdoll && ragdoll.phase !== 'none' ? 0.0 : 1.0;
    if (!lockLeftToGun) {
      tL.px += (bobX + swayX) * swayAmt;
      tL.py += (bobY + idleBreath + swayY) * bobAmt + airLagY;
    }
    tR.px += (bobX + swayX) * swayAmt;
    tR.py += (bobY + idleBreath + swayY) * bobAmt + airLagY;
    if (isGun && (!ragdoll || ragdoll.phase === 'none')) {
      tR.pz += recoilKick * 0.048;
      tR.rx += recoilKick * (canAimNow ? 0.15 : 0.24);
    }

    if (muzzleTimer > 0 && isGun && (!ragdoll || ragdoll.phase === 'none')) {
      muzzleFlash.visible = true;
      muzzleFlash.rotation.z += 0.85;
      const sc = (weapon === 'shotgun' || weapon === 'rifle' ? 1.15 : 0.85) + muzzleTimer * 6;
      muzzleFlash.scale.setScalar(sc);
    } else {
      muzzleFlash.visible = false;
    }

    const poseSpeed =
      ragdoll && ragdoll.phase !== 'none'
        ? 30
        : climbProgress >= 0
        ? 42
        : reloadProgress >= 0
        ? 28
        : (weapon === 'fists' || weapon === 'bat' || weapon === 'crowbar') && attackProgress >= 0
        ? 54
        : equipTimer > 0
        ? 20
        : 19;
    applyArmPose(rightArm, curRight, velRight, tR, springDt, poseSpeed);

    if (lockLeftToGun) {
      // Solve left hand AFTER curRight damping so left hand stays mathematically glued onto the weapon
      twoHandBlend = Math.min(1, twoHandBlend + springDt * 10);
      const solvedL = solveLeftHandOnSocket(curRight, forendLocal, forendHandEuler, forendCurl);
      if (twoHandBlend > 0.95) {
        applyArmPose(leftArm, curLeft, velLeft, solvedL, springDt, 100);
      } else {
        const smoothL = lerpArmPose(curLeft, solvedL, twoHandBlend);
        applyArmPose(leftArm, curLeft, velLeft, smoothL, springDt, 32);
      }
    } else {
      twoHandBlend = 0;
      applyArmPose(leftArm, curLeft, velLeft, tL, springDt, poseSpeed);
    }
  };

  const getHandState = (): FirstPersonHandState => ({
    weapon: currentWeapon,
    leftCurl: curLeft.curl,
    rightCurl: curRight.curl,
    isAttacking: lastAttackProgress >= 0 && lastAttackProgress <= 1,
    attackProgress: lastAttackProgress >= 0 ? lastAttackProgress : 0,
    attackSide: lastAttackProgress >= 0 ? (lastAttackSide === 0 ? 'left' : 'right') : null,
    isClimbing: lastClimbProgress >= 0 && lastClimbProgress <= 1,
    isReloading: lastReloadProgress >= 0 && lastReloadProgress <= 1,
    reloadProgress: lastReloadProgress >= 0 ? lastReloadProgress : 0,
    recoilKick: lastRecoilKick,
    aiming: lastAiming,
    walkDist: lastWalkDist,
    speedRatio: lastSpeedRatio,
    leftWrist: leftArm.wristPivot,
    rightWrist: rightArm.wristPivot,
    leftSocket: leftArm.weaponSocket,
    rightSocket: rightArm.weaponSocket,
  });

  return {
    root,
    leftArm,
    rightArm,
    batMesh,
    crowbarMesh,
    spareMag: reloadProps.spareMag,
    muzzleFlash,
    setFirearmTemplates,
    setActiveWeapon,
    setArmMeshesVisible,
    getHandState,
    updateAnimation,
  };
}

export interface DeformMesh {
  mesh: THREE.Mesh;
  base: Float32Array;
}

export interface PS2CarModel {
  root: THREE.Group;
  deform: DeformMesh[];
  tireBase: Array<{ y: number }>;
  lightBlueMat?: THREE.MeshStandardMaterial;
  lightRedMat?: THREE.MeshStandardMaterial;
  blueLight?: THREE.PointLight;
  redLight?: THREE.PointLight;
  chassisPivot: THREE.Group;
  bodyGroup: THREE.Group;
  shadowPlane: THREE.Mesh;
  wheelFLPivot: THREE.Group;
  wheelFRPivot: THREE.Group;
  wheelSpinMeshes: THREE.Group[];
  brakeLights: THREE.Mesh[];
  headlights: THREE.Mesh[];
}

function makeDeformable(mesh: THREE.Mesh): DeformMesh {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  return { mesh, base: Float32Array.from(pos.array as Float32Array) };
}

const MAX_DENT_PUSH = 0.42;

export function applyDents(
  model: PS2CarModel,
  dents: Array<{ x: number; y: number; z: number; nx: number; nz: number; depth: number; radius: number }>
): void {
  for (const dm of model.deform) {
    const pos = dm.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const ox = dm.mesh.position.x;
    const oy = dm.mesh.position.y;
    const oz = dm.mesh.position.z;
    for (let i = 0; i < arr.length; i += 3) {
      const bx = dm.base[i];
      const by = dm.base[i + 1];
      const bz = dm.base[i + 2];
      const vx = bx + ox;
      const vy = by + oy;
      const vz = bz + oz;
      let dx = 0;
      let dz = 0;
      for (const d of dents) {
        const ex = vx - d.x;
        const ey = vy - d.y;
        const ez = vz - d.z;
        const dist = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (dist >= d.radius) continue;
        const f = 1 - dist / d.radius;
        const w = d.depth * f * f;
        dx -= d.nx * w;
        dz -= d.nz * w;
      }
      const m = Math.hypot(dx, dz);
      if (m > MAX_DENT_PUSH) {
        dx = (dx / m) * MAX_DENT_PUSH;
        dz = (dz / m) * MAX_DENT_PUSH;
      }
      arr[i] = bx + dx;
      arr[i + 1] = by;
      arr[i + 2] = bz + dz;
    }
    pos.needsUpdate = true;
    dm.mesh.geometry.computeVertexNormals();
  }
}

export function applyTireState(model: PS2CarModel, flat: boolean[]): void {
  model.wheelSpinMeshes.forEach((w, i) => {
    const f = flat[i];
    const baseY = model.tireBase[i]?.y ?? w.position.y;
    w.scale.set(1, f ? 0.7 : 1, f ? 0.8 : 1);
    w.position.y = baseY - (f ? 0.12 : 0);
  });
}

export function createCarShell(contactShadowTex: THREE.CanvasTexture): PS2CarModel {
  const root = new THREE.Group();
  const chassisPivot = new THREE.Group();
  root.add(chassisPivot);
  const bodyGroup = new THREE.Group();
  chassisPivot.add(bodyGroup);

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 5.2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  const wheelFLPivot = new THREE.Group();
  const wheelFRPivot = new THREE.Group();
  chassisPivot.add(wheelFLPivot, wheelFRPivot);

  return {
    root,
    chassisPivot,
    bodyGroup,
    shadowPlane,
    wheelFLPivot,
    wheelFRPivot,
    wheelSpinMeshes: [],
    brakeLights: [],
    headlights: [],
    deform: [],
    tireBase: [],
  };
}

/**
 * Lightweight car shell kept exclusively for headless unit tests (damage.test.ts).
 * Gameplay cars are 100% hydrated from external 3D assets via assets.ts.
 */
export function buildPS2Car(contactShadowTex: THREE.CanvasTexture): PS2CarModel {
  const shell = createCarShell(contactShadowTex);
  const mat = new THREE.MeshStandardMaterial({ color: 0xb62822 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 4.25, 10, 3, 16), mat);
  body.position.y = 0.6;
  shell.bodyGroup.add(body);
  shell.deform = [makeDeformable(body)];

  const makeWheel = (y: number) => {
    const g = new THREE.Group();
    g.position.y = y;
    shell.wheelSpinMeshes.push(g);
    shell.tireBase.push({ y });
    return g;
  };
  shell.wheelFLPivot.add(makeWheel(0.36));
  shell.wheelFRPivot.add(makeWheel(0.36));
  shell.chassisPivot.add(makeWheel(0.36), makeWheel(0.36));
  return shell;
}

export interface FirstPersonRagdollBody {
  root: THREE.Group;
  update: (params: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    bodyPitch: number;
    bodyRoll: number;
    impactPulse: number;
    timeSec: number;
    visible: boolean;
  }) => void;
}

export function createFirstPersonRagdollBody(): FirstPersonRagdollBody {
  const root = new THREE.Group();
  root.visible = false;

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x252b34, roughness: 0.84, metalness: 0.06 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x181d24, roughness: 0.88, metalness: 0.04 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.6, metalness: 0.25 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.72, metalness: 0.12 });

  // Torso starts behind/below head camera (-Y down toward pelvis) and legs extend forward when sprawled
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.22), jacketMat);
  chest.position.set(0, -0.05, 0.12);
  bodyPivot.add(chest);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.22), beltMat);
  pelvis.position.set(0, -0.26, 0.08);
  bodyPivot.add(pelvis);

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, -0.32, 0.04);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.42, 0.155), pantsMat);
    thigh.position.set(0, -0.21, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.4, 0.135), pantsMat);
    shin.position.set(0, -0.2, 0);
    knee.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.12, 0.24), bootMat);
    boot.position.set(0, -0.42, -0.045);
    knee.add(boot);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const update: FirstPersonRagdollBody['update'] = ({
    x,
    y,
    z,
    yaw,
    bodyPitch,
    bodyRoll,
    impactPulse,
    timeSec,
    visible,
  }) => {
    root.visible = visible;
    if (!visible) return;

    root.position.set(x, y, z);
    root.rotation.order = 'YXZ';
    root.rotation.set(0, yaw, 0);

    // Angle torso & legs forward (+pitch leans pelvis forward/up so you see your knees & boots sprawled ahead)
    bodyPivot.rotation.order = 'XYZ';
    bodyPivot.rotation.set(0.85 - bodyPitch * 0.72, 0, bodyRoll * 0.65);

    const kickA = Math.sin(timeSec * 12.5) * 0.26;
    const kickB = Math.cos(timeSec * 10.8) * 0.24;
    const bend = 0.22 + impactPulse * 0.28;

    leftLeg.hip.rotation.set(bend + kickA, 0.08, -0.09);
    rightLeg.hip.rotation.set(bend - kickB, -0.08, 0.09);
    leftLeg.knee.rotation.set(-0.35 - Math.abs(kickA) * 0.5, 0, 0);
    rightLeg.knee.rotation.set(-0.38 - Math.abs(kickB) * 0.5, 0, 0);
  };

  return { root, update };
}

export function worldToCameraLocal(
  wx: number, wy: number, wz: number,
  cx: number, cy: number, cz: number,
  yaw: number, pitch: number
): { x: number; y: number; z: number } {
  const vx = wx - cx;
  const vy = wy - cy;
  const vz = wz - cz;
  const x1 = Math.cos(yaw) * vx - Math.sin(yaw) * vz;
  const y1 = vy;
  const z1 = Math.sin(yaw) * vx + Math.cos(yaw) * vz;
  return {
    x: x1,
    y: Math.cos(pitch) * y1 + Math.sin(pitch) * z1,
    z: -Math.sin(pitch) * y1 + Math.cos(pitch) * z1,
  };
}
