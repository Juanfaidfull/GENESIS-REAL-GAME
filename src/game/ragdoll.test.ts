import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_EYE_HEIGHT, stepPlayerPhysics } from './physics';
import {
  computeExplosionPlayerImpulse,
  createPlayerRagdollState,
  RAGDOLL_FALL_THRESHOLD,
  stepPlayerRagdoll,
  triggerPlayerRagdoll,
} from './ragdoll';
import { InputSnapshot, PlayerState, StaticBox } from './types';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    grounded: true,
    coyoteTimer: 0.1,
    jumpBuffer: 0,
    stamina: 100,
    isClimbing: false,
    climbTimer: 0,
    climbDuration: 0.38,
    climbStartX: 0,
    climbStartY: 0,
    climbStartZ: 0,
    climbEndX: 0,
    climbEndY: 0,
    climbEndZ: 0,
    walkDistance: 0,
    inCar: false,
    ...overrides,
  };
}

const IDLE_INPUT: InputSnapshot = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  aimHeld: false,
  jumpJustPressed: false,
  attackHeld: false,
  attackJustPressed: false,
  reloadJustPressed: false,
  interactJustPressed: false,
  hornHeld: false,
  handbrakeHeld: false,
};

test('vehicle knock ragdoll tumbles, bounces off ground, tilts camera, and quickly stands up', () => {
  const player = makePlayer({ x: 2, y: 0, z: 4, yaw: 0.3, pitch: -0.1 });
  const ragdoll = createPlayerRagdollState();
  assert.equal(ragdoll.phase, 'none');

  triggerPlayerRagdoll(ragdoll, player, 'vehicle', 7.5, 5.2, -4.0);
  assert.equal(ragdoll.phase, 'tumbling');
  assert.equal(ragdoll.reason, 'vehicle');

  let sawBounced = false;
  let sawRoll = false;
  let sawGettingUp = false;
  let stoodUpStep = -1;

  // Simulate at 50Hz up to 2.2s
  for (let i = 0; i < 110; i++) {
    const res = stepPlayerRagdoll(ragdoll, player, [], [], 0.02);
    if (res.bounced) sawBounced = true;
    if (Math.abs(ragdoll.camRoll) > 0.12) sawRoll = true;
    if (ragdoll.phase === 'getting_up') sawGettingUp = true;
    assert.ok(ragdoll.y >= 0.25, `ragdoll torso must never sink below floor, got y=${ragdoll.y}`);
    if (res.stoodUpNow) {
      stoodUpStep = i;
      break;
    }
  }

  assert.equal(sawBounced, true, 'vehicle launch ragdoll should bounce upon hitting ground');
  assert.equal(sawRoll, true, 'ragdoll should visibly roll first-person camera on impact');
  assert.equal(sawGettingUp, true, 'ragdoll should transition through getting_up phase');
  assert.ok(stoodUpStep > 10 && stoodUpStep <= 95, `player should stand back up quickly (~1.5s), took ${stoodUpStep * 0.02}s`);
  assert.equal(ragdoll.phase, 'none');
  assert.equal(ragdoll.camRoll, 0);
  assert.equal(ragdoll.camYawOffset, 0);
  assert.ok(Math.abs(ragdoll.eyeY - PLAYER_EYE_HEIGHT) < 1e-4, 'eyeY must restore cleanly to PLAYER_EYE_HEIGHT');
  assert.equal(player.grounded, true);
});

