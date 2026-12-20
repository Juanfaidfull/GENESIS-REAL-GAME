import {
  CarState,
  InputSnapshot,
  PhysicsPropState,
  PlayerState,
  StaticBox,
} from './types';

export const WORLD_HALF_EXTENT = 180;
export const WORLD_BOUNDS = {
  minX: -120,
  maxX: 120,
  minZ: -170,
  maxZ: 170,
};
export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT = 1.75;
export const PLAYER_EYE_HEIGHT = 1.58;
export const GRAVITY = 22.0;

export function getSurfaceHeightOnBox(box: StaticBox, x: number, z: number): number {
  if (!box.isRamp) return box.maxY;
  const low = box.rampLowY ?? box.minY;
  const high = box.rampHighY ?? box.maxY;
  let t = 0;
  if (box.rampAxis === 'z-') {
    t = (box.maxZ - z) / Math.max(0.01, box.maxZ - box.minZ);
  } else if (box.rampAxis === 'z+') {
    t = (z - box.minZ) / Math.max(0.01, box.maxZ - box.minZ);
  } else if (box.rampAxis === 'x+') {
    t = (x - box.minX) / Math.max(0.01, box.maxX - box.minX);
  } else {
    t = (box.maxX - x) / Math.max(0.01, box.maxX - box.minX);
  }
  const clamped = Math.max(0, Math.min(1, t));
  return low + (high - low) * clamped;
}

export function findClimbableTarget(
  player: PlayerState,
  boxes: StaticBox[]
): { box: StaticBox; landX: number; landY: number; landZ: number } | null {
  const fwdX = -Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  const probeDist = 1.15;
  const probeX = player.x + fwdX * probeDist;
  const probeZ = player.z + fwdZ * probeDist;

  let best: { box: StaticBox; landX: number; landY: number; landZ: number; dist: number } | null = null;

  for (const box of boxes) {
    if (!box.climbable || box.isRamp) continue;
    const heightDiff = box.maxY - player.y;
    if (heightDiff < 0.35 || heightDiff > 2.45) continue;

    // Nearest point on box XZ
    const nearX = Math.max(box.minX, Math.min(box.maxX, player.x));
    const nearZ = Math.max(box.minZ, Math.min(box.maxZ, player.z));
    const dx = nearX - player.x;
    const dz = nearZ - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1.35) continue;

    // Must roughly face the box
    if (dist > 0.05) {
      const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
      if (dot < 0.32) continue;
    } else {
      // Check probe point inside box
      if (probeX < box.minX - 0.3 || probeX > box.maxX + 0.3 || probeZ < box.minZ - 0.3 || probeZ > box.maxZ + 0.3) {
        continue;
      }
    }

    // Compute landing spot slightly inside the ledge top
    const inset = 0.55;
    const landX = Math.max(box.minX + 0.35, Math.min(box.maxX - 0.35, nearX + fwdX * inset));
    const landZ = Math.max(box.minZ + 0.35, Math.min(box.maxZ - 0.35, nearZ + fwdZ * inset));

    if (!best || dist < best.dist) {
      best = { box, landX, landY: box.maxY, landZ, dist };
    }
  }

  return best ? { box: best.box, landX: best.landX, landY: best.landY, landZ: best.landZ } : null;
}

export function stepPlayerPhysics(
  player: PlayerState,
  input: InputSnapshot,
  boxes: StaticBox[],
  dt: number,
  props: PhysicsPropState[] = [],
  solidCars: CarState[] = []
): { climbedNow: boolean; jumpedNow: boolean; landedNow: boolean; impactSpeed: number } {
  let climbedNow = false;
  let jumpedNow = false;
  let landedNow = false;
  let impactSpeed = 0;

  if (player.inCar) {
    return { climbedNow, jumpedNow, landedNow, impactSpeed };
  }

  if (player.isClimbing) {
    player.climbTimer += dt;
    const t = Math.min(1, player.climbTimer / player.climbDuration);
    const sm = (v: number) => {
      const c = Math.max(0, Math.min(1, v));
      return c * c * (3 - 2 * c);
    };
    const hangY = player.climbHangY ?? player.climbStartY;
    const gx = player.climbGrabX ?? player.climbStartX;
    const gz = player.climbGrabZ ?? player.climbStartZ;
    if (t < 0.3) {
      // Reach: hands rise to the lip while the body lowers to hang height, moving onto the wall side
      const k = sm(t / 0.3);
      player.x = player.climbStartX + (gx - player.climbStartX) * k;
      player.z = player.climbStartZ + (gz - player.climbStartZ) * k;
      player.y = player.climbStartY + (hangY - player.climbStartY) * k;
    } else if (t < 0.8) {
      // Pull: hands grip the lip and the body hauls up alongside the wall
      const k = sm((t - 0.3) / 0.5);
      player.x = gx;
      player.z = gz;
      player.y = hangY + (player.climbEndY - hangY) * k;
    } else {
      // Mantle: feet are already on the ledge height, slide over the top
      const k = sm((t - 0.8) / 0.2);
      player.x = gx + (player.climbEndX - gx) * k;
      player.z = gz + (player.climbEndZ - gz) * k;
      player.y = player.climbEndY;
    }
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    if (t >= 1) {
      player.isClimbing = false;
      player.x = player.climbEndX;
      player.z = player.climbEndZ;
      player.y = player.climbEndY;
      player.grounded = true;
    }
    return { climbedNow, jumpedNow, landedNow, impactSpeed };
  }

  // Timers
  if (input.jumpJustPressed) {
    player.jumpBuffer = 0.12;
  } else {
    player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
  }

  if (player.grounded) {
    player.coyoteTimer = 0.1;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  // Check GTA-style vault / climb when pressing jump near a climbable ledge
  if (player.jumpBuffer > 0) {
    const climbTarget = findClimbableTarget(player, boxes);
    if (climbTarget) {
      player.isClimbing = true;
      player.climbTimer = 0;
      player.climbDuration = 0.8 + Math.min(0.12, Math.max(0, climbTarget.landY - player.y) * 0.05);
      player.climbStartX = player.x;
      player.climbStartY = player.y;
      player.climbStartZ = player.z;
      player.climbEndX = climbTarget.landX;
      player.climbEndY = climbTarget.landY;
      player.climbEndZ = climbTarget.landZ;
      // Hang height (hands on the lip, body below) and the wall-side grab point
      player.climbHangY = Math.max(player.y, climbTarget.landY - 1.9);
      player.climbGrabX = climbTarget.landX + Math.sin(player.yaw) * 0.97;
      player.climbGrabZ = climbTarget.landZ + Math.cos(player.yaw) * 0.97;
      player.jumpBuffer = 0;
      player.grounded = false;
      climbedNow = true;
      return { climbedNow, jumpedNow, landedNow, impactSpeed };
    }
  }

  // Movement direction relative to yaw
  const fwdX = -Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw);
  const rightZ = -Math.sin(player.yaw);

  let wishX = fwdX * input.moveY + rightX * input.moveX;
  let wishZ = fwdZ * input.moveY + rightZ * input.moveX;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  // Sprint is unlimited (GTA-style): hold the sprint input and you keep running
  const wantsSprint = input.sprint && wishLen > 0.1;

  const targetSpeed = wantsSprint ? 9.2 : 5.8;
  const accel = player.grounded ? 18.0 : 6.0;
  const targetVx = wishX * targetSpeed;
  const targetVz = wishZ * targetSpeed;

  const blend = 1 - Math.exp(-accel * dt);
  player.vx += (targetVx - player.vx) * blend;
  player.vz += (targetVz - player.vz) * blend;

  // Normal Jump
  if (player.jumpBuffer > 0 && player.coyoteTimer > 0) {
    player.vy = 8.1;
    player.grounded = false;
    player.coyoteTimer = 0;
    player.jumpBuffer = 0;
    jumpedNow = true;
  }

  // Gravity
  player.vy -= GRAVITY * dt;

  // Integrate XZ then resolve horizontal collisions
  player.x += player.vx * dt;
  player.z += player.vz * dt;

  // World bounds clamp
  const padP = PLAYER_RADIUS + 0.5;
  if (player.x < WORLD_BOUNDS.minX + padP) { player.x = WORLD_BOUNDS.minX + padP; player.vx = 0; }
  if (player.x > WORLD_BOUNDS.maxX - padP) { player.x = WORLD_BOUNDS.maxX - padP; player.vx = 0; }
  if (player.z < WORLD_BOUNDS.minZ + padP) { player.z = WORLD_BOUNDS.minZ + padP; player.vz = 0; }
  if (player.z > WORLD_BOUNDS.maxZ - padP) { player.z = WORLD_BOUNDS.maxZ - padP; player.vz = 0; }

  for (const box of boxes) {
    // Allow stepping up onto ramps or low curbs up to 0.45m
    const surfaceTop = box.isRamp ? getSurfaceHeightOnBox(box, player.x, player.z) : box.maxY;
    if (player.y + 0.42 >= surfaceTop || player.y + PLAYER_HEIGHT <= box.minY) {
      continue;
    }

    const closestX = Math.max(box.minX, Math.min(box.maxX, player.x));
    const closestZ = Math.max(box.minZ, Math.min(box.maxZ, player.z));
    const dx = player.x - closestX;
    const dz = player.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = PLAYER_RADIUS - dist;
        player.x += (dx / dist) * push;
        player.z += (dz / dist) * push;
      } else {
        // Inside AABB: push out along shallowest axis
        const penLeft = Math.abs(player.x - box.minX);
        const penRight = Math.abs(box.maxX - player.x);
        const penFront = Math.abs(player.z - box.minZ);
        const penBack = Math.abs(box.maxZ - player.z);
        const minPen = Math.min(penLeft, penRight, penFront, penBack);
        if (minPen === penLeft) player.x = box.minX - PLAYER_RADIUS;
        else if (minPen === penRight) player.x = box.maxX + PLAYER_RADIUS;
        else if (minPen === penFront) player.z = box.minZ - PLAYER_RADIUS;
        else player.z = box.maxZ + PLAYER_RADIUS;
      }
    }
  }

  // Solid props (trash cans, barrels, crates, cones, targets, mannequins) block the player
  for (const p of props) {
    if (p.exploded) continue;
    const topY = p.y + 2 * getPropEffectiveHalfH(p);
    // Can step over low things; head clears tall stacks
    if (topY <= player.y + 0.35 || p.y >= player.y + PLAYER_HEIGHT - 0.2) continue;
    const rad = Math.max(p.halfW, p.halfD) * 0.9 + PLAYER_RADIUS;
    const dx = player.x - p.x;
    const dz = player.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d >= rad) continue;
    const nx = d > 0.0001 ? dx / d : 1;
    const nz = d > 0.0001 ? dz / d : 0;
    player.x = p.x + nx * rad;
    player.z = p.z + nz * rad;
    const into = -(player.vx * nx + player.vz * nz); // > 0 when walking into the prop
    if (into > 0) {
      player.vx += nx * into;
      player.vz += nz * into;
      // Light shove so props slide instead of acting like walls
      p.vx -= nx * into * 0.55;
      p.vz -= nz * into * 0.55;
    }
  }

  // Parked and driving cars are solid: on foot you can't walk through them
  for (const c of solidCars) {
    if (player.y + 0.3 > c.y + 1.5 || player.y + PLAYER_HEIGHT < c.y) continue;
    const fx = -Math.sin(c.yaw);
    const fz = -Math.cos(c.yaw);
    const rx = Math.cos(c.yaw);
    const rz = -Math.sin(c.yaw);
    const dx = player.x - c.x;
    const dz = player.z - c.z;
    const lf = dx * fx + dz * fz; // along the car
    const lr = dx * rx + dz * rz; // across the car
    const hx = CAR_HALF_W + PLAYER_RADIUS;
    const hz = CAR_HALF_L + PLAYER_RADIUS;
    if (Math.abs(lr) >= hx || Math.abs(lf) >= hz) continue;
    const penR = hx - Math.abs(lr);
    const penF = hz - Math.abs(lf);
    let nx: number;
    let nz: number;
    if (penR < penF) {
      const sgn = lr >= 0 ? 1 : -1;
      nx = rx * sgn;
      nz = rz * sgn;
      player.x += nx * penR;
      player.z += nz * penR;
    } else {
      const sgn = lf >= 0 ? 1 : -1;
      nx = fx * sgn;
      nz = fz * sgn;
      player.x += nx * penF;
      player.z += nz * penF;
    }
    const into = -(player.vx * nx + player.vz * nz);
    if (into > 0) {
      player.vx += nx * into;
      player.vz += nz * into;
    }
  }

  // Integrate Y and resolve ground / platform tops
  const wasGrounded = player.grounded;
  player.y += player.vy * dt;

  let floorY = 0;
  for (const box of boxes) {
    if (
      player.x + PLAYER_RADIUS > box.minX &&
      player.x - PLAYER_RADIUS < box.maxX &&
      player.z + PLAYER_RADIUS > box.minZ &&
      player.z - PLAYER_RADIUS < box.maxZ
    ) {
      const top = box.isRamp ? getSurfaceHeightOnBox(box, player.x, player.z) : box.maxY;
      if (player.y >= top - 0.55 && top > floorY) {
        floorY = top;
      }
      // Head bonk check
      if (!box.isRamp && player.vy > 0 && player.y + PLAYER_HEIGHT > box.minY && player.y < box.minY) {
        player.y = box.minY - PLAYER_HEIGHT;
        player.vy = 0;
      }
    }
  }

  if (player.y <= floorY) {
    if (!wasGrounded && player.vy < 0) {
      impactSpeed = -player.vy;
      if (player.vy < -3.5) {
        landedNow = true;
      }
    }
    player.y = floorY;
    player.vy = 0;
    player.grounded = true;
  } else {
    player.grounded = false;
  }

  if (player.grounded) {
    player.walkDistance += Math.hypot(player.vx, player.vz) * dt;
  }

  return { climbedNow, jumpedNow, landedNow, impactSpeed };
}

