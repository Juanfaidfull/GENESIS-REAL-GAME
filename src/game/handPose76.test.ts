import assert from 'node:assert/strict';
import test from 'node:test';
import { computeHandFingerAngles, computePunchFistClosure } from './handPose76.ts';

function assertFiniteAngles(a: ReturnType<typeof computeHandFingerAngles>, label: string): void {
  for (const key of ['thumb', 'index', 'middle', 'ring', 'pinky'] as const) {
    for (const v of a[key]) {
      assert.ok(Number.isFinite(v), `${label}.${key} must be finite, got ${v}`);
    }
  }
  assert.ok(Number.isFinite(a.splay), `${label}.splay must be finite`);
  assert.ok(Number.isFinite(a.grip), `${label}.grip must be finite`);
}

test('idle hands stay naturally relaxed with pinky-to-index cascade', () => {
  const idle = computeHandFingerAngles({
    side: 'right',
    weaponId: 'fists',
    baseCurl: 0.64,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
    time: 0,
    moveSpeed: 0,
  });
  assertFiniteAngles(idle, 'idle');
  assert.ok(idle.grip < 0.45, `expected relaxed idle grip < 0.45, got ${idle.grip}`);
  assert.ok(
    idle.pinky[0] > idle.ring[0] && idle.ring[0] > idle.middle[0] && idle.middle[0] > idle.index[0],
    'relaxed human fingers should cascade more curled from index toward pinky',
  );
  assert.ok(idle.splay > 0, 'relaxed idle fingers should have slight positive splay');
});

test('punch closes pinky->ring->middle->index sequentially into a rock-solid fist', () => {
  const early = computePunchFistClosure(0.05);
  assert.ok(early.pinky > early.ring, 'pinky should lead fist closure');
  assert.ok(early.ring > early.middle, 'ring should close before middle');
  assert.ok(early.middle > early.index, 'middle should close before index');

  const impact = computePunchFistClosure(0.28);
  assert.equal(impact.pinky, 1);
  assert.equal(impact.ring, 1);
  assert.equal(impact.middle, 1);
  assert.equal(impact.index, 1);
  assert.equal(impact.thumb, 1);
  assert.equal(impact.thumbLock, 1);

  const punchHand = computeHandFingerAngles({
    side: 'right',
    weaponId: 'fists',
    baseCurl: 1.0,
    isAttacking: true,
    attackProgress: 0.28,
    attackSide: 'right',
  });
  assertFiniteAngles(punchHand, 'punchImpact');
  assert.ok(punchHand.grip > 0.98, `punch impact grip must be locked tight, got ${punchHand.grip}`);
  assert.ok(punchHand.index[0] > 1.5, 'index MCP should bend past 85deg on impact');
  assert.ok(punchHand.middle[1] > 1.65, 'middle PIP should bend past 95deg on impact');
  assert.ok(punchHand.thumb[0] > 0.85, 'thumb must oppose across knuckles on impact');
  assert.ok(punchHand.splay < 0, 'tight fist should compress fingers together');
});

test('opposite hand holds a tight protective guard fist during punch', () => {
  const guardHand = computeHandFingerAngles({
    side: 'left',
    weaponId: 'fists',
    baseCurl: 0.98,
    isAttacking: true,
    attackProgress: 0.25,
    attackSide: 'right',
  });
  assertFiniteAngles(guardHand, 'guardHand');
  assert.ok(guardHand.grip > 0.9, `expected tight guard fist > 0.9, got ${guardHand.grip}`);
});

test('punching fist is dramatically tighter than idle hand', () => {
  const idle = computeHandFingerAngles({
    side: 'left',
    weaponId: 'fists',
    baseCurl: 0.64,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
  });
  const impact = computeHandFingerAngles({
    side: 'left',
    weaponId: 'fists',
    baseCurl: 1.0,
    isAttacking: true,
    attackProgress: 0.30,
    attackSide: 'left',
  });
  assert.ok(impact.grip - idle.grip > 0.5, 'fist closing contrast should be unmistakably strong');
  assert.ok(impact.thumb[0] - idle.thumb[0] > 0.5, 'thumb must visibly fold inward during punch');
});

