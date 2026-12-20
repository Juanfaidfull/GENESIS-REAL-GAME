import test from 'node:test';
import assert from 'node:assert/strict';
import { stepCarPhysics } from './physics';
import { computePoliceInput, createPoliceBrain, createPoliceCarState } from './police';
import { CarState, InputSnapshot, StaticBox } from './types';

const idle: InputSnapshot = {
  moveX: 0, moveY: 0, sprint: false, aimHeld: false, jumpJustPressed: false, attackHeld: false,
  attackJustPressed: false, reloadJustPressed: false, interactJustPressed: false, hornHeld: false, handbrakeHeld: false,
};

// Simulates a chase: a target moves along a path and the police AI must reach it.
function runChase(boxes: StaticBox[], start: { x: number; z: number; yaw: number }, targetPath: (t: number) => { x: number; z: number; vx: number; vz: number }, seconds: number) {
  const car: CarState = createPoliceCarState(start.x, start.z, start.yaw);
  const brain = createPoliceBrain();
  const dt = 0.02;
  let minDist = Infinity;
  let teleports = 0;
  let caughtAt = -1;
  for (let i = 0; i < seconds / dt; i++) {
    const t = i * dt;
    const tgt = targetPath(t);
    const input = computePoliceInput(car, brain, { ...tgt, inCar: false }, boxes, dt);
    stepCarPhysics(car, input, boxes, dt);
    if (brain.teleportRequest) {
      teleports++;
      brain.teleportRequest = false;
    }
    const d = Math.hypot(tgt.x - car.x, tgt.z - car.z);
    minDist = Math.min(minDist, d);
    if (d < 6 && caughtAt < 0) caughtAt = t;
    if (caughtAt >= 0 && t > caughtAt + 3) break;
  }
  return { minDist, teleports, caughtAt };
}

test('police reaches a stationary player on an open road', () => {
  const r = runChase([], { x: 0, z: 60, yaw: 0 }, () => ({ x: 0, z: 0, vx: 0, vz: 0 }), 25);
  assert.ok(r.caughtAt >= 0, `should catch the player, min dist ${r.minDist.toFixed(2)}`);
  assert.equal(r.teleports, 0);
});

test('police drives around a wall instead of getting stuck', () => {
  const wall: StaticBox = { id: 'wall', minX: -8, maxX: 8, minY: 0, maxY: 2.5, minZ: 20, maxZ: 22, climbable: false };
  const r = runChase([wall], { x: 0, z: 40, yaw: 0 }, () => ({ x: 0, z: 0, vx: 0, vz: 0 }), 40);
  assert.ok(r.caughtAt >= 0, `should get around the wall, min dist ${r.minDist.toFixed(2)}`);
  assert.equal(r.teleports, 0, 'should not need a teleport to get around a simple wall');
});

test('police keeps up with a moving target', () => {
  // Target drives a big loop at ~18 m/s
  const r = runChase([], { x: 0, z: 70, yaw: 0 }, (t) => {
    const R = 60, w = 0.3;
    return { x: Math.cos(t * w) * R, z: Math.sin(t * w) * R, vx: -Math.sin(t * w) * R * w, vz: Math.cos(t * w) * R * w };
  }, 60);
  assert.ok(r.minDist < 12, `should stay close to a moving target, min dist ${r.minDist.toFixed(2)}`);
});

test('police handles a ramp in the chase line', () => {
  const ramp: StaticBox = { id: 'ramp', minX: -3, maxX: 3, minY: 0, maxY: 1.2, minZ: -2, maxZ: 2, climbable: false, isRamp: true, rampAxis: 'z-', rampLowY: 0, rampHighY: 1.2 };
  const r = runChase([ramp], { x: 0, z: 25, yaw: 0 }, () => ({ x: 0, z: -15, vx: 0, vz: 0 }), 30);
  assert.ok(r.caughtAt >= 0, `should drive over the ramp, min dist ${r.minDist.toFixed(2)}`);
});

import { resolveCarPair } from './physics';

test('police rams a stopped player car and shoves it (no pass-through)', () => {
  const boxes: StaticBox[] = [];
  const playerCar = createPoliceCarState(0, 0, 0); // stopped, facing -Z
  const police = createPoliceCarState(0, 45, 0);
  const brain = createPoliceBrain();
  const dt = 0.02;
  let touched = false;
  for (let i = 0; i < 6 / dt; i++) {
    const input = computePoliceInput(police, brain, { x: playerCar.x, z: playerCar.z, vx: 0, vz: 0, inCar: true }, boxes, dt);
    stepCarPhysics(police, input, boxes, dt);
    const pair = resolveCarPair(playerCar, police, 1, 1.6);
    if (pair.collided && pair.contact) touched = true;
    stepCarPhysics(playerCar, idle, boxes, dt);
    // Oriented boxes: front-to-back contact means centres are ~4.4 m apart along the car axis
    if (touched) assert.ok(Math.abs(police.z - playerCar.z) > 3.9 || Math.abs(police.x - playerCar.x) > 1.9, 'cars must not overlap');
  }
  assert.ok(touched, 'police should reach and touch the player car');
  assert.ok(playerCar.z < -0.5, `the player car should be shoved away from the police (z=${playerCar.z.toFixed(2)})`);
});

test('police holds back around 26 m/s instead of tailgating a faster car', () => {
  // Player drives a straight road at full speed; police starts 40 m behind
  const boxes: StaticBox[] = [];
  const player = createPoliceCarState(0, 50, 0);
  const fast: InputSnapshot = { ...idle, moveY: 1 };
  const police = createPoliceCarState(0, 90, 0);
  const brain = createPoliceBrain();
  const dt = 0.02;
  let gapSum = 0, n = 0;
  for (let i = 0; i < 6 / dt; i++) {
    stepCarPhysics(player, fast, boxes, dt);
    const input = computePoliceInput(police, brain, { x: player.x, z: player.z, vx: player.vx, vz: player.vz, inCar: true }, boxes, dt);
    stepCarPhysics(police, input, boxes, dt);
    if (i > 200) { gapSum += Math.hypot(police.x - player.x, police.z - player.z); n++; }
  }
  const avgGap = gapSum / n;
  assert.ok(avgGap > 15, `police should not sit on the bumper, avg gap ${avgGap.toFixed(1)} m`);
});

test('police cruiser charges through an on-foot player at ramming speed to trigger ragdoll', () => {
  const boxes: StaticBox[] = [];
  const police = createPoliceCarState(0, 46, 0);
  const brain = createPoliceBrain();
  const dt = 0.02;
  let hitSpeed = 0;
  for (let i = 0; i < 8 / dt; i++) {
    const input = computePoliceInput(police, brain, { x: 0, z: 0, vx: 0, vz: 0, inCar: false }, boxes, dt);
    stepCarPhysics(police, input, boxes, dt);
    const d = Math.hypot(police.x, police.z);
    if (d < 2.2) {
      hitSpeed = Math.abs(police.speed);
      break;
    }
  }
  assert.ok(hitSpeed > 8, `police must close to bumper contact (<2.2m) at ramming speed, got ${hitSpeed.toFixed(2)} m/s`);
});