// Car footprint (metres): half width and half length
export const CAR_HALF_W = 1.02;
export const CAR_HALF_L = 2.2;

export const CAR_GRAVITY = 16.3;

function getRampUphillInfo(box: StaticBox): { upX: number; upZ: number; slope: number } {
  const low = box.rampLowY ?? box.minY;
  const high = box.rampHighY ?? box.maxY;
  const rise = high - low;
  if (box.rampAxis === 'z-') {
    return { upX: 0, upZ: -1, slope: rise / Math.max(0.1, box.maxZ - box.minZ) };
  }
  if (box.rampAxis === 'z+') {
    return { upX: 0, upZ: 1, slope: rise / Math.max(0.1, box.maxZ - box.minZ) };
  }
  if (box.rampAxis === 'x+') {
    return { upX: 1, upZ: 0, slope: rise / Math.max(0.1, box.maxX - box.minX) };
  }
  return { upX: -1, upZ: 0, slope: rise / Math.max(0.1, box.maxX - box.minX) };
}

export function triggerTireBlowout(car: CarState, wheelIndex: number): void {
  const speed = Math.hypot(car.vx, car.vz);
  // Left wheels (0=FL, 2=RL) pull left (+1 yaw), right wheels (1=FR, 3=RR) pull right (-1 yaw)
  const pullSide = wheelIndex % 2 === 0 ? 1 : -1;
  const flatCount = car.flatMask ? car.flatMask.filter(Boolean).length : (car.flatTires ?? 0);
  car.tireBlowoutDir = pullSide;
  if (speed > 2.2) {
    // Higher speed = stronger blowout skid & sideways destabilization, never freezing the car
    const speedFactor = Math.min(1.35, speed / 14);
    car.tireBlowoutTimer = Math.max(car.tireBlowoutTimer ?? 0, 0.55 + speedFactor * 0.72);
    const rightX = Math.cos(car.yaw);
    const rightZ = -Math.sin(car.yaw);
    const kick = speed * 0.26 * speedFactor * -pullSide;
    car.vx += rightX * kick;
    car.vz += rightZ * kick;
    car.yaw += pullSide * 0.08 * speedFactor;
    car.drifting = true;

    // At high speed (or with 2+ blown tires at moderate speed), a blowout flips/rolls the car without stopping it!
    if ((speed > 8.5 || (flatCount >= 2 && speed > 6.5)) && (car.burnRollTarget ?? 0) === 0) {
      const flipFull = speed > 13.0 || flatCount >= 2;
      car.burnRollTarget = pullSide * (flipFull ? Math.PI : Math.PI * 0.56);
      car.burnRollRate = pullSide * (2.3 + Math.min(2.8, (speed - 6.0) * 0.28));
      car.vy = Math.max(car.vy, 1.85 + Math.min(2.2, speed * 0.1));
      car.grounded = false;
      car.burnSteer = pullSide * (0.42 + Math.min(0.45, speed / 22));
    }
  } else {
    car.tireBlowoutTimer = Math.max(car.tireBlowoutTimer ?? 0, 0.25);
  }
}

export function initiateCarBurnMotion(car: CarState, seed = 0.5): void {
  car.burnActive = true;
  const speed = Math.hypot(car.vx, car.vz);
  const existingSide = (car.burnRollTarget ?? 0) !== 0 ? Math.sign(car.burnRollTarget ?? 1) : 0;
  const side = existingSide || (seed >= 0.5 ? 1 : -1);
  // Never brake abruptly! If moving, swerve and potentially overturn while keeping momentum
  car.burnSteer = side * (0.36 + Math.min(0.55, speed / 20));
  if (speed > 5.8) {
    // Moving burning wrecks hop, skid sideways, and flip onto their side or roof while sliding!
    car.vy = Math.max(car.vy, 1.9 + Math.min(2.0, speed * 0.09));
    if (car.vy > 0.5) car.grounded = false;
    car.burnRollRate = side * (2.0 + Math.min(2.8, (speed - 5.8) * 0.26));
    if (Math.abs(car.burnRollTarget ?? 0) < Math.PI * 0.54) {
      car.burnRollTarget = side * (speed > 11.8 ? Math.PI : Math.PI * 0.56);
    }
  } else {
    car.burnRollRate = car.burnRollRate ?? 0;
    car.burnRollTarget = car.burnRollTarget ?? 0;
  }
}

