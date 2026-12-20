import * as THREE from 'three';
import {
  createPartBuffer,
  evaluateFootSurfacePoint,
  evaluateTorsoSurfacePoint,
  getArmBasisAndStations,
  getHeadMetrics,
  getLegSplineStations,
  SculptedPart,
  smoothstep,
  triangulateGrid,
} from './anatomy';
import { CLOTHING_UV_RECTS } from './atlas';
import { getJointPositions } from './rig';
import { ClothingLoadout, ClothingSlotKey, Gender, MORPH_TARGET_NAMES } from './types';

function emptyClothingMap(): Record<ClothingSlotKey, SculptedPart | null> {
  return {
    shirt: null,
    jacket: null,
    vest: null,
    pants: null,
    skirt: null,
    shoes: null,
    gloves: null,
    hat: null,
    accessories: null,
  };
}

function appendTorsoShell(
  part: SculptedPart,
  gender: Gender,
  tMin: number,
  tMax: number,
  radialOff: number,
  slot: ClothingSlotKey,
): void {
  const uv = CLOTHING_UV_RECTS[slot];
  const rows = 18;
  const cols = 32;
  const baseVertex = part.positions.length / 3;

  for (let r = 0; r < rows; r++) {
    const rt = r / (rows - 1);
    const t = THREE.MathUtils.lerp(tMin, tMax, rt);
    for (let c = 0; c <= cols; c++) {
      const frac = c / cols;
      const angle = (frac * 2 - 1) * Math.PI;
      const pt = evaluateTorsoSurfacePoint(gender, t, angle, radialOff, { bridgeChestHollows: true });
      part.positions.push(pt.x, pt.y, pt.z);
      part.uvs.push(
        THREE.MathUtils.lerp(uv.uMin, uv.uMax, frac),
        THREE.MathUtils.lerp(uv.vMin, uv.vMax, rt),
      );
      part.partTags.push('torso');
      for (const name of MORPH_TARGET_NAMES) {
        if (name === 'body_slim') part.morphDeltas[name].push(...pt.slimDelta);
        else if (name === 'body_robust') part.morphDeltas[name].push(...pt.robustDelta);
        else part.morphDeltas[name].push(0, 0, 0);
      }
    }
  }
  triangulateGrid(part.indices, baseVertex, rows, cols, true);
}

function appendArmSleeves(
  part: SculptedPart,
  gender: Gender,
  maxStationFrac: number,
  radialOff: number,
  slot: ClothingSlotKey,
): void {
  const uv = CLOTHING_UV_RECTS[slot];
  for (const side of [1, -1] as const) {
    const ab = getArmBasisAndStations(gender, side);
    const stations = ab.armStations;
    const endIdx = Math.max(2, Math.round((stations.length - 1) * maxStationFrac));
    const cols = 16;
    const baseVertex = part.positions.length / 3;

    for (let r = 0; r <= endIdx; r++) {
      const st = stations[r];
      const next = stations[Math.min(stations.length - 1, r + 1)];
      const prev = stations[Math.max(0, r - 1)];
      const tan = new THREE.Vector3().subVectors(next.pos, prev.pos).normalize();
      const sideV = new THREE.Vector3().crossVectors(tan, ab.palmFaceTarget).normalize();
      const upV = new THREE.Vector3().crossVectors(sideV, tan).normalize();

      for (let c = 0; c <= cols; c++) {
        const frac = c / cols;
        const th = frac * Math.PI * 2;
        const cosT = Math.cos(th);
        const sinT = Math.sin(th);
        const rx = st.rx + radialOff;
        const ry = st.ry + radialOff;
        const p = st.pos.clone().addScaledVector(sideV, cosT * rx).addScaledVector(upV, sinT * ry);
        part.positions.push(p.x, p.y, p.z);
        part.uvs.push(
          THREE.MathUtils.lerp(uv.uMin, uv.uMax, frac),
          THREE.MathUtils.lerp(uv.vMin, uv.vMax, r / Math.max(1, endIdx)),
        );
        part.partTags.push(side > 0 ? 'armL' : 'armR');
        for (const name of MORPH_TARGET_NAMES) {
          part.morphDeltas[name].push(0, 0, 0);
        }
      }
    }
    triangulateGrid(part.indices, baseVertex, endIdx + 1, cols, true);
  }
}

function appendPantsLegs(
  part: SculptedPart,
  gender: Gender,
  isShorts: boolean,
  radialOff: number,
  slot: ClothingSlotKey,
): void {
  const uv = CLOTHING_UV_RECTS[slot];
  for (const side of [1, -1] as const) {
    const stations = getLegSplineStations(gender, side);
    const endIdx = isShorts ? 3 : stations.length - 2;
    const cols = 18;
    const baseVertex = part.positions.length / 3;

    for (let r = 0; r <= endIdx; r++) {
      const st = stations[r];
      const rx = st.rx + radialOff;
      const ry = st.ry + radialOff;
      for (let c = 0; c <= cols; c++) {
        const frac = c / cols;
        const th = frac * Math.PI * 2;
        const px = st.pos.x + Math.sin(th) * rx;
        const pz = st.pos.z + Math.cos(th) * ry;
        part.positions.push(px, st.pos.y, pz);
        part.uvs.push(
          THREE.MathUtils.lerp(uv.uMin, uv.uMax, frac),
          THREE.MathUtils.lerp(uv.vMin, uv.vMax, r / Math.max(1, endIdx)),
        );
        part.partTags.push(side > 0 ? 'legL' : 'legR');
        for (const name of MORPH_TARGET_NAMES) {
          part.morphDeltas[name].push(0, 0, 0);
        }
      }
    }
    triangulateGrid(part.indices, baseVertex, endIdx + 1, cols, true);
  }
}

