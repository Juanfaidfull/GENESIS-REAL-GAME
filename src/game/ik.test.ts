import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { armIK } from './models';

// Forward kinematics the same way the rig applies it: root position + Euler(rx, ry, 0, 'XYZ') on the forearm
function wristOf(side: number, w: { x: number; y: number; z: number }) {
  const ik = armIK(side, w);
  const e = new THREE.Euler(ik.rx, ik.ry, 0, 'XYZ');
  const v = new THREE.Vector3(0, 0, -0.39).applyEuler(e);
  return new THREE.Vector3(ik.px, ik.py, ik.pz).add(v);
}

test('arm IK puts the wrist exactly on the requested point (both hands)', () => {
  const targets = [
    { x: -0.2, y: 0.44, z: -0.54 },
    { x: 0.2, y: 0.44, z: -0.54 },
    { x: -0.2, y: -0.36, z: -0.5 },
    { x: 0.2, y: -1.2, z: -0.6 },
    { x: 0.05, y: 0.1, z: -0.3 },
  ];
  for (const w of targets) {
    for (const side of [-1, 1]) {
      const got = wristOf(side, w);
      assert.ok(Math.abs(got.x - w.x) < 1e-6 && Math.abs(got.y - w.y) < 1e-6 && Math.abs(got.z - w.z) < 1e-6,
        `side ${side} target ${JSON.stringify(w)} got ${got.toArray().map((n) => n.toFixed(3))}`);
    }
  }
});

import { worldToCameraLocal, computeFistsPose, computeFistPunchPoses, lerpArmPose, stepSprintFireBlend } from './models';

test('world -> camera-local matches three.js camera transform (yaw + pitch)', () => {
  const cam = new THREE.Object3D();
  cam.position.set(3.2, 1.6, -7.1);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(-0.35, 1.1, 0);
  cam.updateMatrixWorld(true);
  const w = new THREE.Vector3(2.8, 1.0, -8.0);
  const expected = cam.worldToLocal(w.clone());
  const got = worldToCameraLocal(w.x, w.y, w.z, cam.position.x, cam.position.y, cam.position.z, 1.1, -0.35);
  assert.ok(Math.abs(got.x - expected.x) < 1e-6, `x ${got.x} vs ${expected.x}`);
  assert.ok(Math.abs(got.y - expected.y) < 1e-6, `y ${got.y} vs ${expected.y}`);
  assert.ok(Math.abs(got.z - expected.z) < 1e-6, `z ${got.z} vs ${expected.z}`);
});

test('fists idle pose stays lowered, well separated, and both hands remain visible inside camera frustum', () => {
  const pose = computeFistsPose({
    walkDist: 0,
    speedRatio: 0,
    grounded: true,
    guardBlend: 0,
    fistSpread: 1,
    timeSec: 0,
  });
  assert.ok(pose.left.py < -0.23 && pose.right.py < -0.23, `arms should rest lower than guard, got py=${pose.left.py}`);
  assert.ok(pose.left.px <= -0.3 && pose.right.px >= 0.3, `arms should be separated laterally, got ${pose.left.px} / ${pose.right.px}`);
  assert.ok(pose.left.curl < 0.7 && pose.right.curl < 0.7, 'idle fingers should stay naturally relaxed');

  // Verify wrist stays visible above bottom edge of 72deg FOV frustum (y > -0.25 at z ~ -0.37)
  const wristYLeft = pose.left.py + 0.388 * Math.sin(pose.left.rx);
  const wristYRight = pose.right.py + 0.388 * Math.sin(pose.right.rx);
  assert.ok(wristYLeft > -0.24 && wristYRight > -0.24, `both wrists must remain on-screen, got L=${wristYLeft}, R=${wristYRight}`);
});

test('fists walking produces natural antiphase arm swing while keeping both hands visible', () => {
  const stepA = computeFistsPose({
    walkDist: Math.PI / (2 * 2.1),
    speedRatio: 1,
    grounded: true,
    guardBlend: 0,
    fistSpread: 1,
    timeSec: 1.0,
  });
  // Left swings forward (-Z) while right swings backward (+Z), and pitch rotates in opposite directions
  assert.ok(stepA.left.pz < 0 && stepA.right.pz > 0, `expected antiphase Z swing, got L=${stepA.left.pz}, R=${stepA.right.pz}`);
  assert.ok(stepA.left.rx > stepA.right.rx + 0.18, `expected antiphase pitch swing, got L=${stepA.left.rx}, R=${stepA.right.rx}`);
  const backWristY = stepA.right.py + 0.388 * Math.sin(stepA.right.rx);
  assert.ok(backWristY > -0.25, `back-swinging hand must stay visible, got wristY=${backWristY}`);
});

