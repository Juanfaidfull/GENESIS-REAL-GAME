import * as THREE from 'three';
import { getJointPositions, MeshPartTag } from './rig';
import { Gender, MORPH_TARGET_NAMES, MorphTargetName } from './types';

export interface SculptedPart {
  positions: number[];
  uvs: number[];
  indices: number[];
  partTags: MeshPartTag[];
  morphDeltas: Record<MorphTargetName, number[]>;
}

export function emptyMorphDeltas(): Record<MorphTargetName, number[]> {
  const rec = {} as Record<MorphTargetName, number[]>;
  for (const k of MORPH_TARGET_NAMES) rec[k] = [];
  return rec;
}

export function createPartBuffer(): SculptedPart {
  return {
    positions: [],
    uvs: [],
    indices: [],
    partTags: [],
    morphDeltas: emptyMorphDeltas(),
  };
}

export function gauss(x: number, y: number, sx: number, sy: number): number {
  const nx = x / sx;
  const ny = y / sy;
  return Math.exp(-(nx * nx + ny * ny));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Triangulates a structured (rows x cols) grid with outward CCW winding.
 * Row increases upward/forward along spline; col increases around circumference (+theta).
 */
export function triangulateGrid(
  indices: number[],
  baseVertex: number,
  rows: number,
  cols: number,
  wrapCol: boolean,
): void {
  const stride = wrapCol ? cols + 1 : cols;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < (wrapCol ? cols : cols - 1); c++) {
      const i00 = baseVertex + r * stride + c;
      const i01 = baseVertex + r * stride + c + 1;
      const i10 = baseVertex + (r + 1) * stride + c;
      const i11 = baseVertex + (r + 1) * stride + c + 1;
      indices.push(i00, i01, i10);
      indices.push(i01, i11, i10);
    }
  }
}

function appendCap(
  part: SculptedPart,
  ringStartIdx: number,
  ringCols: number,
  cx: number,
  cy: number,
  cz: number,
  u: number,
  v: number,
  tag: MeshPartTag,
  flip: boolean,
  morphD: Partial<Record<MorphTargetName, [number, number, number]>> = {},
): void {
  const centerIdx = part.positions.length / 3;
  part.positions.push(cx, cy, cz);
  part.uvs.push(u, v);
  part.partTags.push(tag);
  for (const name of MORPH_TARGET_NAMES) {
    const d = morphD[name] ?? [0, 0, 0];
    part.morphDeltas[name].push(d[0], d[1], d[2]);
  }
  for (let c = 0; c < ringCols; c++) {
    const a = ringStartIdx + c;
    const b = ringStartIdx + c + 1;
    if (flip) part.indices.push(centerIdx, b, a);
    else part.indices.push(centerIdx, a, b);
  }
}

export function getTorsoMetrics(gender: Gender) {
  const isF = gender === 'female';
  const yStart = isF ? 0.77 : 0.81;
  const yTop = isF ? 1.520 : 1.588;
  return { isF, yStart, yTop };
}

/**
 * Evaluates the exact sculpted torso/pelvis/neck point at normalized height t in [0..1]
 * and azimuth angle in [-PI..PI], plus optional outward radialOffset (meters) and
 * corresponding body_slim / body_robust morph deltas so layered garments hug seamlessly.
 */
export function evaluateTorsoSurfacePoint(
  gender: Gender,
  t: number,
  angle: number,
  radialOffset = 0,
  options?: { bridgeChestHollows?: boolean },
) {
  const { isF, yStart, yTop } = getTorsoMetrics(gender);
  const y = yStart + (yTop - yStart) * t;

  const profileKeys: Array<[number, number, number, number, number]> = isF
    ? [
        [0.0, 0.056, 0.050, 0.054, 0.0],
        [0.06, 0.142, 0.094, 0.112, -0.004],
        [0.14, 0.166, 0.102, 0.118, -0.005],
        [0.23, 0.150, 0.096, 0.104, -0.002],
        [0.34, 0.116, 0.084, 0.082, 0.006],
        [0.45, 0.130, 0.094, 0.092, 0.003],
        [0.56, 0.148, 0.114, 0.102, -0.004],
        [0.67, 0.148, 0.104, 0.102, -0.008],
        [0.78, 0.146, 0.092, 0.096, -0.012],
        [0.815, 0.116, 0.078, 0.086, -0.014],
        [0.855, 0.068, 0.058, 0.066, -0.016],
        [0.910, 0.052, 0.051, 0.055, -0.014],
        [1.0, 0.050, 0.049, 0.053, -0.011],
      ]
    : [
        [0.0, 0.060, 0.054, 0.056, 0.0],
        [0.06, 0.138, 0.098, 0.108, -0.003],
        [0.14, 0.154, 0.104, 0.112, -0.004],
        [0.23, 0.146, 0.102, 0.100, 0.0],
        [0.34, 0.138, 0.100, 0.095, 0.005],
        [0.47, 0.156, 0.114, 0.106, 0.0],
        [0.60, 0.175, 0.125, 0.115, -0.006],
        [0.69, 0.174, 0.118, 0.114, -0.008],
        [0.78, 0.176, 0.106, 0.110, -0.012],
        [0.815, 0.144, 0.090, 0.098, -0.014],
        [0.855, 0.084, 0.068, 0.076, -0.016],
        [0.910, 0.065, 0.061, 0.066, -0.014],
        [1.0, 0.061, 0.058, 0.061, -0.011],
      ];

  let prof = {
    rx: profileKeys[profileKeys.length - 1][1],
    rzF: profileKeys[profileKeys.length - 1][2],
    rzB: profileKeys[profileKeys.length - 1][3],
    zOff: profileKeys[profileKeys.length - 1][4],
  };
  for (let k = 0; k < profileKeys.length - 1; k++) {
    const a = profileKeys[k];
    const b = profileKeys[k + 1];
    if (t >= a[0] && t <= b[0]) {
      const u = (t - a[0]) / (b[0] - a[0]);
      const s = u * u * (3 - 2 * u);
      prof = {
        rx: a[1] + (b[1] - a[1]) * s,
        rzF: a[2] + (b[2] - a[2]) * s,
        rzB: a[3] + (b[3] - a[3]) * s,
        zOff: a[4] + (b[4] - a[4]) * s,
      };
      break;
    }
  }

  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  const bridge = options?.bridgeChestHollows ?? false;

  let x = prof.rx * sinA;
  let z = (cosA >= 0 ? prof.rzF : prof.rzB) * cosA + prof.zOff;

  // 1) Smooth gluteal lobes + cleft on back (t in 0.02..0.28)
  const gluteT = smoothstep(0.02, 0.13, t) * (1 - smoothstep(0.16, 0.28, t));
  if (cosA < 0 && gluteT > 0.001) {
    const lobe = Math.exp(-Math.pow((Math.abs(sinA) - 0.48) / 0.36, 2));
    const cleft = bridge ? 0 : Math.exp(-Math.pow(sinA / 0.14, 2));
    const backMask = Math.pow(-cosA, 1.3);
    z -= gluteT * backMask * (lobe * (isF ? 0.013 : 0.009) - cleft * 0.008);
  }

  // 2) Spinal furrow along back (t in 0.22..0.80)
  const spineT = smoothstep(0.18, 0.30, t) * (1 - smoothstep(0.75, 0.85, t));
  if (cosA < -0.5 && spineT > 0.001 && !bridge) {
    const furrow = Math.exp(-Math.pow(sinA / 0.16, 2));
    const backMask = Math.pow(-cosA, 2.0);
    z += spineT * backMask * furrow * 0.011;
  }

  // 3) Pectorals / Bust + sternum & clavicle
  if (cosA > 0) {
    const frontMask = Math.pow(cosA, 1.2);
    if (isF) {
      const bustT = gauss(t - 0.575, 0, 0.068, 1);
      const bustX = Math.exp(-Math.pow((Math.abs(sinA) - 0.44) / 0.26, 2));
      const sternalDip = bridge ? 0 : Math.exp(-Math.pow(sinA / 0.12, 2));
      const bustPeak = bridge ? Math.max(bustX * 0.036, Math.exp(-Math.pow(sinA / 0.50, 2)) * 0.026) : bustX * 0.036;
      z += bustT * frontMask * (bustPeak - sternalDip * 0.008);
    } else {
      const pecT = gauss(t - 0.615, 0, 0.07, 1);
      const pecX = Math.exp(-Math.pow((Math.abs(sinA) - 0.45) / 0.32, 2));
      const sternalDip = bridge ? 0 : Math.exp(-Math.pow(sinA / 0.1, 2));
      const pecVal = bridge ? Math.max(pecX * 0.015, Math.exp(-Math.pow(sinA / 0.48, 2)) * 0.012) : pecX * 0.015;
      z += pecT * frontMask * (pecVal - sternalDip * 0.006);

      const absT = smoothstep(0.24, 0.34, t) * (1 - smoothstep(0.46, 0.56, t));
      const absRidge = Math.exp(-Math.pow((Math.abs(sinA) - 0.22) / 0.18, 2));
      z += absT * frontMask * absRidge * 0.006;
    }

    const clavT = gauss(t - 0.79, 0, 0.028, 1);
    const sternalNotch = bridge ? 0 : Math.exp(-Math.pow(sinA / 0.16, 2));
    z -= clavT * frontMask * sternalNotch * 0.008;

    const neckBandT = smoothstep(0.84, 0.89, t) * (1 - smoothstep(0.95, 0.99, t));
    if (neckBandT > 0.01 && !bridge) {
      const scmCenter = THREE.MathUtils.lerp(0.18, 0.66, smoothstep(0.84, 0.97, t));
      const scmRidge = Math.exp(-Math.pow((Math.abs(sinA) - scmCenter) / 0.18, 2));
      z += neckBandT * scmRidge * 0.0022;
      if (!isF) {
        const larynx = gauss(sinA, t - 0.92, 0.15, 0.030);
        z += larynx * 0.0018;
      }
    }
  }

  // 4) Underwear waistband subtle 1.5mm sculpted step at t ~ 0.21
  const bandRidge = gauss(t - 0.208, 0, 0.011, 1);
  const sideScale = 1 + bandRidge * 0.012;
  x *= sideScale;
  z += bandRidge * cosA * 0.0018;

  // Radial offset along elliptical outward normal
  if (radialOffset !== 0) {
    const dz = z - prof.zOff;
    const nLen = Math.hypot(x, dz) || 1;
    x += (x / nLen) * radialOffset;
    z += (dz / nLen) * radialOffset;
  }

  // Morph deltas matching body_slim & body_robust
  const torsoWeight = 1 - smoothstep(0.86, 0.95, t);
  const waistFocus = gauss(t - 0.35, 0, 0.22, 1);
  const hipFocus = gauss(t - 0.16, 0, 0.14, 1);
  const chestFocus = gauss(t - 0.60, 0, 0.16, 1);

  const slimScale = -0.10 * torsoWeight * (0.55 + 0.45 * waistFocus);
  const robustScale =
    torsoWeight * (0.13 + 0.10 * waistFocus + 0.08 * hipFocus + 0.09 * chestFocus);

  const dz = z - prof.zOff;
  const slimDelta: [number, number, number] = [x * slimScale, 0, dz * slimScale * 0.85];
  const robustDelta: [number, number, number] = [
    x * robustScale,
    0,
    dz * robustScale * 1.05 + (cosA > 0 ? waistFocus * 0.014 : 0),
  ];

  return { x, y, z, sinA, cosA, prof, slimDelta, robustDelta };
}

