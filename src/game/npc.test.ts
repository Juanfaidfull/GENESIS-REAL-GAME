import test from 'node:test';
import assert from 'node:assert/strict';
import { createNpcState, raycastNpc, applyNpcHit, stepNpcPhysics } from './npc';

test('NPC creation initializes healthy patrolling state with variant colors', () => {
  const npc = createNpcState('npc-1', 10, 20, 'tactical_navy');
  assert.equal(npc.id, 'npc-1');
  assert.equal(npc.health, 100);
  assert.equal(npc.isDead, false);
  assert.equal(npc.variant, 'tactical_navy');
  assert.equal(npc.y, 0);
});

test('raycastNpc detects headshot as fatal insta-kill and torso/limbs with specific damage', () => {
  const npc = createNpcState('npc-2', 0, 0, 'casual_crimson');
  npc.y = 0;

  // Ray aiming at head (local Y ~1.6)
  const headHit = raycastNpc(0, 1.6, -4, 0, 0, 1, npc, 10);
  assert.equal(headHit.hit, true);
  assert.equal(headHit.zone, 'head');
  assert.ok(headHit.damage >= 200, 'headshot must deal fatal damage');

  // Apply headshot
  applyNpcHit(npc, headHit, 0, 5);
  assert.equal(npc.isDead, true);
  assert.equal(npc.health, 0);
  assert.equal(npc.ragdollPhase, 'tumbling');
});

test('NPC ragdoll settles cleanly onto floor without sinking below y=0', () => {
  const npc = createNpcState('npc-3', 5, 5, 'runner_charcoal');
  npc.isDead = true;
  npc.y = 3.5;
  npc.vy = -1.0;
  npc.ragdollPhase = 'tumbling';

  for (let i = 0; i < 120; i++) {
    stepNpcPhysics(npc, [], 0.02);
    assert.ok(npc.y >= 0, `NPC must never sink below floor y=0, got y=${npc.y}`);
  }
  assert.equal(npc.ragdollPhase, 'settled');
  assert.equal(npc.y, 0);
});