test('SMG rapid 95ms sprint-fire keeps sprintBlend suppressed without snapping between shots', () => {
  let fireHoldTimer = 0;
  let sprintBlend = 1;

  // Simulate 10 consecutive SMG shots (0.095s cadence, shot anim lasts 0.0874s so last tick has attackProgress=-1)
  for (let i = 0; i < 40; i++) {
    const dt = 0.016;
    const cycle = (i * dt) % 0.095;
    const attackProgress = cycle < 0.0874 ? cycle / 0.0874 : -1;
    const next = stepSprintFireBlend({
      isSprinting: true,
      speedRatio: 1,
      grounded: true,
      attackProgress,
      reloadProgress: -1,
      climbProgress: -1,
      fireHoldTimer,
      sprintBlend,
      dt,
    });
    fireHoldTimer = next.fireHoldTimer;
    sprintBlend = next.sprintBlend;
    assert.ok(fireHoldTimer > 0.2, `fireHoldTimer must bridge SMG inter-shot gap, got ${fireHoldTimer}`);
  }
  assert.ok(sprintBlend < 0.01, `sprintBlend should smoothly settle near 0 during sprint-fire, got ${sprintBlend}`);

  // Once firing stops, sprintBlend smoothly recovers rather than teleporting in 1 frame
  const recover1 = stepSprintFireBlend({
    isSprinting: true,
    speedRatio: 1,
    grounded: true,
    attackProgress: -1,
    reloadProgress: -1,
    climbProgress: -1,
    fireHoldTimer: 0,
    sprintBlend,
    dt: 0.016,
  });
  assert.ok(recover1.sprintBlend > sprintBlend && recover1.sprintBlend < 0.25, 'sprint carry should blend in smoothly');
});

test('lerpArmPose clamps t and interpolates all pose channels smoothly', () => {
  const a = { px: 0, py: -0.4, pz: 0, rx: 0, ry: 0, rz: 0, curl: 0.5, wrx: 0, wry: 0, wrz: 0 };
  const b = { px: 0.2, py: -0.2, pz: -0.1, rx: 0.4, ry: 0.2, rz: -0.2, curl: 1.0, wrx: 0.1, wry: -0.1, wrz: 0.2 };
  const mid = lerpArmPose(a, b, 0.5);
  assert.ok(Math.abs(mid.px - 0.1) < 1e-6);
  assert.ok(Math.abs(mid.py - -0.3) < 1e-6);
  assert.ok(Math.abs(mid.curl - 0.75) < 1e-6);
  assert.deepEqual(lerpArmPose(a, b, 2), b);
  assert.deepEqual(lerpArmPose(a, b, -1), a);
});