// ===========================================================================
// 1. TORSO + PELVIS + NECK (Continuous anatomical lofted surface)
// ===========================================================================
export function buildTorsoPart(gender: Gender): SculptedPart {
  const part = createPartBuffer();
  const j = getJointPositions(gender);
  const { yStart, yTop } = getTorsoMetrics(gender);
  const rings = 40;
  const cols = 48;

  const baseVertex = part.positions.length / 3;

  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);

    for (let c = 0; c <= cols; c++) {
      // angle = 0 at front (+Z), +PI/2 at +X (left), +-PI at back (-Z)
      const angle = ((c / cols) * 2 - 1) * Math.PI;
      const pt = evaluateTorsoSurfacePoint(gender, t, angle, 0);

      part.positions.push(pt.x, pt.y, pt.z);

      // UV Quadrant 2: u in [0.54..0.96], v in [0.53..0.97]
      const u = 0.75 + (angle / Math.PI) * 0.21;
      const v = 0.53 + t * 0.44;
      part.uvs.push(u, v);
      part.partTags.push('torso');

      for (const name of MORPH_TARGET_NAMES) {
        if (name === 'body_slim') part.morphDeltas[name].push(...pt.slimDelta);
        else if (name === 'body_robust') part.morphDeltas[name].push(...pt.robustDelta);
        else part.morphDeltas[name].push(0, 0, 0);
      }
    }
  }

  triangulateGrid(part.indices, baseVertex, rings, cols, true);

  appendCap(part, baseVertex, cols, 0, yStart, 0, 0.75, 0.53, 'torso', true);
  appendCap(
    part,
    baseVertex + (rings - 1) * (cols + 1),
    cols,
    0,
    yTop,
    0.006,
    0.75,
    0.97,
    'torso',
    false,
  );

  void j;
  return part;
}

export function getHeadMetrics(gender: Gender) {
  const isF = gender === 'female';
  const headCenterY = isF ? 1.566 : 1.642;
  const headH = isF ? 0.128 : 0.138;
  const headW = isF ? 0.089 : 0.097;
  const headD = isF ? 0.094 : 0.100;
  const chinShelfNy = -0.78;
  const chinBottomY = chinShelfNy * headH;
  return { isF, headCenterY, headH, headW, headD, chinBottomY };
}

/**
 * Evaluates the exact local cranium/jawline point (relative to headCenterY)
 * at normalized elevation headT in [0..1] and azimuth angle in [-PI..PI].
 */
export function evaluateHeadBasePoint(gender: Gender, headT: number, angle: number) {
  const { isF, headCenterY, headH, headW, headD, chinBottomY } = getHeadMetrics(gender);
  const phi = (headT - 0.5) * Math.PI;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  const absA = Math.abs(angle);
  const absSinA = Math.abs(sinA);

  const ny = sinPhi;
  const cosPhiBroad = ny > 0 ? Math.pow(Math.max(0.0001, cosPhi), 0.72) : cosPhi;
  const nxUnit = cosPhiBroad * sinA;
  const nzUnit = cosPhiBroad * cosA;

  const upperTaper = ny > 0.60 ? 1 - smoothstep(0.60, 0.98, ny) * 0.06 : 1.0;
  const sidePlaneFlatten =
    cosA > -0.35
      ? smoothstep(0.60, 0.95, absSinA) *
        smoothstep(-0.32, 0.06, ny) *
        (1 - smoothstep(0.58, 0.88, ny)) *
        (isF ? 0.0046 : 0.0056)
      : 0;

  let jawWidthFactor = 1.0;
  if (ny < -0.04) {
    const jawCornerW = isF ? 0.80 : 0.89;
    const chinHalfW = isF ? 0.35 : 0.46;
    if (ny > -0.42) {
      jawWidthFactor = THREE.MathUtils.lerp(1.0, jawCornerW, smoothstep(-0.04, -0.42, ny));
    } else {
      jawWidthFactor = THREE.MathUtils.lerp(jawCornerW, chinHalfW, smoothstep(-0.42, -0.82, ny));
    }
    const gonion = gauss(absA - 0.90, ny + 0.42, 0.30, 0.16) * (isF ? 0.032 : 0.088);
    jawWidthFactor = Math.min(0.98, jawWidthFactor + gonion);
  }

  const widthScale = Math.min(1.0, upperTaper * jawWidthFactor);
  const crownFlatten = ny > 0.42 ? 1 - smoothstep(0.42, 1.0, ny) * (isF ? 0.14 : 0.13) : 1.0;
  const occiputShift = ny > -0.10 ? -0.004 * smoothstep(-0.10, 0.45, ny) : 0;

  let x = nxUnit * headW * widthScale - Math.sign(nxUnit || 1) * sidePlaneFlatten;
  const rawY = ny * headH * crownFlatten;
  const frontChinWeight = smoothstep(-0.10, 0.38, cosA);
  let y = THREE.MathUtils.lerp(rawY, Math.max(chinBottomY, rawY), frontChinWeight);
  let z = nzUnit * headD + occiputShift;

  if (cosA > 0.25) {
    const frontFlat = smoothstep(0.25, 0.92, cosA) * smoothstep(-0.50, 0.62, ny);
    z -= frontFlat * 0.0044;
  }

  if (cosA > 0.05 && ny < -0.08 && ny > -0.88) {
    const jawForward = smoothstep(0.05, 0.85, cosA) * gauss(ny + 0.58, 0, 0.22, 1);
    z += jawForward * (isF ? 0.0095 : 0.0145);
  }

  if (nzUnit > 0.18 && ny > 0.22 && ny < 0.82) {
    const foreMask = smoothstep(0.18, 0.78, nzUnit);
    z += foreMask * (0.0042 * gauss(ny - 0.48, 0, 0.24, 1));
  }

  const neckRx = isF ? 0.051 : 0.063;
  const neckRz = isF ? 0.053 : 0.062;
  const targetX = sinA * neckRx;
  const targetZ = cosA * neckRz - 0.012;

  if (cosA >= 0.15 && headT < 0.24) {
    const frontSubmental = 1 - smoothstep(0.0, 0.22, headT);
    const underChinFold = frontSubmental * (1 - smoothstep(0.20, 0.80, cosA) * 0.85);
    x = THREE.MathUtils.lerp(x, targetX, underChinFold);
    z = THREE.MathUtils.lerp(z, targetZ, underChinFold);
    y = THREE.MathUtils.lerp(y, chinBottomY + 0.006, underChinFold);
  } else if (cosA < 0.25 && headT < 0.40) {
    const backSide = smoothstep(0.25, -0.25, cosA);
    const napeBlend = (1 - smoothstep(0.0, 0.40, headT)) * backSide;
    x = THREE.MathUtils.lerp(x, targetX, napeBlend);
    z = THREE.MathUtils.lerp(z, targetZ, napeBlend);
    y = rawY - napeBlend * 0.010;
  }

  return { x, y, z, worldY: headCenterY + y, sinA, cosA, ny, headCenterY, headH, headW, headD };
}

