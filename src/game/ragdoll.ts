import {
  CAR_HALF_L,
  CAR_HALF_W,
  GRAVITY,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  WORLD_BOUNDS,
  getSurfaceHeightOnBox,
} from './physics';
import { CarState, PlayerState, StaticBox } from './types';

export type PlayerRagdollPhase = 'none' | 'tumbling' | 'getting_up';
export type RagdollTriggerReason = 'fall' | 'vehicle' | 'explosion';

export interface ExplosionPlayerImpulse {
  pushVx: number;
  pushVy: number;
  pushVz: number;
  shouldRagdoll: boolean;
  intensity: number;
}

export interface PlayerRagdollState {
  phase: PlayerRagdollPhase;
  reason: RagdollTriggerReason;
  timer: number;
  settleTimer: number;
  getUpDuration: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  bodyPitch: number;
  bodyRoll: number;
  bodyYaw: number;
  angPitch: number;
  angRoll: number;
  angYaw: number;
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  camPitch: number;
  camRoll: number;
  camYawOffset: number;
  impactPulse: number;
  startEyeY: number;
  startCamPitch: number;
  startCamRoll: number;
  startCamYawOffset: number;
}

export interface RagdollStepResult {
  bounced: boolean;
  bounceIntensity: number;
  stoodUpNow: boolean;
}

export const RAGDOLL_FALL_THRESHOLD = 14.0; // High vertical drop requirement for realistic fall ragdoll
const RAGDOLL_BODY_RADIUS = 0.34;
const RAGDOLL_FLOOR_OFFSET = 0.28;

export function createPlayerRagdollState(): PlayerRagdollState {
  return {
    phase: 'none',
    reason: 'fall',
    timer: 0,
    settleTimer: 0,
    getUpDuration: 0.34,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyYaw: 0,
    angPitch: 0,
    angRoll: 0,
    angYaw: 0,
    eyeX: 0,
    eyeY: PLAYER_EYE_HEIGHT,
    eyeZ: 0,
    camPitch: 0,
    camRoll: 0,
    camYawOffset: 0,
    impactPulse: 0,
    startEyeY: PLAYER_EYE_HEIGHT,
    startCamPitch: 0,
    startCamRoll: 0,
    startCamYawOffset: 0,
  };
}

export function computeExplosionPlayerImpulse(
  playerX: number,
  playerY: number,
  playerZ: number,
  playerYaw: number,
  originX: number,
  originY: number,
  originZ: number,
  outerRadius = 9.5,
  ragdollRadius = 5.6
): ExplosionPlayerImpulse {
  const dx = playerX - originX;
  const dy = Math.max(0, playerY + 0.6 - originY);
  const dz = playerZ - originZ;
  const hDist = Math.hypot(dx, dz);
  const dist = Math.hypot(dx, dy, dz);

  if (dist >= outerRadius) {
    return { pushVx: 0, pushVy: 0, pushVz: 0, shouldRagdoll: false, intensity: 0 };
  }

  const nx = hDist > 0.01 ? dx / hDist : -Math.sin(playerYaw);
  const nz = hDist > 0.01 ? dz / hDist : -Math.cos(playerYaw);
  const intensity = Math.max(0, Math.min(1, 1 - dist / outerRadius));
  const shouldRagdoll = dist <= ragdollRadius;

  if (shouldRagdoll) {
    const closeNorm = Math.max(0, Math.min(1, 1 - dist / ragdollRadius));
    const pushHoriz = 6.2 + closeNorm * 6.8;
    const pushVy = 4.2 + closeNorm * 3.8;
    return {
      pushVx: nx * pushHoriz,
      pushVy,
      pushVz: nz * pushHoriz,
      shouldRagdoll: true,
      intensity,
    };
  }

  const outerNorm = Math.max(0, Math.min(1, 1 - (dist - ragdollRadius) / Math.max(0.1, outerRadius - ragdollRadius)));
  const pushHoriz = 2.8 + outerNorm * 4.4;
  const pushVy = 0.9 + outerNorm * 1.9;
  return {
    pushVx: nx * pushHoriz,
    pushVy,
    pushVz: nz * pushHoriz,
    shouldRagdoll: false,
    intensity,
  };
}

