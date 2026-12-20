export type WeaponId =
  | 'fists'
  | 'bat'
  | 'crowbar'
  | 'pistol'
  | 'revolver'
  | 'smg'
  | 'shotgun'
  | 'rifle';

export type FirearmId = 'pistol' | 'revolver' | 'smg' | 'shotgun' | 'rifle';

export type GamePhase = 'title' | 'playing' | 'paused';

export type CameraMode =
  | 'first_person'
  | 'third_person_car'
  | 'third_person_plane'
  | 'third_person_heli'
  | 'third_person_boat';

export type VehicleMode = 'foot' | 'car' | 'plane' | 'heli' | 'boat';

export type TouchMode = 'auto' | 'always' | 'off';

export type CarKind =
  | 'tristar'
  | 'beatall'
  | 'landyroamer'
  | 'hilux'
  | 'police_car'
  | 'police_pickup';

export type AircraftKind =
  | 'light_plane'
  | 'eagle_plane'
  | 'com_plane_1'
  | 'com_plane_2'
  | 'com_plane_3'
  | 'heli_1'
  | 'heli_2';

export type BoatKind =
  | 'jetski'
  | 'speed_boat'
  | 'scout_boat'
  | 'fisher_boat'
  | 'wood_boat_1'
  | 'wood_boat_2'
  | 'kayak_1'
  | 'kayak_2';

export type PoliceVariant = 'car' | 'pickup';

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  shortLabel: string;
  role: string;
  range: number;
  damage: number;
  impulse: number;
  cooldown: number;
  isFirearm: boolean;
  automatic: boolean;
  magSize: number;
  reloadDuration: number;
  adsFov: number;
  pellets?: number;
  spread?: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  fists: {
    id: 'fists',
    slot: 1,
    name: 'Puños',
    shortLabel: 'PUÑOS',
    role: 'Golpe rápido · Empuje ligero',
    range: 2.3,
    damage: 22,
    impulse: 6.5,
    cooldown: 0.34,
    isFirearm: false,
    automatic: false,
    magSize: 0,
    reloadDuration: 0,
    adsFov: 72,
  },
  bat: {
    id: 'bat',
    slot: 2,
    name: 'Bate',
    shortLabel: 'BATE',
    role: 'Alcance medio · Alto impacto',
    range: 2.9,
    damage: 45,
    impulse: 13.5,
    cooldown: 0.56,
    isFirearm: false,
    automatic: false,
    magSize: 0,
    reloadDuration: 0,
    adsFov: 72,
  },
  crowbar: {
    id: 'crowbar',
    slot: 3,
    name: 'Palanca',
    shortLabel: 'PALANCA',
    role: 'Herramienta pesada · Demolición',
    range: 2.75,
    damage: 58,
    impulse: 15.0,
    cooldown: 0.62,
    isFirearm: false,
    automatic: false,
    magSize: 0,
    reloadDuration: 0,
    adsFov: 72,
  },
  pistol: {
    id: 'pistol',
    slot: 4,
    name: 'Pistola 9mm',
    shortLabel: 'PISTOLA',
    role: 'Semiautomática · Precisa',
    range: 85,
    damage: 38,
    impulse: 9.0,
    cooldown: 0.22,
    isFirearm: true,
    automatic: false,
    magSize: 15,
    reloadDuration: 1.15,
    adsFov: 56,
  },
  revolver: {
    id: 'revolver',
    slot: 5,
    name: 'Revólver .357',
    shortLabel: 'REVÓLVER',
    role: 'Alto calibre · Gran impacto',
    range: 92,
    damage: 74,
    impulse: 16.0,
    cooldown: 0.44,
    isFirearm: true,
    automatic: false,
    magSize: 6,
    reloadDuration: 1.35,
    adsFov: 54,
  },
  smg: {
    id: 'smg',
    slot: 6,
    name: 'Subfusil MP',
    shortLabel: 'SUBFUSIL',
    role: 'Ráfaga automática · Rápida',
    range: 70,
    damage: 22,
    impulse: 6.2,
    cooldown: 0.095,
    isFirearm: true,
    automatic: true,
    magSize: 28,
    reloadDuration: 1.3,
    adsFov: 58,
    spread: 0.016,
  },
  shotgun: {
    id: 'shotgun',
    slot: 7,
    name: 'Escopeta',
    shortLabel: 'ESCOPETA',
    role: 'Perdigones · Destroza carros',
    range: 48,
    damage: 20,
    impulse: 5.5,
    cooldown: 0.72,
    isFirearm: true,
    automatic: false,
    magSize: 6,
    reloadDuration: 1.45,
    adsFov: 60,
    pellets: 6,
    spread: 0.055,
  },
  rifle: {
    id: 'rifle',
    slot: 8,
    name: 'Rifle Asalto',
    shortLabel: 'RIFLE',
    role: 'Automático · Largo alcance',
    range: 115,
    damage: 34,
    impulse: 10.5,
    cooldown: 0.13,
    isFirearm: true,
    automatic: true,
    magSize: 24,
    reloadDuration: 1.35,
    adsFov: 49,
    spread: 0.008,
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'fists',
  'bat',
  'crowbar',
  'pistol',
  'revolver',
  'smg',
  'shotgun',
  'rifle',
];