test('all firearms poise right trigger finger and squeeze smoothly on shot', () => {
  for (const w of ['pistol', 'revolver', 'smg', 'shotgun', 'rifle'] as const) {
    const aim = computeHandFingerAngles({
      side: 'right',
      weaponId: w,
      baseCurl: 0.96,
      isAttacking: false,
      attackProgress: 0,
      attackSide: null,
      recoilKick: 0,
    });
    const shot = computeHandFingerAngles({
      side: 'right',
      weaponId: w,
      baseCurl: 0.96,
      isAttacking: false,
      attackProgress: 0,
      attackSide: null,
      recoilKick: 1.0,
    });
    assertFiniteAngles(aim, `${w}.aim`);
    assertFiniteAngles(shot, `${w}.shot`);
    assert.ok(aim.index[0] < aim.middle[0] - 0.65, `${w} trigger finger should extend toward trigger`);
    assert.ok(shot.index[0] > aim.index[0] + 0.14, `${w} trigger finger should squeeze during shot`);
    assert.ok(aim.index[1] < 0.35, `${w} idle trigger PIP stays outside left side of trigger guard`);
    assert.ok(
      aim.middle[0] > 0.78 && aim.middle[0] < 1.15 && aim.pinky[0] > 0.82 && aim.pinky[0] < 1.15,
      `${w} grip fingers must wrap handle cleanly without folding inside grip`,
    );
  }
});

test('support hand adapts to pistol cup, long-gun handguard, revolver ready, and reload stages', () => {
  const pistolL = computeHandFingerAngles({
    side: 'left',
    weaponId: 'pistol',
    baseCurl: 0.94,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
  });
  const revolverL = computeHandFingerAngles({
    side: 'left',
    weaponId: 'revolver',
    baseCurl: 0.5,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
  });
  const rifleL = computeHandFingerAngles({
    side: 'left',
    weaponId: 'rifle',
    baseCurl: 0.9,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
  });
  const reachMag = computeHandFingerAngles({
    side: 'left',
    weaponId: 'rifle',
    baseCurl: 0.78,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
    isReloading: true,
    reloadProgress: 0.22,
  });
  const rackHandle = computeHandFingerAngles({
    side: 'left',
    weaponId: 'rifle',
    baseCurl: 0.94,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
    isReloading: true,
    reloadProgress: 0.78,
  });

  assertFiniteAngles(pistolL, 'pistolL');
  assertFiniteAngles(revolverL, 'revolverL');
  assertFiniteAngles(rifleL, 'rifleL');
  assertFiniteAngles(reachMag, 'reachMag');
  assertFiniteAngles(rackHandle, 'rackHandle');

  assert.ok(pistolL.grip > 0.8, 'pistol support hand must wrap right hand snugly');
  assert.ok(revolverL.grip < 0.55, 'revolver off-hand stays relaxed');
  assert.ok(rifleL.grip > 0.75, 'rifle handguard wrap must be firm');
  assert.ok(rackHandle.grip > reachMag.grip + 0.35, 'rack phase must clench tighter than open reach');
});

test('bat, crowbar, and parkour climbing produce calibrated cylindrical and ledge grips', () => {
  for (const melee of ['bat', 'crowbar'] as const) {
    const idleMain = computeHandFingerAngles({
      side: 'right',
      weaponId: melee,
      baseCurl: 0.98,
      isAttacking: false,
      attackProgress: 0,
      attackSide: null,
    });
    const swingMain = computeHandFingerAngles({
      side: 'right',
      weaponId: melee,
      baseCurl: 0.98,
      isAttacking: true,
      attackProgress: 0.45,
      attackSide: 'right',
    });
    const offhand = computeHandFingerAngles({
      side: 'left',
      weaponId: melee,
      baseCurl: 0.78,
      isAttacking: false,
      attackProgress: 0,
      attackSide: null,
    });
    assertFiniteAngles(idleMain, `${melee}.idle`);
    assertFiniteAngles(swingMain, `${melee}.swing`);
    assertFiniteAngles(offhand, `${melee}.offhand`);
    assert.ok(swingMain.grip >= idleMain.grip, `${melee} swing must grip at least as tight as idle`);
    assert.ok(idleMain.grip > 0.82 && offhand.grip < idleMain.grip);
  }

  const climb = computeHandFingerAngles({
    side: 'left',
    weaponId: 'fists',
    baseCurl: 0.7,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
    isClimbing: true,
  });
  assertFiniteAngles(climb, 'climb');
  assert.ok(climb.grip > 0.7);

  const climbPistolL = computeHandFingerAngles({
    side: 'left',
    weaponId: 'pistol',
    baseCurl: 0.85,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
    isClimbing: true,
  });
  const climbPistolR = computeHandFingerAngles({
    side: 'right',
    weaponId: 'pistol',
    baseCurl: 0.96,
    isAttacking: false,
    attackProgress: 0,
    attackSide: null,
    isClimbing: true,
  });
  assertFiniteAngles(climbPistolL, 'climbPistolL');
  assertFiniteAngles(climbPistolR, 'climbPistolR');
  assert.ok(climbPistolR.index[0] < climbPistolR.middle[0] - 0.65, 'right hand keeps trigger/grip posture during armed climb');
  assert.ok(climbPistolL.index[0] > 0.95, 'left hand hooks fingers down to grab wall ledge during armed climb');
});
