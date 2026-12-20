import { WORLD_BOUNDS, raycastAABB } from './physics';
import { CarState, InputSnapshot, StaticBox } from './types';

// Police driver AI: predictive pursuit, whisker obstacle avoidance, stuck recovery and
// teleport-to-backup when it truly cannot get out. Drives the same physics as the player car,
// so it takes ramps and jumps naturally when the chase line goes over them.

export interface PoliceBrain {
  stuckTimer: number;
  reverseTimer: number;
  reverseSteer: number;
  failures: number;
  goodTimer: number;
  teleportRequest: boolean;
  avoidSide: number; // -1 = go left around an obstacle, +1 = right; kept for a while so it never oscillates
  avoidTimer: number;
}

export interface PoliceTarget {
  x: number;
  z: number;
  vx: number;
  vz: number;
  inCar: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function makeInput(moveX: number, moveY: number, handbrakeHeld: boolean): InputSnapshot {
  return {
    moveX,
    moveY,
    sprint: false,
    aimHeld: false,
    jumpJustPressed: false,
    attackHeld: false,
    attackJustPressed: false,
    reloadJustPressed: false,
    interactJustPressed: false,
    hornHeld: false,
    handbrakeHeld,
  };
}

export function createPoliceBrain(): PoliceBrain {
  return { stuckTimer: 0, reverseTimer: 0, reverseSteer: 0, failures: 0, goodTimer: 0, teleportRequest: false, avoidSide: 1, avoidTimer: 0 };
}

export function createPoliceCarState(x: number, z: number, yaw: number): CarState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vz: 0,
    vy: 0,
    grounded: true,
    airTime: 0,
    yaw,
    speed: 0,
    driftAngle: 0,
    drifting: false,
    wasOnRamp: false,
    lastRampVy: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitchTilt: 0,
    rollTilt: 0,
    airPitch: 0,
    suspensionOffset: 0,
    braking: false,
    headlightsOn: true,
  };
}

// Distance to the first solid wall in a direction offset from the car's heading.
// Ramps and low boxes are ignored: the police should drive up them, not avoid them.
function probeDistance(car: CarState, yawOffset: number, boxes: StaticBox[], maxLen: number): number {
  const a = car.yaw + yawOffset;
  const dx = -Math.sin(a);
  const dz = -Math.cos(a);
  const oy = car.y + 0.7;
  let best = maxLen;
  for (const box of boxes) {
    if (box.isRamp || box.maxY < car.y + 0.6) continue;
    const hit = raycastAABB(car.x, oy, car.z, dx, 0, dz, box.minX, box.minY, box.minZ, box.maxX, box.maxY, box.maxZ, best);
    if (hit && hit.distance < best) best = hit.distance;
  }
  return best;
}

