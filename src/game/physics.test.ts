import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyExplosionImpulse,
  applyImpulseToProp,
  findClimbableTarget,
  getPropEffectiveHalfH,
  raycastAABB,
  raycastGround,
  stepCarPhysics,
  stepDynamicProps,
  stepPlayerPhysics,
  stepShellCasingPhysics,
} from './physics';
import { CarState, InputSnapshot, PhysicsPropState, PlayerState, StaticBox } from './types';

function makeInput(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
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
    ...overrides,
  };
}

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

function makeCar(overrides: Partial<CarState> = {}): CarState {
  return {
    x: 10,
    y: 0,
    z: 10,
    vx: 0,
    vz: 0,
    vy: 0,
    grounded: true,
    airTime: 0,
    yaw: 0,
    speed: 0,
    driftAngle: 0,
    drifting: false,
    wasOnRamp: false,
    lastRampVy: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitchTilt: 0,
    rollTilt: 0,
    airPitch: 0,
    suspensionOffset: 0,
    braking: false,
    headlightsOn: true,
    ...overrides,
  };
}

test('player climbs/vaults onto a climbable GTA obstacle when pressing jump facing it', () => {
  const boxes: StaticBox[] = [
    {
      id: 'dumpster',
      minX: -1.2,
      maxX: 1.2,
      minY: 0,
      maxY: 1.4,
      minZ: -3.2,
      maxZ: -1.2,
      climbable: true,
    },
  ];
  const player = makePlayer({ x: 0, y: 0, z: -0.6, yaw: 0 }); // facing -Z toward dumpster
  const target = findClimbableTarget(player, boxes);
  assert.ok(target, 'should detect climbable dumpster ahead');
  assert.equal(target.landY, 1.4);

  const step1 = stepPlayerPhysics(player, makeInput({ jumpJustPressed: true }), boxes, 0.016);
  assert.equal(step1.climbedNow, true);
  assert.equal(player.isClimbing, true);

  // Advance until climb completes
  for (let i = 0; i < 80; i++) {
    stepPlayerPhysics(player, makeInput(), boxes, 0.02);
  }
  assert.equal(player.isClimbing, false);
  assert.ok(player.y >= 1.39, `expected player on top of ledge, got y=${player.y}`);
});

test('raycastAABB hits target box and returns accurate distance and normal', () => {
  const hit = raycastAABB(0, 1.5, 5, 0, 0, -1, -1, 0, -1, 1, 2, 1, 50);
  assert.ok(hit);
  assert.ok(Math.abs(hit.distance - 4) < 0.001);
  assert.equal(hit.normalZ, 1);
});

test('shooting barrel triggers explosion and chain impulse on nearby crates', () => {
  const barrel: PhysicsPropState = {
    id: 'barrel-1',
    kind: 'barrel',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    halfW: 0.42,
    halfH: 0.62,
    halfD: 0.42,
    mass: 3,
    hp: 30,
    maxHp: 60,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: 0,
    spawnY: 0,
    spawnZ: 0,
  };
  const crate: PhysicsPropState = {
    id: 'crate-1',
    kind: 'crate',
    x: 2.0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    halfW: 0.5,
    halfH: 0.5,
    halfD: 0.5,
    mass: 1.5,
    hp: 100,
    maxHp: 100,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: 2.0,
    spawnY: 0,
    spawnZ: 0,
  };

  const res = applyImpulseToProp(barrel, 0, 0, -1, 10, 42);
  assert.equal(res.explodedNow, true);
  assert.equal(barrel.exploded, true);

  applyExplosionImpulse(barrel.x, barrel.y + 0.5, barrel.z, 7.5, 24, [barrel, crate], barrel.id);
  assert.ok(crate.vx > 3, `expected crate pushed away by blast, vx=${crate.vx}`);
  assert.ok(crate.vy > 1, `expected crate lifted by blast, vy=${crate.vy}`);
});

test('car accelerates, turns, and knocks into dynamic physics props', () => {
  const car = makeCar({ x: 0, y: 0, z: 5, yaw: 0 });
  const crate: PhysicsPropState = {
    id: 'crate-car',
    kind: 'cardboard',
    x: 0,
    y: 0,
    z: 2.0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    halfW: 0.45,
    halfH: 0.45,
    halfD: 0.45,
    mass: 1,
    hp: 100,
    maxHp: 100,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: 0,
    spawnY: 0,
    spawnZ: 2.0,
  };

  for (let i = 0; i < 30; i++) {
    stepCarPhysics(car, makeInput({ moveY: 1, moveX: -0.3 }), [], 0.02);
    stepDynamicProps([crate], [], car, 0.02);
  }

  assert.ok(car.speed > 3, 'car should accelerate forward');
  assert.ok(car.yaw > 0.05, 'car should steer left');
  assert.ok(crate.vz < -1 || crate.vy > 0.5, 'car should knock crate on impact');
});