export function stepCarPhysics(
  car: CarState,
  input: InputSnapshot,
  boxes: StaticBox[],
  dt: number
): { collided: boolean; landedIntensity: number; wallImpactSpeed: number; wallNX: number; wallNZ: number } {
  let collided = false;
  let landedIntensity = 0;
  let wallImpactSpeed = 0;
  let wallNX = 0;
  let wallNZ = 0;

  // Popped tires & heavy damage affect speed, grip, and steering pull
  const flatMask = car.flatMask;
  const flat = flatMask ? flatMask.filter(Boolean).length : (car.flatTires ?? 0);
  const flatFL = flatMask?.[0] ?? false;
  const flatFR = flatMask?.[1] ?? false;
  const flatRL = flatMask?.[2] ?? false;
  const flatRR = flatMask?.[3] ?? false;
  const frontFlats = (flatFL ? 1 : 0) + (flatFR ? 1 : 0);
  const rearFlats = (flatRL ? 1 : 0) + (flatRR ? 1 : 0);
  const dmg = Math.max(0, Math.min(1, car.damageFactor ?? 0));
  const damageSpeedMult = dmg > 0.35 ? Math.max(0.46, 1 - (dmg - 0.35) * 0.78) : 1.0;
  const damageAccelMult = dmg > 0.35 ? Math.max(0.52, 1 - (dmg - 0.35) * 0.68) : 1.0;

  if ((car.tireBlowoutTimer ?? 0) > 0) {
    car.tireBlowoutTimer = Math.max(0, (car.tireBlowoutTimer ?? 0) - dt);
  }
  const blowoutActive = (car.tireBlowoutTimer ?? 0) > 0;
  const burning = Boolean(car.burnActive);

  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = -Math.sin(car.yaw);

  // Sync velocity vector if spawned/initialized via scalar speed
  if (car.vx === 0 && car.vz === 0 && Math.abs(car.speed) > 0.01) {
    car.vx = fwdX * car.speed;
    car.vz = fwdZ * car.speed;
  }

  let forwardVel = car.vx * fwdX + car.vz * fwdZ;
  let lateralVel = car.vx * rightX + car.vz * rightZ;

  // Burning cars do NOT slam the brakes: driver has bailed, car coasts/swerves out of control!
  const throttle = burning ? 0 : input.moveY; // +1 gas, -1 reverse/brake
  const steerInput = burning ? (car.burnSteer ?? 0.45) : -input.moveX; // A (+1 left steer), D (-1 right steer)
  car.braking = !burning && (input.handbrakeHeld || (throttle < -0.05 && forwardVel > 1.2));

  const flatSpeedCap = flat >= 2 ? 14.5 : flat === 1 ? 18.2 : 21.0;
  const maxSpeed = flatSpeedCap * damageSpeedMult; // ~100 km/h healthy; slower when damaged/flat
  const maxReverse = -9.5 * damageSpeedMult;
  const accelRate = 6.5 * damageAccelMult;
  const brakeRate = 24.5;

  if (car.grounded) {
    if (burning) {
      // Gentle rolling friction so a burning/flipped car keeps sliding & tumbling until detonation
      const rollDrag = Math.abs(car.burnRollAngle ?? 0) > 0.5 ? 0.52 : 0.34;
      forwardVel *= Math.exp(-rollDrag * dt);
      if (Math.abs(forwardVel) < 0.08) forwardVel = 0;
    } else if (input.handbrakeHeld) {
      // Handbrake / "Frenar" triggers smooth controllable GTA-style powerslide drift
      const absFwd = Math.abs(forwardVel);
      if (absFwd > 2.2 && Math.abs(steerInput) > 0.08) {
        // Gentle scrub preserves momentum through the drift corner
        forwardVel *= Math.exp(-0.85 * dt);
      } else if (absFwd > 0.4) {
        const sign = Math.sign(forwardVel);
        forwardVel -= sign * brakeRate * 0.72 * dt;
        if (Math.abs(forwardVel) < 0.45) forwardVel = 0;
      } else {
        forwardVel = 0;
      }
    } else if (throttle > 0.05) {
      if (forwardVel < -0.4) {
        forwardVel += brakeRate * dt;
      } else {
        forwardVel = Math.min(maxSpeed, forwardVel + throttle * accelRate * dt);
      }
    } else if (throttle < -0.05) {
      if (forwardVel > 0.6) {
        forwardVel -= brakeRate * dt;
      } else {
        forwardVel = Math.max(maxReverse, forwardVel + throttle * accelRate * 0.68 * dt);
      }
    } else {
      forwardVel *= Math.exp(-1.55 * dt);
      if (Math.abs(forwardVel) < 0.06) forwardVel = 0;
    }
  } else {
    // Minimal aerodynamic drag in mid-air so jump arcs carry smoothly
    const airDrag = Math.exp(-0.16 * dt);
    forwardVel *= airDrag;
    lateralVel *= airDrag;
  }

  // Smooth steering angle + flat-tire pull bias
  const pullSide = ((flatFL || flatRL) ? 1 : 0) - ((flatFR || flatRR) ? 1 : 0);
  const flatPull = pullSide * 0.14 + (blowoutActive ? (car.tireBlowoutDir ?? 0) * 0.22 : 0);
  const targetSteer = steerInput * 0.56 + (Math.abs(forwardVel) > 1.5 ? flatPull : 0);
  car.steerAngle += (targetSteer - car.steerAngle) * (1 - Math.exp(-11.5 * dt));

  // Turn rate & powerslide yaw boost (snappy turn-in without uncontrollable spin-out)
  const speedRatio = Math.min(1, Math.hypot(forwardVel, lateralVel) / 4.0);
  const reverseFactor = forwardVel >= -0.2 ? 1 : -1;
  const driftYawBoost = input.handbrakeHeld || blowoutActive || burning ? 1.28 : 1.0;
  const airSteerAuthority = car.grounded ? 1.0 : 0.14;

  // World momentum BEFORE applying this step's yaw rotation
  const preYawVx = fwdX * forwardVel + rightX * lateralVel;
  const preYawVz = fwdZ * forwardVel + rightZ * lateralVel;

  car.yaw += car.steerAngle * 3.05 * speedRatio * reverseFactor * driftYawBoost * airSteerAuthority * dt;

  // Updated car basis after steering rotation
  const newFwdX = -Math.sin(car.yaw);
  const newFwdZ = -Math.cos(car.yaw);
  const newRightX = Math.cos(car.yaw);
  const newRightZ = -Math.sin(car.yaw);

  if (car.grounded) {
    // Project inertial velocity onto rotated chassis so yaw rotation creates genuine lateral tire slip!
    let postFwd = preYawVx * newFwdX + preYawVz * newFwdZ;
    let postLat = preYawVx * newRightX + preYawVz * newRightZ;

    // Preserve clean cornering speed when NOT handbrake-drifting or blowing out
    const isDriftingCmd = input.handbrakeHeld && (Math.hypot(postFwd, postLat) > 2.4 || Math.abs(steerInput) > 0.08);
    if (!isDriftingCmd && !blowoutActive && !burning && flat === 0 && Math.abs(postFwd) > 0.5) {
      const totalBefore = Math.hypot(preYawVx, preYawVz);
      postFwd = Math.sign(postFwd) * Math.min(maxSpeed, totalBefore);
    }

    // Tire lateral grip: relaxed during Frenar/handbrake, popped rear tires, blowout, or burning wreck!
    const baseGrip = isDriftingCmd || burning ? 2.4 : blowoutActive ? 3.1 : 12.0;
    const flatGripScale = Math.max(0.32, 1 - 0.18 * frontFlats - 0.34 * rearFlats);
    const lateralGrip = baseGrip * flatGripScale;
    postLat *= Math.exp(-lateralGrip * dt);
    if (Math.abs(postLat) < 0.03) postLat = 0;

    // Forward drive thrust while drifting on throttle
    if (isDriftingCmd && throttle > 0.1) {
      postFwd = Math.min(maxSpeed * 0.88, postFwd + 6.8 * dt);
    }

    forwardVel = postFwd;
    lateralVel = postLat;
    car.vx = newFwdX * forwardVel + newRightX * lateralVel;
    car.vz = newFwdZ * forwardVel + newRightZ * lateralVel;
  } else {
    // Keep inertial trajectory in mid-air
    car.vx = preYawVx;
    car.vz = preYawVz;
  }

  car.speed = forwardVel;
  car.driftAngle = Math.atan2(lateralVel, Math.max(2.5, Math.abs(forwardVel)));
  car.drifting =
    car.grounded &&
    ((input.handbrakeHeld && Math.hypot(forwardVel, lateralVel) > 3.0 && Math.abs(steerInput) > 0.08) ||
      (blowoutActive && Math.hypot(forwardVel, lateralVel) > 4.0) ||
      (burning && Math.hypot(forwardVel, lateralVel) > 3.2) ||
      Math.abs(lateralVel) > 2.0);

  // Overturn roll progress if burning or suffering a high-speed tire blowout
  if ((burning || blowoutActive) && (car.burnRollTarget ?? 0) !== 0 && Math.hypot(car.vx, car.vz) > 1.2) {
    const cur = car.burnRollAngle ?? 0;
    const tgt = car.burnRollTarget ?? 0;
    const rate = car.burnRollRate ?? 0;
    if (Math.abs(cur) < Math.abs(tgt)) {
      const next = cur + rate * dt;
      car.burnRollAngle = Math.abs(next) >= Math.abs(tgt) ? tgt : next;
    }
  }

  // Suspension pitch/roll feel (including flat-tire sag & burn/blowout overturn tilt)
  const targetPitch = car.grounded
    ? throttle * 0.038 - (car.braking && forwardVel > 1 ? 0.056 : 0) + ((flatFL || flatFR ? -0.025 : 0) + (flatRL || flatRR ? 0.025 : 0))
    : 0;
  const driftRollExtra = car.drifting ? -Math.sign(lateralVel || -steerInput) * 0.045 : 0;
  const flatRollBias = ((flatFR || flatRR) ? 0.042 : 0) - ((flatFL || flatRL) ? 0.042 : 0);
  const targetRoll = car.grounded
    ? -car.steerAngle * speedRatio * 0.105 + driftRollExtra + flatRollBias + (car.burnRollAngle ?? 0)
    : -car.steerAngle * 0.03 + (car.burnRollAngle ?? 0);
  car.pitchTilt += (targetPitch - car.pitchTilt) * (1 - Math.exp(-8 * dt));
  car.rollTilt += (targetRoll - car.rollTilt) * (1 - Math.exp((burning || blowoutActive ? -6.8 : -8.5) * dt));

  // Recover landing suspension spring offset back to 0
  car.suspensionOffset *= Math.exp(-9.5 * dt);
  if (Math.abs(car.suspensionOffset) < 0.002) car.suspensionOffset = 0;

  const prevX = car.x;
  const prevZ = car.z;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.wheelSpin += (car.speed / 0.36) * dt * (car.grounded ? 1 : 0.55);

  // World perimeter bounds
  const padC = 2.3;
  if (car.x < WORLD_BOUNDS.minX + padC) { car.x = WORLD_BOUNDS.minX + padC; car.vx = Math.abs(car.vx) * 0.3; collided = true; }
  if (car.x > WORLD_BOUNDS.maxX - padC) { car.x = WORLD_BOUNDS.maxX - padC; car.vx = -Math.abs(car.vx) * 0.3; collided = true; }
  if (car.z < WORLD_BOUNDS.minZ + padC) { car.z = WORLD_BOUNDS.minZ + padC; car.vz = Math.abs(car.vz) * 0.3; collided = true; }
  if (car.z > WORLD_BOUNDS.maxZ - padC) { car.z = WORLD_BOUNDS.maxZ - padC; car.vz = -Math.abs(car.vz) * 0.3; collided = true; }

  // Ramps, landing rooftops & solid obstacle collision
  const carRadius = 1.42;
  let groundY = 0;
  let activeRamp: StaticBox | null = null;

  for (const box of boxes) {
    if (box.isRamp) {
      const inRampXZ =
        car.x >= box.minX - 0.5 &&
        car.x <= box.maxX + 0.5 &&
        car.z >= box.minZ - 0.5 &&
        car.z <= box.maxZ + 0.5;
      if (inRampXZ) {
        const rampH = getSurfaceHeightOnBox(box, car.x, car.z);
        if (car.y >= rampH - 0.78) {
          if (rampH >= groundY) {
            groundY = rampH;
            activeRamp = box;
          }
          continue;
        }
        // Car hit the tall solid back or side wall of the ramp -> fall through to AABB push-out!
      } else {
        continue;
      }
    }

    // Can drive/land on top of flat boxes when elevated above them
    // Margin = car radius (+ a bit): a car rolling up a ramp that ends against a wall must still be
    // lifted onto the wall's top instead of being pushed back into the ramp (was stuck at 0.9 m)
    const stepPad = carRadius + 0.2;
    const insideXZ = car.x > box.minX - stepPad && car.x < box.maxX + stepPad && car.z > box.minZ - stepPad && car.z < box.maxZ + stepPad;
    if (!box.isRamp && insideXZ && car.y >= box.maxY - 0.42 && box.maxY > groundY) {
      groundY = box.maxY;
      continue;
    }

    if (!box.isRamp && car.y >= box.maxY - 0.25) continue;

    const nearX = Math.max(box.minX, Math.min(box.maxX, car.x));
    const nearZ = Math.max(box.minZ, Math.min(box.maxZ, car.z));
    const dx = car.x - nearX;
    const dz = car.z - nearZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < carRadius * carRadius) {
      collided = true;
      const dist = Math.sqrt(distSq);
      if (dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        const push = carRadius - dist;
        car.x += nx * push;
        car.z += nz * push;
        // Reflect only velocity going into the wall so grazing walls slides smoothly
        const vn = car.vx * nx + car.vz * nz;
        if (vn < 0 && -vn > wallImpactSpeed) {
          wallImpactSpeed = -vn;
          wallNX = nx;
          wallNZ = nz;
        }
        if (vn < 0) {
          car.vx -= 1.28 * vn * nx;
          car.vz -= 1.28 * vn * nz;
        }
      } else {
        car.x = prevX;
        car.z = prevZ;
        car.vx *= -0.25;
        car.vz *= -0.25;
      }
      car.speed = car.vx * newFwdX + car.vz * newFwdZ;
    }
  }

  // Glitch-free ramp tracking + clean parabolic lip launch
  if (activeRamp && car.y <= groundY + 0.28) {
    const { upX, upZ, slope } = getRampUphillInfo(activeRamp);
    const velAlongRamp = car.vx * upX + car.vz * upZ;
    car.y = groundY;
    car.vy = 0; // Keep glued cleanly to ramp slope until leaving the high lip
    car.grounded = true;
    car.airTime = 0;
    car.wasOnRamp = true;
    car.lastRampVy = velAlongRamp > 1.5 ? velAlongRamp * slope * 1.38 : 0;

    const targetSlopePitch = Math.atan(slope) * Math.sign(velAlongRamp || 1) * 0.94;
    car.airPitch += (targetSlopePitch - car.airPitch) * (1 - Math.exp(-15 * dt));
  } else {
    // Just rolled off the high lip of a ramp -> impart clean launch velocity!
    if (car.wasOnRamp) {
      car.wasOnRamp = false;
      if (car.lastRampVy > 1.0 && car.y > groundY + 0.05) {
        car.vy = car.lastRampVy;
        car.grounded = false;
      }
      car.lastRampVy = 0;
    }

    if (car.grounded && car.y > groundY + 0.08) {
      car.grounded = false;
    }

    if (!car.grounded || car.y > groundY + 0.02 || car.vy > 0.2) {
      car.grounded = false;
      car.vy -= CAR_GRAVITY * dt;
      car.y += car.vy * dt;
      car.airTime += dt;

      const targetAirPitch = Math.max(-0.34, Math.min(0.4, car.vy * 0.04));
      car.airPitch += (targetAirPitch - car.airPitch) * (1 - Math.exp(-5.5 * dt));

      if (car.y <= groundY) {
        const impactVel = Math.max(0, -car.vy);
        if (car.airTime > 0.16 && impactVel > 2.4) {
          landedIntensity = Math.min(2.1, impactVel / 5.2);
          car.suspensionOffset = -Math.min(0.26, impactVel * 0.026);
        }
        car.y = groundY;
        car.vy = 0;
        car.grounded = true;
        car.airTime = 0;
      }
    } else {
      car.y = groundY;
      car.vy = 0;
      car.grounded = true;
      car.airTime = 0;
      car.airPitch += (0 - car.airPitch) * (1 - Math.exp(-12 * dt));
    }
  }

  return { collided, landedIntensity, wallImpactSpeed, wallNX, wallNZ };
}