test('high fall produces impactSpeed above RAGDOLL_FALL_THRESHOLD while normal jump stays below it', () => {
  // Normal jump on flat ground should never trigger ragdoll
  const normalPlayer = makePlayer({ x: 0, y: 0, z: 0, grounded: true });
  stepPlayerPhysics(normalPlayer, { ...IDLE_INPUT, jumpJustPressed: true }, [], 0.016);
  let maxJumpImpact = 0;
  for (let i = 0; i < 90; i++) {
    const res = stepPlayerPhysics(normalPlayer, IDLE_INPUT, [], 0.016);
    maxJumpImpact = Math.max(maxJumpImpact, res.impactSpeed);
  }
  assert.ok(
    maxJumpImpact < RAGDOLL_FALL_THRESHOLD,
    `normal jump impact (${maxJumpImpact.toFixed(2)}) must stay below RAGDOLL_FALL_THRESHOLD (${RAGDOLL_FALL_THRESHOLD})`
  );

  // High drop (~4.8m parkour tower) exceeds RAGDOLL_FALL_THRESHOLD on landing
  const highPlayer = makePlayer({ x: -34, y: 4.8, z: 2.8, grounded: false });
  let fallImpact = 0;
  for (let i = 0; i < 120; i++) {
    const res = stepPlayerPhysics(highPlayer, IDLE_INPUT, [], 0.016);
    if (res.landedNow) {
      fallImpact = res.impactSpeed;
      break;
    }
  }
  assert.ok(
    fallImpact >= RAGDOLL_FALL_THRESHOLD,
    `4.8m drop impact (${fallImpact.toFixed(2)}) must exceed RAGDOLL_FALL_THRESHOLD (${RAGDOLL_FALL_THRESHOLD})`
  );
});

test('ragdoll respects static wall boundaries and elevated platforms without clipping', () => {
  const wall: StaticBox = {
    id: 'range-wall',
    minX: 3.0,
    maxX: 4.5,
    minY: 0,
    maxY: 3.0,
    minZ: -5,
    maxZ: 5,
    climbable: false,
  };
  const player = makePlayer({ x: 1.5, y: 0.1, z: 0 });
  const ragdoll = createPlayerRagdollState();
  triggerPlayerRagdoll(ragdoll, player, 'vehicle', 12, 3.0, 0);

  for (let i = 0; i < 90; i++) {
    stepPlayerRagdoll(ragdoll, player, [wall], [], 0.02);
    assert.ok(ragdoll.x < wall.minX + 0.05 || ragdoll.x > wall.maxX - 0.05, `ragdoll must bounce off wall rather than penetrate, x=${ragdoll.x}`);
    if (ragdoll.phase === 'none') break;
  }
});

test('explosion pushes player away at outer range and triggers full first-person ragdoll when close', () => {
  // Outside blast radius: zero impulse
  const far = computeExplosionPlayerImpulse(15, 0, 0, 0, 0, 0, 0);
  assert.equal(far.intensity, 0);
  assert.equal(far.shouldRagdoll, false);

  // Outer shockwave (7.2m away): pushes player outward without full ragdoll
  const mid = computeExplosionPlayerImpulse(7.2, 0, 0, 0, 0, 0, 0);
  assert.ok(mid.intensity > 0.1);
  assert.equal(mid.shouldRagdoll, false);
  assert.ok(mid.pushVx > 2.8, `outer blast should push player +X, got ${mid.pushVx}`);
  assert.ok(mid.pushVy > 0.8);

  // Close blast (3.2m away): activates explosion ragdoll and launches player away + up
  const close = computeExplosionPlayerImpulse(3.2, 0, 0, 0, 0, 0, 0);
  assert.equal(close.shouldRagdoll, true);
  assert.ok(close.pushVx > 7.5 && close.pushVy > 4.5);

  const player = makePlayer({ x: 3.2, y: 0, z: 0, yaw: 0.4 });
  const ragdoll = createPlayerRagdollState();
  triggerPlayerRagdoll(ragdoll, player, 'explosion', close.pushVx, close.pushVy, close.pushVz);
  assert.equal(ragdoll.phase, 'tumbling');
  assert.equal(ragdoll.reason, 'explosion');

  let stoodUp = false;
  for (let i = 0; i < 100; i++) {
    const res = stepPlayerRagdoll(ragdoll, player, [], [], 0.02);
    if (res.stoodUpNow) {
      stoodUp = true;
      break;
    }
  }
  assert.equal(stoodUp, true, 'explosion ragdoll should recover smoothly');
  assert.ok(player.x > 6.5, `explosion should throw player noticeably away, landed x=${player.x.toFixed(2)}`);
});