test('computeFistPunchPoses drives one fist straight toward center crosshair at impact while opposite arm guards', () => {
  const base = computeFistsPose({
    walkDist: 0,
    speedRatio: 0,
    grounded: true,
    guardBlend: 0,
    fistSpread: 1,
    timeSec: 0,
  });

  const wristFromPose = (p: typeof base.right) => {
    const e = new THREE.Euler(p.rx, p.ry, 0, 'XYZ');
    const v = new THREE.Vector3(0, 0, -0.39).applyEuler(e);
    return new THREE.Vector3(p.px, p.py, p.pz).add(v);
  };

  // Right-hand straight punch peak (attackSide = 1, attackProgress = 0.40)
  const rightPunch = computeFistPunchPoses({
    attackProgress: 0.4,
    attackSide: 1,
    baseLeft: base.left,
    baseRight: base.right,
    fistSpread: 1,
  });
  const wR = wristFromPose(rightPunch.right);
  assert.ok(Math.abs(wR.x) < 0.03, `right punch wrist must aim straight at center X, got ${wR.x.toFixed(3)}`);
  assert.ok(Math.abs(wR.y - 0.024) < 0.02, `right punch wrist must lift to reticle Y, got ${wR.y.toFixed(3)}`);
  assert.ok(wR.z < -0.62, `right punch must extend forward toward center reticle, got z=${wR.z.toFixed(3)}`);
  assert.ok(rightPunch.left.pz > -0.1, 'non-punching left arm must stay retracted in guard');

  // Left-hand straight punch peak (attackSide = 0, attackProgress = 0.40)
  const leftPunch = computeFistPunchPoses({
    attackProgress: 0.4,
    attackSide: 0,
    baseLeft: base.left,
    baseRight: base.right,
    fistSpread: 1,
  });
  const wL = wristFromPose(leftPunch.left);
  assert.ok(Math.abs(wL.x) < 0.03, `left punch wrist must aim straight at center X, got ${wL.x.toFixed(3)}`);
  assert.ok(Math.abs(wL.y - 0.024) < 0.02, `left punch wrist must lift to reticle Y, got ${wL.y.toFixed(3)}`);
  assert.ok(wL.z < -0.62, `left punch must extend forward toward center reticle, got z=${wL.z.toFixed(3)}`);
  assert.ok(leftPunch.right.pz > -0.1, 'non-punching right arm must stay retracted in guard');
});

import { createFirstPersonRig } from './models';

test('switching from any weapon (after sustained idle, sprint, aim, attack, reload) back to fists preserves both hands cleanly', () => {
  const rig = createFirstPersonRig();
  const weapons = ['bat', 'crowbar', 'pistol', 'revolver', 'smg', 'shotgun', 'rifle'] as const;
  const modes = ['idle', 'aim', 'sprint', 'attack', 'reload'] as const;

  for (const w of weapons) {
    for (const mode of modes) {
      rig.setActiveWeapon(w);
      // Run >250 frames to catch cumulative matrix/scale drift
      for (let i = 0; i < 65; i++) {
        rig.updateAnimation({
          weapon: w,
          walkDist: i * 0.14,
          speedRatio: mode === 'sprint' ? 1 : 0.3,
          isSprinting: mode === 'sprint',
          aiming: mode === 'aim',
          grounded: true,
          airVelY: 0,
          attackProgress: mode === 'attack' ? (i % 12) / 12 : -1,
          attackSide: i % 2,
          reloadProgress: mode === 'reload' ? (i % 30) / 30 : -1,
          climbProgress: -1,
          recoilKick: mode === 'attack' ? 0.5 : 0,
          swayX: 0,
          swayY: 0,
          muzzleTimer: 0,
          dt: 0.016,
          cameraAspect: 1.8,
        });
      }

      rig.setActiveWeapon('fists');
      for (let i = 0; i < 60; i++) {
        rig.updateAnimation({
          weapon: 'fists',
          walkDist: 0,
          speedRatio: 0,
          isSprinting: false,
          aiming: false,
          grounded: true,
          airVelY: 0,
          attackProgress: -1,
          attackSide: 0,
          reloadProgress: -1,
          climbProgress: -1,
          recoilKick: 0,
          swayX: 0,
          swayY: 0,
          muzzleTimer: 0,
          dt: 0.016,
          cameraAspect: 1.8,
        });
      }

      assert.equal(rig.leftArm.root.visible, true, `${w}/${mode} -> leftArm must remain visible`);
      assert.equal(rig.rightArm.root.visible, true, `${w}/${mode} -> rightArm must remain visible`);
      const lp = rig.leftArm.root.position;
      const rp = rig.rightArm.root.position;
      assert.ok(
        lp.toArray().every(Number.isFinite) && rp.toArray().every(Number.isFinite),
        `${w}/${mode} -> arm positions must remain finite`
      );
      assert.ok(
        Math.abs(lp.x + 0.315) < 0.04 && Math.abs(lp.y + 0.258) < 0.04,
        `${w}/${mode} -> left hand must return to fists stance, got [${lp.x.toFixed(3)}, ${lp.y.toFixed(3)}]`
      );
      assert.ok(
        Math.abs(rp.x - 0.315) < 0.04 && Math.abs(rp.y + 0.258) < 0.04,
        `${w}/${mode} -> right hand must return to fists stance, got [${rp.x.toFixed(3)}, ${rp.y.toFixed(3)}]`
      );
    }
  }
});