export interface RayHitResult {
  distance: number;
  pointX: number;
  pointY: number;
  pointZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
}

export function raycastAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number
): RayHitResult | null {
  let tmin = 0;
  let tmax = maxDist;
  let hitNx = 0;
  let hitNy = 0;
  let hitNz = 0;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    let nx = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nx = 1; }
    if (t1 > tmin) { tmin = t1; hitNx = nx; hitNy = 0; hitNz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    let ny = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; ny = 1; }
    if (t1 > tmin) { tmin = t1; hitNx = 0; hitNy = ny; hitNz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    let nz = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nz = 1; }
    if (t1 > tmin) { tmin = t1; hitNx = 0; hitNy = 0; hitNz = nz; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (tmin <= 0 || tmin > maxDist) return null;

  return {
    distance: tmin,
    pointX: ox + dx * tmin,
    pointY: oy + dy * tmin,
    pointZ: oz + dz * tmin,
    normalX: hitNx,
    normalY: hitNy,
    normalZ: hitNz,
  };
}

export function raycastGround(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number
): RayHitResult | null {
  if (dy >= -1e-6 || oy <= 0) return null;
  const t = -oy / dy;
  if (t <= 0 || t > maxDist) return null;
  const px = ox + dx * t;
  const pz = oz + dz * t;
  if (px < -240 || px > 240 || pz < -280 || pz > 280) return null;
  return {
    distance: t,
    pointX: px,
    pointY: 0,
    pointZ: pz,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
  };
}

