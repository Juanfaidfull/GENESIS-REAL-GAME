import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildPS2Car, applyDents, applyTireState } from './models';
import { createCarDamage, registerImpact, flatCount } from './damage';
import { resolveCarPair, stepCarPhysics, stepPlayerPhysics, CAR_HALF_L } from './physics';
import { createPoliceCarState } from './police';
import { CarState, InputSnapshot, PlayerState } from './types';

const idle: InputSnapshot = { moveX: 0, moveY: 0, sprint: false, aimHeld: false, jumpJustPressed: false, attackHeld: false,
  attackJustPressed: false, reloadJustPressed: false, interactJustPressed: false, hornHeld: false, handbrakeHeld: false };

function player(x: number, z: number): PlayerState {
  return { x, y: 0, z, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, grounded: true, coyoteTimer: 0, jumpBuffer: 0, stamina: 100,
    isClimbing: false, climbTimer: 0, climbDuration: 1, climbStartX: 0, climbStartY: 0, climbStartZ: 0, climbEndX: 0,
    climbEndY: 0, climbEndZ: 0, walkDistance: 0, inCar: false };
}

test('on foot you cannot walk through a parked car (front and side)', () => {
  const car = createPoliceCarState(0, 0, 0); // facing -Z
  // Walk straight into the front of the car for 2 seconds
  const p = player(0, -8);
  for (let i = 0; i < 100; i++) {
    p.vz = 6;
    stepPlayerPhysics(p, { ...idle, moveY: 1 }, [], 0.02, [], [car]);
  }
  assert.ok(p.z < -CAR_HALF_L, `should stop at the front bumper, z=${p.z.toFixed(2)}`);

  // Walk into the side of the car
  const q = player(-6, 0);
  for (let i = 0; i < 100; i++) {
    q.vx = 6;
    stepPlayerPhysics(q, idle, [], 0.02, [], [car]);
  }
  assert.ok(q.x < -1.0, `should stop at the side, x=${q.x.toFixed(2)}`);
});

test('car boxes: side by side is fine, overlapping side-by-side collides', () => {
  const a = createPoliceCarState(0, 0, 0);
  const far = createPoliceCarState(2.1, 0, 0);
  const near = createPoliceCarState(1.9, 0, 0);
  assert.equal(resolveCarPair({ ...a }, { ...far }).collided, false);
  assert.equal(resolveCarPair({ ...a }, { ...near }).collided, true);
});

test('heavier car shoves the lighter one more (police vs player car)', () => {
  const playerCar = createPoliceCarState(0, 0, 0);
  const police = createPoliceCarState(0, 3.5, 0);
  police.vz = -10; // police drives into the player's car from behind-ish
  const res = resolveCarPair(playerCar, police, 1, 1.6);
  assert.ok(res.collided && res.contact);
  assert.ok(Math.abs(playerCar.vz) > Math.abs(police.vz) * 0.7 || playerCar.vz < -3, 'player car must take the bigger push');
});

test('registering hits: small bumps do nothing, real hits dent and cost hidden health', () => {
  const car = createPoliceCarState(0, 0, 0);
  const d = createCarDamage();
  assert.equal(registerImpact(d, car, 0, 0.5, 1, 0, 1, 1.5), 0, 'tiny touch is free');
  assert.equal(d.dents.length, 0);
  const loss = registerImpact(d, car, 0, 0.5, 1, 0, 1, 12);
  assert.ok(loss > 5, 'a real hit costs health');
  assert.equal(d.dents.length, 1);
  // A scrape right after the first hit is ignored (cooldown)
  assert.equal(registerImpact(d, car, 0, 0.5, 1, 0, 1, 8), 0);
});

test('enough hits wreck the car (hidden limit), but it takes several', () => {
  const car = createPoliceCarState(0, 0, 0);
  const d = createCarDamage();
  let hits = 0;
  while (!d.destroyed && d.health > 0 && hits < 50) {
    d.cooldown = 0;
    registerImpact(d, car, 0, 0.5, 1, 0, 1, 14);
    hits++;
  }
  assert.ok(d.health <= 0, 'repeated hard hits must wreck it');
  assert.ok(hits >= 4 && hits <= 10, `should take several hits, took ${hits}`);
});

