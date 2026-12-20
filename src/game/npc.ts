import { StaticBox } from './types';
import { getSurfaceHeightOnBox, WORLD_BOUNDS } from './physics';

export type NpcVariant = 'casual_crimson' | 'tactical_navy' | 'civilian_olive' | 'runner_charcoal';

export interface NpcHitResult {
  hit: boolean;
  zone: 'head' | 'torso' | 'arm' | 'leg' | 'none';
  damage: number;
  fatal: boolean;
  hitX: number;
  hitY: number;
  hitZ: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface NpcState {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  variant: NpcVariant;
  health: number;
  maxHealth: number;
  isDead: boolean;
  ragdollPhase: 'none' | 'tumbling' | 'settled';
  ragdollTimer: number;
  despawnTimer: number;
  bodyPitch: number;
  bodyRoll: number;
  bodyYaw: number;
  angPitch: number;
  angRoll: number;
  angYaw: number;
  walkCycle: number;
  patrolTimer: number;
  patrolTargetX: number;
  patrolTargetZ: number;
}

export const NPC_HEIGHT = 1.78;
export const NPC_RADIUS = 0.38;

export function createNpcState(id: string, x: number, z: number, variant: NpcVariant = 'casual_crimson'): NpcState {
  return {
    id,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.random() * Math.PI * 2,
    pitch: 0,
    variant,
    health: 100,
    maxHealth: 100,
    isDead: false,
    ragdollPhase: 'none',
    ragdollTimer: 0,
    despawnTimer: 10.0,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyYaw: 0,
    angPitch: 0,
    angRoll: 0,
    angYaw: 0,
    walkCycle: Math.random() * 6.28,
    patrolTimer: 0,
    patrolTargetX: x + (Math.random() - 0.5) * 18,
    patrolTargetZ: z + (Math.random() - 0.5) * 18,
  };
}

export function raycastNpc(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  npc: NpcState,
  maxDist: number
): NpcHitResult {
  if (npc.isDead) {
    return { hit: false, zone: 'none', damage: 0, fatal: false, hitX: 0, hitY: 0, hitZ: 0, nx: 0, ny: 1, nz: 0 };
  }

  const dxNpc = npc.x - ox;
  const dzNpc = npc.z - oz;
  const distHoriz = Math.hypot(dxNpc, dzNpc);
  if (distHoriz > maxDist + 1.0) {
    return { hit: false, zone: 'none', damage: 0, fatal: false, hitX: 0, hitY: 0, hitZ: 0, nx: 0, ny: 1, nz: 0 };
  }

  const cX = npc.x;
  const cZ = npc.z;
  const bX = ox - cX;
  const bZ = oz - cZ;
  const a = dx * dx + dz * dz;
  const b = 2 * (bX * dx + bZ * dz);
  const c = bX * bX + bZ * bZ - NPC_RADIUS * NPC_RADIUS;
  const discriminant = b * b - 4 * a * c;

  if (discriminant < 0 && distHoriz > NPC_RADIUS + 0.3) {
    return { hit: false, zone: 'none', damage: 0, fatal: false, hitX: 0, hitY: 0, hitZ: 0, nx: 0, ny: 1, nz: 0 };
  }

  const t = Math.max(0.1, -b / (2 * Math.max(1e-6, a)));
  if (t > maxDist) {
    return { hit: false, zone: 'none', damage: 0, fatal: false, hitX: 0, hitY: 0, hitZ: 0, nx: 0, ny: 1, nz: 0 };
  }

  const hitX = ox + dx * t;
  const hitY = oy + dy * t;
  const hitZ = oz + dz * t;
  const localY = hitY - npc.y;

  let zone: 'head' | 'torso' | 'arm' | 'leg' = 'torso';
  let damage = 35;
  let fatal = false;

  if (localY >= 1.42 && localY <= 1.82) {
    zone = 'head';
    damage = 250;
    fatal = true;
  } else if (localY >= 0.75 && localY < 1.42) {
    zone = 'torso';
    damage = 45;
  } else if (localY >= 0.35 && localY < 0.75) {
    zone = 'arm';
    damage = 25;
  } else {
    zone = 'leg';
    damage = 30;
  }

  const hLen = Math.hypot(hitX - npc.x, hitZ - npc.z) || 1;
  const nx = (hitX - npc.x) / hLen;
  const nz = (hitZ - npc.z) / hLen;

  return {
    hit: true,
    zone,
    damage,
    fatal: fatal || npc.health - damage <= 0,
    hitX,
    hitY,
    hitZ,
    nx,
    ny: 0.2,
    nz,
  };
}

export function applyNpcHit(
  npc: NpcState,
  hit: NpcHitResult,
  bulletVx: number,
  bulletVz: number
): void {
  if (npc.isDead) return;

  npc.health = Math.max(0, npc.health - hit.damage);
  if (npc.health <= 0 || hit.fatal || hit.zone === 'head') {
    npc.isDead = true;
    npc.ragdollPhase = 'tumbling';
    npc.ragdollTimer = 0;
    npc.despawnTimer = 10.0;

    const dirSign = bulletVx * Math.cos(npc.yaw) - bulletVz * Math.sin(npc.yaw) >= 0 ? 1 : -1;
    npc.vx = bulletVx * 0.45 + hit.nx * 2.8;
    npc.vy = 4.5;
    npc.vz = bulletVz * 0.45 + hit.nz * 2.8;
    npc.angPitch = hit.zone === 'head' ? -8.5 : -5.2;
    npc.angRoll = dirSign * 6.0;
    npc.angYaw = dirSign * 3.2;
  }
}

export function stepNpcPhysics(
  npc: NpcState,
  boxes: StaticBox[],
  dt: number
): void {
  const gravity = 22.0;

  if (npc.isDead) {
    npc.despawnTimer -= dt;
    if (npc.ragdollPhase === 'tumbling') {
      npc.ragdollTimer += dt;
      npc.vy -= gravity * dt;
      npc.x += npc.vx * dt;
      npc.y += npc.vy * dt;
      npc.z += npc.vz * dt;

      npc.bodyPitch += npc.angPitch * dt;
      npc.bodyRoll += npc.angRoll * dt;
      npc.bodyYaw += npc.angYaw * dt;

      npc.bodyPitch = Math.max(-1.55, Math.min(1.55, npc.bodyPitch));
      npc.bodyRoll = Math.max(-1.55, Math.min(1.55, npc.bodyRoll));

      let floorY = 0;
      for (const box of boxes) {
        const inXZ =
          npc.x >= box.minX - 0.4 &&
          npc.x <= box.maxX + 0.4 &&
          npc.z >= box.minZ - 0.4 &&
          npc.z <= box.maxZ + 0.4;
        if (!inXZ) continue;
        const top = box.isRamp ? getSurfaceHeightOnBox(box, npc.x, npc.z) : box.maxY;
        if (npc.y >= top - 0.5 && top > floorY) {
          floorY = top;
        }
      }

      if (npc.y <= floorY) {
        npc.y = floorY;
        if (npc.vy < -1.5) {
          npc.vy = -npc.vy * 0.28;
          npc.vx *= 0.5;
          npc.vz *= 0.5;
          npc.angPitch *= 0.5;
          npc.angRoll *= 0.5;
        } else {
          npc.vy = 0;
          npc.vx *= Math.exp(-6 * dt);
          npc.vz *= Math.exp(-6 * dt);
          if (npc.ragdollTimer > 0.6) {
            npc.ragdollPhase = 'settled';
          }
        }
      }

      npc.x = Math.max(WORLD_BOUNDS.minX + 1, Math.min(WORLD_BOUNDS.maxX - 1, npc.x));
      npc.z = Math.max(WORLD_BOUNDS.minZ + 1, Math.min(WORLD_BOUNDS.maxZ - 1, npc.z));
    }
    return;
  }

  // Alive NPC patrol & wander AI (Walking FORWARD toward target)
  npc.patrolTimer -= dt;
  if (npc.patrolTimer <= 0 || Math.hypot(npc.patrolTargetX - npc.x, npc.patrolTargetZ - npc.z) < 2.0) {
    npc.patrolTimer = 6 + Math.random() * 6;
    npc.patrolTargetX = WORLD_BOUNDS.minX + 15 + Math.random() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 30);
    npc.patrolTargetZ = WORLD_BOUNDS.minZ + 15 + Math.random() * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ - 30);
  }

  const dx = npc.patrolTargetX - npc.x;
  const dz = npc.patrolTargetZ - npc.z;
  const targetYaw = Math.atan2(dx, dz); // Forward facing toward target
  let yawErr = targetYaw - npc.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;
  npc.yaw += Math.sign(yawErr) * Math.min(Math.abs(yawErr), 2.2 * dt);

  const speed = 2.2;
  npc.walkCycle += speed * dt * 4.2;
  const fwdX = Math.sin(npc.yaw);
  const fwdZ = Math.cos(npc.yaw);
  npc.x += fwdX * speed * dt;
  npc.z += fwdZ * speed * dt;

  let floorY = 0;
  for (const box of boxes) {
    const inXZ =
      npc.x >= box.minX - 0.4 &&
      npc.x <= box.maxX + 0.4 &&
      npc.z >= box.minZ - 0.4 &&
      npc.z <= box.maxZ + 0.4;
    if (!inXZ) continue;
    const top = box.isRamp ? getSurfaceHeightOnBox(box, npc.x, npc.z) : box.maxY;
    if (top >= floorY) floorY = top;
  }
  npc.y = floorY;

  npc.x = Math.max(WORLD_BOUNDS.minX + 2, Math.min(WORLD_BOUNDS.maxX - 2, npc.x));
  npc.z = Math.max(WORLD_BOUNDS.minZ + 2, Math.min(WORLD_BOUNDS.maxZ - 2, npc.z));
}