export function getPropEffectiveHalfH(p: Pick<PhysicsPropState, 'rx' | 'ry' | 'rz' | 'halfW' | 'halfH' | 'halfD'>): number {
  const cx = Math.cos(p.rx);
  const sx = Math.sin(p.rx);
  const cy = Math.cos(p.ry);
  const sy = Math.sin(p.ry);
  const cz = Math.cos(p.rz);
  const sz = Math.sin(p.rz);
  const r10 = cx * sz + sx * sy * cz;
  const r11 = cx * cz - sx * sy * sz;
  const r12 = -sx * cy;
  return Math.abs(r10) * p.halfW + Math.abs(r11) * p.halfH + Math.abs(r12) * p.halfD;
}

export function applyImpulseToProp(
  prop: PhysicsPropState,
  dirX: number,
  dirY: number,
  dirZ: number,
  impulse: number,
  damage: number
): { explodedNow: boolean } {
  if (prop.exploded) return { explodedNow: false };

  const invMass = 1 / Math.max(0.2, prop.mass);
  prop.vx += dirX * impulse * invMass;
  prop.vy += Math.max(0.35, dirY + 0.42) * impulse * invMass * 0.85;
  prop.vz += dirZ * impulse * invMass;

  // Torque around center-of-mass so props topple and spin in hit direction
  const spinScale = Math.min(8.5, impulse * invMass * 1.15);
  prop.avx = Math.max(-12, Math.min(12, prop.avx + (dirZ * 1.15 - 0.12) * spinScale));
  prop.avy = Math.max(-12, Math.min(12, prop.avy + (dirX * 0.7 - dirZ * 0.7) * spinScale));
  prop.avz = Math.max(-12, Math.min(12, prop.avz + (-dirX * 1.15 + 0.12) * spinScale));

  prop.hp -= damage;
  prop.hitFlash = 0.09;

  if (prop.kind === 'mannequin') {
    prop.hp = Math.max(1, prop.hp);
    prop.respawnTimer = 3.2; // stays ragdolled on floor briefly, then stands up
    if (!prop.ragdoll) {
      prop.ragdoll = {
        headPitch: 0, headRoll: 0, torsoTwist: 0,
        armLPitch: 0, armLRoll: 0, armRPitch: 0, armRRoll: 0,
        legLPitch: 0, legRPitch: 0,
      };
    }
    const r = prop.ragdoll;
    const hitMag = Math.min(1.4, impulse * 0.12);
    r.headPitch = Math.max(-0.9, Math.min(0.9, r.headPitch - dirZ * hitMag * 0.85));
    r.headRoll = Math.max(-0.8, Math.min(0.8, r.headRoll + dirX * hitMag * 0.85));
    r.torsoTwist = Math.max(-0.6, Math.min(0.6, r.torsoTwist + (dirX - dirZ) * hitMag * 0.5));
    r.armLPitch = Math.max(-1.6, Math.min(1.6, r.armLPitch - hitMag * 1.1));
    r.armRPitch = Math.max(-1.6, Math.min(1.6, r.armRPitch + hitMag * 0.9));
    r.armLRoll = -0.35 - hitMag * 0.45;
    r.armRRoll = 0.35 + hitMag * 0.45;
    r.legLPitch = Math.max(-1.2, Math.min(1.2, r.legLPitch + hitMag * 0.75));
    r.legRPitch = Math.max(-1.2, Math.min(1.2, r.legRPitch - hitMag * 0.65));
    return { explodedNow: false };
  }

  if (prop.kind === 'barrel' && prop.hp <= 0) {
    prop.exploded = true;
    prop.respawnTimer = 7.0;
    return { explodedNow: true };
  }

  return { explodedNow: false };
}

export function applyExplosionImpulse(
  originX: number,
  originY: number,
  originZ: number,
  radius: number,
  maxForce: number,
  props: PhysicsPropState[],
  excludeId: string
): string[] {
  const chainExploded: string[] = [];

  for (const p of props) {
    if (p.id === excludeId || p.exploded) continue;
    const dx = p.x - originX;
    const dy = (p.y + p.halfH) - originY;
    const dz = p.z - originZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > radius || dist < 0.001) continue;

    const falloff = 1 - dist / radius;
    const force = maxForce * falloff;
    const invD = 1 / dist;
    const res = applyImpulseToProp(
      p,
      dx * invD,
      Math.max(0.45, dy * invD + 0.55),
      dz * invD,
      force,
      p.kind === 'barrel' ? 120 * falloff : 30 * falloff
    );
    if (res.explodedNow) {
      chainExploded.push(p.id);
    }
  }

  return chainExploded;
}