test('dents push the body panels in, and a clean car looks untouched', () => {
  const tex = new Proxy({}, { get: () => undefined }) as unknown as THREE.CanvasTexture;
  const model = buildPS2Car(tex);
  const body = model.deform[0];
  const pos = body.mesh.geometry.attributes.position as THREE.BufferAttribute;
  const before = Float32Array.from(pos.array as Float32Array);
  applyDents(model, []);
  const maxDiff = Math.max(...Array.from(pos.array as Float32Array).map((v, i) => Math.abs(v - before[i])));
  assert.ok(maxDiff < 1e-6, 'no dents = unchanged');

  // A hit on the right side, pushing inward (-x)
  const dent = { x: 1.0, y: 0.6, z: 0, nx: 1, nz: 0, depth: 0.12, radius: 0.85 };
  applyDents(model, [dent]);
  let moved = 0;
  for (let i = 0; i < before.length; i += 3) {
    moved = Math.max(moved, Math.abs((pos.array as Float32Array)[i] - before[i]));
  }
  assert.ok(moved > 0.05 && moved <= 0.3 + 1e-6, `panel should cave in a visible but capped amount, moved ${moved.toFixed(3)}`);
});

test('a popped tire makes the car much slower (top speed)', () => {
  const run = (flat: number) => {
    const c: CarState = { ...createPoliceCarState(0, 0, 0), flatTires: flat };
    // 4 s: long enough to reach top speed, short enough to stay clear of the map edge
    for (let i = 0; i < 400; i++) stepCarPhysics(c, { ...idle, moveY: 1 }, [], 0.01);
    return Math.abs(c.speed);
  };
  const ok = run(0);
  const popped = run(2);
  assert.ok(popped < ok * 0.8, `popped ${popped.toFixed(1)} should be well below ${ok.toFixed(1)}`);
  assert.equal(flatCount(createCarDamage()), 0);
});

test('flat tire visuals squash that wheel only', () => {
  const tex = new Proxy({}, { get: () => undefined }) as unknown as THREE.CanvasTexture;
  const model = buildPS2Car(tex);
  applyTireState(model, [false, true, false, false]);
  assert.ok(model.wheelSpinMeshes[1].scale.y < 0.8);
  assert.equal(model.wheelSpinMeshes[0].scale.y, 1);
});

import {
  stepPlayerPhysics as stepPlayer2,
  triggerTireBlowout,
  initiateCarBurnMotion,
  isPlayerAtDriverDoor,
  stepDebrisPhysics,
  getDebrisEffectiveHalfH,
  DebrisPieceState,
  stepShellCasingPhysics,
  ShellCasingState,
  SHELL_CASING_LIFETIME,
} from './physics';
import { carDamageFactor } from './damage';
import { isFirearmWeapon, WEAPON_ORDER, FIREARM_IDS } from './types';

test('sprint is unlimited: holding it for 10 s keeps you at sprint speed', () => {
  const p = player(0, 0);
  const sprintIn: InputSnapshot = { ...idle, moveY: 1, sprint: true };
  let slowFrames = 0;
  for (let i = 0; i < 10 / 0.02; i++) {
    stepPlayer2(p, sprintIn, [], 0.02, [], []);
    if (i > 100 && Math.hypot(p.vx, p.vz) < 8.5) slowFrames++; // sprint ~9.2 m/s
  }
  assert.equal(slowFrames, 0, 'should stay at sprint speed the whole time');
});

test('popping a tire at speed causes blowout drift/skid without stopping the car', () => {
  const c: CarState = { ...createPoliceCarState(0, 0, 0), speed: 18, vx: 0, vz: -18 };
  c.flatMask = [true, false, false, false];
  c.flatTires = 1;
  triggerTireBlowout(c, 0);
  assert.ok((c.tireBlowoutTimer ?? 0) > 0.4, 'should trigger blowout timer');
  stepCarPhysics(c, { ...idle, moveY: 1 }, [], 0.02);
  assert.ok(Math.abs(c.speed) > 12, `car must keep rolling during blowout, speed=${c.speed.toFixed(2)}`);
  assert.ok(Math.abs(c.yaw) > 0.05, 'blowout must pull/yaw the car sideways');
});

test('heavily damaged car has significantly lower top speed', () => {
  const healthy: CarState = { ...createPoliceCarState(0, 0, 0), damageFactor: 0 };
  const wrecked: CarState = { ...createPoliceCarState(0, 0, 0), damageFactor: 0.92 };
  for (let i = 0; i < 300; i++) {
    stepCarPhysics(healthy, { ...idle, moveY: 1 }, [], 0.02);
    stepCarPhysics(wrecked, { ...idle, moveY: 1 }, [], 0.02);
  }
  assert.ok(wrecked.speed < healthy.speed * 0.68, `wrecked=${wrecked.speed.toFixed(1)} vs healthy=${healthy.speed.toFixed(1)}`);

  const d = createCarDamage();
  d.health = 20;
  assert.ok(carDamageFactor(d) > 0.85);
});