test('car launches off stunt ramp with parabolic airtime and suspension landing', () => {
  const rampBox: StaticBox = {
    id: 'stunt-ramp',
    minX: 13.3,
    maxX: 18.7,
    minY: 0,
    maxY: 2.25,
    minZ: 4.0,
    maxZ: 12.0,
    climbable: false,
    isRamp: true,
    rampAxis: 'z-',
    rampLowY: 0,
    rampHighY: 2.25,
  };
  const car = makeCar({ x: 16, y: 0, z: 15, yaw: 0, speed: 22 });

  let maxY = 0;
  let maxAirTime = 0;
  let sawAirborne = false;
  let landed = false;

  for (let i = 0; i < 120; i++) {
    const res = stepCarPhysics(car, makeInput({ moveY: 1 }), [rampBox], 0.02);
    if (car.y > maxY) maxY = car.y;
    if (!car.grounded) {
      sawAirborne = true;
      if (car.airTime > maxAirTime) maxAirTime = car.airTime;
    }
    if (res.landedIntensity > 0.3) {
      landed = true;
    }
  }

  assert.equal(sawAirborne, true, 'car should become airborne after leaving the ramp');
  assert.ok(maxY > 2.6, `car should rise significantly above ramp top (2.25m), reached ${maxY.toFixed(2)}m`);
  assert.ok(maxAirTime > 0.4, `car should hold airtime for >0.4s, got ${maxAirTime.toFixed(2)}s`);
  assert.equal(landed, true, 'car should trigger landing impact after airtime');
});

test('car accelerates smoothly past z=-74 along the extended 230m baseplate runway', () => {
  const car = makeCar({ x: 18, y: 0, z: -50, yaw: 0, speed: 24 });
  for (let i = 0; i < 100; i++) {
    stepCarPhysics(car, makeInput({ moveY: 1 }), [], 0.02);
  }
  assert.ok(car.z < -90, `expected car to continue along extended North baseplate runway, got z=${car.z.toFixed(2)}`);
  assert.ok(car.speed > 20, `expected car to maintain full speed without hitting old boundary, got speed=${car.speed.toFixed(2)}`);
});

test('car drives up z+ return ramp and launches South with airborne time', () => {
  const returnRamp: StaticBox = {
    id: 'ramp-return',
    minX: 30.8,
    maxX: 37.2,
    minY: 0,
    maxY: 2.45,
    minZ: 7.25,
    maxZ: 16.75,
    climbable: false,
    isRamp: true,
    rampAxis: 'z+',
    rampLowY: 0,
    rampHighY: 2.45,
  };
  const car = makeCar({ x: 34, y: 0, z: 3, yaw: Math.PI, speed: 22 });
  let maxY = 0;
  let sawAirborne = false;

  for (let i = 0; i < 110; i++) {
    stepCarPhysics(car, makeInput({ moveY: 1 }), [returnRamp], 0.02);
    if (car.y > maxY) maxY = car.y;
    if (!car.grounded) sawAirborne = true;
  }

  assert.equal(sawAirborne, true, 'car should launch off z+ return ramp');
  assert.ok(maxY > 2.7, `expected car to soar above 2.45m ramp, got maxY=${maxY.toFixed(2)}`);
  assert.ok(car.z > 20, `expected car to travel South along return lane, got z=${car.z.toFixed(2)}`);
});

test('holding Frenar/handbrake while steering initiates controllable powerslide drift', () => {
  const car = makeCar({ x: 0, y: 0, z: 30, yaw: 0, speed: 18 });
  let sawDrift = false;
  let maxDriftAngle = 0;

  for (let i = 0; i < 30; i++) {
    stepCarPhysics(car, makeInput({ moveY: 1, moveX: 1, handbrakeHeld: true }), [], 0.02);
    if (car.drifting) sawDrift = true;
    maxDriftAngle = Math.max(maxDriftAngle, Math.abs(car.driftAngle));
  }

  assert.equal(sawDrift, true, 'car should enter drifting state when handbrake + steering are held at speed');
  assert.ok(maxDriftAngle > 0.12, `expected noticeable tire slip drift angle, got ${maxDriftAngle.toFixed(3)}`);
  assert.ok(car.speed > 7, `expected drift to preserve forward momentum rather than stopping dead, got speed=${car.speed.toFixed(2)}`);
});

