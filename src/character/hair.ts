import * as THREE from 'three';
import {
  createPartBuffer,
  evaluateHeadBasePoint,
  getHeadMetrics,
  SculptedPart,
  smoothstep,
  triangulateGrid,
} from './anatomy';
import { BeardStyleId, Gender, HairStyleId, HatId, MORPH_TARGET_NAMES, MustacheStyleId } from './types';

function pushZeroMorphs(part: SculptedPart): void {
  for (const name of MORPH_TARGET_NAMES) {
    part.morphDeltas[name].push(0, 0, 0);
  }
}

export function buildHairPart(
  gender: Gender,
  hairStyle: HairStyleId,
  hatStyle: HatId = 'none',
): SculptedPart | null {
  if (hairStyle === 'bald') return null;

  const part = createPartBuffer();
  const { isF, headH } = getHeadMetrics(gender);
  const tuckHat = hatStyle !== 'none';
  const rows = 20;
  const cols = 36;
  const baseVertex = 0;

  const maxDepthT = hairStyle === 'long' || hairStyle === 'braids' ? 0.22 : hairStyle === 'medium' ? 0.36 : 0.48;
  const volume =
    (hairStyle === 'curly' ? 0.022 : hairStyle === 'long' ? 0.014 : hairStyle === 'medium' ? 0.012 : 0.008) *
    (tuckHat ? 0.25 : 1);

  for (let r = 0; r < rows; r++) {
    const rt = r / (rows - 1);
    const headT = THREE.MathUtils.lerp(maxDepthT, 0.99, rt);

    for (let c = 0; c <= cols; c++) {
      const frac = c / cols;
      const angle = (frac * 2 - 1) * Math.PI;
      const base = evaluateHeadBasePoint(gender, headT, angle);
      const isFaceFront = Math.cos(angle) > 0.38 && headT < 0.72;
      const hairLift = isFaceFront ? -0.003 : volume * (0.55 + 0.45 * Math.sin(rt * Math.PI));

      const scaleOut = 1 + hairLift / Math.max(0.05, headH);
      const x = base.x * scaleOut;
      const y = base.worldY + (rt > 0.4 ? hairLift * 0.45 : 0) - (hairStyle === 'long' && rt < 0.18 && Math.cos(angle) < 0.25 ? (0.18 - rt) * (isF ? 0.55 : 0.35) : 0);
      const z = base.z * scaleOut - (hairStyle === 'ponytail' && Math.cos(angle) < -0.75 && rt > 0.4 && rt < 0.7 ? 0.045 : 0);

      part.positions.push(x, y, z);
      part.uvs.push(
        THREE.MathUtils.lerp(0.04, 0.46, frac),
        THREE.MathUtils.lerp(0.462, 0.522, rt),
      );
      part.partTags.push('hair');
      pushZeroMorphs(part);
    }
  }

  triangulateGrid(part.indices, baseVertex, rows, cols, true);
  return part;
}

export function buildBeardPart(
  gender: Gender,
  beardStyle: BeardStyleId,
): SculptedPart | null {
  if (beardStyle === 'none') return null;

  const part = createPartBuffer();
  const rows = 8;
  const cols = 18;
  const offset = beardStyle === 'full' ? 0.0055 : beardStyle === 'goatee' ? 0.004 : 0.0022;
  const angleSpan = beardStyle === 'goatee' ? 0.42 : 1.05;

  for (let r = 0; r < rows; r++) {
    const rt = r / (rows - 1);
    const headT = THREE.MathUtils.lerp(0.08, 0.34, rt);
    for (let c = 0; c <= cols; c++) {
      const frac = c / cols;
      const angle = (frac * 2 - 1) * angleSpan;
      const pt = evaluateHeadBasePoint(gender, headT, angle);
      const mask = smoothstep(0, 0.3, rt) * (1 - smoothstep(0.75, 1.0, rt));
      part.positions.push(
        pt.x * (1 + offset * 4 * mask),
        pt.worldY,
        pt.z + offset * Math.cos(angle) * mask,
      );
      part.uvs.push(
        THREE.MathUtils.lerp(0.08, 0.42, frac),
        THREE.MathUtils.lerp(0.465, 0.515, rt),
      );
      part.partTags.push('head');
      pushZeroMorphs(part);
    }
  }

  triangulateGrid(part.indices, 0, rows, cols, false);
  return part;
}

export function buildMustachePart(
  gender: Gender,
  mustacheStyle: MustacheStyleId,
): SculptedPart | null {
  if (mustacheStyle === 'none') return null;

  const part = createPartBuffer();
  const rows = 4;
  const cols = 12;
  const offset = mustacheStyle === 'handlebar' ? 0.0055 : 0.0038;

  for (let r = 0; r < rows; r++) {
    const rt = r / (rows - 1);
    const headT = THREE.MathUtils.lerp(0.32, 0.37, rt);
    for (let c = 0; c <= cols; c++) {
      const frac = c / cols;
      const angle = (frac * 2 - 1) * 0.36;
      const pt = evaluateHeadBasePoint(gender, headT, angle);
      part.positions.push(pt.x, pt.worldY, pt.z + offset);
      part.uvs.push(
        THREE.MathUtils.lerp(0.10, 0.40, frac),
        THREE.MathUtils.lerp(0.47, 0.51, rt),
      );
      part.partTags.push('head');
      pushZeroMorphs(part);
    }
  }

  triangulateGrid(part.indices, 0, rows, cols, false);
  return part;
}