test('burning car keeps moving, skids and overturns at speed without braking dead', () => {
  const c: CarState = { ...createPoliceCarState(0, 0, 0), speed: 19, vx: 0, vz: -19 };
  initiateCarBurnMotion(c, 0.8);
  assert.equal(c.burnActive, true);
  assert.ok(Math.abs(c.burnRollTarget ?? 0) > 1.5, 'fast burning car should roll onto side or roof');

  const startZ = c.z;
  for (let i = 0; i < 100; i++) {
    stepCarPhysics(c, idle, [], 0.02);
  }
  const movedDist = Math.hypot(c.x, c.z - startZ);
  assert.ok(movedDist > 8, `burning moving car must keep sliding forward, moved ${movedDist.toFixed(2)}m`);
  assert.ok(Math.abs(c.rollTilt) > 0.8, `burning fast car should noticeably tilt/overturn, roll=${c.rollTilt.toFixed(2)}`);
});

test('5 firearms support aiming while fists, bat, and crowbar disable aiming', () => {
  assert.equal(FIREARM_IDS.length, 5);
  assert.equal(WEAPON_ORDER.length, 8);
  assert.equal(isFirearmWeapon('fists'), false);
  assert.equal(isFirearmWeapon('bat'), false);
  assert.equal(isFirearmWeapon('crowbar'), false);
  for (const gun of FIREARM_IDS) {
    assert.equal(isFirearmWeapon(gun), true);
  }
});

test('car entry is restricted strictly to the driver-side (left) cabin door', () => {
  const car = { x: 10, y: 0, z: 20, yaw: 0 }; // facing -Z, driver door on -X side around (8.6, 20)
  assert.equal(isPlayerAtDriverDoor({ x: 8.6, y: 0, z: 19.8 }, car), true, 'driver door must allow boarding');
  assert.equal(isPlayerAtDriverDoor({ x: 11.4, y: 0, z: 19.8 }, car), false, 'passenger side must reject');
  assert.equal(isPlayerAtDriverDoor({ x: 10.0, y: 0, z: 17.6 }, car), false, 'front bumper must reject');
  assert.equal(isPlayerAtDriverDoor({ x: 10.0, y: 0, z: 22.5 }, car), false, 'rear trunk must reject');
  assert.equal(isPlayerAtDriverDoor({ x: 8.6, y: 3.0, z: 19.8 }, car), false, 'wrong height must reject');

  // Rotated 90 deg left (+PI/2): car faces -X, driver left door is at +Z side
  const rotCar = { x: 0, y: 0, z: 0, yaw: Math.PI / 2 };
  assert.equal(isPlayerAtDriverDoor({ x: 0.2, y: 0, z: 1.5 }, rotCar), true, 'rotated car driver door');
  assert.equal(isPlayerAtDriverDoor({ x: 0.2, y: 0, z: -1.5 }, rotCar), false, 'rotated car passenger door');
});

test('detached car wheels and body debris fall, collide with walls, and rest flush on ground', () => {
  const wheel: DebrisPieceState = {
    x: 0, y: 1.2, z: 0, vx: 6, vy: 4, vz: 0, rx: 0, ry: 0, rz: 0.1,
    sx: 6, sy: 1, sz: 2, halfW: 0.14, halfH: 0.14, halfD: 0.35, radius: 0.35,
    isWheel: true, bounciness: 0.45, life: 6,
  };
  const chunk: DebrisPieceState = {
    x: 0, y: 1.4, z: 1, vx: -4, vy: 5, vz: 0, rx: 0.4, ry: 0, rz: 0.5,
    sx: 4, sy: 3, sz: 5, halfW: 0.45, halfH: 0.14, halfD: 0.55, radius: 0.5,
    isWheel: false, bounciness: 0.28, life: 6,
  };
  const wall = { id: 'w', minX: 2.0, maxX: 3.0, minY: 0, maxY: 4, minZ: -5, maxZ: 5, climbable: false };

  for (let i = 0; i < 200; i++) {
    stepDebrisPhysics([wheel, chunk], [wall], 0.02);
  }
  assert.ok(wheel.x < wall.minX, `wheel should bounce off wall, x=${wheel.x.toFixed(2)}`);
  assert.ok(Math.abs(wheel.y - getDebrisEffectiveHalfH(wheel)) < 0.03, `wheel must rest on floor without floating, y=${wheel.y.toFixed(3)}`);
  assert.ok(Math.abs(chunk.y - getDebrisEffectiveHalfH(chunk)) < 0.03, `chunk must rest flush on floor, y=${chunk.y.toFixed(3)}`);
  assert.ok(Math.abs(Math.abs(wheel.rz) - Math.PI / 2) < 0.25, 'wheel should tip onto its flat side when settled');
});