export const FIREARM_IDS: FirearmId[] = ['pistol', 'revolver', 'smg', 'shotgun', 'rifle'];

export function isFirearmWeapon(id: WeaponId): id is FirearmId {
  return WEAPONS[id].isFirearm;
}

export interface StaticBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  climbable: boolean;
  isRamp?: boolean;
  rampAxis?: 'z+' | 'z-' | 'x+' | 'x-';
  rampLowY?: number;
  rampHighY?: number;
}

export type PropKind = 'barrel' | 'cardboard' | 'crate' | 'cone' | 'trashcan' | 'target' | 'mannequin';

export interface MannequinRagdollState {
  headPitch: number;
  headRoll: number;
  torsoTwist: number;
  armLPitch: number;
  armLRoll: number;
  armRPitch: number;
  armRRoll: number;
  legLPitch: number;
  legRPitch: number;
}

export interface PhysicsPropState {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  halfW: number;
  halfH: number;
  halfD: number;
  mass: number;
  hp: number;
  maxHp: number;
  exploded: boolean;
  respawnTimer: number;
  hitFlash: number;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  ragdoll?: MannequinRagdollState;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBuffer: number;
  stamina: number;
  isClimbing: boolean;
  climbHangY?: number;
  climbGrabX?: number;
  climbGrabZ?: number;
  climbTimer: number;
  climbDuration: number;
  climbStartX: number;
  climbStartY: number;
  climbStartZ: number;
  climbEndX: number;
  climbEndY: number;
  climbEndZ: number;
  walkDistance: number;
  inCar: boolean;
}

export interface CarState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  vy: number;
  grounded: boolean;
  airTime: number;
  yaw: number;
  speed: number;
  driftAngle: number;
  drifting: boolean;
  wasOnRamp: boolean;
  lastRampVy: number;
  steerAngle: number;
  wheelSpin: number;
  pitchTilt: number;
  rollTilt: number;
  airPitch: number;
  suspensionOffset: number;
  braking: boolean;
  headlightsOn: boolean;
  flatTires?: number; // 0..4 popped tires
  flatMask?: [boolean, boolean, boolean, boolean]; // [FL, FR, RL, RR]
  damageFactor?: number; // 0 (clean) .. 1 (heavily wrecked -> slower)
  tireBlowoutTimer?: number; // active blowout skid timer
  tireBlowoutDir?: number; // -1 left pull, +1 right pull
  burnActive?: boolean; // rolling/skidding/overturning while on fire
  burnSteer?: number; // erratic steering while burning in motion
  burnRollAngle?: number; // current chassis overturn roll (rad)
  burnRollRate?: number; // angular roll velocity while burning/flipping
  burnRollTarget?: number; // target roll angle if flipping over
}

export interface InputSnapshot {
  moveX: number; // -1 left, +1 right
  moveY: number; // +1 forward, -1 backward
  sprint: boolean;
  aimHeld: boolean;
  jumpJustPressed: boolean;
  attackHeld: boolean;
  attackJustPressed: boolean;
  reloadJustPressed: boolean;
  interactJustPressed: boolean;
  hornHeld: boolean;
  handbrakeHeld: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  cameraMode: CameraMode;
  weaponId: WeaponId;
  ammo: number;
  magSize: number;
  reloading: boolean;
  aiming: boolean;
  stamina: number;
  carSpeedKmh: number;
  carAirborne: boolean;
  canEnterCar: boolean;
  canClimb: boolean;
  wantedLevel: number;
  policeActive: boolean;
  policeVariant: PoliceVariant | null;
  activeCarName: string;
  contextPrompt: string | null;
  zoneName: string;
  hitsCount: number;
  explosionsCount: number;
  muted: boolean;
  pointerLocked: boolean;
  playerElevation: number;
}
