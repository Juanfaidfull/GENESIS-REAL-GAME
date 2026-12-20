import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPropSurface,
  classifyStaticBoxSurface,
  getImpactVisualProfile,
  ImpactSurfaceType,
} from './impacts';

test('classifyStaticBoxSurface distinguishes metal ramps from concrete structures', () => {
  assert.equal(classifyStaticBoxSurface('ramp-north'), 'metal');
  assert.equal(classifyStaticBoxSurface('outer-wall-n'), 'concrete');
  assert.equal(classifyStaticBoxSurface('range-bunker'), 'concrete');
  assert.equal(classifyStaticBoxSurface('pk-platform'), 'concrete');
});

test('classifyPropSurface maps dynamic props to expected physical material classes', () => {
  assert.equal(classifyPropSurface('barrel'), 'metal');
  assert.equal(classifyPropSurface('trashcan'), 'metal');
  assert.equal(classifyPropSurface('target'), 'metal');
  assert.equal(classifyPropSurface('crate'), 'wood');
  assert.equal(classifyPropSurface('cardboard'), 'cardboard');
  assert.equal(classifyPropSurface('cone'), 'soft');
  assert.equal(classifyPropSurface('mannequin'), 'soft');
});

test('getImpactVisualProfile returns distinct calibrated responses across surface materials', () => {
  const surfaces: ImpactSurfaceType[] = [
    'concrete',
    'asphalt',
    'metal',
    'car_metal',
    'wood',
    'cardboard',
    'rubber',
    'soft',
  ];
  for (const s of surfaces) {
    const p = getImpactVisualProfile(s);
    assert.ok(p.decalScale > 0 && p.flashScale > 0);
    assert.ok(p.particleCount >= 5);
    assert.ok(p.particleSpeed > 0);
  }
  const metal = getImpactVisualProfile('metal');
  const wood = getImpactVisualProfile('wood');
  assert.ok(metal.particleSpeed > wood.particleSpeed, 'metal ricochet sparks should eject faster than wood splinters');
  assert.ok(metal.flashScale > wood.flashScale, 'metal impact flash should be brighter/larger than wood');
});