export function stepDynamicProps(
  props: PhysicsPropState[],
  boxes: StaticBox[],
  car: CarState,
  dt: number,
  extraCars: CarState[] = []
): { carHitProp: boolean } {
  let carHitProp = false;
  const cars = [car, ...extraCars];

  for (const p of props) {
    if (p.hitFlash > 0) {
      p.hitFlash = Math.max(0, p.hitFlash - dt);
    }

    if (p.exploded) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        p.exploded = false;
        p.hp = p.maxHp;
        p.x = p.spawnX;
        p.y = p.spawnY;
        p.z = p.spawnZ;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.rx = 0;
        p.ry = 0;
        p.rz = 0;
        p.avx = 0;
        p.avy = 0;
        p.avz = 0;
      }
      continue;
    }

    // Mannequins stand back up cleanly at their spawn once settled
    if (p.kind === 'mannequin' && p.respawnTimer > 0) {
      p.respawnTimer -= dt;
      const still =
        Math.hypot(p.vx, p.vz) < 0.25 &&
        Math.abs(p.vy) < 0.3 &&
        Math.hypot(p.avx, p.avy, p.avz) < 0.4;
      if ((p.respawnTimer <= 0 && still) || p.respawnTimer <= -6) {
        p.respawnTimer = 0;
        p.hp = p.maxHp;
        p.x = p.spawnX;
        p.y = p.spawnY;
        p.z = p.spawnZ;
        p.vx = 0; p.vy = 0; p.vz = 0;
        p.rx = 0; p.ry = 0; p.rz = 0;
        p.avx = 0; p.avy = 0; p.avz = 0;
        if (p.ragdoll) {
          p.ragdoll.headPitch = 0; p.ragdoll.headRoll = 0; p.ragdoll.torsoTwist = 0;
          p.ragdoll.armLPitch = 0; p.ragdoll.armLRoll = 0; p.ragdoll.armRPitch = 0; p.ragdoll.armRRoll = 0;
          p.ragdoll.legLPitch = 0; p.ragdoll.legRPitch = 0;
        }
      }
    }

    // Gravity (clamped terminal velocity prevents floor tunneling)
    p.vy = Math.max(-28, p.vy - GRAVITY * dt);

    // Integrate
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.rx += p.avx * dt;
    p.ry += p.avy * dt;
    p.rz += p.avz * dt;

    // World bounds bounce
    const padD = Math.max(p.halfW, p.halfD) + 0.5;
    if (p.x < WORLD_BOUNDS.minX + padD) { p.x = WORLD_BOUNDS.minX + padD; p.vx = Math.abs(p.vx) * 0.5; }
    if (p.x > WORLD_BOUNDS.maxX - padD) { p.x = WORLD_BOUNDS.maxX - padD; p.vx = -Math.abs(p.vx) * 0.5; }
    if (p.z < WORLD_BOUNDS.minZ + padD) { p.z = WORLD_BOUNDS.minZ + padD; p.vz = Math.abs(p.vz) * 0.5; }
    if (p.z > WORLD_BOUNDS.maxZ - padD) { p.z = WORLD_BOUNDS.maxZ - padD; p.vz = -Math.abs(p.vz) * 0.5; }

    // Floor & static platform support (using center-of-mass rotated extent so props NEVER sink!)
    const effHalfH = getPropEffectiveHalfH(p);
    const rad = Math.max(p.halfW, p.halfD);
    let floorY = 0;

    for (const box of boxes) {
      const nearX = Math.max(box.minX, Math.min(box.maxX, p.x));
      const nearZ = Math.max(box.minZ, Math.min(box.maxZ, p.z));
      const dx = p.x - nearX;
      const dz = p.z - nearZ;
      const distSq = dx * dx + dz * dz;
      if (distSq >= rad * rad) continue;

      const top = box.isRamp ? getSurfaceHeightOnBox(box, p.x, p.z) : box.maxY;
      if (p.y >= top - 0.35 && p.x >= box.minX - 0.15 && p.x <= box.maxX + 0.15 && p.z >= box.minZ - 0.15 && p.z <= box.maxZ + 0.15) {
        if (top > floorY) floorY = top;
      } else if (p.y + effHalfH * 2 > box.minY && p.y < top - 0.1) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          p.x += nx * (rad - dist);
          p.z += nz * (rad - dist);
          const dot = p.vx * nx + p.vz * nz;
          if (dot < 0) {
            p.vx -= 1.42 * dot * nx;
            p.vz -= 1.42 * dot * nz;
            p.avx += nz * dot * 1.4;
            p.avz -= nx * dot * 1.4;
          }
        }
      }
    }

    const onGround = p.y <= floorY;
    if (onGround) {
      p.y = floorY;
      const restitution = p.kind === 'cardboard' ? 0.24 : p.kind === 'cone' ? 0.34 : 0.28;
      if (p.vy < -1.5) {
        const impact = -p.vy;
        p.vy = impact * restitution;
        // Ground contact converts vertical bounce into realistic slight roll/tumble
        p.avx += (p.vz * 0.35 - p.avx * 0.25);
        p.avz += (-p.vx * 0.35 - p.avz * 0.25);
        if (p.kind === 'mannequin' && p.ragdoll) {
          const jolt = Math.min(0.65, impact * 0.08);
          p.ragdoll.headPitch = Math.max(-0.95, Math.min(0.95, p.ragdoll.headPitch + (Math.random() - 0.5) * jolt));
          p.ragdoll.armLPitch = Math.max(-1.6, Math.min(1.6, p.ragdoll.armLPitch + (Math.random() - 0.5) * jolt * 1.5));
          p.ragdoll.armRPitch = Math.max(-1.6, Math.min(1.6, p.ragdoll.armRPitch + (Math.random() - 0.5) * jolt * 1.5));
          p.ragdoll.legLPitch = Math.max(-1.2, Math.min(1.2, p.ragdoll.legLPitch + (Math.random() - 0.5) * jolt));
          p.ragdoll.legRPitch = Math.max(-1.2, Math.min(1.2, p.ragdoll.legRPitch + (Math.random() - 0.5) * jolt));
        }
      } else {
        p.vy = 0;
      }

      const linDamp = Math.exp((p.kind === 'barrel' ? -4.8 : -6.8) * dt);
      const angDamp = Math.exp(-7.2 * dt);
      p.vx *= linDamp;
      p.vz *= linDamp;
      p.avx *= angDamp;
      p.avy *= angDamp;
      p.avz *= angDamp;

      // Realistic rigid-body settling onto flat faces (NO popping knocked-over boxes back upright!)
      const horizSpeed = Math.hypot(p.vx, p.vz);
      const angSpeed = Math.hypot(p.avx, p.avz);
      if (horizSpeed < 0.75 && angSpeed < 2.2) {
        const settleRate = 1 - Math.exp(-9.5 * dt);
        if (p.kind === 'crate' || p.kind === 'cardboard') {
          const snap90 = (a: number) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
          p.rx += (snap90(p.rx) - p.rx) * settleRate;
          p.rz += (snap90(p.rz) - p.rz) * settleRate;
        } else if (p.kind === 'barrel' || p.kind === 'trashcan' || p.kind === 'cone') {
          const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
          const rxW = wrapAngle(p.rx);
          const rzW = wrapAngle(p.rz);
          const tiltMag = Math.hypot(rxW, rzW);
          if (tiltMag > 0.58) {
            // Tipped past balance angle -> fall onto side cleanly!
            const targetRx = Math.abs(rxW) >= Math.abs(rzW) ? Math.sign(rxW || 1) * (Math.PI / 2) : 0;
            const targetRz = Math.abs(rzW) > Math.abs(rxW) ? Math.sign(rzW || 1) * (Math.PI / 2) : 0;
            p.rx += (targetRx - rxW) * settleRate;
            p.rz += (targetRz - rzW) * settleRate;
          } else {
            p.rx += (0 - rxW) * settleRate;
            p.rz += (0 - rzW) * settleRate;
          }
        } else if (p.kind === 'mannequin' || p.kind === 'target') {
          const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
          const rxW = wrapAngle(p.rx);
          const rzW = wrapAngle(p.rz);
          if (Math.hypot(rxW, rzW) > 0.42 || p.respawnTimer > 0) {
            const targetRx = Math.abs(rxW) >= Math.abs(rzW) ? Math.sign(rxW || 1) * (Math.PI / 2) : 0;
            const targetRz = Math.abs(rzW) > Math.abs(rxW) ? Math.sign(rzW || 1) * (Math.PI / 2) : 0;
            p.rx += (targetRx - rxW) * settleRate;
            p.rz += (targetRz - rzW) * settleRate;
          } else {
            p.rx += (0 - rxW) * settleRate;
            p.rz += (0 - rzW) * settleRate;
          }
        }
      }
    } else {
      const airDrag = Math.exp(-0.35 * dt);
      p.vx *= airDrag;
      p.vz *= airDrag;
    }

    // Articulated ragdoll limb settling/flailing for mannequins
    if (p.kind === 'mannequin' && p.ragdoll) {
      const r = p.ragdoll;
      const limbBlend = 1 - Math.exp((onGround ? -5.5 : -2.5) * dt);
      if (!onGround) {
        r.armLPitch += (p.avx * 0.18 - r.armLPitch) * limbBlend;
        r.armRPitch += (-p.avx * 0.18 - r.armRPitch) * limbBlend;
        r.armLRoll += (-0.75 - r.armLRoll) * limbBlend;
        r.armRRoll += (0.75 - r.armRRoll) * limbBlend;
        r.legLPitch += (p.avx * 0.14 - r.legLPitch) * limbBlend;
        r.legRPitch += (-p.avx * 0.14 - r.legRPitch) * limbBlend;
      } else {
        // Splayed pose on floor until stand-up
        const sprawl = p.respawnTimer > 0 ? 1 : 0;
        r.headPitch += (0.28 * sprawl - r.headPitch) * limbBlend;
        r.headRoll += (0.22 * sprawl - r.headRoll) * limbBlend;
        r.torsoTwist += (0.18 * sprawl - r.torsoTwist) * limbBlend;
        r.armLRoll += (-0.55 * sprawl - r.armLRoll) * limbBlend;
        r.armRRoll += (0.55 * sprawl - r.armRRoll) * limbBlend;
        r.armLPitch += (0.45 * sprawl - r.armLPitch) * limbBlend;
        r.armRPitch += (-0.32 * sprawl - r.armRPitch) * limbBlend;
        r.legLPitch += (0.24 * sprawl - r.legLPitch) * limbBlend;
        r.legRPitch += (-0.18 * sprawl - r.legRPitch) * limbBlend;
      }
    }

    // Car <-> Prop collision (player car and any extra cars such as the police)
    for (const c of cars) {
      const cFwdX = -Math.sin(c.yaw);
      const cFwdZ = -Math.cos(c.yaw);
      const cAbsSpeed = Math.abs(c.speed);
      const dxCar = p.x - c.x;
      const dzCar = p.z - c.z;
      const distCar = Math.hypot(dxCar, dzCar);
      const combinedRad = 1.5 + rad;
      if (distCar < combinedRad && Math.abs(p.y - c.y) < 1.65) {
        carHitProp = true;
        const nx = distCar > 0.001 ? dxCar / distCar : cFwdX;
        const nz = distCar > 0.001 ? dzCar / distCar : cFwdZ;
        p.x += nx * (combinedRad - distCar);
        p.z += nz * (combinedRad - distCar);
        const hitForce = Math.max(4.5, cAbsSpeed * 1.45);
        p.vx += (nx * 0.65 + cFwdX * Math.sign(c.speed || 1) * 0.55) * hitForce;
        p.vy += Math.min(8.5, 2.4 + cAbsSpeed * 0.38);
        p.vz += (nz * 0.65 + cFwdZ * Math.sign(c.speed || 1) * 0.55) * hitForce;
        p.avx = Math.max(-11, Math.min(11, p.avx + (Math.random() - 0.5) * hitForce));
        p.avy = Math.max(-11, Math.min(11, p.avy + (Math.random() - 0.5) * hitForce));
        p.avz = Math.max(-11, Math.min(11, p.avz + (Math.random() - 0.5) * hitForce));
        p.hitFlash = 0.08;
        if (p.kind === 'mannequin') {
          p.respawnTimer = 3.2;
          if (!p.ragdoll) {
            p.ragdoll = {
              headPitch: -0.5, headRoll: 0.4, torsoTwist: 0.3,
              armLPitch: -1.1, armLRoll: -0.8, armRPitch: 0.9, armRRoll: 0.8,
              legLPitch: 0.7, legRPitch: -0.6,
            };
          }
        }
      }
    }

    p.y = Math.max(0, p.y);
  }

  // Prop <-> Prop separation + center-of-mass stacking & realistic overhang toppling
  const suppCount = new Int32Array(props.length);
  const suppSumX = new Float64Array(props.length);
  const suppSumZ = new Float64Array(props.length);
  const suppVelX = new Float64Array(props.length);
  const suppVelZ = new Float64Array(props.length);

  for (let i = 0; i < props.length; i++) {
    const a = props[i];
    if (a.exploded) continue;
    for (let j = i + 1; j < props.length; j++) {
      const b = props[j];
      if (b.exploded) continue;

      const dx = b.x - a.x;
      const minXSep = a.halfW + b.halfW;
      if (Math.abs(dx) >= minXSep) continue;
      const dz = b.z - a.z;
      const minZSep = a.halfD + b.halfD;
      if (Math.abs(dz) >= minZSep) continue;

      const aTop = a.y + getPropEffectiveHalfH(a) * 2;
      const bTop = b.y + getPropEffectiveHalfH(b) * 2;

      const bCanRestOnA =
        b.y >= aTop - 0.22 &&
        b.y <= aTop + 0.12 &&
        b.vy <= 0.2 &&
        Math.abs(dx) < a.halfW * 0.9 + b.halfW * 0.3 &&
        Math.abs(dz) < a.halfD * 0.9 + b.halfD * 0.3;

      const aCanRestOnB =
        a.y >= bTop - 0.22 &&
        a.y <= bTop + 0.12 &&
        a.vy <= 0.2 &&
        Math.abs(dx) < b.halfW * 0.9 + a.halfW * 0.3 &&
        Math.abs(dz) < b.halfD * 0.9 + a.halfD * 0.3;

      if (bCanRestOnA) {
        b.y = Math.max(0, aTop);
        b.vy = 0;
        suppCount[j] += 1;
        suppSumX[j] += a.x;
        suppSumZ[j] += a.z;
        suppVelX[j] += a.vx;
        suppVelZ[j] += a.vz;
      } else if (aCanRestOnB) {
        a.y = Math.max(0, bTop);
        a.vy = 0;
        suppCount[i] += 1;
        suppSumX[i] += b.x;
        suppSumZ[i] += b.z;
        suppVelX[i] += b.vx;
        suppVelZ[i] += b.vz;
      } else if (a.y < bTop - 0.15 && b.y < aTop - 0.15) {
        const dist = Math.hypot(dx, dz) || 0.01;
        const overlap = Math.min(minXSep - Math.abs(dx), minZSep - Math.abs(dz));
        const invA = 1 / Math.max(0.25, a.mass);
        const invB = 1 / Math.max(0.25, b.mass);
        const invSum = invA + invB;
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * overlap * (invA / invSum);
        a.z -= nz * overlap * (invA / invSum);
        b.x += nx * overlap * (invB / invSum);
        b.z += nz * overlap * (invB / invSum);
        const relVx = a.vx - b.vx;
        const relVz = a.vz - b.vz;
        const sepVel = relVx * nx + relVz * nz;
        if (sepVel > 0) {
          const jImp = (1.35 * sepVel) / invSum;
          a.vx -= jImp * invA * nx;
          a.vz -= jImp * invA * nz;
          b.vx += jImp * invB * nx;
          b.vz += jImp * invB * nz;
          a.avz += nx * sepVel * 0.9;
          a.avx -= nz * sepVel * 0.9;
          b.avz -= nx * sepVel * 0.9;
          b.avx += nz * sepVel * 0.9;
        }
      }
    }
    a.y = Math.max(0, a.y);
  }

  // Apply net support friction, stack damping, and single-sided overhang toppling once per supported prop
  const suppDamp = 1 - Math.exp(-8 * dt);
  const stackAngDamp = Math.exp(-9 * dt);
  for (let i = 0; i < props.length; i++) {
    const sc = suppCount[i];
    if (sc === 0) continue;
    const p = props[i];
    const avgVx = suppVelX[i] / sc;
    const avgVz = suppVelZ[i] / sc;
    p.vx += (avgVx - p.vx) * suppDamp * 0.72;
    p.vz += (avgVz - p.vz) * suppDamp * 0.72;

    const offX = p.x - suppSumX[i] / sc;
    const offZ = p.z - suppSumZ[i] / sc;
    const overhangX = Math.abs(offX) > p.halfW * 0.58;
    const overhangZ = Math.abs(offZ) > p.halfD * 0.58;

    if (overhangX) {
      p.avz -= Math.sign(offX) * 5.2 * dt;
      p.vx += Math.sign(offX) * 1.6 * dt;
    }
    if (overhangZ) {
      p.avx += Math.sign(offZ) * 5.2 * dt;
      p.vz += Math.sign(offZ) * 1.6 * dt;
    }
    if (!overhangX && !overhangZ) {
      p.avx *= stackAngDamp;
      p.avy *= stackAngDamp;
      p.avz *= stackAngDamp;
      if (Math.hypot(p.vx, p.vz) < 0.45 && Math.hypot(p.avx, p.avz) < 1.2) {
        const snapRate = 1 - Math.exp(-10 * dt);
        const snap90 = (a: number) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
        p.rx += (snap90(p.rx) - p.rx) * snapRate;
        p.rz += (snap90(p.rz) - p.rz) * snapRate;
      }
    }
  }

  return { carHitProp };
}

