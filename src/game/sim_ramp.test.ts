import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildPrototypeBaseplate } from './baseplate';
import { stepCarPhysics } from './physics';
import { CarState, InputSnapshot, StaticBox } from './types';

const anyProxy: any = new Proxy(function () {}, { get: () => anyProxy, apply: () => anyProxy });
const cfg = (moveY: number, moveX = 0): InputSnapshot => ({ moveX, moveY, sprint: false, aimHeld: false, jumpJustPressed: false,
  attackHeld: false, attackJustPressed: false, reloadJustPressed: false, interactJustPressed: false, hornHeld: false, handbrakeHeld: false });

function newCar(x: number, z: number, yaw: number, speed: number): CarState {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return { x, y: 0, z, vx: fx * speed, vz: fz * speed, vy: 0, grounded: true, airTime: 0, yaw, speed, driftAngle: 0, drifting: false,
    wasOnRamp: false, lastRampVy: 0, steerAngle: 0, wheelSpin: 0, pitchTilt: 0, rollTilt: 0, airPitch: 0,
    suspensionOffset: 0, braking: false, headlightsOn: true };
}

// Drive straight at a ramp from `dist` meters before its low end; report if it gets over (or gets stuck/sinks).
function runAt(box: StaticBox, boxes: StaticBox[], speed: number) {
  const ax = box.rampAxis!;
  const along = ax === 'z-' ? -1 : ax === 'z+' ? 1 : ax === 'x+' ? 1 : -1;
  const isZ = ax.startsWith('z');
  const lowX = (box.minX + box.maxX) / 2, lowZ = (box.minZ + box.maxZ) / 2;
  // start 14m before the ramp's low end, on its centre line
  const startX = isZ ? lowX : (ax === 'x+' ? box.minX : box.maxX) - along * 0 - (ax === 'x+' ? 14 : -14);
  const startZ = isZ ? (ax === 'z-' ? box.maxZ + 14 : box.minZ - 14) : lowZ;
  // yaw: facing direction of travel. forward = (-sin yaw, -cos yaw)
  const yaw = isZ ? (ax === 'z-' ? 0 : Math.PI) : (ax === 'x+' ? -Math.PI / 2 : Math.PI / 2);
  const c = newCar(startX, startZ, yaw, speed);
  const dt = 0.01;
  let maxY = 0, stuck = 0, last = Math.hypot(c.x - startX, c.z - startZ), minYAfterStart = 0;
  let overTop = false;
  for (let i = 0; i < 1600; i++) {
    stepCarPhysics(c, cfg(1), boxes, dt);
    maxY = Math.max(maxY, c.y);
    if (c.y < -0.1) minYAfterStart = Math.min(minYAfterStart, c.y);
    const cur = Math.hypot(c.x - startX, c.z - startZ);
    if (Math.abs(cur - last) < 0.0005) stuck++; else stuck = 0;
    last = cur;
    // past the far side of the ramp?
    const past = isZ ? (ax === 'z-' ? c.z < box.minZ - 1 : c.z > box.maxZ + 1) : (ax === 'x+' ? c.x > box.maxX + 1 : c.x < box.minX - 1);
    if (past) { overTop = true; break; }
    if (stuck > 150) break;
  }
  return { overTop, stuck: stuck > 150, maxY: +maxY.toFixed(2), minY: +minYAfterStart.toFixed(2), finalY: +c.y.toFixed(2) };
}

test('every stunt ramp: driven straight at, at several speeds, gets over (no stuck / sunk car)', () => {
  const world = buildPrototypeBaseplate(new THREE.Scene(), anyProxy);
  const ramps = world.staticBoxes.filter((b) => b.isRamp);
  assert.ok(ramps.length >= 5);
  for (const r of ramps) {
    for (const sp of [6, 12, 18, 24]) {
      const res = runAt(r, world.staticBoxes, sp);
      assert.ok(res.overTop && !res.stuck && res.minY > -0.05, `${r.id} at ${sp} m/s -> ${JSON.stringify(res)}`);
    }
  }
});