// ===========================================================================
// 2. STYLIZED SEMI-REALISTIC PLANAR HEAD, NORMALIZED FACE, EARS & ZERO-CLIP EYES
// ===========================================================================
export function buildHeadAndFacePart(gender: Gender): SculptedPart {
  const part = createPartBuffer();
  const isF = gender === 'female';
  const j = getJointPositions(gender);
  const { headCenterY, headH, headW } = getHeadMetrics(gender);

  const rows = 68;
  const cols = 80;
  const baseVertex = part.positions.length / 3;

  for (let r = 0; r < rows; r++) {
    const headT = r / (rows - 1);

    for (let c = 0; c <= cols; c++) {
      const angle = ((c / cols) * 2 - 1) * Math.PI;
      const basePt = evaluateHeadBasePoint(gender, headT, angle);
      let { x, y, z } = basePt;
      const { cosA } = basePt;

      // ---------------------------------------------------------------------
      // 3. NORMALIZED STYLIZED FACIAL PLANES (Eye line centered cleanly, 0 clip!)
      // ---------------------------------------------------------------------
      let dJawX = 0;
      let dJawZ = 0;
      let dCheekX = 0;
      let dCheekY = 0;
      let dCheekZ = 0;
      let dEyeX = 0;
      let dEyeY = 0;
      let dEyeZ = 0;
      let dNoseX = 0;
      let dNoseZ = 0;
      let dLipY = 0;
      let dLipZ = 0;
      let dSmileX = 0;
      let dSmileY = 0;
      let dSmileZ = 0;
      let dBlinkY = 0;
      let dBlinkZ = 0;
      let dJawOpenY = 0;
      let dJawOpenZ = 0;
      let dFurrowX = 0;
      let dFurrowY = 0;
      let dFurrowZ = 0;
      let dRaiseY = 0;
      let dRaiseZ = 0;
      let dSadY = 0;
      let dSadZ = 0;

      if (cosA > 0.04) {
        const fMask = smoothstep(0.04, 0.42, cosA);
        const fx = x / headW;
        const fy = y / headH;
        const absFx = Math.abs(fx);

        // A. Crisp Supraorbital Brow Shelf & Nasion Step (matching SundaySundae & brian-oehm)
        const browShelf =
          (1 - smoothstep(0.40, 0.72, absFx)) * gauss(0, fy - 0.254, 1, 0.044);
        const glabella = gauss(fx, fy - 0.215, 0.11, 0.042);
        const nasionDip = gauss(fx, fy - 0.140, 0.085, 0.032);
        z +=
          fMask *
          (browShelf * (isF ? 0.0062 : 0.0095) +
            glabella * (isF ? 0.0022 : 0.0040) -
            nasionDip * 0.0028);

        // B. Zero-Clip Deep Stylized Eye Sockets with Protective Upper Lid Overhang
        const eyeFx0 = 0.365;
        const eyeFy0 = 0.095;
        const eyeHalfW = 0.195;
        const ex = (absFx - eyeFx0) / eyeHalfW;
        const arch = Math.max(0, 1 - ex * ex);
        const yUpper = eyeFy0 + 0.078 * arch;
        const yLower = eyeFy0 - 0.068 * arch;
        const slitMid = (yUpper + yLower) * 0.5;
        const slitHalf = Math.max(0.014, (yUpper - yLower) * 0.5);
        const dyNorm = (fy - slitMid) / slitHalf;

        const insideSlit =
          (1 - smoothstep(0.60, 0.98, Math.abs(dyNorm))) *
          (1 - smoothstep(0.70, 0.99, Math.abs(ex)));
        const orbitalBowl = gauss(absFx - eyeFx0, fy - eyeFy0, 0.23, 0.115);

        const upperLidRim =
          gauss(ex, fy - (yUpper + 0.011), 1.32, 0.048) * (1 - insideSlit * 0.72);
        const lowerLidRim =
          gauss(ex, fy - (yLower - 0.012), 1.30, 0.046) * (1 - insideSlit * 0.75);

        z -= fMask * (insideSlit * 0.0185 + orbitalBowl * 0.0045);
        z += fMask * (upperLidRim * 0.0135 + lowerLidRim * 0.0026);

        dEyeZ = fMask * (upperLidRim * 0.0022 + lowerLidRim * 0.0014 - insideSlit * 0.0020);
        dEyeY = fMask * (upperLidRim * 0.0028 - lowerLidRim * 0.0024);
        dEyeX = fMask * Math.sign(x || 1) * orbitalBowl * 0.0028;

        // C. Clean Angled Cheekbone Planes (adult definition, not chubby baby cheeks)
        const cheekBell = gauss(absFx - 0.54, fy - 0.010, 0.19, 0.088);
        const subCheekHollow = gauss(absFx - 0.53, fy + 0.240, 0.17, 0.105);
        z += fMask * (cheekBell * (isF ? 0.0040 : 0.0038) - subCheekHollow * (isF ? 0.0024 : 0.0038));
        x += fMask * Math.sign(x || 1) * (cheekBell * 0.0016 - subCheekHollow * (isF ? 0.0018 : 0.0028));

        dCheekX = fMask * Math.sign(x || 1) * cheekBell * 0.0065;
        dCheekY = fMask * cheekBell * 0.0035;
        dCheekZ = fMask * cheekBell * 0.0055;

        // D. Clean Sculpted Stylized Nose (straight bridge + crisp tip plane)
        const bridgeSpan = smoothstep(0.20, -0.105, fy) * (1 - smoothstep(-0.105, -0.175, fy));
        const noseBridge = Math.exp(-Math.pow(absFx / (isF ? 0.072 : 0.084), 2.4)) * bridgeSpan;
        const noseTip = gauss(fx, fy + 0.110, isF ? 0.080 : 0.090, 0.050);
        const alae = gauss(absFx - 0.122, fy + 0.122, 0.052, 0.032);
        const underNoseStep = gauss(fx, fy + 0.175, 0.11, 0.026);

        z +=
          fMask *
          (noseBridge * (isF ? 0.0120 : 0.0145) +
            noseTip * (isF ? 0.0124 : 0.0148) +
            alae * 0.0040 -
            underNoseStep * 0.0028);

        dNoseX = fMask * Math.sign(x || 1) * (alae * 0.005 + noseTip * 0.002);
        dNoseZ = fMask * (noseTip * 0.0048 + noseBridge * 0.0032);

        // E. Clean Stylized Neutral Mouth (centered at fy = -0.375)
        const mouthWidth = isF ? 0.255 : 0.265;
        const lipSpan = Math.exp(-Math.pow(absFx / mouthWidth, 2.4));
        const cupidDip = 1 - 0.18 * Math.exp(-Math.pow(fx / 0.048, 2));
        const upperLip = lipSpan * gauss(0, fy + 0.348, 1, 0.028) * cupidDip;
        const lipPart = lipSpan * gauss(0, fy + 0.375, 1, 0.011);
        const lowerLip = lipSpan * gauss(0, fy + 0.402, 1, 0.032);
        const mentolabial = gauss(fx, fy + 0.505, 0.20, 0.045);

        z +=
          fMask *
          (upperLip * 0.0042 -
            lipPart * 0.0014 +
            lowerLip * 0.0046 -
            mentolabial * 0.0028);

        dLipZ = fMask * (upperLip * 0.0045 + lowerLip * 0.005);
        dLipY = fMask * (upperLip * 0.0025 - lowerLip * 0.0028);

        // Smile test blendshape
        const mouthCorner = gauss(absFx - mouthWidth * 0.92, fy + 0.375, 0.10, 0.06);
        dSmileX = fMask * Math.sign(x || 1) * mouthCorner * 0.0055;
        dSmileY = fMask * (mouthCorner * 0.0065 + cheekBell * 0.0035);
        dSmileZ = fMask * (mouthCorner * 0.003 + cheekBell * 0.0025);

        // F. Crisp Stylized Horizontal Chin Shelf
        const chinBell =
          Math.exp(-Math.pow(absFx / (isF ? 0.195 : 0.285), isF ? 2.2 : 3.4)) *
          gauss(0, fy + 0.645, 1, 0.095);
        z += fMask * chinBell * (isF ? 0.0072 : 0.0112);

        const jawCorner = gauss(absFx - 0.58, fy + 0.42, 0.22, 0.18);
        dJawX = Math.sign(x || 1) * (jawCorner * 0.0090 + chinBell * 0.0045);
        dJawZ = fMask * (chinBell * 0.0045 + jawCorner * 0.0035);

        // G. Cinematic Facial Morphs (Blink, Jaw Open / Lip-Sync, Brow Furrow, Brow Raise, Sad Mouth)
        const blinkHoriz = 1 - smoothstep(0.68, 1.14, Math.abs(ex));
        const blinkCover =
          blinkHoriz *
          smoothstep(yLower - 0.030, yLower + 0.020, fy) *
          (1 - smoothstep(yUpper + 0.015, yUpper + 0.080, fy));
        dBlinkY = -fMask * blinkCover * 0.0145;
        dBlinkZ = fMask * (blinkHoriz * insideSlit * 0.0215 + blinkCover * 0.0032);

        const jawWMask = 1 - smoothstep(0.28, 0.74, absFx);
        const oralCavity =
          fMask *
          (1 - smoothstep(mouthWidth * 0.46, mouthWidth * 0.90, absFx)) *
          gauss(0, fy + 0.378, 1, 0.020);
        const hingeDrop =
          fMask *
          jawWMask *
          smoothstep(-0.362, -0.402, fy) *
          smoothstep(0.02, 0.14, headT);
        const upperLipLift = fMask * lipSpan * gauss(0, fy + 0.342, 1, 0.022) * 0.0024;
        dJawOpenY = upperLipLift - hingeDrop * 0.0185;
        dJawOpenZ = -oralCavity * 0.0145 - hingeDrop * 0.0052;

        // Strictly isolate brow zone above upper eyelid margin (fy > 0.195) so eye slits never warp
        const aboveLidMask = smoothstep(0.195, 0.232, fy) * (1 - smoothstep(0.32, 0.42, fy));
        const browInner = fMask * aboveLidMask * (1 - smoothstep(0.22, 0.50, absFx));
        dFurrowX = -Math.sign(x || 1) * browInner * 0.0068;
        dFurrowY = -browInner * 0.0102;
        dFurrowZ = browInner * 0.0042;

        const browArch = fMask * aboveLidMask * (1 - smoothstep(0.46, 0.80, absFx));
        dRaiseY = browArch * 0.0110 + fMask * upperLidRim * 0.0014;
        dRaiseZ = browArch * 0.0022;

        const sadCorner = fMask * gauss(absFx - mouthWidth * 0.84, fy + 0.378, 0.13, 0.068);
        dSadY = -sadCorner * 0.0105;
        dSadZ = -sadCorner * 0.0030;
      }

      const worldY = headCenterY + y;
      part.positions.push(x, worldY, z);

      // UV Quadrant 1: u in [0.04..0.46], v in [0.54..0.96]
      const u = 0.25 + (angle / Math.PI) * 0.21;
      const v = 0.54 + headT * 0.42;
      part.uvs.push(u, v);
      part.partTags.push('head');

      // Morph targets
      const craniumAtten = 1 - smoothstep(0.55, 0.9, headT);
      part.morphDeltas.body_slim.push(-x * 0.055 * craniumAtten, 0, -z * 0.04 * craniumAtten);
      part.morphDeltas.body_robust.push(x * 0.08 * craniumAtten, 0, z * 0.06 * craniumAtten);
      part.morphDeltas.face_jaw.push(dJawX, 0, dJawZ);
      part.morphDeltas.face_cheekbones.push(dCheekX, dCheekY, dCheekZ);
      part.morphDeltas.face_eyes.push(dEyeX, dEyeY, dEyeZ);
      part.morphDeltas.face_nose.push(dNoseX, 0, dNoseZ);
      part.morphDeltas.face_lips.push(0, dLipY, dLipZ);
      part.morphDeltas.expr_smile.push(dSmileX, dSmileY, dSmileZ);
      part.morphDeltas.expr_blink.push(0, dBlinkY, dBlinkZ);
      part.morphDeltas.expr_jaw_open.push(0, dJawOpenY, dJawOpenZ);
      part.morphDeltas.expr_brow_furrow.push(dFurrowX, dFurrowY, dFurrowZ);
      part.morphDeltas.expr_brow_raise.push(0, dRaiseY, dRaiseZ);
      part.morphDeltas.expr_mouth_sad.push(0, dSadY, dSadZ);
      part.morphDeltas.hand_grip_r.push(0, 0, 0);
    }
  }

  triangulateGrid(part.indices, baseVertex, rows, cols, true);

  // Clean Stylized Anatomical Ears (visible from front/3-4/side/back, tucked naturally at lobe)
  for (const side of [1, -1] as const) {
    const earRows = 16;
    const earCols = 20;
    const earStart = part.positions.length / 3;
    const earX = side * (isF ? 0.083 : 0.091);
    const earY = headCenterY - 0.002;
    const earZ = -0.013;
    const earH = isF ? 0.028 : 0.031;
    const earD = isF ? 0.016 : 0.018;

    for (let r = 0; r < earRows; r++) {
      const vt = r / (earRows - 1);
      const phi = (vt - 0.5) * Math.PI;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      for (let c = 0; c <= earCols; c++) {
        const theta = ((c / earCols) * 2 - 1) * Math.PI;
        const st = Math.sin(theta);
        const ct = Math.cos(theta);

        const lobeTaper = sp < 0 ? 1 - 0.30 * (-sp) : 1 + 0.12 * sp;
        let lx = cp * st * 0.0090 - (sp < -0.22 ? side * (-sp - 0.22) * 0.0032 : 0);
        let ly = sp * earH;
        let lz = cp * ct * earD * lobeTaper;

        const isOuter = side * lx > 0;
        if (isOuter) {
          const rNorm = Math.sqrt(sp * sp + ct * ct * 0.85);
          const conchaHollow = gauss(rNorm - 0.15, 0, 0.42, 1) * (ct > -0.35 ? 1 : 0.3);
          const helixRim = gauss(rNorm - 0.78, 0, 0.20, 1) * (ct < 0.55 || sp > -0.2 ? 1 : 0.2);
          const tragusBump = gauss(sp + 0.12, ct - 0.52, 0.26, 0.26);
          lx += side * (helixRim * 0.0020 + tragusBump * 0.0016 - conchaHollow * 0.0036);
        }

        const tilt = -0.24;
        const rotY = ly * Math.cos(tilt) - lz * Math.sin(tilt);
        const rotZ = ly * Math.sin(tilt) + lz * Math.cos(tilt);
        if (rotZ < 0) lx += side * (-rotZ * 0.28);

        part.positions.push(earX + lx, earY + rotY, earZ + rotZ);
        const isConcha = isOuter && sp * sp + ct * ct < 0.42;
        part.uvs.push(
          0.25 + ((side * (isConcha ? 1.48 : 1.32)) / Math.PI) * 0.21,
          0.54 + 0.48 * 0.42,
        );
        part.partTags.push('head');
        for (const name of MORPH_TARGET_NAMES) part.morphDeltas[name].push(0, 0, 0);
      }
    }
    triangulateGrid(part.indices, earStart, earRows, earCols, true);
  }

  // Zero-Clip Expressive Stylized Eyeballs (upper/outer sphere deeply tucked behind upper eyelid hood)
  for (const side of [1, -1] as const) {
    const eyeRows = 18;
    const eyeCols = 22;
    const eyeStart = part.positions.length / 3;
    const rEyeX = isF ? 0.0156 : 0.0160;
    const rEyeY = isF ? 0.0088 : 0.0086;
    const rEyeZ = 0.0080;
    const cx = side * j.eyeX;
    const cy = j.eyeY;
    const cz = j.eyeZ;
    const tag: MeshPartTag = side > 0 ? 'eyeL' : 'eyeR';

    for (let r = 0; r < eyeRows; r++) {
      const vt = r / (eyeRows - 1);
      const phi = (vt - 0.5) * Math.PI;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      for (let c = 0; c <= eyeCols; c++) {
        const theta = ((c / eyeCols) * 2 - 1) * Math.PI;
        const nx = cp * Math.sin(theta);
        const ny = sp;
        let nz = cp * Math.cos(theta);

        // Deeply tuck upper & outer eyeball rims strictly behind eyelid skin hood (0% clipping!)
        if (ny > 0.15 && nz > 0) {
          nz *= Math.max(0.08, 1 - (ny - 0.15) * 1.15);
        }
        if (Math.abs(nx) > 0.45 && nz > 0) {
          nz *= Math.max(0.12, 1 - (Math.abs(nx) - 0.45) * 0.95);
        }

        const curveBack = Math.max(0, side * nx) * 0.0028;
        part.positions.push(cx + nx * rEyeX, cy + ny * rEyeY, cz + nz * rEyeZ - curveBack);

        const u = 0.875 + nx * 0.095;
        const v = 0.125 + ny * 0.095;
        part.uvs.push(u, v);
        part.partTags.push(tag);

        for (const name of MORPH_TARGET_NAMES) {
          if (name === 'face_eyes') {
            part.morphDeltas[name].push(
              nx * rEyeX * 0.14 + side * 0.0014,
              ny * rEyeY * 0.14,
              nz * rEyeZ * 0.08,
            );
          } else {
            part.morphDeltas[name].push(0, 0, 0);
          }
        }
      }
    }
    triangulateGrid(part.indices, eyeStart, eyeRows, eyeCols, true);
  }

  return part;
}