test('ejected shell casings fall to ground and disappear after 2 seconds', () => {
  assert.equal(SHELL_CASING_LIFETIME, 2.0);
  const casing: ShellCasingState = {
    active: true, x: 0, y: 1.4, z: 0, vx: 2.5, vy: 1.5, vz: 0.2,
    rx: 0, ry: 0, rz: 0.3, sx: 15, sy: 8, sz: 10, life: SHELL_CASING_LIFETIME, isShotgunHull: false,
  };
  for (let i = 0; i < 60; i++) {
    stepShellCasingPhysics([casing], 0.02); // 1.2s elapsed
  }
  assert.equal(casing.active, true, 'casing must still exist before 2.0s');
  assert.ok(casing.y >= 0.01 && casing.y < 0.25, `casing should fall to the floor, y=${casing.y.toFixed(3)}`);

  for (let i = 0; i < 50; i++) {
    stepShellCasingPhysics([casing], 0.02); // +1.0s = 2.2s total
  }
  assert.equal(casing.active, false, 'casing must disappear after 2 seconds');
});

test('high-speed tire blowout flips/rolls the car without stopping it', () => {
  const c: CarState = { ...createPoliceCarState(0, 0, 0), speed: 17, vx: 0, vz: -17 };
  c.flatMask = [true, false, false, false];
  c.flatTires = 1;
  triggerTireBlowout(c, 0);
  assert.ok(Math.abs(c.burnRollTarget ?? 0) > 1.4, 'fast blowout should initiate rollover target');

  const startZ = c.z;
  for (let i = 0; i < 80; i++) {
    stepCarPhysics(c, idle, [], 0.02);
  }
  const dist = Math.hypot(c.x, c.z - startZ);
  assert.ok(dist > 8, `car must keep rolling/sliding after blowout, moved ${dist.toFixed(2)}m`);
  assert.ok(Math.abs(c.rollTilt) > 0.9, `car must roll noticeably during high-speed blowout, roll=${c.rollTilt.toFixed(2)}`);
});

test('flying car engine debris triggers secondary blast on hard bounce and knocks props', () => {
  const engineBlock: DebrisPieceState = {
    x: 0, y: 2.6, z: 0, vx: 7.5, vy: 2.0, vz: 0,
    rx: 0.2, ry: 0, rz: 0.3, sx: 4, sy: 2, sz: 3,
    halfW: 0.34, halfH: 0.24, halfD: 0.36, radius: 0.36,
    isWheel: false, bounciness: 0.42, life: 8,
    smoking: true, secondaryBlast: true,
  };
  const crate = {
    id: 'test-crate', kind: 'crate' as const,
    x: 3.0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    rx: 0, ry: 0, rz: 0, avx: 0, avy: 0, avz: 0,
    halfW: 0.5, halfH: 0.5, halfD: 0.5, mass: 2.0,
    hp: 60, maxHp: 60, exploded: false, respawnTimer: 0, hitFlash: 0,
    spawnX: 3.0, spawnY: 0, spawnZ: 0,
  };

  let blasts = 0;
  for (let i = 0; i < 90; i++) {
    const events = stepDebrisPhysics([engineBlock], [], 0.02, [crate]);
    blasts += events.length;
  }
  assert.equal(blasts, 1, 'secondaryBlast debris should fire once on hard impact');
  assert.ok(Math.hypot(crate.vx, crate.vz) > 1.0, 'flying car debris must knock nearby dynamic props');
});

import { splitRearAxleGeometry } from './assets';

test('police sedan rear axle split preserves multi-material wheel groups for both RL and RR', () => {
  const geo = new THREE.BufferGeometry();
  // 2 triangles on left (-X) with mat 0 & mat 1, 2 triangles on right (+X) with mat 0 & mat 1
  const positions = new Float32Array([
    // Group 0 (tire black): vert 0..5 -> 1 left tri, 1 right tri
    -0.75, 0.2, 1.1,  -0.70, 0.5, 1.1,  -0.65, 0.2, 1.2,
     0.65, 0.2, 1.1,   0.70, 0.5, 1.1,   0.75, 0.2, 1.2,
    // Group 1 (rim grey): vert 6..11 -> 1 left tri, 1 right tri
    -0.72, 0.3, 1.1,  -0.68, 0.4, 1.1,  -0.66, 0.3, 1.2,
     0.66, 0.3, 1.1,   0.68, 0.4, 1.1,   0.72, 0.3, 1.2,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.addGroup(0, 6, 0);
  geo.addGroup(6, 6, 1);

  const [leftGeo, rightGeo] = splitRearAxleGeometry(geo);
  assert.equal(leftGeo.attributes.position.count, 6);
  assert.equal(rightGeo.attributes.position.count, 6);
  assert.equal(leftGeo.groups.length, 2, 'left rear wheel must preserve both material groups');
  assert.equal(rightGeo.groups.length, 2, 'right rear wheel must preserve both material groups');
  assert.deepEqual(leftGeo.groups, [
    { start: 0, count: 3, materialIndex: 0 },
    { start: 3, count: 3, materialIndex: 1 },
  ]);
  assert.deepEqual(rightGeo.groups, [
    { start: 0, count: 3, materialIndex: 0 },
    { start: 3, count: 3, materialIndex: 1 },
  ]);
});