test('car collides solidly with tall back wall of ramp without teleporting up', () => {
  const rampBox: StaticBox = {
    id: 'stunt-ramp',
    minX: 14,
    maxX: 22,
    minY: 0,
    maxY: 2.35,
    minZ: -18.5,
    maxZ: -9.5,
    climbable: false,
    isRamp: true,
    rampAxis: 'z-',
    rampLowY: 0,
    rampHighY: 2.35,
  };
  // Car approaches South (+Z) into the tall 2.35m back face at z = -18.5
  const car = makeCar({ x: 18, y: 0, z: -21, yaw: Math.PI, speed: 16 });
  let collidedWithBack = false;
  for (let i = 0; i < 30; i++) {
    const res = stepCarPhysics(car, makeInput({ moveY: 1 }), [rampBox], 0.02);
    if (res.collided) collidedWithBack = true;
  }
  assert.equal(collidedWithBack, true, 'car should collide solidly against tall back wall of ramp');
  assert.ok(car.y < 0.2, `car must not clip up through tall back wall of ramp, got y=${car.y.toFixed(2)}`);
});

test('struck dynamic props rotate and tumble without ever sinking below floor y=0', () => {
  const prop: PhysicsPropState = {
    id: 'tar-test',
    kind: 'target',
    x: 0,
    y: 0.015,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    halfW: 0.45,
    halfH: 0.85,
    halfD: 0.2,
    mass: 2.0,
    hp: 140,
    maxHp: 140,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: 0,
    spawnY: 0.015,
    spawnZ: 0,
  };
  const car = makeCar({ x: 50, y: 0, z: 50 });

  applyImpulseToProp(prop, 0.4, -0.2, -0.9, 15, 45);
  let minY = prop.y;
  for (let i = 0; i < 180; i++) {
    stepDynamicProps([prop], [], car, 0.02);
    minY = Math.min(minY, prop.y);
    const eff = getPropEffectiveHalfH(prop);
    assert.ok(eff >= 0.19, `effective half height should never collapse, got ${eff}`);
  }
  assert.ok(minY >= 0, `prop y must never sink below 0, got minY=${minY}`);
});

test('raycastGround hits floor plane y=0 when aimed downward and rejects upward rays', () => {
  const up = raycastGround(0, 1.5, 0, 0, 0.4, -0.9, 100);
  assert.equal(up, null);

  const down = raycastGround(0, 1.5, 0, 0, -0.6, -0.8, 100);
  assert.ok(down, 'downward ray should hit floor plane');
  assert.ok(Math.abs(down.distance - 2.5) < 1e-4, `expected distance 2.5, got ${down.distance}`);
  assert.equal(down.normalY, 1);
  assert.ok(Math.abs(down.pointY) < 1e-6);
});

test('stepShellCasingPhysics emits bounce events on ground and elevated box surfaces', () => {
  const brass = {
    active: true,
    x: 0,
    y: 0.8,
    z: 0,
    vx: 0.4,
    vy: -0.2,
    vz: 0.1,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 4,
    sy: 3,
    sz: 2,
    life: 2.0,
    isShotgunHull: false,
  };
  const hullOnRoof = {
    active: true,
    x: 5,
    y: 2.6,
    z: 5,
    vx: 0,
    vy: -1.8,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 2,
    sy: 1,
    sz: 2,
    life: 2.0,
    isShotgunHull: true,
  };
  const roofBox: StaticBox = {
    id: 'range-table',
    minX: 4,
    maxX: 6,
    minY: 0,
    maxY: 2.0,
    minZ: 4,
    maxZ: 6,
    climbable: true,
  };

  const events = [];
  for (let i = 0; i < 45; i++) {
    events.push(...stepShellCasingPhysics([brass, hullOnRoof], 0.016, [roofBox]));
  }
  assert.ok(events.some((e) => !e.isShotgunHull && e.intensity > 0.2), 'brass casing should emit ground bounce event');
  assert.ok(events.some((e) => e.isShotgunHull && e.intensity > 0.2), 'shotgun hull should bounce on elevated surface');
  assert.ok(hullOnRoof.y >= 2.0, `hull should stay on top of box y=2.0, got y=${hullOnRoof.y}`);
});

