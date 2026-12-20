import * as THREE from 'three';
import {
  BaseFinish,
  ClothingLoadout,
  ClothingSlotKey,
  createEmptyLoadout,
  EYE_COLORS,
  FABRIC_MATERIALS,
  FabricMaterialId,
  Gender,
  SKIN_TONES,
} from './types';

export interface CharacterAtlasMaps {
  map: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
  dispose: () => void;
}

export interface AtlasUVRect {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

const ATLAS_SIZE = 1024;

// Q4 (512..1024 x 512..1024) 4x4 grid of 128x128 tiles.
// Bottom-right 2x2 (x 768..1024, y 768..1024 -> u 0.75..1.0, v 0.0..0.25) is Eyeball.
// Note: Three.js CanvasTexture has flipY=true, so v = 1 - canvasY/1024.
function tileUvRect(col: number, rowFromQ4Top: number, padPx = 6): AtlasUVRect {
  const x0 = 512 + col * 128 + padPx;
  const x1 = 512 + (col + 1) * 128 - padPx;
  const y0 = 512 + rowFromQ4Top * 128 + padPx;
  const y1 = 512 + (rowFromQ4Top + 1) * 128 - padPx;
  return {
    uMin: x0 / ATLAS_SIZE,
    uMax: x1 / ATLAS_SIZE,
    vMin: 1 - y1 / ATLAS_SIZE,
    vMax: 1 - y0 / ATLAS_SIZE,
  };
}

export const CLOTHING_UV_RECTS: Record<ClothingSlotKey, AtlasUVRect> = {
  shirt: tileUvRect(0, 0),
  jacket: tileUvRect(1, 0),
  vest: tileUvRect(2, 0),
  pants: tileUvRect(3, 0),
  skirt: tileUvRect(0, 1),
  shoes: tileUvRect(1, 1),
  gloves: tileUvRect(2, 1),
  hat: tileUvRect(3, 1),
  accessories: tileUvRect(0, 2),
};

// Trim / hardware tile at col=1, row=2 (x 640..768, y 768..896 -> u 0.625..0.750, v 0.125..0.250)
// Divided into 4x2 solid padded blocks (each 32x64 px)
function trimCenter(subCol: number, subRow: number): { uMin: number; uMax: number; vMin: number; vMax: number } {
  const x0 = 640 + subCol * 32 + 6;
  const x1 = 640 + (subCol + 1) * 32 - 6;
  const y0 = 768 + subRow * 64 + 8;
  const y1 = 768 + (subRow + 1) * 64 - 8;
  return {
    uMin: x0 / ATLAS_SIZE,
    uMax: x1 / ATLAS_SIZE,
    vMin: 1 - y1 / ATLAS_SIZE,
    vMax: 1 - y0 / ATLAS_SIZE,
  };
}

export const TRIM_UV = {
  gold: trimCenter(0, 0),
  silver: trimCenter(1, 0),
  reflective: trimCenter(2, 0),
  hivisLime: trimCenter(3, 0),
  darkRubber: trimCenter(0, 1),
  crispWhite: trimCenter(1, 1),
  crimson: trimCenter(2, 1),
  sunglassLens: trimCenter(3, 1),
} as const;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function shadeHex(hex: string, factor: number, alpha = 1): string {
  const [r, g, b] = hexToRgb(hex);
  const rr = clampByte(r * factor);
  const gg = clampByte(g * factor);
  const bb = clampByte(b * factor);
  return alpha < 1 ? `rgba(${rr}, ${gg}, ${bb}, ${alpha})` : `rgb(${rr}, ${gg}, ${bb})`;
}

function paintFabricTile(
  ctx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
  col: number,
  rowFromQ4Top: number,
  colorHex: string,
  materialId: FabricMaterialId,
  slotSeed: number,
): void {
  const x0 = 512 + col * 128;
  const y0 = 512 + rowFromQ4Top * 128;
  const size = 128;

  const matSpec = FABRIC_MATERIALS.find((m) => m.id === materialId) ?? FABRIC_MATERIALS[0];
  const rByte = matSpec.roughnessByte;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, size, size);
  ctx.clip();

  // Base pigment + subtle gentle vertical tonal gradient for clean stylized volume
  const grad = ctx.createLinearGradient(x0, y0, x0, y0 + size);
  grad.addColorStop(0, shadeHex(colorHex, 1.07));
  grad.addColorStop(0.55, colorHex);
  grad.addColorStop(1, shadeHex(colorHex, 0.88));
  ctx.fillStyle = grad;
  ctx.fillRect(x0, y0, size, size);