function appendShoes(
  part: SculptedPart,
  gender: Gender,
  radialOff: number,
  slot: ClothingSlotKey,
): void {
  const uv = CLOTHING_UV_RECTS[slot];
  const rows = 12;
  const cols = 16;
  for (const side of [1, -1] as const) {
    const baseVertex = part.positions.length / 3;
    for (let r = 0; r < rows; r++) {
      const ft = r / (rows - 1);
      for (let c = 0; c <= cols; c++) {
        const frac = c / cols;
        const theta = (frac * 2 - 1) * Math.PI;
        const pt = evaluateFootSurfacePoint(gender, side, ft, theta, radialOff);
        part.positions.push(pt.x, pt.y, pt.z);
        part.uvs.push(
          THREE.MathUtils.lerp(uv.uMin, uv.uMax, frac),
          THREE.MathUtils.lerp(uv.vMin, uv.vMax, ft),
        );
        part.partTags.push(side > 0 ? 'legL' : 'legR');
        for (const name of MORPH_TARGET_NAMES) {
          part.morphDeltas[name].push(0, 0, 0);
        }
      }
    }
    triangulateGrid(part.indices, baseVertex, rows, cols, true);
  }
}

function appendHatDome(
  part: SculptedPart,
  gender: Gender,
  slot: ClothingSlotKey,
): void {
  const uv = CLOTHING_UV_RECTS[slot];
  const { headCenterY, headH, headW, headD } = getHeadMetrics(gender);
  const rows = 8;
  const cols = 20;
  const baseVertex = part.positions.length / 3;

  for (let r = 0; r < rows; r++) {
    const rt = r / (rows - 1);
    const phi = THREE.MathUtils.lerp(0.28, Math.PI * 0.49, rt);
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    for (let c = 0; c <= cols; c++) {
      const frac = c / cols;
      const th = (frac * 2 - 1) * Math.PI;
      part.positions.push(
        Math.sin(th) * cp * (headW + 0.014),
        headCenterY + sp * (headH + 0.016),
        Math.cos(th) * cp * (headD + 0.014),
      );
      part.uvs.push(
        THREE.MathUtils.lerp(uv.uMin, uv.uMax, frac),
        THREE.MathUtils.lerp(uv.vMin, uv.vMax, rt),
      );
      part.partTags.push('hat');
      for (const name of MORPH_TARGET_NAMES) {
        part.morphDeltas[name].push(0, 0, 0);
      }
    }
  }
  triangulateGrid(part.indices, baseVertex, rows, cols, true);
}

export function buildAllClothingParts(
  gender: Gender,
  clothing: ClothingLoadout,
): Record<ClothingSlotKey, SculptedPart | null> {
  const out = emptyClothingMap();
  const j = getJointPositions(gender);

  if (clothing.shirt.styleId !== 'none') {
    const p = createPartBuffer();
    const isLong =
      clothing.shirt.styleId === 'dress_shirt' ||
      clothing.shirt.styleId === 'chef_coat' ||
      clothing.shirt.styleId === 'wetsuit_top';
    const isTank = clothing.shirt.styleId === 'tank_top' || clothing.shirt.styleId === 'bikini_halter';
    appendTorsoShell(p, gender, 0.21, 0.77, 0.0055, 'shirt');
    if (!isTank) {
      appendArmSleeves(p, gender, isLong ? 0.90 : 0.48, 0.0052, 'shirt');
    }
    out.shirt = p;
  }

  if (clothing.jacket.styleId !== 'none') {
    const p = createPartBuffer();
    appendTorsoShell(p, gender, 0.17, 0.785, 0.011, 'jacket');
    appendArmSleeves(p, gender, 0.93, 0.010, 'jacket');
    out.jacket = p;
  }

  if (clothing.vest.styleId !== 'none') {
    const p = createPartBuffer();
    appendTorsoShell(p, gender, 0.24, 0.70, 0.013, 'vest');
    out.vest = p;
  }

  if (clothing.pants.styleId !== 'none') {
    const p = createPartBuffer();
    const isShorts = clothing.pants.styleId === 'shorts' || clothing.pants.styleId === 'swim_trunks';
    appendTorsoShell(p, gender, 0.02, 0.255, 0.0052, 'pants');
    appendPantsLegs(p, gender, isShorts, 0.0052, 'pants');
    out.pants = p;
  }

  if (clothing.skirt.styleId !== 'none') {
    const p = createPartBuffer();
    const hemT = clothing.skirt.styleId === 'pencil' || clothing.skirt.styleId === 'sarong' ? 0.02 : 0.10;
    appendTorsoShell(p, gender, Math.max(0.02, hemT), 0.25, 0.0085, 'skirt');
    out.skirt = p;
  }

  if (clothing.shoes.styleId !== 'none') {
    const p = createPartBuffer();
    appendShoes(p, gender, 0.0048, 'shoes');
    out.shoes = p;
  }

  if (clothing.hat.styleId !== 'none') {
    const p = createPartBuffer();
    appendHatDome(p, gender, 'hat');
    out.hat = p;
  }

  // Keep joint reference active so unused styles stay cleanly grounded
  void j;
  void smoothstep;

  return out;
}