// ===========================================================================
// Helper: Loft along a 3D spine with elliptical profiles + guaranteed outward normals
// ===========================================================================
export interface SplineStation {
  pos: THREE.Vector3;
  rx: number; // width along N
  ry: number; // thickness along B
  slimScale?: number;
  robustScale?: number;
}

export interface SplineMorphStation {
  pos: THREE.Vector3;
  rotQuat?: THREE.Quaternion;
}

export function appendSplineLoft(
  part: SculptedPart,
  stations: SplineStation[],
  cols: number,
  refUp: THREE.Vector3,
  tag: MeshPartTag,
  uvBounds: { uMin: number; uMax: number; vMin: number; vMax: number },
  capStart: boolean,
  capEnd: boolean,
  morphStations?: Partial<Record<MorphTargetName, SplineMorphStation[]>>,
): void {
  const baseVertex = part.positions.length / 3;
  const n = stations.length;

  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const prev = stations[Math.max(0, i - 1)].pos;
    const next = stations[Math.min(n - 1, i + 1)].pos;
    tangents.push(new THREE.Vector3().subVectors(next, prev).normalize());
  }

  const mVec = new THREE.Vector3();

  for (let r = 0; r < n; r++) {
    const st = stations[r];
    const T = tangents[r];
    // Orthonormal frame: N orthogonal to T, B = T x N => triangle (i00, i01, i10) has outward normal!
    const N = new THREE.Vector3().copy(refUp);
    if (Math.abs(N.dot(T)) > 0.92) N.set(1, 0, 0);
    N.addScaledVector(T, -N.dot(T)).normalize();
    const B = new THREE.Vector3().crossVectors(T, N).normalize();

    const t = r / (n - 1);
    const v = THREE.MathUtils.lerp(uvBounds.vMin, uvBounds.vMax, t);

    for (let c = 0; c <= cols; c++) {
      const frac = c / cols;
      const theta = frac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const ox = N.x * (cosT * st.rx) + B.x * (sinT * st.ry);
      const oy = N.y * (cosT * st.rx) + B.y * (sinT * st.ry);
      const oz = N.z * (cosT * st.rx) + B.z * (sinT * st.ry);

      const px = st.pos.x + ox;
      const py = st.pos.y + oy;
      const pz = st.pos.z + oz;

      part.positions.push(px, py, pz);
      part.uvs.push(THREE.MathUtils.lerp(uvBounds.uMin, uvBounds.uMax, frac), v);
      part.partTags.push(tag);

      const sS = st.slimScale ?? -0.11;
      const rS = st.robustScale ?? 0.16;
      for (const name of MORPH_TARGET_NAMES) {
        const custom = morphStations?.[name]?.[r];
        if (custom) {
          mVec.set(ox, oy, oz);
          if (custom.rotQuat) mVec.applyQuaternion(custom.rotQuat);
          part.morphDeltas[name].push(
            custom.pos.x + mVec.x - px,
            custom.pos.y + mVec.y - py,
            custom.pos.z + mVec.z - pz,
          );
        } else if (name === 'body_slim') {
          part.morphDeltas[name].push(ox * sS, oy * sS, oz * sS);
        } else if (name === 'body_robust') {
          part.morphDeltas[name].push(ox * rS, oy * rS, oz * rS);
        } else {
          part.morphDeltas[name].push(0, 0, 0);
        }
      }
    }
  }

  triangulateGrid(part.indices, baseVertex, n, cols, true);

  if (capStart) {
    const first = stations[0];
    const capIdx = part.positions.length / 3;
    appendCap(
      part,
      baseVertex,
      cols,
      first.pos.x,
      first.pos.y,
      first.pos.z,
      (uvBounds.uMin + uvBounds.uMax) * 0.5,
      uvBounds.vMin,
      tag,
      true,
    );
    if (morphStations) {
      for (const name of MORPH_TARGET_NAMES) {
        const custom = morphStations[name]?.[0];
        if (custom) {
          part.morphDeltas[name][capIdx * 3] = custom.pos.x - first.pos.x;
          part.morphDeltas[name][capIdx * 3 + 1] = custom.pos.y - first.pos.y;
          part.morphDeltas[name][capIdx * 3 + 2] = custom.pos.z - first.pos.z;
        }
      }
    }
  }
  if (capEnd) {
    const last = stations[n - 1];
    const capIdx = part.positions.length / 3;
    appendCap(
      part,
      baseVertex + (n - 1) * (cols + 1),
      cols,
      last.pos.x,
      last.pos.y,
      last.pos.z,
      (uvBounds.uMin + uvBounds.uMax) * 0.5,
      uvBounds.vMax,
      tag,
      false,
    );
    if (morphStations) {
      for (const name of MORPH_TARGET_NAMES) {
        const custom = morphStations[name]?.[n - 1];
        if (custom) {
          part.morphDeltas[name][capIdx * 3] = custom.pos.x - last.pos.x;
          part.morphDeltas[name][capIdx * 3 + 1] = custom.pos.y - last.pos.y;
          part.morphDeltas[name][capIdx * 3 + 2] = custom.pos.z - last.pos.z;
        }
      }
    }
  }
}

