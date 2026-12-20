import { CarState } from './types';

// Hidden car durability. The player never sees these numbers: the car just gets dented,
// smokes & slows down when badly hurt, and eventually burns in motion before exploding.
export const CAR_MAX_HEALTH = 260;
export const BURN_FUSE = 3.8; // seconds a wrecked car burns (and rolls/skids if moving) before blowing up
export const BODY_SHOTS_TO_EXPLODE = 12;
export const TIRE_SHOTS_TO_POP = 2;
const MAX_DENTS = 60;

export interface Dent {
  x: number; // car-local position (model space: x right, z toward the back, -z is the front)
  y: number;
  z: number;
  nx: number; // outward surface normal at the impact (car-local, horizontal)
  nz: number;
  depth: number; // how far the panel is pushed in (metres)
  radius: number; // how wide the crease is (metres)
}

export interface CarDamage {
  health: number;
  bodyShots: number;
  tireShots: number[]; // per wheel: FL, FR, RL, RR
  flat: boolean[];
  dents: Dent[];
  cooldown: number; // stops one long scrape from registering a hundred impacts
  dirty: boolean; // visuals need a refresh
  destroyed: boolean;
  burning: boolean; // wrecked, on fire, about to blow
  fuse: number;
  popStage?: number;
}

export function createCarDamage(): CarDamage {
  return {
    health: CAR_MAX_HEALTH,
    bodyShots: 0,
    tireShots: [0, 0, 0, 0],
    flat: [false, false, false, false],
    dents: [],
    cooldown: 0,
    dirty: true,
    destroyed: false,
    burning: false,
    fuse: 0,
    popStage: 0,
  };
}

export function tickCarDamage(d: CarDamage, dt: number): void {
  d.cooldown = Math.max(0, d.cooldown - dt);
}

export function flatCount(d: CarDamage): number {
  return d.flat.filter(Boolean).length;
}

/** 0 = pristine, 1 = wrecked/about to burn (used to slow down heavily damaged cars) */
export function carDamageFactor(d: CarDamage): number {
  const hpRatio = Math.max(0, Math.min(1, d.health / CAR_MAX_HEALTH));
  const shotsRatio = Math.max(0, Math.min(1, 1 - d.bodyShots / BODY_SHOTS_TO_EXPLODE));
  const integrity = Math.min(hpRatio, shotsRatio);
  return 1 - integrity;
}

// World point -> car-local (model space). Same convention as the car model: root.rotation.y = yaw.
export function localFromWorld(car: CarState, wx: number, wy: number, wz: number): { x: number; y: number; z: number } {
  const dx = wx - car.x;
  const dz = wz - car.z;
  const c = Math.cos(car.yaw);
  const s = Math.sin(car.yaw);
  return { x: c * dx - s * dz, y: wy - car.y, z: s * dx + c * dz };
}

export function localDirXZ(car: CarState, nx: number, nz: number): { x: number; z: number } {
  const c = Math.cos(car.yaw);
  const s = Math.sin(car.yaw);
  return { x: c * nx - s * nz, z: s * nx + c * nz };
}

// Registers a hit that deforms the body. `nOut` points from the car surface toward whatever hit it.
// Returns the health lost.
export function registerImpact(
  d: CarDamage,
  car: CarState,
  wx: number,
  wy: number,
  wz: number,
  nOutX: number,
  nOutZ: number,
  speed: number
): number {
  if (d.destroyed || d.burning || speed < 2.4) return 0;
  if (d.cooldown > 0 && speed < 12) return 0;
  d.cooldown = 0.18;

  const p = localFromWorld(car, wx, wy, wz);
  const n = localDirXZ(car, nOutX, nOutZ);
  // Energy grows fast with speed, so dents do too (more physical, not linear)
  const e = Math.max(0, speed - 2.6);
  const depth = Math.max(0.05, Math.min(0.42, 0.05 + 0.04 * Math.pow(e, 1.05)));
  const radius = Math.max(0.8, Math.min(1.6, 0.8 + 0.07 * e));
  d.dents.push({ x: p.x, y: Math.max(0.25, Math.min(1.2, p.y)), z: p.z, nx: n.x, nz: n.z, depth, radius });
  if (d.dents.length > MAX_DENTS) d.dents.shift();
  d.dirty = true;

  const loss = Math.max(0, Math.min(40, 1.5 * Math.pow(e, 1.3)));
  d.health = Math.max(0, d.health - loss);
  return loss;
}