  rCtx.fillStyle = `rgb(${rByte}, ${rByte}, ${rByte})`;
  rCtx.fillRect(x0, y0, size, size);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(x0, y0, size, size);

  if (materialId === 'cotton' || materialId === 'wool') {
    const step = materialId === 'cotton' ? 4 : 3;
    const amp = materialId === 'cotton' ? 5 : 4;
    for (let i = 0; i < size; i += step) {
      ctx.fillStyle = i % (step * 2) === 0 ? 'rgba(255,255,255,0.008)' : 'rgba(0,0,0,0.008)';
      ctx.fillRect(x0 + i, y0, 1, size);
      ctx.fillRect(x0, y0 + i, size, 1);

      const b = i % (step * 2) === 0 ? 128 + amp : 128 - amp;
      bCtx.fillStyle = `rgb(${b},${b},${b})`;
      bCtx.fillRect(x0 + i, y0, 1, size);
      bCtx.fillRect(x0, y0 + i, size, 1);
    }
  } else if (materialId === 'denim') {
    // Subtle fine denim twill weave (clean stylized wash, no loud stripes)
    ctx.strokeStyle = 'rgba(255,255,255,0.022)';
    ctx.lineWidth = 1.0;
    bCtx.strokeStyle = 'rgb(138,138,138)';
    bCtx.lineWidth = 1.1;
    for (let d = -size; d < size * 2; d += 3) {
      ctx.beginPath();
      ctx.moveTo(x0 + d, y0);
      ctx.lineTo(x0 + d + size, y0 + size);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(x0 + d, y0);
      bCtx.lineTo(x0 + d + size, y0 + size);
      bCtx.stroke();
    }
  } else if (materialId === 'leather') {
    // Pebble grain leather cells & subtle specular polish
    let s = 9101 + slotSeed * 37;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < 220; i++) {
      const px = x0 + rnd() * size;
      const py = y0 + rnd() * size;
      const rad = 1.2 + rnd() * 2.0;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();

      const bv = Math.round(118 + rnd() * 22);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.arc(px, py, rad, 0, Math.PI * 2);
      bCtx.fill();
    }
  } else if (materialId === 'nylon_hivis') {
    // Ultra-subtle micro-ripstop finish
    ctx.strokeStyle = 'rgba(255,255,255,0.012)';
    ctx.lineWidth = 1;
    bCtx.strokeStyle = 'rgb(134,134,134)';
    bCtx.lineWidth = 1;
    for (let g = 0; g < size; g += 6) {
      ctx.beginPath();
      ctx.moveTo(x0 + g, y0);
      ctx.lineTo(x0 + g, y0 + size);
      ctx.moveTo(x0, y0 + g);
      ctx.lineTo(x0 + size, y0 + g);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(x0 + g, y0);
      bCtx.lineTo(x0 + g, y0 + size);
      bCtx.moveTo(x0, y0 + g);
      bCtx.lineTo(x0 + size, y0 + g);
      bCtx.stroke();
    }
  } else if (materialId === 'satin') {
    const sheen = ctx.createLinearGradient(x0, y0, x0 + size, y0 + size);
    sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x0, y0, size, size);
  } else if (materialId === 'camo') {
    // Crisp woodland camouflage blotches
    let s = 4242 + slotSeed * 19;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const tones = [
      shadeHex(colorHex, 0.58),
      shadeHex(colorHex, 1.32),
      '#63573f',
      '#1e261d',
    ];
    for (let i = 0; i < 56; i++) {
      ctx.fillStyle = tones[i % tones.length];
      ctx.beginPath();
      const cx = x0 + rnd() * size;
      const cy = y0 + rnd() * size;
      ctx.ellipse(
        cx,
        cy,
        6 + rnd() * 11,
        4 + rnd() * 8,
        rnd() * Math.PI,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else if (materialId === 'beach_print') {
    // Stylized tropical palm & botanical silhouette pattern over vibrant beach color
    let s = 7777 + slotSeed * 23;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < 20; i++) {
      const fx = x0 + 10 + rnd() * (size - 20);
      const fy = y0 + 10 + rnd() * (size - 20);
      const rot = rnd() * Math.PI * 2;
      const leafColor = i % 3 === 0 ? 'rgba(255, 245, 215, 0.85)' : i % 3 === 1 ? 'rgba(255, 198, 75, 0.82)' : 'rgba(255, 255, 255, 0.45)';
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rot);
      ctx.fillStyle = leafColor;
      for (let p = 0; p < 5; p++) {
        ctx.rotate((Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(6, 0, 5.5, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (materialId === 'neoprene') {
    // Micro-cellular wetsuit sheen + subtle contrast seam lines
    for (let i = 0; i < size; i += 6) {
      bCtx.fillStyle = i % 12 === 0 ? 'rgb(134,134,134)' : 'rgb(123,123,123)';
      bCtx.fillRect(x0 + i, y0, 2, size);
    }
    const neoGloss = ctx.createLinearGradient(x0, y0, x0 + size, y0);
    neoGloss.addColorStop(0, 'rgba(255,255,255,0.06)');
    neoGloss.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    neoGloss.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = neoGloss;
    ctx.fillRect(x0, y0, size, size);
  }

  ctx.restore();
}

function paintTrimTile(
  ctx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
): void {
  const xBase = 640;
  const yBase = 768;

  const paintBlock = (
    subCol: number,
    subRow: number,
    fill: string,
    roughByte: number,
    bumpByte = 128,
  ) => {
    const bx = xBase + subCol * 32;
    const by = yBase + subRow * 64;
    ctx.fillStyle = fill;
    ctx.fillRect(bx, by, 32, 64);
    rCtx.fillStyle = `rgb(${roughByte},${roughByte},${roughByte})`;
    rCtx.fillRect(bx, by, 32, 64);
    bCtx.fillStyle = `rgb(${bumpByte},${bumpByte},${bumpByte})`;
    bCtx.fillRect(bx, by, 32, 64);
  };

  paintBlock(0, 0, '#e3b84c', 42, 148); // gold
  paintBlock(1, 0, '#cfd6df', 38, 148); // silver
  paintBlock(2, 0, '#e4ebf2', 52, 140); // reflective
  paintBlock(3, 0, '#d8f032', 78, 134); // hivisLime
  paintBlock(0, 1, '#1a1c21', 210, 138); // darkRubber
  paintBlock(1, 1, '#f4f6f9', 190, 130); // crispWhite
  paintBlock(2, 1, '#c9252d', 165, 132); // crimson
  paintBlock(3, 1, '#141923', 18, 128); // sunglassLens
}

/**
 * Generates a single 1024x1024 PBR texture atlas (Albedo + Roughness + Bump)
 * shared across the entire character mesh (head, torso, limbs, hands, feet, eyes, hair, beard, AND all modular clothes).
 * Satisfies the 1-atlas / 1-material optimization requirement.
 */
export function createCharacterAtlas(
  gender: Gender,
  skinToneId: string,
  eyeColorId: string,
  baseFinish: BaseFinish,
  anisotropy = 4,
  hairColorHex = '#3b281e',
  hairGrayscale = false,
  clothing?: ClothingLoadout,
  options?: { suppressBra?: boolean; targetSize?: number },
): CharacterAtlasMaps {
  if (typeof document === 'undefined') {
    return { map: null, roughnessMap: null, bumpMap: null, dispose: () => {} };
  }

  const tone = SKIN_TONES.find((t) => t.id === skinToneId) ?? SKIN_TONES[1];
  const eye = EYE_COLORS.find((e) => e.id === eyeColorId) ?? EYE_COLORS[0];
  const loadout = clothing ?? createEmptyLoadout();

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = ATLAS_SIZE;
  albedoCanvas.height = ATLAS_SIZE;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = ATLAS_SIZE;
  roughCanvas.height = ATLAS_SIZE;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = ATLAS_SIZE;
  bumpCanvas.height = ATLAS_SIZE;
  const bCtx = bumpCanvas.getContext('2d')!;

  const skinBase = baseFinish === 'mannequin' ? '#b8bcc2' : tone.baseHex;
  const skinShadow = baseFinish === 'mannequin' ? '#959aa2' : tone.shadowHex;
  const skinBlush = baseFinish === 'mannequin' ? '#aeb2b9' : tone.blushHex;
  const lipColor = baseFinish === 'mannequin' ? '#9ea3ab' : tone.lipHex;

  ctx.fillStyle = skinBase;
  ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  rCtx.fillStyle = 'rgb(174, 174, 174)';
  rCtx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = nextRand() * ATLAS_SIZE;
    const y = nextRand() * ATLAS_SIZE;
    const rad = 1 + nextRand() * 2.5;
    ctx.fillStyle = nextRand() > 0.5 ? rgba(skinShadow, 0.03) : 'rgba(255,255,255,0.02)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const bVal = Math.round(124 + nextRand() * 8);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // =========================================================================
  // QUADRANT 1: HEAD & FACE
  // =========================================================================
  const faceX = (angleRad: number) => (0.25 + (angleRad / Math.PI) * 0.21) * ATLAS_SIZE;
  const faceY = (headT: number) => (1 - (0.54 + headT * 0.42)) * ATLAS_SIZE;
  const headTFromFy = (fy: number) => 0.5 + Math.asin(Math.max(-0.98, Math.min(0.98, fy))) / Math.PI;

  for (const s of [-1, 1]) {
    const cx = faceX(s * 0.54);
    const cy = faceY(headTFromFy(-0.02));
    const blushGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 48);
    blushGrad.addColorStop(0, rgba(skinBlush, gender === 'female' ? 0.08 : 0.02));
    blushGrad.addColorStop(1, rgba(skinBlush, 0));
    ctx.fillStyle = blushGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.fill();

    const ex = faceX(s * 1.48);
    const ey = faceY(0.48);
    const earGrad = ctx.createRadialGradient(ex, ey, 2, ex, ey, 22);
    earGrad.addColorStop(0, rgba(skinShadow, 0.34));
    earGrad.addColorStop(1, rgba(skinShadow, 0));
    ctx.fillStyle = earGrad;
    ctx.beginPath();
    ctx.arc(ex, ey, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  const bridgeGrad = ctx.createLinearGradient(0, faceY(headTFromFy(0.20)), 0, faceY(headTFromFy(-0.11)));
  bridgeGrad.addColorStop(0, 'rgba(255,255,255,0.0)');
  bridgeGrad.addColorStop(0.65, 'rgba(255,255,255,0.11)');
  bridgeGrad.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = bridgeGrad;
  ctx.fillRect(
    faceX(-0.044),
    faceY(headTFromFy(0.20)),
    faceX(0.044) - faceX(-0.044),
    faceY(headTFromFy(-0.11)) - faceY(headTFromFy(0.20)),
  );

  const noseSubGrad = ctx.createRadialGradient(
    faceX(0),
    faceY(headTFromFy(-0.145)),
    1,
    faceX(0),
    faceY(headTFromFy(-0.145)),
    13,
  );
  noseSubGrad.addColorStop(0, rgba(skinShadow, 0.24));
  noseSubGrad.addColorStop(1, rgba(skinShadow, 0));
  ctx.fillStyle = noseSubGrad;
  ctx.beginPath();
  ctx.ellipse(faceX(0), faceY(headTFromFy(-0.145)), 13, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const chinGrad = ctx.createRadialGradient(faceX(0), faceY(0.05), 8, faceX(0), faceY(0.05), 90);
  chinGrad.addColorStop(0, rgba(skinShadow, 0.08));
  chinGrad.addColorStop(1, rgba(skinShadow, 0));
  ctx.fillStyle = chinGrad;
  ctx.beginPath();
  ctx.ellipse(faceX(0), faceY(0.05), 90, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  if (baseFinish !== 'mannequin') {
    for (const s of [-1, 1]) {
      const ex = faceX(s * 0.390);
      const ey = faceY(headTFromFy(0.100));

      const sockGrad = ctx.createRadialGradient(ex, ey - 5, 2, ex, ey - 2, 26);
      sockGrad.addColorStop(0, rgba(skinShadow, 0.22));
      sockGrad.addColorStop(0.7, rgba(skinShadow, 0.08));
      sockGrad.addColorStop(1, rgba(skinShadow, 0));
      ctx.fillStyle = sockGrad;
      ctx.beginPath();
      ctx.ellipse(ex, ey - 2, 26, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      const upperLidY = faceY(headTFromFy(0.172));
      ctx.strokeStyle = gender === 'female' ? 'rgba(20, 15, 14, 0.94)' : 'rgba(28, 20, 17, 0.88)';
      ctx.lineWidth = gender === 'female' ? 4.2 : 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - s * 17, upperLidY + 6.5);
      ctx.quadraticCurveTo(ex, upperLidY - 2.5, ex + s * 19, upperLidY + 6.0);
      ctx.stroke();

      const lowerLidY = faceY(headTFromFy(0.022));
      ctx.strokeStyle = rgba(skinShadow, gender === 'female' ? 0.34 : 0.22);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ex - s * 13, lowerLidY - 2.0);
      ctx.quadraticCurveTo(ex, lowerLidY + 2.5, ex + s * 15, lowerLidY - 1.5);
      ctx.stroke();

      const browY = faceY(headTFromFy(gender === 'female' ? 0.264 : 0.254));
      const [hr, hg, hb] = hairGrayscale ? [90, 90, 90] : hexToRgb(hairColorHex);
      const br = clampByte(hr * 0.52 + 24);
      const bg = clampByte(hg * 0.50 + 17);
      const bb = clampByte(hb * 0.48 + 13);
      ctx.strokeStyle = `rgba(${br}, ${bg}, ${bb}, 0.94)`;
      ctx.lineWidth = gender === 'female' ? 4.4 : 6.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - s * 18, browY + 2.2);
      ctx.quadraticCurveTo(ex + s * 2, browY - (gender === 'female' ? 5.5 : 1.8), ex + s * 20, browY + 2.5);
      ctx.stroke();
    }

    const lipCenterX = faceX(0);
    const lipCenterY = faceY(headTFromFy(-0.375));
    const lipW = gender === 'female' ? 23 : 22;

    ctx.fillStyle = rgba(lipColor, gender === 'female' ? 0.84 : 0.66);
    ctx.beginPath();
    ctx.moveTo(lipCenterX - lipW, lipCenterY - 0.5);
    ctx.quadraticCurveTo(lipCenterX - lipW * 0.45, lipCenterY - 5.5, lipCenterX - 3.5, lipCenterY - 4.2);
    ctx.lineTo(lipCenterX, lipCenterY - 2.0);
    ctx.lineTo(lipCenterX + 3.5, lipCenterY - 4.2);
    ctx.quadraticCurveTo(lipCenterX + lipW * 0.45, lipCenterY - 5.5, lipCenterX + lipW, lipCenterY - 0.5);
    ctx.quadraticCurveTo(lipCenterX, lipCenterY + 1.2, lipCenterX - lipW, lipCenterY - 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = rgba(lipColor, gender === 'female' ? 0.74 : 0.56);
    ctx.beginPath();
    ctx.moveTo(lipCenterX - lipW * 0.86, lipCenterY - 0.4);
    ctx.quadraticCurveTo(lipCenterX, lipCenterY + 8.5, lipCenterX + lipW * 0.86, lipCenterY - 0.4);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(46, 18, 20, 0.78)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lipCenterX - lipW * 0.94, lipCenterY - 0.5);
    ctx.quadraticCurveTo(lipCenterX, lipCenterY + 1.4, lipCenterX + lipW * 0.94, lipCenterY - 0.5);
    ctx.stroke();

    const chinDipGrad = ctx.createRadialGradient(lipCenterX, lipCenterY + 11, 1, lipCenterX, lipCenterY + 11, 15);
    chinDipGrad.addColorStop(0, rgba(skinShadow, 0.22));
    chinDipGrad.addColorStop(1, rgba(skinShadow, 0));
    ctx.fillStyle = chinDipGrad;
    ctx.beginPath();
    ctx.ellipse(lipCenterX, lipCenterY + 11, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    rCtx.fillStyle = 'rgb(120, 120, 120)';
    rCtx.beginPath();
    rCtx.ellipse(lipCenterX, lipCenterY + 1, lipW, 6.0, 0, 0, Math.PI * 2);
    rCtx.fill();
  }

  // =========================================================================
  // QUADRANT 2: TORSO & BASIC UNDERWEAR
  // =========================================================================
  const torsoX = (angleRad: number) => (0.75 + (angleRad / Math.PI) * 0.21) * ATLAS_SIZE;
  const torsoY = (torsoT: number) => (1 - (0.53 + torsoT * 0.44)) * ATLAS_SIZE;

  const navelX = torsoX(0);
  const navelY = torsoY(0.28);
  const navelGrad = ctx.createRadialGradient(navelX, navelY, 1, navelX, navelY, 7);
  navelGrad.addColorStop(0, rgba(skinShadow, 0.55));
  navelGrad.addColorStop(1, rgba(skinShadow, 0));
  ctx.fillStyle = navelGrad;
  ctx.beginPath();
  ctx.arc(navelX, navelY, 7, 0, Math.PI * 2);
  ctx.fill();

  const midGrad = ctx.createLinearGradient(torsoX(0), torsoY(0.74), torsoX(0), torsoY(0.28));
  midGrad.addColorStop(0, rgba(skinShadow, 0.16));
  midGrad.addColorStop(0.5, rgba(skinShadow, 0.08));
  midGrad.addColorStop(1, rgba(skinShadow, 0.0));
  ctx.fillStyle = midGrad;
  ctx.fillRect(torsoX(-0.1), torsoY(0.74), torsoX(0.1) - torsoX(-0.1), torsoY(0.28) - torsoY(0.74));

  for (const edgeX of [536, 1000]) {
    const spineGrad = ctx.createLinearGradient(edgeX - 18, 0, edgeX + 18, 0);
    spineGrad.addColorStop(0, rgba(skinShadow, 0));
    spineGrad.addColorStop(0.5, rgba(skinShadow, 0.22));
    spineGrad.addColorStop(1, rgba(skinShadow, 0));
    ctx.fillStyle = spineGrad;
    ctx.fillRect(edgeX - 18, torsoY(0.84), 36, torsoY(0.18) - torsoY(0.84));
  }

  if (baseFinish === 'underwear' && loadout.pants.styleId === 'none') {
    const fabricColor = '#282c34';
    const bandColor = '#1b1e24';
    const trimColor = '#464d59';

    const briefTopY = torsoY(0.21);
    const briefBandBotY = torsoY(0.175);

    const drawBriefPath = (targetCtx: CanvasRenderingContext2D) => {
      targetCtx.beginPath();
      targetCtx.moveTo(512, briefTopY);
      targetCtx.lineTo(1024, briefTopY);
      for (let i = 0; i <= 64; i++) {
        const angle = Math.PI - (i / 64) * (Math.PI * 2);
        const cosA = Math.cos(angle);
        const hipScoop = Math.exp(-Math.pow((Math.abs(angle) - Math.PI * 0.5) / 0.55, 2));
        const bottomT =
          (cosA < 0 ? 0.015 : -0.015) + hipScoop * (gender === 'female' ? 0.115 : 0.095);
        targetCtx.lineTo(torsoX(angle), torsoY(bottomT));
      }
      targetCtx.closePath();
    };

    ctx.fillStyle = fabricColor;
    drawBriefPath(ctx);
    ctx.fill();

    ctx.fillStyle = bandColor;
    ctx.fillRect(512, briefTopY, 512, briefBandBotY - briefTopY);
    ctx.fillStyle = trimColor;
    ctx.fillRect(512, briefBandBotY - 2, 512, 2);

    rCtx.fillStyle = 'rgb(226, 226, 226)';
    drawBriefPath(rCtx);
    rCtx.fill();
    bCtx.fillStyle = 'rgb(138, 138, 138)';
    bCtx.fillRect(512, briefTopY, 512, briefBandBotY - briefTopY);

    if (gender === 'female' && !options?.suppressBra) {
      const braTopY = torsoY(0.665);
      const braBotY = torsoY(0.50);
      ctx.fillStyle = fabricColor;
      ctx.fillRect(512, braTopY, 512, braBotY - braTopY);

      ctx.fillStyle = fabricColor;
      for (const s of [-1, 1]) {
        ctx.fillRect(torsoX(s * 0.62) - 9, torsoY(0.775), 18, braTopY - torsoY(0.775) + 4);
        ctx.fillRect(torsoX(s * 2.52) - 9, torsoY(0.775), 18, braTopY - torsoY(0.775) + 4);
      }

      ctx.fillStyle = bandColor;
      ctx.fillRect(512, braBotY - 10, 512, 10);
      ctx.fillStyle = trimColor;
      ctx.fillRect(512, braTopY, 512, 2);

      ctx.fillStyle = skinBase;
      ctx.beginPath();
      ctx.ellipse(torsoX(0), braTopY, 32, 16, 0, 0, Math.PI);
      ctx.fill();

      rCtx.fillStyle = 'rgb(226, 226, 226)';
      rCtx.fillRect(512, braTopY, 512, braBotY - braTopY);
    }
  } else {
    ctx.strokeStyle = 'rgba(60, 64, 72, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(512, torsoY(0.24));
    ctx.lineTo(1024, torsoY(0.24));
    ctx.stroke();
  }

  // =========================================================================
  // HAIR & FACIAL HAIR UV STRIP (x: 16..496, y: 480..558)
  // =========================================================================
  const hairBase = hairGrayscale ? '#a8a8a8' : hairColorHex;
  const hx0 = 16;
  const hw = 480;
  const hy0 = 480;
  const hh = 78;

  const hairGrad = ctx.createLinearGradient(0, hy0, 0, hy0 + hh);
  hairGrad.addColorStop(0.0, shadeHex(hairBase, 0.72));
  hairGrad.addColorStop(0.28, shadeHex(hairBase, 0.96));
  hairGrad.addColorStop(0.48, shadeHex(hairBase, 1.18));
  hairGrad.addColorStop(0.75, shadeHex(hairBase, 0.94));
  hairGrad.addColorStop(1.0, shadeHex(hairBase, 0.68));
  ctx.fillStyle = hairGrad;
  ctx.fillRect(hx0, hy0, hw, hh);

  for (let sIdx = 0; sIdx < 72; sIdx++) {
    const sx = hx0 + (sIdx / 72) * hw;
    const sw = hw / 72;
    const isLight = sIdx % 2 === 0;
    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.028)';
    ctx.fillRect(sx, hy0 + 2, sw * 0.52, hh - 4);
    bCtx.fillStyle = isLight ? 'rgb(133,133,133)' : 'rgb(123,123,123)';
    bCtx.fillRect(sx, hy0 + 2, sw * 0.52, hh - 4);
  }

  rCtx.fillStyle = 'rgb(118, 118, 118)';
  rCtx.fillRect(hx0, hy0, hw, hh);

  // =========================================================================
  // QUADRANT 3: LIMBS, HANDS & FEET
  // =========================================================================
  const limbWarm = ctx.createLinearGradient(0, 620, 0, 740);
  limbWarm.addColorStop(0, rgba(skinBlush, 0));
  limbWarm.addColorStop(0.5, rgba(skinBlush, 0.22));
  limbWarm.addColorStop(1, rgba(skinBlush, 0));
  ctx.fillStyle = limbWarm;
  ctx.fillRect(0, 620, 512, 120);

  const palmGrad = ctx.createLinearGradient(0, 835, 0, 905);
  palmGrad.addColorStop(0, rgba(skinShadow, 0));
  palmGrad.addColorStop(0.5, rgba(skinShadow, 0.16));
  palmGrad.addColorStop(1, rgba(skinShadow, 0));
  ctx.fillStyle = palmGrad;
  ctx.fillRect(0, 835, 512, 70);

  if (baseFinish !== 'mannequin') {
    ctx.fillStyle = 'rgba(242, 222, 214, 0.55)';
    ctx.fillRect(40, 932, 180, 44);
    rCtx.fillStyle = 'rgb(90, 90, 90)';
    rCtx.fillRect(40, 932, 180, 44);
  }

  // =========================================================================
  // QUADRANT 4: MODULAR CLOTHING TILES + HARDWARE TRIM + EYEBALL ATLAS
  // =========================================================================
  paintFabricTile(ctx, rCtx, bCtx, 0, 0, loadout.shirt.colorHex, loadout.shirt.materialId, 1);
  if (loadout.shirt.styleId === 'prisoner_shirt') {
    const sx0 = 512;
    const sy0 = 512;
    ctx.fillStyle = 'rgba(20, 22, 28, 0.22)';
    for (let y = 14; y < 120; y += 20) {
      ctx.fillRect(sx0, sy0 + y, 128, 6);
    }
  }

  paintFabricTile(ctx, rCtx, bCtx, 1, 0, loadout.jacket.colorHex, loadout.jacket.materialId, 2);
  if (loadout.jacket.styleId === 'lab_coat_bloody') {
    const jx0 = 512 + 128;
    const jy0 = 512;
    ctx.save();
    ctx.beginPath();
    ctx.rect(jx0, jy0, 128, 128);
    ctx.clip();
    const stains = [
      [34, 48, 22, 16],
      [78, 66, 26, 18],
      [52, 92, 18, 22],
      [96, 36, 14, 12],
      [24, 84, 12, 16],
    ];
    for (const [cx, cy, rx, ry] of stains) {
      const g = ctx.createRadialGradient(jx0 + cx, jy0 + cy, 2, jx0 + cx, jy0 + cy, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(115, 10, 14, 0.92)');
      g.addColorStop(0.65, 'rgba(148, 16, 22, 0.72)');
      g.addColorStop(1, 'rgba(148, 16, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(jx0 + cx, jy0 + cy, rx, ry, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  paintFabricTile(ctx, rCtx, bCtx, 2, 0, loadout.vest.colorHex, loadout.vest.materialId, 3);
  paintFabricTile(ctx, rCtx, bCtx, 3, 0, loadout.pants.colorHex, loadout.pants.materialId, 4);
  if (loadout.pants.styleId === 'prisoner_pants') {
    const px0 = 512 + 3 * 128;
    const py0 = 512;
    ctx.fillStyle = 'rgba(20, 22, 28, 0.22)';
    for (let y = 14; y < 120; y += 20) {
      ctx.fillRect(px0, py0 + y, 128, 6);
    }
  }

  paintFabricTile(ctx, rCtx, bCtx, 0, 1, loadout.skirt.colorHex, loadout.skirt.materialId, 5);
  paintFabricTile(ctx, rCtx, bCtx, 1, 1, loadout.shoes.colorHex, loadout.shoes.materialId, 6);
  paintFabricTile(ctx, rCtx, bCtx, 2, 1, loadout.gloves.colorHex, loadout.gloves.materialId, 7);
  paintFabricTile(ctx, rCtx, bCtx, 3, 1, loadout.hat.colorHex, loadout.hat.materialId, 8);

  paintFabricTile(ctx, rCtx, bCtx, 0, 2, loadout.accessories.colorHex, loadout.accessories.materialId, 9);
  paintTrimTile(ctx, rCtx, bCtx);

  // Eyeball atlas relocated cleanly into bottom-right 256x256 corner (x 768..1024, y 768..1024)
  const eyeCx = 896;
  const eyeCy = 896;

  const scleraGrad = ctx.createRadialGradient(eyeCx, eyeCy, 30, eyeCx, eyeCy, 110);
  scleraGrad.addColorStop(0, '#f8f5f0');
  scleraGrad.addColorStop(0.68, '#ede7e0');
  scleraGrad.addColorStop(1, '#cfc4bc');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(768, 768, 256, 256);

  ctx.fillStyle = eye.ringHex;
  ctx.beginPath();
  ctx.arc(eyeCx, eyeCy, 68, 0, Math.PI * 2);
  ctx.fill();

  const irisGrad = ctx.createRadialGradient(eyeCx, eyeCy, 14, eyeCx, eyeCy, 65);
  irisGrad.addColorStop(0, eye.irisHex);
  irisGrad.addColorStop(0.76, eye.irisHex);
  irisGrad.addColorStop(1, eye.ringHex);
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(eyeCx, eyeCy, 65, 0, Math.PI * 2);
  ctx.fill();

  for (let a = 0; a < 36; a++) {
    const theta = (a / 36) * Math.PI * 2;
    ctx.strokeStyle = a % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(eyeCx + Math.cos(theta) * 28, eyeCy + Math.sin(theta) * 28);
    ctx.lineTo(eyeCx + Math.cos(theta) * 61, eyeCy + Math.sin(theta) * 61);
    ctx.stroke();
  }

  ctx.fillStyle = '#090b0f';
  ctx.beginPath();
  ctx.arc(eyeCx, eyeCy, 30, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.arc(eyeCx + 16, eyeCy - 15, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.arc(eyeCx - 12, eyeCy + 13, 5.5, 0, Math.PI * 2);
  ctx.fill();

  const lidAoGrad = ctx.createLinearGradient(0, 790, 0, 885);
  lidAoGrad.addColorStop(0, 'rgba(24, 16, 16, 0.28)');
  lidAoGrad.addColorStop(0.65, 'rgba(24, 16, 16, 0.08)');
  lidAoGrad.addColorStop(1, 'rgba(24, 16, 16, 0)');
  ctx.fillStyle = lidAoGrad;
  ctx.fillRect(768, 768, 256, 118);

  rCtx.fillStyle = 'rgb(20, 20, 20)';
  rCtx.beginPath();
  rCtx.arc(eyeCx, eyeCy, 100, 0, Math.PI * 2);
  rCtx.fill();

  const targetSize = options?.targetSize;
  const finalizeCanvas = (src: HTMLCanvasElement): HTMLCanvasElement => {
    if (!targetSize || targetSize >= ATLAS_SIZE) return src;
    const dst = document.createElement('canvas');
    dst.width = targetSize;
    dst.height = targetSize;
    const dCtx = dst.getContext('2d');
    if (dCtx) {
      dCtx.imageSmoothingEnabled = true;
      dCtx.imageSmoothingQuality = 'high';
      dCtx.drawImage(src, 0, 0, targetSize, targetSize);
    }
    return dst;
  };

  const map = new THREE.CanvasTexture(finalizeCanvas(albedoCanvas));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(finalizeCanvas(roughCanvas));
  roughnessMap.anisotropy = anisotropy;
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(finalizeCanvas(bumpCanvas));
  bumpMap.anisotropy = anisotropy;
  bumpMap.needsUpdate = true;

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}