export function triggerPlayerRagdoll(
  ragdoll: PlayerRagdollState,
  player: PlayerState,
  reason: RagdollTriggerReason,
  impulseVx: number,
  impulseVy: number,
  impulseVz: number
): void {
  const dirSign = (impulseVx * Math.cos(player.yaw) - impulseVz * Math.sin(player.yaw)) >= 0 ? 1 : -1;

  ragdoll.phase = 'tumbling';
  ragdoll.reason = reason;
  ragdoll.timer = 0;
  ragdoll.settleTimer = 0;
  ragdoll.getUpDuration = 0.34;

  ragdoll.x = player.x;
  ragdoll.y = Math.max(player.y + (reason === 'fall' ? 0.32 : 0.55), RAGDOLL_FLOOR_OFFSET);
  ragdoll.z = player.z;
  ragdoll.vx = impulseVx;
  ragdoll.vy = impulseVy;
  ragdoll.vz = impulseVz;

  ragdoll.bodyYaw = player.yaw;
  ragdoll.bodyPitch = reason === 'fall' ? -0.45 : reason === 'explosion' ? -0.82 : -0.75;
  ragdoll.bodyRoll = dirSign * (reason === 'fall' ? 0.32 : reason === 'explosion' ? 0.62 : 0.52);

  ragdoll.angPitch = reason === 'explosion' ? -7.2 : reason === 'vehicle' ? -6.4 : -4.2;
  ragdoll.angRoll = dirSign * (reason === 'explosion' ? 6.0 : reason === 'vehicle' ? 5.4 : 3.2);
  ragdoll.angYaw = dirSign * (reason === 'explosion' ? 3.4 : reason === 'vehicle' ? 2.4 : 1.1);

  ragdoll.eyeX = ragdoll.x;
  ragdoll.eyeY = Math.max(ragdoll.y + 0.2, player.y + (reason === 'fall' ? 0.65 : 1.1));
  ragdoll.eyeZ = ragdoll.z;
  ragdoll.camPitch = player.pitch;
  ragdoll.camRoll = ragdoll.bodyRoll * 0.4;
  ragdoll.camYawOffset = 0;
  ragdoll.impactPulse = 1.0;

  player.isClimbing = false;
  player.grounded = false;
}