// ===========================================================================
// 3. ARMS & DETAILED SCULPTED 5-FINGERED HANDS IN RELAXED A-POSE
// ===========================================================================
export function getArmBasisAndStations(gender: Gender, side: 1 | -1) {
  const isF = gender === 'female';
  const j = getJointPositions(gender);
  const sx = side * j.shoulderX;
  const ex = side * j.elbowX;
  const wx = side * j.wristX;

  const sh = new THREE.Vector3(sx * 0.90, j.shoulderY - 0.013, j.shoulderZ);
  const shIn = new THREE.Vector3(sx * 0.56, j.shoulderY - 0.017, j.shoulderZ);
  const el = new THREE.Vector3(ex, j.elbowY, j.elbowZ);
  const wr = new THREE.Vector3(wx, j.wristY, j.wristZ);

  const foreDir = new THREE.Vector3().subVectors(wr, el).normalize();
  const lerpV = (a: THREE.Vector3, b: THREE.Vector3, t: number) =>
    new THREE.Vector3().lerpVectors(a, b, t);

  const armIn = lerpV(sh, el, 0.24);
  const bezierShoulder = (t: number) => {
    const inv = 1 - t;
    return new THREE.Vector3()
      .addScaledVector(shIn, inv * inv)
      .addScaledVector(sh, 2 * inv * t)
      .addScaledVector(armIn, t * t);
  };

  const scaleM = isF ? 0.88 : 1.0;

  const T = foreDir.clone().normalize();
  const palmFaceTarget = new THREE.Vector3(-side * 0.88, -0.26, 0.39).normalize();
  const N_palm = palmFaceTarget.clone().addScaledVector(T, -palmFaceTarget.dot(T)).normalize();
  const B_right = new THREE.Vector3().crossVectors(T, N_palm).normalize();
  const B_radial = B_right.z >= 0 ? B_right.clone() : B_right.clone().negate();

  const armStations: SplineStation[] = [
    { pos: bezierShoulder(0.0), rx: 0.048 * scaleM, ry: 0.050 * scaleM, slimScale: -0.04, robustScale: 0.06 },
    { pos: bezierShoulder(0.28), rx: 0.055 * scaleM, ry: 0.059 * scaleM, slimScale: -0.06, robustScale: 0.10 },
    { pos: bezierShoulder(0.56), rx: 0.058 * scaleM, ry: 0.063 * scaleM, slimScale: -0.08, robustScale: 0.13 },
    { pos: bezierShoulder(0.82), rx: 0.057 * scaleM, ry: 0.061 * scaleM, slimScale: -0.09, robustScale: 0.14 },
    { pos: armIn, rx: 0.056 * scaleM, ry: 0.060 * scaleM },
    { pos: lerpV(sh, el, 0.55), rx: 0.053 * scaleM, ry: 0.056 * scaleM },
    { pos: lerpV(sh, el, 0.86), rx: 0.049 * scaleM, ry: 0.051 * scaleM },
    { pos: el, rx: 0.047 * scaleM, ry: 0.049 * scaleM },
    { pos: lerpV(el, wr, 0.25), rx: 0.052 * scaleM, ry: 0.054 * scaleM },
    { pos: lerpV(el, wr, 0.62), rx: 0.042 * scaleM, ry: 0.045 * scaleM },
    { pos: wr, rx: 0.029 * scaleM, ry: 0.036 * scaleM, slimScale: -0.05, robustScale: 0.08 },
  ];

  const fingerSpecs: Array<{
    bOff: number;
    tOff: number;
    len: number;
    r: number;
    splay: number;
    curl: number;
  }> = [
    { bOff: 0.029 * scaleM, tOff: 0.002 * scaleM, len: 0.072 * scaleM, r: 0.0114 * scaleM, splay: 0.055, curl: 0.18 },
    { bOff: 0.010 * scaleM, tOff: 0.005 * scaleM, len: 0.080 * scaleM, r: 0.0118 * scaleM, splay: 0.005, curl: 0.24 },
    { bOff: -0.010 * scaleM, tOff: 0.001 * scaleM, len: 0.074 * scaleM, r: 0.0110 * scaleM, splay: -0.040, curl: 0.30 },
    { bOff: -0.028 * scaleM, tOff: -0.007 * scaleM, len: 0.058 * scaleM, r: 0.0098 * scaleM, splay: -0.095, curl: 0.37 },
  ];

  return {
    isF,
    scaleM,
    shIn,
    sh,
    armIn,
    el,
    wr,
    T,
    palmFaceTarget,
    N_palm,
    B_right,
    B_radial,
    armStations,
    fingerSpecs,
  };
}