// Cars are oriented boxes (SAT). Impulse uses both masses so the heavier car shoves the lighter one.
export interface CarContact {
  nx: number; // unit normal from car a toward car b
  nz: number;
  impact: number; // closing speed along the normal
  pax: number; // contact point on a's surface
  paz: number;
  pbx: number; // contact point on b's surface
  pbz: number;
}

export interface CarPairResult {
  collided: boolean;
  impact: number;
  contact?: CarContact;
}

function carAxes(c: CarState) {
  return {
    fx: -Math.sin(c.yaw),
    fz: -Math.cos(c.yaw),
    rx: Math.cos(c.yaw),
    rz: -Math.sin(c.yaw),
  };
}

export function resolveCarPair(a: CarState, b: CarState, massA = 1, massB = 1): CarPairResult {
  if (Math.abs(a.y - b.y) > 1.2) return { collided: false, impact: 0 };
  const A = carAxes(a);
  const B = carAxes(b);
  const cdx = b.x - a.x;
  const cdz = b.z - a.z;
  const axes = [
    { x: A.fx, z: A.fz },
    { x: A.rx, z: A.rz },
    { x: B.fx, z: B.fz },
    { x: B.rx, z: B.rz },
  ];
  let minPen = Infinity;
  let nx = 0;
  let nz = 0;
  for (const ax of axes) {
    const ra = CAR_HALF_L * Math.abs(A.fx * ax.x + A.fz * ax.z) + CAR_HALF_W * Math.abs(A.rx * ax.x + A.rz * ax.z);
    const rb = CAR_HALF_L * Math.abs(B.fx * ax.x + B.fz * ax.z) + CAR_HALF_W * Math.abs(B.rx * ax.x + B.rz * ax.z);
    const dist = cdx * ax.x + cdz * ax.z;
    const pen = ra + rb - Math.abs(dist);
    if (pen <= 0) return { collided: false, impact: 0 };
    if (pen < minPen) {
      minPen = pen;
      const sgn = dist >= 0 ? 1 : -1;
      nx = ax.x * sgn;
      nz = ax.z * sgn;
    }
  }

  // Contact points: where each box's surface faces the other one along the normal
  const ra = CAR_HALF_L * Math.abs(A.fx * nx + A.fz * nz) + CAR_HALF_W * Math.abs(A.rx * nx + A.rz * nz);
  const rb = CAR_HALF_L * Math.abs(B.fx * nx + B.fz * nz) + CAR_HALF_W * Math.abs(B.rx * nx + B.rz * nz);
  const contact0 = { pax: a.x + nx * ra, paz: a.z + nz * ra, pbx: b.x - nx * rb, pbz: b.z - nz * rb };

  // Separate in proportion to mass: the lighter car moves more
  const total = massA + massB;
  a.x -= nx * minPen * (massB / total);
  a.z -= nz * minPen * (massB / total);
  b.x += nx * minPen * (massA / total);
  b.z += nz * minPen * (massA / total);

  const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; // negative when closing
  let impact = 0;
  if (rel < 0) {
    const e = 0.25;
    let J = (-(1 + e) * rel) / (1 / massA + 1 / massB);
    J = Math.min(J, 12 * massA); // one bump can't launch the lighter car into orbit
    a.vx -= (nx * J) / massA;
    a.vz -= (nz * J) / massA;
    b.vx += (nx * J) / massB;
    b.vz += (nz * J) / massB;
    a.speed = a.vx * -Math.sin(a.yaw) + a.vz * -Math.cos(a.yaw);
    b.speed = b.vx * -Math.sin(b.yaw) + b.vz * -Math.cos(b.yaw);
    impact = -rel;
  }
  return {
    collided: true,
    impact,
    contact: { nx, nz, impact, ...contact0 },
  };
}

/**
 * Returns true only when the player stands right outside the driver-side (left) cabin door.
 */
export function isPlayerAtDriverDoor(
  player: { x: number; y: number; z: number },
  car: { x: number; y: number; z: number; yaw: number }
): boolean {
  if (Math.abs(player.y - car.y) > 1.75) return false;
  const dx = player.x - car.x;
  const dz = player.z - car.z;
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  // Car-local axes: +X is right, -X is driver left, -Z is forward
  const lx = cos * dx - sin * dz;
  const lz = sin * dx + cos * dz;
  return lx <= -0.55 && lx >= -2.55 && lz >= -1.35 && lz <= 0.95;
}