test('knocked-over crates settle onto 90-degree flat faces instead of popping upright', () => {
  const crate: PhysicsPropState = {
    id: 'crate-settle',
    kind: 'crate',
    x: 0,
    y: 0.4,
    z: 0,
    vx: 1.8,
    vy: 0.2,
    vz: 0,
    rx: 1.32, // tipped past 45deg
    ry: 0.2,
    rz: 0.1,
    avx: 1.2,
    avy: 0,
    avz: 0,
    halfW: 0.5,
    halfH: 0.5,
    halfD: 0.5,
    mass: 1.8,
    hp: 110,
    maxHp: 110,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: 0,
    spawnY: 0,
    spawnZ: 0,
  };
  const car = makeCar({ x: 80, y: 0, z: 80 });
  for (let i = 0; i < 150; i++) {
    stepDynamicProps([crate], [], car, 0.02);
  }
  assert.ok(
    Math.abs(Math.abs(crate.rx) - Math.PI / 2) < 0.08,
    `tipped crate should settle flat near +-PI/2 instead of resetting upright, got rx=${crate.rx.toFixed(3)}`
  );
});

test('mannequin articulates ragdoll limbs on bullet impact and restores cleanly after timer', () => {
  const mq: PhysicsPropState = {
    id: 'mq-ragdoll',
    kind: 'mannequin',
    x: 0,
    y: 0.015,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    halfW: 0.26,
    halfH: 0.9,
    halfD: 0.26,
    mass: 1.1,
    hp: 70,
    maxHp: 70,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: 0,
    spawnY: 0.015,
    spawnZ: 0,
    ragdoll: {
      headPitch: 0, headRoll: 0, torsoTwist: 0,
      armLPitch: 0, armLRoll: 0, armRPitch: 0, armRRoll: 0,
      legLPitch: 0, legRPitch: 0,
    },
  };
  const car = makeCar({ x: 80, y: 0, z: 80 });
  applyImpulseToProp(mq, 0.2, 0.1, -0.95, 11, 40);
  assert.ok(mq.respawnTimer > 0, 'struck mannequin should enter ragdoll recovery timer');
  assert.ok(mq.ragdoll && Math.abs(mq.ragdoll.armLRoll) > 0.3, 'mannequin arms should articulate on impact');

  for (let i = 0; i < 60; i++) {
    stepDynamicProps([mq], [], car, 0.02);
  }
  assert.ok(Math.abs(mq.rx) > 0.4 || Math.abs(mq.rz) > 0.4, 'mannequin should sprawl/topple onto the floor');

  for (let i = 0; i < 200; i++) {
    stepDynamicProps([mq], [], car, 0.02);
  }
  assert.equal(mq.respawnTimer, 0, 'mannequin should recover upright cleanly after settling');
  assert.ok(mq.ragdoll && Math.abs(mq.ragdoll.armLRoll) < 1e-4, 'mannequin limb angles should reset on stand-up');
});

test('undisturbed stacked cardboard pyramid remains upright and collapses when base box is knocked out', () => {
  const makeCb = (id: string, x: number, y: number, z: number): PhysicsPropState => ({
    id,
    kind: 'cardboard',
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    halfW: 0.42,
    halfH: 0.42,
    halfD: 0.42,
    mass: 0.85,
    hp: 60,
    maxHp: 60,
    exploded: false,
    respawnTimer: 0,
    hitFlash: 0,
    spawnX: x,
    spawnY: y,
    spawnZ: z,
  });
  const pyramid = [
    makeCb('cb-1', -4.2, 0.015, 10),
    makeCb('cb-2', -3.3, 0.015, 10),
    makeCb('cb-3', -2.4, 0.015, 10),
    makeCb('cb-4', -3.75, 0.855, 10),
    makeCb('cb-5', -2.85, 0.855, 10),
    makeCb('cb-6', -3.3, 1.695, 10),
  ];
  const car = makeCar({ x: 80, y: 0, z: 80 });
  for (let i = 0; i < 60; i++) {
    stepDynamicProps(pyramid, [], car, 0.03);
  }
  for (const b of pyramid) {
    assert.ok(Math.abs(b.rz) < 0.02 && Math.abs(b.rx) < 0.02, `undisturbed ${b.id} must stay upright, got rz=${b.rz}`);
  }

  // Knock out base cb-1 -> upper cb-4 overhangs cb-2 and topples
  applyImpulseToProp(pyramid[0], -1, 0.2, 0, 14, 20);
  for (let i = 0; i < 120; i++) {
    stepDynamicProps(pyramid, [], car, 0.03);
  }
  assert.ok(pyramid[3].y < 0.6, `after losing cb-1 support, cb-4 should tumble down, got y=${pyramid[3].y.toFixed(2)}`);
});