export function buildArmAndHandPart(gender: Gender, side: 1 | -1): SculptedPart {
  const part = createPartBuffer();
  const tag: MeshPartTag = side > 0 ? 'armL' : 'armR';
  const {
    scaleM,
    wr,
    T,
    palmFaceTarget,
    N_palm,
    B_right,
    B_radial,
    armStations,
    fingerSpecs,
  } = getArmBasisAndStations(gender, side);

  appendSplineLoft(
    part,
    armStations,
    20,
    palmFaceTarget,
    tag,
    { uMin: 0.08, uMax: 0.42, vMin: 0.25, vMax: 0.44 },
    true,
    false,
  );

  // 2. Sculpted Anatomical Palm
  const palmRows = 12;
  const palmCols = 22;
  const palmBaseIdx = part.positions.length / 3;
  const palmLen = 0.090 * scaleM;
  const radialSign = B_right.z >= 0 ? 1 : -1;

  for (let r = 0; r < palmRows; r++) {
    const pt = r / (palmRows - 1);
    const along = (-0.006 + pt * 0.096) * scaleM;
    const halfW =
      pt < 0.78
        ? THREE.MathUtils.lerp(0.034, 0.047, smoothstep(0.0, 0.78, pt)) * scaleM
        : THREE.MathUtils.lerp(0.047, 0.044, smoothstep(0.78, 1.0, pt)) * scaleM;
    const halfThick =
      pt < 0.35
        ? THREE.MathUtils.lerp(0.025, 0.0225, pt / 0.35) * scaleM
        : THREE.MathUtils.lerp(0.0225, 0.0180, smoothstep(0.35, 1.0, pt)) * scaleM;

    for (let c = 0; c <= palmCols; c++) {
      const frac = c / palmCols;
      const theta = frac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const wNorm = sinT * radialSign;

      const sq = Math.pow(Math.abs(cosT), 1.35) + Math.pow(Math.abs(sinT), 1.35);
      const squircle = sq > 1e-4 ? 1 / Math.pow(sq, 0.25) : 1.0;

      let nOff = cosT * halfThick * squircle;
      const bOff = sinT * halfW * squircle;

      if (cosT > 0.1) {
        const thenar = gauss(wNorm - 0.58, pt - 0.36, 0.36, 0.28) * 0.0075 * scaleM;
        const hypothenar = gauss(wNorm + 0.62, pt - 0.42, 0.30, 0.30) * 0.0048 * scaleM;
        const palmHollow = gauss(wNorm, pt - 0.54, 0.40, 0.24) * 0.0020 * scaleM;
        nOff += (thenar + hypothenar - palmHollow) * cosT;
      } else if (cosT < -0.1 && pt > 0.70) {
        const kWave = Math.pow(Math.max(0, Math.cos((wNorm * 4.0) * Math.PI * 0.5)), 2);
        nOff -= gauss(pt - 0.88, 0, 0.12, 1) * (-cosT) * kWave * 0.0032 * scaleM;
      }

      const archExtend =
        pt > 0.45
          ? smoothstep(0.45, 1.0, pt) * (0.005 * wNorm - 0.006 * Math.max(0, -wNorm)) * scaleM
          : 0;
      const cupCurve = -0.003 * (1 - wNorm * wNorm) * smoothstep(0.3, 1.0, pt) * scaleM;

      const p = wr
        .clone()
        .addScaledVector(T, along + archExtend)
        .addScaledVector(N_palm, nOff + cupCurve)
        .addScaledVector(B_right, bOff);

      part.positions.push(p.x, p.y, p.z);
      part.uvs.push(
        THREE.MathUtils.lerp(0.10, 0.38, frac),
        cosT > 0.3 ? 0.14 : 0.28,
      );
      part.partTags.push(tag);

      for (const name of MORPH_TARGET_NAMES) {
        if (name === 'body_slim') {
          part.morphDeltas[name].push(-N_palm.x * nOff * 0.05, -N_palm.y * nOff * 0.05, -N_palm.z * nOff * 0.05);
        } else if (name === 'body_robust') {
          part.morphDeltas[name].push(N_palm.x * nOff * 0.08, N_palm.y * nOff * 0.08, N_palm.z * nOff * 0.08);
        } else {
          part.morphDeltas[name].push(0, 0, 0);
        }
      }
    }
  }

  triangulateGrid(part.indices, palmBaseIdx, palmRows, palmCols, true);
  const palmEndCenter = wr.clone().addScaledVector(T, palmLen);
  appendCap(
    part,
    palmBaseIdx + (palmRows - 1) * (palmCols + 1),
    palmCols,
    palmEndCenter.x,
    palmEndCenter.y,
    palmEndCenter.z,
    0.24,
    0.24,
    tag,
    false,
  );

  // 3. Four Articulated Anatomical Fingers
  const armBasis = getArmBasisAndStations(gender, side);
  for (let fi = 0; fi < fingerSpecs.length; fi++) {
    const f = fingerSpecs[fi];
    const fDir = T.clone().addScaledVector(B_radial, f.splay).normalize();
    const mcp = wr
      .clone()
      .addScaledVector(T, 0.082 * scaleM + f.tOff)
      .addScaledVector(B_radial, f.bOff)
      .addScaledVector(N_palm, -0.001 * scaleM);

    const pProxMid = mcp.clone().addScaledVector(fDir, f.len * 0.23).addScaledVector(N_palm, f.len * f.curl * 0.06);
    const pip = mcp.clone().addScaledVector(fDir, f.len * 0.45).addScaledVector(N_palm, f.len * f.curl * 0.24);
    const pMidShaft = pip.clone().addScaledVector(fDir, f.len * 0.16).addScaledVector(N_palm, f.len * f.curl * 0.22);
    const dip = pip.clone().addScaledVector(fDir, f.len * 0.32).addScaledVector(N_palm, f.len * f.curl * 0.44);
    const pDist = dip.clone().addScaledVector(fDir, f.len * 0.14).addScaledVector(N_palm, f.len * f.curl * 0.28);
    const tip = dip.clone().addScaledVector(fDir, f.len * 0.23).addScaledVector(N_palm, f.len * f.curl * 0.44);

    const fingerMorph =
      side === -1 ? { hand_grip_r: computeFingerGripMorph(armBasis, fi) } : undefined;

    const fingerTag = (side > 0 ? `fingerL_${fi}` : `fingerR_${fi}`) as MeshPartTag;

    appendSplineLoft(
      part,
      [
        { pos: mcp, rx: f.r * 1.08, ry: f.r * 1.06, slimScale: -0.03, robustScale: 0.05 },
        { pos: pProxMid, rx: f.r * 0.98, ry: f.r * 0.98, slimScale: -0.03, robustScale: 0.05 },
        { pos: pip, rx: f.r * 1.02, ry: f.r * 1.00, slimScale: -0.03, robustScale: 0.05 },
        { pos: pMidShaft, rx: f.r * 0.90, ry: f.r * 0.92, slimScale: -0.03, robustScale: 0.05 },
        { pos: dip, rx: f.r * 0.92, ry: f.r * 0.91, slimScale: -0.03, robustScale: 0.05 },
        { pos: pDist, rx: f.r * 0.86, ry: f.r * 0.88, slimScale: -0.03, robustScale: 0.05 },
        { pos: tip, rx: f.r * 0.68, ry: f.r * 0.72, slimScale: -0.03, robustScale: 0.05 },
      ],
      12,
      palmFaceTarget,
      fingerTag,
      { uMin: 0.12, uMax: 0.36, vMin: 0.26, vMax: 0.36 },
      true,
      true,
      fingerMorph,
    );
  }

  // 4. Sculpted Anatomical Thumb
  const thumbRoot = wr
    .clone()
    .addScaledVector(T, 0.018 * scaleM)
    .addScaledVector(B_radial, 0.023 * scaleM)
    .addScaledVector(N_palm, 0.006 * scaleM);
  const thumbDir1 = T.clone().multiplyScalar(0.74).addScaledVector(B_radial, 0.58).addScaledVector(N_palm, 0.33).normalize();
  const thumbDir2 = T.clone().multiplyScalar(0.88).addScaledVector(B_radial, 0.28).addScaledVector(N_palm, 0.38).normalize();

  const thumbMcp = thumbRoot.clone().addScaledVector(thumbDir1, 0.031 * scaleM);
  const thumbIp = thumbMcp.clone().addScaledVector(thumbDir1, 0.024 * scaleM).addScaledVector(thumbDir2, 0.007 * scaleM);
  const thumbDist = thumbIp.clone().addScaledVector(thumbDir2, 0.015 * scaleM);
  const thumbTip = thumbIp.clone().addScaledVector(thumbDir2, 0.026 * scaleM);

  const thumbMorph =
    side === -1 ? { hand_grip_r: computeThumbGripMorph(armBasis) } : undefined;

  const thumbTag = (side > 0 ? 'fingerL_4' : 'fingerR_4') as MeshPartTag;

  appendSplineLoft(
    part,
    [
      { pos: thumbRoot, rx: 0.0176 * scaleM, ry: 0.0168 * scaleM, slimScale: -0.03, robustScale: 0.05 },
      { pos: thumbMcp, rx: 0.0148 * scaleM, ry: 0.0145 * scaleM, slimScale: -0.03, robustScale: 0.05 },
      { pos: thumbIp, rx: 0.0130 * scaleM, ry: 0.0130 * scaleM, slimScale: -0.03, robustScale: 0.05 },
      { pos: thumbDist, rx: 0.0116 * scaleM, ry: 0.0118 * scaleM, slimScale: -0.03, robustScale: 0.05 },
      { pos: thumbTip, rx: 0.0082 * scaleM, ry: 0.0088 * scaleM, slimScale: -0.03, robustScale: 0.05 },
    ],
    12,
    palmFaceTarget,
    thumbTag,
    { uMin: 0.12, uMax: 0.36, vMin: 0.26, vMax: 0.36 },
    true,
    true,
    thumbMorph,
  );

  return part;
}

