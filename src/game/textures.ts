import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizePS2Texture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  maxAniso = 4,
  nearest = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (nearest) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralKenney(
  baseHex: string,
  lineHex: string,
  type: 'grid' | 'checker' | 'diag',
  maxAniso = 1
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  if (type === 'grid') {
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.beginPath();
    ctx.moveTo(64, 0);
    ctx.lineTo(64, 128);
    ctx.moveTo(0, 64);
    ctx.lineTo(128, 64);
    ctx.stroke();
  } else if (type === 'checker') {
    ctx.fillStyle = lineHex;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillRect(64, 64, 64, 64);
  } else if (type === 'diag') {
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let i = -128; i < 256; i += 16) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
    }
    ctx.stroke();
  }
  return finalizePS2Texture(c, 1, 1, maxAniso, true);
}

export interface KenneyPrototypeTextures {
  darkGrid: THREE.Texture;
  darkChecker: THREE.Texture;
  darkDiag: THREE.Texture;
  lightGrid: THREE.Texture;
  lightChecker: THREE.Texture;
  orangeGrid: THREE.Texture;
  orangeDiag: THREE.Texture;
  greenGrid: THREE.Texture;
  greenDiag: THREE.Texture;
  purpleGrid: THREE.Texture;
  purpleDiag: THREE.Texture;
  redGrid: THREE.Texture;
  redDiag: THREE.Texture;
}

export interface TextureBundle {
  kenney: KenneyPrototypeTextures;
  cardboard: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  barrel: THREE.CanvasTexture;
  target: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  readyPromise: Promise<void>;
  dispose: () => void;
}

export function createPS2TextureBundle(maxAniso: number): TextureBundle {
  const kenney: KenneyPrototypeTextures = {
    darkGrid: createProceduralKenney('#2c313a', '#1e2127', 'grid', maxAniso),
    darkChecker: createProceduralKenney('#252930', '#1b1e24', 'checker', maxAniso),
    darkDiag: createProceduralKenney('#2c313a', '#181b20', 'diag', maxAniso),
    lightGrid: createProceduralKenney('#d4d8de', '#b8bcc4', 'grid', maxAniso),
    lightChecker: createProceduralKenney('#d8dce2', '#c4c8d0', 'checker', maxAniso),
    orangeGrid: createProceduralKenney('#e87223', '#bd5511', 'grid', maxAniso),
    orangeDiag: createProceduralKenney('#e87223', '#c75b14', 'diag', maxAniso),
    greenGrid: createProceduralKenney('#2f9e44', '#217231', 'grid', maxAniso),
    greenDiag: createProceduralKenney('#2f9e44', '#217231', 'diag', maxAniso),
    purpleGrid: createProceduralKenney('#7950f2', '#5f3bc2', 'grid', maxAniso),
    purpleDiag: createProceduralKenney('#7950f2', '#5f3bc2', 'diag', maxAniso),
    redGrid: createProceduralKenney('#e03131', '#c92a2a', 'grid', maxAniso),
    redDiag: createProceduralKenney('#e03131', '#c92a2a', 'diag', maxAniso),
  };

  // Cardboard Box
  const [cardC, card] = makeCanvas(128, 128);
  card.fillStyle = '#a57c52';
  card.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    card.fillStyle = y % 8 === 0 ? 'rgba(60,40,20,0.08)' : 'rgba(255,235,200,0.05)';
    card.fillRect(0, y, 128, 2);
  }
  card.strokeStyle = '#6c4d2f';
  card.lineWidth = 4;
  card.strokeRect(2, 2, 124, 124);
  card.fillStyle = '#d6be8a';
  card.fillRect(54, 0, 20, 128);
  card.fillStyle = '#2c2219';
  card.fillRect(14, 22, 30, 14);
  card.fillStyle = '#e5dac3';
  card.fillRect(17, 25, 24, 8);
  const cardboard = finalizePS2Texture(cardC, 1, 1, maxAniso, true);

  // Wooden Crate
  const [woodC, wood] = makeCanvas(128, 128);
  wood.fillStyle = '#8b5e34';
  wood.fillRect(0, 0, 128, 128);
  wood.fillStyle = '#6e4724';
  for (let y = 0; y < 128; y += 32) {
    wood.fillRect(0, y, 128, 3);
  }
  wood.strokeStyle = '#573619';
  wood.lineWidth = 14;
  wood.strokeRect(7, 7, 114, 114);
  wood.beginPath();
  wood.moveTo(10, 118);
  wood.lineTo(118, 10);
  wood.stroke();
  const woodCrate = finalizePS2Texture(woodC, 1, 1, maxAniso, true);

  // Explosive Red Gas Barrel
  const [barC, bar] = makeCanvas(128, 128);
  bar.fillStyle = '#b9261d';
  bar.fillRect(0, 0, 128, 128);
  bar.fillStyle = '#751510';
  bar.fillRect(0, 38, 128, 8);
  bar.fillRect(0, 82, 128, 8);
  bar.fillStyle = '#e0a92b';
  bar.fillRect(0, 52, 128, 22);
  bar.fillStyle = '#1b1b1d';
  for (let x = 0; x < 128; x += 24) {
    bar.fillRect(x, 52, 12, 22);
  }
  const barrel = finalizePS2Texture(barC, 1, 1, maxAniso, true);

  // Shooting Range Target
  const [tarC, tar] = makeCanvas(128, 128);
  tar.fillStyle = '#e5e0d5';
  tar.fillRect(0, 0, 128, 128);
  const rings = [
    { r: 52, c: '#1f2329' },
    { r: 38, c: '#e5e0d5' },
    { r: 24, c: '#c92e25' },
    { r: 10, c: '#f0b829' },
  ];
  for (const ring of rings) {
    tar.fillStyle = ring.c;
    tar.beginPath();
    tar.arc(64, 64, ring.r, 0, Math.PI * 2);
    tar.fill();
  }
  const target = finalizePS2Texture(tarC, 1, 1, maxAniso, true);

  // Soft radial contact shadow
  const [shadC, shad] = makeCanvas(128, 128);
  const grad = shad.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shad.fillStyle = grad;
  shad.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadC);

  const readyPromise = Promise.resolve();

  return {
    kenney,
    cardboard,
    woodCrate,
    barrel,
    target,
    contactShadow,
    readyPromise,
    dispose: () => {
      Object.values(kenney).forEach((t) => t.dispose());
      cardboard.dispose();
      woodCrate.dispose();
      barrel.dispose();
      target.dispose();
      contactShadow.dispose();
    },
  };
}