export function stepPlayerRagdoll(
  ragdoll: PlayerRagdollState,
  player: PlayerState,
  boxes: StaticBox[],
  solidCars: CarState[],
  dt: number
): RagdollStepResult {
  let bounced = false;
  let bounceIntensity = 0;
  let stoodUpNow = false;

  if (ragdoll.phase === 'none') {
    return { bounced, bounceIntensity, stoodUpNow };
  }

  ragdoll.timer += dt;
  ragdoll.impactPulse = Math.max(0, ragdoll.impactPulse - dt * 2.4);

  if (ragdoll.phase === 'tumbling') {
    ragdoll.vy = Math.max(-28, ragdoll.vy - GRAVITY * dt);
    ragdoll.x += ragdoll.vx * dt;
    ragdoll.y += ragdoll.vy * dt;
    ragdoll.z += ragdoll.vz * dt;

    ragdoll.bodyPitch += ragdoll.angPitch * dt;
    ragdoll.bodyRoll += ragdoll.angRoll * dt;
    ragdoll.bodyYaw += ragdoll.angYaw * dt;

    // Clamp pitch/roll to realistic human sprawl angles so camera doesn't endlessly barrel-roll
    ragdoll.bodyPitch = Math.max(-1.45, Math.min(1.25, ragdoll.bodyPitch));
    ragdoll.bodyRoll = Math.max(-1.25, Math.min(1.25, ragdoll.bodyRoll));

    // World bounds
    const pad = RAGDOLL_BODY_RADIUS + 0.5;
    if (ragdoll.x < WORLD_BOUNDS.minX + pad) { ragdoll.x = WORLD_BOUNDS.minX + pad; ragdoll.vx = Math.abs(ragdoll.vx) * 0.45; }
    if (ragdoll.x > WORLD_BOUNDS.maxX - pad) { ragdoll.x = WORLD_BOUNDS.maxX - pad; ragdoll.vx = -Math.abs(ragdoll.vx) * 0.45; }
    if (ragdoll.z < WORLD_BOUNDS.minZ + pad) { ragdoll.z = WORLD_BOUNDS.minZ + pad; ragdoll.vz = Math.abs(ragdoll.vz) * 0.45; }
    if (ragdoll.z > WORLD_BOUNDS.maxZ - pad) { ragdoll.z = WORLD_BOUNDS.maxZ - pad; ragdoll.vz = -Math.abs(ragdoll.vz) * 0.45; }

    let floorY = 0;
    for (const box of boxes) {
      const top = box.isRamp ? getSurfaceHeightOnBox(box, ragdoll.x, ragdoll.z) : box.maxY;
      const inXZ =
        ragdoll.x + RAGDOLL_BODY_RADIUS > box.minX &&
        ragdoll.x - RAGDOLL_BODY_RADIUS < box.maxX &&
        ragdoll.z + RAGDOLL_BODY_RADIUS > box.minZ &&
        ragdoll.z - RAGDOLL_BODY_RADIUS < box.maxZ;
      if (!inXZ) continue;

      if (ragdoll.y >= top - 0.35 && top > floorY) {
        floorY = top;
      } else if (ragdoll.y < top - 0.1 && ragdoll.y + 0.5 > box.minY) {
        const nearX = Math.max(box.minX, Math.min(box.maxX, ragdoll.x));
        const nearZ = Math.max(box.minZ, Math.min(box.maxZ, ragdoll.z));
        const dx = ragdoll.x - nearX;
        const dz = ragdoll.z - nearZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < RAGDOLL_BODY_RADIUS * RAGDOLL_BODY_RADIUS && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          ragdoll.x += nx * (RAGDOLL_BODY_RADIUS - d);
          ragdoll.z += nz * (RAGDOLL_BODY_RADIUS - d);
          const vn = ragdoll.vx * nx + ragdoll.vz * nz;
          if (vn < 0) {
            ragdoll.vx -= 1.38 * vn * nx;
            ragdoll.vz -= 1.38 * vn * nz;
            ragdoll.angYaw += (Math.random() - 0.5) * 3;
          }
        }
      }
    }

    // Bounce cleanly off solid car hulls/hoods if thrown onto a car
    for (const c of solidCars) {
      if (ragdoll.y > c.y + 1.55 || ragdoll.y + 0.45 < c.y) continue;
      const fx = -Math.sin(c.yaw);
      const fz = -Math.cos(c.yaw);
      const rx = Math.cos(c.yaw);
      const rz = -Math.sin(c.yaw);
      const dx = ragdoll.x - c.x;
      const dz = ragdoll.z - c.z;
      const lf = dx * fx + dz * fz;
      const lr = dx * rx + dz * rz;
      const hx = CAR_HALF_W + RAGDOLL_BODY_RADIUS;
      const hz = CAR_HALF_L + RAGDOLL_BODY_RADIUS;
      if (Math.abs(lr) < hx && Math.abs(lf) < hz) {
        if (ragdoll.y > c.y + 0.92 && ragdoll.vy <= 0.5) {
          floorY = Math.max(floorY, c.y + 1.05);
        } else {
          const penR = hx - Math.abs(lr);
          const penF = hz - Math.abs(lf);
          const nx = penR < penF ? rx * (lr >= 0 ? 1 : -1) : fx * (lf >= 0 ? 1 : -1);
          const nz = penR < penF ? rz * (lr >= 0 ? 1 : -1) : fz * (lf >= 0 ? 1 : -1);
          const pen = Math.min(penR, penF);
          ragdoll.x += nx * pen;
          ragdoll.z += nz * pen;
          const vn = ragdoll.vx * nx + ragdoll.vz * nz;
          if (vn < 0) {
            ragdoll.vx -= 1.25 * vn * nx;
            ragdoll.vz -= 1.25 * vn * nz;
          }
        }
      }
    }

    const groundTargetY = floorY + RAGDOLL_FLOOR_OFFSET;
    if (ragdoll.y <= groundTargetY) {
      ragdoll.y = groundTargetY;
      if (ragdoll.vy < -2.4) {
        const imp = -ragdoll.vy;
        bounced = true;
        bounceIntensity = Math.min(1, imp / 12);
        ragdoll.vy = imp * 0.26;
        ragdoll.impactPulse = Math.max(ragdoll.impactPulse, Math.min(1, imp / 9));
        ragdoll.angPitch *= 0.65;
        ragdoll.angRoll *= 0.65;
      } else {
        ragdoll.vy = 0;
      }

      const groundDamp = Math.exp(-7.2 * dt);
      ragdoll.vx *= groundDamp;
      ragdoll.vz *= groundDamp;
      ragdoll.angPitch *= Math.exp(-9.5 * dt);
      ragdoll.angRoll *= Math.exp(-9.5 * dt);
      ragdoll.angYaw *= Math.exp(-9.5 * dt);

      // Settle torso neatly onto a realistic sprawled angle (tilted back/sideways looking slightly up)
      const targetSprawlPitch = ragdoll.bodyPitch < 0 ? -0.95 : 0.72;
      const targetSprawlRoll = ragdoll.bodyRoll >= 0 ? 0.42 : -0.42;
      ragdoll.bodyPitch += (targetSprawlPitch - ragdoll.bodyPitch) * (1 - Math.exp(-7 * dt));
      ragdoll.bodyRoll += (targetSprawlRoll - ragdoll.bodyRoll) * (1 - Math.exp(-7 * dt));
    } else {
      const airDamp = Math.exp(-0.45 * dt);
      ragdoll.vx *= airDamp;
      ragdoll.vz *= airDamp;
      ragdoll.angPitch *= Math.exp(-1.5 * dt);
      ragdoll.angRoll *= Math.exp(-1.5 * dt);
    }

    // Update head/camera coordinates from ragdoll torso
    const headHeightOffset = 0.22 + Math.max(0, Math.cos(ragdoll.bodyPitch) * 0.22);
    const desiredEyeY = ragdoll.y + headHeightOffset;
    const dampCam = 1 - Math.exp(-16 * dt);
    ragdoll.eyeX = ragdoll.x;
    ragdoll.eyeY += (desiredEyeY - ragdoll.eyeY) * dampCam;
    ragdoll.eyeZ = ragdoll.z;

    const targetCamPitch = Math.max(-0.85, Math.min(0.85, -ragdoll.bodyPitch * 0.55 + 0.16));
    const targetCamRoll = Math.max(-0.72, Math.min(0.72, ragdoll.bodyRoll * 0.68));
    const targetYawOff = Math.max(-0.65, Math.min(0.65, (ragdoll.bodyYaw - player.yaw) * 0.38));
    ragdoll.camPitch += (targetCamPitch - ragdoll.camPitch) * dampCam;
    ragdoll.camRoll += (targetCamRoll - ragdoll.camRoll) * dampCam;
    ragdoll.camYawOffset += (targetYawOff - ragdoll.camYawOffset) * dampCam;

    // Sync player physics coords with ragdoll body
    player.x = ragdoll.x;
    player.y = Math.max(floorY, ragdoll.y - RAGDOLL_FLOOR_OFFSET);
    player.z = ragdoll.z;
    player.vx = ragdoll.vx;
    player.vy = ragdoll.vy;
    player.vz = ragdoll.vz;

    // Quick get-up trigger once body settles (or max 1.15s cap so it always gets back up fast!)
    const speed = Math.hypot(ragdoll.vx, ragdoll.vz);
    const onSurface = ragdoll.y <= groundTargetY + 0.08;
    if (ragdoll.timer >= 0.44 && onSurface && speed < 1.55 && Math.abs(ragdoll.vy) < 0.9) {
      ragdoll.settleTimer += dt;
    } else {
      ragdoll.settleTimer = 0;
    }

    if (ragdoll.settleTimer >= 0.2 || ragdoll.timer >= 1.15) {
      ragdoll.phase = 'getting_up';
      ragdoll.timer = 0;
      ragdoll.startEyeY = ragdoll.eyeY;
      ragdoll.startCamPitch = ragdoll.camPitch;
      ragdoll.startCamRoll = ragdoll.camRoll;
      ragdoll.startCamYawOffset = ragdoll.camYawOffset;
      player.y = Math.max(0, floorY);
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.grounded = true;
    }
  } else if (ragdoll.phase === 'getting_up') {
    const u = Math.min(1, ragdoll.timer / ragdoll.getUpDuration);
    const ease = u * u * (3 - 2 * u);

    // Keep player horizontally inside bounds and clear of walls while rising
    const padP = PLAYER_RADIUS + 0.5;
    player.x = Math.max(WORLD_BOUNDS.minX + padP, Math.min(WORLD_BOUNDS.maxX - padP, player.x));
    player.z = Math.max(WORLD_BOUNDS.minZ + padP, Math.min(WORLD_BOUNDS.maxZ - padP, player.z));

    const targetEyeY = player.y + PLAYER_EYE_HEIGHT;
    ragdoll.eyeX = player.x;
    ragdoll.eyeY = ragdoll.startEyeY + (targetEyeY - ragdoll.startEyeY) * ease;
    ragdoll.eyeZ = player.z;

    ragdoll.camPitch = ragdoll.startCamPitch + (player.pitch - ragdoll.startCamPitch) * ease;
    ragdoll.camRoll = ragdoll.startCamRoll * (1 - ease);
    ragdoll.camYawOffset = ragdoll.startCamYawOffset * (1 - ease);

    if (u >= 1) {
      ragdoll.phase = 'none';
      ragdoll.timer = 0;
      ragdoll.camRoll = 0;
      ragdoll.camYawOffset = 0;
      ragdoll.camPitch = player.pitch;
      ragdoll.eyeY = targetEyeY;
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.grounded = true;
      stoodUpNow = true;
    }
  }

  return { bounced, bounceIntensity, stoodUpNow };
}