export function computePoliceInput(
  car: CarState,
  brain: PoliceBrain,
  target: PoliceTarget,
  boxes: StaticBox[],
  dt: number
): InputSnapshot {
  const dist = Math.hypot(target.x - car.x, target.z - car.z);

  // Lead the target a little: aim where it will be, not where it is
  const lead = clamp(dist / 28, 0.15, 1.1);
  const ex = target.x + target.vx * lead - car.x;
  const ez = target.z + target.vz * lead - car.z;
  const desiredYaw = Math.atan2(-ex, -ez);
  const err = wrapAngle(desiredYaw - car.yaw);
  const absErr = Math.abs(err);
  const speed = car.speed;

  const dC = probeDistance(car, 0, boxes, 9);

  // Negative moveX = turn left (A key). Positive yaw error means the target is to the left.
  let steer = -clamp(err * 1.9, -1, 1);
  brain.avoidTimer = Math.max(0, brain.avoidTimer - dt);
  if (dC < 7) {
    // Pick the side with more room once, then keep it for a while (no left-right dithering at a wall)
    if (brain.avoidTimer <= 0) {
      const wideL = probeDistance(car, 0.9, boxes, 9);
      const wideR = probeDistance(car, -0.9, boxes, 9);
      brain.avoidSide = wideL > wideR ? -1 : 1;
      brain.avoidTimer = 2.5;
    }
    const urgency = (1 - dC / 7) * 1.1 + 0.25;
    steer += brain.avoidSide * urgency;
  }
  steer = clamp(steer, -1, 1);

  // Speed cap: the cruiser is a bit slower than the player's car, so it can't just sit on your bumper.
  // It only speeds up when it's really far behind (catch up) or right next to you (ram).
  const cap = dist > 50 ? 22 : dist < 14 ? 20 : 17;

  let throttle = 1;
  if (absErr > 1.0) throttle = 0.35;
  else if (absErr > 0.5) throttle = 0.7;
  if (dC < 4 && speed > 8) throttle = Math.min(throttle, 0.5);
  if (speed > cap) throttle = Math.min(throttle, speed > cap + 2 ? -0.25 : 0);
  if (!target.inCar) {
    // On foot: keep pursuit pressure through target so police impact can knock player down
    if (dist < 10 && absErr > 0.7 && speed > 10) throttle = Math.min(throttle, 0.35);
    if (dist < 1.2) throttle = 0.45;
  }
  const handbrake = false;

  // Finish an active reverse maneuver first
  if (brain.reverseTimer > 0) {
    brain.reverseTimer -= dt;
    return makeInput(brain.reverseSteer, -1, false);
  }

  // Stuck detection: trying to drive but not moving
  const wantsDrive = throttle > 0.3 && dist > 5;
  if (wantsDrive && Math.abs(speed) < 1.2) brain.stuckTimer += dt;
  else brain.stuckTimer = Math.max(0, brain.stuckTimer - dt * 2);

  if (Math.abs(speed) > 5) brain.goodTimer += dt;
  else brain.goodTimer = 0;
  if (brain.goodTimer > 2) brain.failures = 0;

  if (brain.stuckTimer > 1.1) {
    brain.stuckTimer = 0;
    brain.failures += 1;
    brain.reverseTimer = 1.0;
    // Reversing flips the steering response, so the opposite input turns the nose toward the target
    brain.reverseSteer = Math.abs(steer) > 0.2 ? -steer : Math.random() < 0.5 ? 1 : -1;
    if (brain.failures >= 3) {
      brain.teleportRequest = true;
      brain.failures = 0;
    }
    return makeInput(brain.reverseSteer, -1, false);
  }

  return makeInput(steer, throttle, handbrake);
}

// Picks a clear road spot behind (or beside) the target, facing it. Never inside a building.
export function findPoliceSpawn(
  target: { x: number; z: number },
  boxes: StaticBox[],
  baseAngle: number,
  minDist = 46
): { x: number; z: number; yaw: number } {
  const offsets = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.9, -1.9, 2.4, -2.4, 2.9, -2.9, Math.PI];
  for (const radius of [minDist, minDist + 8, minDist + 16]) {
    for (const off of offsets) {
      const a = baseAngle + off;
      const x = target.x + Math.sin(a) * radius;
      const z = target.z + Math.cos(a) * radius;
      if (
        x < WORLD_BOUNDS.minX + 6 ||
        x > WORLD_BOUNDS.maxX - 6 ||
        z < WORLD_BOUNDS.minZ + 6 ||
        z > WORLD_BOUNDS.maxZ - 6
      ) {
        continue;
      }
      let blocked = false;
      for (const b of boxes) {
        if (x > b.minX - 3 && x < b.maxX + 3 && z > b.minZ - 3 && z < b.maxZ + 3) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      return { x, z, yaw: Math.atan2(-(target.x - x), -(target.z - z)) };
    }
  }
  const fx = clamp(target.x + Math.sin(baseAngle) * minDist, WORLD_BOUNDS.minX + 6, WORLD_BOUNDS.maxX - 6);
  const fz = clamp(target.z + Math.cos(baseAngle) * minDist, WORLD_BOUNDS.minZ + 6, WORLD_BOUNDS.maxZ - 6);
  return { x: fx, z: fz, yaw: Math.atan2(-(target.x - fx), -(target.z - fz)) };
}