export function computeFingerGripMorph(
  basis: ReturnType<typeof getArmBasisAndStations>,
  fingerIdx: number,
): SplineMorphStation[] {
  const { scaleM, wr, T, N_palm, B_right, B_radial, fingerSpecs } = basis;
  const f = fingerSpecs[fingerIdx];
  const fDir = T.clone().addScaledVector(B_radial, f.splay * 0.30).normalize();
  const mcp = wr
    .clone()
    .addScaledVector(T, 0.082 * scaleM + f.tOff)
    .addScaledVector(B_radial, f.bOff)
    .addScaledVector(N_palm, 0.001 * scaleM);

  const flex1 = fingerIdx === 0 ? 1.24 : 1.36;
  const flex2 = fingerIdx === 0 ? 1.18 : 1.26;
  const flex3 = fingerIdx === 0 ? 0.88 : 0.98;

  const q0 = new THREE.Quaternion();
  const q1Mid = new THREE.Quaternion().setFromAxisAngle(B_right, flex1 * 0.55);
  const q1 = new THREE.Quaternion().setFromAxisAngle(B_right, flex1);
  const q2Mid = new THREE.Quaternion().setFromAxisAngle(B_right, flex1 + flex2 * 0.55);
  const q2 = new THREE.Quaternion().setFromAxisAngle(B_right, flex1 + flex2);
  const q3Mid = new THREE.Quaternion().setFromAxisAngle(B_right, flex1 + flex2 + flex3 * 0.55);
  const q3 = new THREE.Quaternion().setFromAxisAngle(B_right, flex1 + flex2 + flex3);

  const dir1 = fDir.clone().applyQuaternion(q1);
  const dir2 = fDir.clone().applyQuaternion(q2);
  const dir3 = fDir.clone().applyQuaternion(q3);

  const pProxMid = mcp.clone().addScaledVector(fDir.clone().applyQuaternion(q1Mid), f.len * 0.23);
  const pip = mcp.clone().addScaledVector(dir1, f.len * 0.45);
  const pMidShaft = pip.clone().addScaledVector(fDir.clone().applyQuaternion(q2Mid), f.len * 0.16);
  const dip = pip.clone().addScaledVector(dir2, f.len * 0.32);
  const pDist = dip.clone().addScaledVector(fDir.clone().applyQuaternion(q3Mid), f.len * 0.14);
  const tip = dip.clone().addScaledVector(dir3, f.len * 0.23);

  return [
    { pos: mcp, rotQuat: q0 },
    { pos: pProxMid, rotQuat: q1Mid },
    { pos: pip, rotQuat: q1 },
    { pos: pMidShaft, rotQuat: q2Mid },
    { pos: dip, rotQuat: q2 },
    { pos: pDist, rotQuat: q3Mid },
    { pos: tip, rotQuat: q3 },
  ];
}

export function computeThumbGripMorph(
  basis: ReturnType<typeof getArmBasisAndStations>,
): SplineMorphStation[] {
  const { scaleM, wr, T, N_palm, B_radial } = basis;
  const restDir1 = T.clone().multiplyScalar(0.74).addScaledVector(B_radial, 0.58).addScaledVector(N_palm, 0.33).normalize();
  const restDir2 = T.clone().multiplyScalar(0.88).addScaledVector(B_radial, 0.28).addScaledVector(N_palm, 0.38).normalize();

  const gDir1 = T.clone().multiplyScalar(0.76).addScaledVector(B_radial, 0.24).addScaledVector(N_palm, 0.60).normalize();
  const gDir2 = T.clone().multiplyScalar(0.56).addScaledVector(B_radial, -0.70).addScaledVector(N_palm, 0.44).normalize();

  const thumbRoot = wr
    .clone()
    .addScaledVector(T, 0.018 * scaleM)
    .addScaledVector(B_radial, 0.023 * scaleM)
    .addScaledVector(N_palm, 0.006 * scaleM);
  const thumbMcp = thumbRoot.clone().addScaledVector(gDir1, 0.031 * scaleM);
  const thumbIp = thumbMcp.clone().addScaledVector(gDir1, 0.021 * scaleM).addScaledVector(gDir2, 0.010 * scaleM);
  const thumbDist = thumbIp.clone().addScaledVector(gDir2, 0.015 * scaleM);
  const thumbTip = thumbIp.clone().addScaledVector(gDir2, 0.026 * scaleM);

  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion().setFromUnitVectors(restDir1, gDir1);
  const qMid = q1.clone().slerp(new THREE.Quaternion().setFromUnitVectors(restDir2, gDir2), 0.45);
  const q2 = new THREE.Quaternion().setFromUnitVectors(restDir2, gDir2);

  return [
    { pos: thumbRoot, rotQuat: q0 },
    { pos: thumbMcp, rotQuat: q1 },
    { pos: thumbIp, rotQuat: qMid },
    { pos: thumbDist, rotQuat: q2 },
    { pos: thumbTip, rotQuat: q2 },
  ];
}