export interface DebrisPieceState {
  x: number;
  y: number; // world center Y
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  halfW: number;
  halfH: number;
  halfD: number;
  radius: number;
  isWheel: boolean;
  bounciness: number;
  life: number;
  smoking?: boolean;
  secondaryBlast?: boolean;
  secondaryDone?: boolean;
}

export interface DebrisBlastEvent {
  x: number;
  y: number;
  z: number;
}

export function getDebrisEffectiveHalfH(p: DebrisPieceState): number {
  if (p.isWheel) {
    // Cylinder axle sits along local X; rz = +-PI/2 lays tire flat on ground
    const flatFactor = Math.min(1, Math.abs(Math.sin(p.rz)));
    return p.radius * (1 - flatFactor) + p.halfH * flatFactor;
  }
  const cX = Math.abs(Math.cos(p.rx));
  const sX = Math.abs(Math.sin(p.rx));
  const cZ = Math.abs(Math.cos(p.rz));
  const sZ = Math.abs(Math.sin(p.rz));
  return Math.max(0.06, p.halfH * cX * cZ + p.halfD * sX + p.halfW * sZ * cX);
}

export function stepDebrisPhysics(
  pieces: DebrisPieceState[],
  boxes: StaticBox[],
  dt: number,
  props?: PhysicsPropState[]
): DebrisBlastEvent[] {
  const gravity = 19.6;
  const blastEvents: DebrisBlastEvent[] = [];
  for (const p of pieces) {
    p.life -= dt;
    p.vy -= gravity * dt;

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;

    p.rx += p.sx * dt;
    p.ry += p.sy * dt;
    p.rz += p.sz * dt;

    // Keep debris inside perimeter walls with elastic bounce
    const padD = p.radius + 0.5;
    if (p.x < WORLD_BOUNDS.minX + padD) { p.x = WORLD_BOUNDS.minX + padD; p.vx = Math.abs(p.vx) * 0.55; }
    if (p.x > WORLD_BOUNDS.maxX - padD) { p.x = WORLD_BOUNDS.maxX - padD; p.vx = -Math.abs(p.vx) * 0.55; }
    if (p.z < WORLD_BOUNDS.minZ + padD) { p.z = WORLD_BOUNDS.minZ + padD; p.vz = Math.abs(p.vz) * 0.55; }
    if (p.z > WORLD_BOUNDS.maxZ - padD) { p.z = WORLD_BOUNDS.maxZ - padD; p.vz = -Math.abs(p.vz) * 0.55; }

    const effH = getDebrisEffectiveHalfH(p);

    // Find floor / ramp / rooftop directly under piece
    let floorY = 0;
    for (const box of boxes) {
      const inXZ =
        p.x >= box.minX - p.radius * 0.45 &&
        p.x <= box.maxX + p.radius * 0.45 &&
        p.z >= box.minZ - p.radius * 0.45 &&
        p.z <= box.maxZ + p.radius * 0.45;
      if (!inXZ) continue;

      if (box.isRamp) {
        const rh = getSurfaceHeightOnBox(box, p.x, p.z);
        if (p.y - effH >= rh - 0.55 && rh > floorY) {
          floorY = rh;
        }
        continue;
      }

      if (p.y - effH >= box.maxY - 0.3 && box.maxY > floorY) {
        floorY = box.maxY;
      } else if (p.y - effH < box.maxY - 0.08) {
        // Solid horizontal collision against walls/crates
        const nearX = Math.max(box.minX, Math.min(box.maxX, p.x));
        const nearZ = Math.max(box.minZ, Math.min(box.maxZ, p.z));
        const dx = p.x - nearX;
        const dz = p.z - nearZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < p.radius * p.radius && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          p.x += nx * (p.radius - d);
          p.z += nz * (p.radius - d);
          const vn = p.vx * nx + p.vz * nz;
          if (vn < 0) {
            p.vx -= 1.45 * vn * nx;
            p.vz -= 1.45 * vn * nz;
            p.sy += (Math.random() - 0.5) * 4;
          }
        }
      }
    }

    // Fast flying car parts knock dynamic crates/cones/barrels aside
    if (props && Math.hypot(p.vx, p.vz) > 1.8) {
      for (const prop of props) {
        if (prop.exploded) continue;
        const dx = prop.x - p.x;
        const dz = prop.z - p.z;
        const minR = p.radius + Math.max(prop.halfW, prop.halfD);
        if (Math.abs(dx) < minR && Math.abs(dz) < minR && Math.abs(p.y - (prop.y + prop.halfH)) < 1.2) {
          const d = Math.hypot(dx, dz) || 0.01;
          const nx = dx / d;
          const nz = dz / d;
          const spd = Math.hypot(p.vx, p.vz);
          const knock = Math.min(10, spd * 0.48);
          prop.vx += nx * knock;
          prop.vz += nz * knock;
          prop.vy = Math.max(prop.vy, 1.4 + knock * 0.2);
          prop.avx += (Math.random() - 0.5) * 6;
          prop.avz += (Math.random() - 0.5) * 6;
          p.vx *= 0.72;
          p.vz *= 0.72;
        }
      }
    }

    const minCenterY = floorY + effH;
    if (p.y < minCenterY) {
      p.y = minCenterY;
      if (p.vy < -1.2) {
        const impSpeed = -p.vy;
        p.vy = impSpeed * p.bounciness;
        p.vx *= 0.74;
        p.vz *= 0.74;
        // Ground-scrape rotational torque for realistic ragdoll tumbling
        p.sx = p.sx * 0.7 + p.vz * 0.42;
        p.sy *= 0.78;
        p.sz = p.sz * 0.7 - p.vx * 0.42;
        if (p.secondaryBlast && !p.secondaryDone && impSpeed > 3.2) {
          p.secondaryDone = true;
          p.vy = Math.max(p.vy, 5.2);
          p.sx += (Math.random() - 0.5) * 10;
          p.sz += (Math.random() - 0.5) * 10;
          blastEvents.push({ x: p.x, y: p.y, z: p.z });
        }
      } else {
        p.vy = 0;
        const drag = Math.exp(-5.5 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.sx *= drag;
        p.sy *= drag;
        p.sz *= drag;

        // Wheels settle onto their flat side when slowing down; chunks settle flat
        const horiz = Math.hypot(p.vx, p.vz);
        if (p.isWheel && horiz < 1.8) {
          const targetRz = (p.rz >= 0 ? 1 : -1) * (Math.PI / 2);
          p.rz += (targetRz - p.rz) * (1 - Math.exp(-7 * dt));
          p.rx *= Math.exp(-6 * dt);
          p.y = floorY + getDebrisEffectiveHalfH(p);
        } else if (!p.isWheel && horiz < 0.7) {
          const snap90 = (a: number) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
          p.rx += (snap90(p.rx) - p.rx) * (1 - Math.exp(-8 * dt));
          p.rz += (snap90(p.rz) - p.rz) * (1 - Math.exp(-8 * dt));
          p.y = floorY + getDebrisEffectiveHalfH(p);
        }
      }
    }
  }
  return blastEvents;
}

export interface ShellCasingState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  isShotgunHull: boolean;
}

export interface ShellBounceEvent {
  intensity: number;
  isShotgunHull: boolean;
}

export const SHELL_CASING_LIFETIME = 2.0;

export function stepShellCasingPhysics(
  casings: ShellCasingState[],
  dt: number,
  boxes?: StaticBox[]
): ShellBounceEvent[] {
  const gravity = 18.5;
  const baseFloorH = 0.012;
  const bounces: ShellBounceEvent[] = [];

  for (const c of casings) {
    if (!c.active) continue;
    c.life -= dt;
    if (c.life <= 0) {
      c.active = false;
      continue;
    }
    c.vy -= gravity * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;
    c.rx += c.sx * dt;
    c.ry += c.sy * dt;
    c.rz += c.sz * dt;

    let floorH = baseFloorH;
    if (boxes && boxes.length > 0) {
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        if (c.x < box.minX || c.x > box.maxX || c.z < box.minZ || c.z > box.maxZ) continue;
        const top = box.isRamp ? getSurfaceHeightOnBox(box, c.x, c.z) : box.maxY;
        if (c.y >= top - 0.18 && top + baseFloorH > floorH) {
          floorH = top + baseFloorH;
        }
      }
    }

    if (c.y < floorH) {
      c.y = floorH;
      if (c.vy < -0.55) {
        const impactVel = -c.vy;
        bounces.push({
          intensity: Math.max(0.18, Math.min(1, (impactVel - 0.45) / 4.2)),
          isShotgunHull: c.isShotgunHull,
        });
        c.vy = impactVel * 0.42;
        c.vx *= 0.65;
        c.vz *= 0.65;
        c.sx *= 0.68;
        c.sy *= 0.68;
        c.sz *= 0.68;
      } else {
        c.vy = 0;
        const d = Math.exp(-9 * dt);
        c.vx *= d;
        c.vz *= d;
        c.sx *= d;
        c.sy *= d;
        c.sz *= d;
      }
    }
  }
  return bounces;
}