// ===========================================================================
// 4. LEGS & ANATOMICAL FEET (Seated flat at y = 0.000)
// ===========================================================================
export function getLegSplineStations(gender: Gender, side: 1 | -1): SplineStation[] {
  const isF = gender === 'female';
  const j = getJointPositions(gender);
  const hx = side * j.hipX;
  const kx = side * j.kneeX;
  const ax = side * j.ankleX;

  return isF
    ? [
        { pos: new THREE.Vector3(hx * 0.76, j.hipY + 0.015, -0.005), rx: 0.070, ry: 0.072 },
        { pos: new THREE.Vector3(hx * 0.93, j.hipY - 0.08, 0.002), rx: 0.082, ry: 0.082 },
        { pos: new THREE.Vector3(THREE.MathUtils.lerp(hx, kx, 0.45), 0.68, 0.01), rx: 0.072, ry: 0.068 },
        { pos: new THREE.Vector3(kx, j.kneeY + 0.04, 0.014), rx: 0.056, ry: 0.054 },
        { pos: new THREE.Vector3(kx, j.kneeY, 0.012), rx: 0.052, ry: 0.050 },
        { pos: new THREE.Vector3(ax, 0.34, -0.012), rx: 0.056, ry: 0.052 },
        { pos: new THREE.Vector3(ax, 0.20, -0.014), rx: 0.043, ry: 0.040 },
        { pos: new THREE.Vector3(ax, j.ankleY + 0.02, -0.008), rx: 0.036, ry: 0.034, slimScale: -0.05, robustScale: 0.08 },
        { pos: new THREE.Vector3(ax, j.ankleY - 0.028, -0.002), rx: 0.035, ry: 0.034, slimScale: -0.04, robustScale: 0.07 },
      ]
    : [
        { pos: new THREE.Vector3(hx * 0.76, j.hipY + 0.015, -0.005), rx: 0.074, ry: 0.075 },
        { pos: new THREE.Vector3(hx * 0.94, j.hipY - 0.09, 0.004), rx: 0.086, ry: 0.086 },
        { pos: new THREE.Vector3(THREE.MathUtils.lerp(hx, kx, 0.45), 0.71, 0.012), rx: 0.078, ry: 0.074 },
        { pos: new THREE.Vector3(kx, j.kneeY + 0.045, 0.015), rx: 0.060, ry: 0.058 },
        { pos: new THREE.Vector3(kx, j.kneeY, 0.012), rx: 0.056, ry: 0.054 },
        { pos: new THREE.Vector3(ax, 0.35, -0.014), rx: 0.062, ry: 0.057 },
        { pos: new THREE.Vector3(ax, 0.21, -0.015), rx: 0.046, ry: 0.043 },
        { pos: new THREE.Vector3(ax, j.ankleY + 0.02, -0.008), rx: 0.039, ry: 0.037, slimScale: -0.05, robustScale: 0.08 },
        { pos: new THREE.Vector3(ax, j.ankleY - 0.028, -0.002), rx: 0.038, ry: 0.037, slimScale: -0.04, robustScale: 0.07 },
      ];
}

export function getFootMetrics(gender: Gender, side: 1 | -1) {
  const isF = gender === 'female';
  const j = getJointPositions(gender);
  const ax = side * j.ankleX;
  const footLen = isF ? 0.215 : 0.238;
  const zHeel = -0.052;
  const footW = isF ? 0.041 : 0.045;
  const toeYaw = side * 0.03;
  return { isF, ax, ankleY: j.ankleY, footLen, zHeel, footW, toeYaw };
}

export function evaluateFootSurfacePoint(
  gender: Gender,
  side: 1 | -1,
  ft: number,
  theta: number,
  radialOffset = 0,
) {
  const { ax, footLen, zHeel, footW, toeYaw } = getFootMetrics(gender, side);
  const zLocal = zHeel + ft * footLen;
  const wProfile =
    ft < 0.2
      ? THREE.MathUtils.lerp(0.62, 0.72, ft / 0.2)
      : ft < 0.7
        ? THREE.MathUtils.lerp(0.72, 1.0, (ft - 0.2) / 0.5)
        : Math.max(0.28, Math.cos(((ft - 0.7) / 0.3) * (Math.PI * 0.44)));

  const hTop =
    ft < 0.25
      ? THREE.MathUtils.lerp(0.052, 0.074, ft / 0.25)
      : THREE.MathUtils.lerp(0.074, 0.018, smoothstep(0.25, 1.0, ft));

  const archLift = gauss(ft - 0.42, 0, 0.14, 1) * 0.008;
  const rx = footW * wProfile + radialOffset;
  const xCenter = ax + zLocal * Math.sin(toeYaw);

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const medialBias = -side * sinT * 0.008 * smoothstep(0.55, 1.0, ft);
  const lx = sinT * rx;
  let ly: number;
  if (cosT >= 0) {
    ly = cosT * (hTop + radialOffset);
  } else {
    const soleFlat = 1 - Math.pow(-cosT, 0.55);
    ly = soleFlat * 0.008 + archLift * (sinT * side < 0 ? 1 : 0.15);
  }

  const xW = xCenter + lx * Math.cos(toeYaw);
  const zW = zLocal + medialBias - lx * Math.sin(toeYaw) + (ft > 0.85 ? radialOffset * (ft - 0.85) * 4 : 0) - (ft < 0.12 ? radialOffset * (0.12 - ft) * 4 : 0);
  const yW = Math.max(0, ly);

  return { x: xW, y: yW, z: zW, lx, rx, hTop, cosT, sinT, xCenter, zLocal, toeYaw };
}

export function buildLegAndFootPart(gender: Gender, side: 1 | -1): SculptedPart {
  const part = createPartBuffer();
  const tag: MeshPartTag = side > 0 ? 'legL' : 'legR';
  const legStations = getLegSplineStations(gender, side);
  const { ax, footLen, zHeel, toeYaw } = getFootMetrics(gender, side);

  appendSplineLoft(
    part,
    legStations,
    20,
    new THREE.Vector3(0, 0, 1),
    tag,
    { uMin: 0.08, uMax: 0.42, vMin: 0.25, vMax: 0.44 },
    true,
    false,
  );

  // Sculpted Anatomical Foot resting flat on y = 0.000
  const footCols = 20;
  const footLenSteps = 10;
  const fBase = part.positions.length / 3;

  for (let r = 0; r < footLenSteps; r++) {
    const ft = r / (footLenSteps - 1);
    for (let c = 0; c <= footCols; c++) {
      const theta = ((c / footCols) * 2 - 1) * Math.PI;
      const fp = evaluateFootSurfacePoint(gender, side, ft, theta, 0);

      part.positions.push(fp.x, fp.y, fp.z);
      part.uvs.push(
        THREE.MathUtils.lerp(0.08, 0.22, c / footCols),
        0.30,
      );
      part.partTags.push(tag);
      for (const name of MORPH_TARGET_NAMES) {
        if (name === 'body_slim') part.morphDeltas[name].push(-fp.lx * 0.05, 0, 0);
        else if (name === 'body_robust') part.morphDeltas[name].push(fp.lx * 0.07, 0, 0);
        else part.morphDeltas[name].push(0, 0, 0);
      }
    }
  }

  for (let r = 0; r < footLenSteps - 1; r++) {
    for (let c = 0; c < footCols; c++) {
      const i00 = fBase + r * (footCols + 1) + c;
      const i01 = fBase + r * (footCols + 1) + c + 1;
      const i10 = fBase + (r + 1) * (footCols + 1) + c;
      const i11 = fBase + (r + 1) * (footCols + 1) + c + 1;
      part.indices.push(i00, i10, i01);
      part.indices.push(i01, i10, i11);
    }
  }

  appendCap(part, fBase, footCols, ax, 0.024, zHeel, 0.15, 0.3, tag, false);
  appendCap(
    part,
    fBase + (footLenSteps - 1) * (footCols + 1),
    footCols,
    ax + (zHeel + footLen) * Math.sin(toeYaw),
    0.01,
    zHeel + footLen,
    0.15,
    0.30,
    tag,
    true,
  );

  return part;
}
