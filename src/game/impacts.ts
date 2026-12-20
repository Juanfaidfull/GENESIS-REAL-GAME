import * as THREE from 'three';
import { PropKind } from './types';

export type ImpactSurfaceType =
  | 'concrete'
  | 'asphalt'
  | 'metal'
  | 'car_metal'
  | 'wood'
  | 'cardboard'
  | 'rubber'
  | 'soft';

export interface ImpactVisualProfile {
  decalHex: number;
  decalScale: number;
  particleHex: number;
  secondaryParticleHex: number;
  particleCount: number;
  particleSpeed: number;
  gravityScale: number;
  flashHex: number;
  flashScale: number;
}

export function classifyStaticBoxSurface(boxId: string): ImpactSurfaceType {
  if (boxId.startsWith('ramp-')) return 'metal';
  if (boxId.startsWith('outer-')) return 'concrete';
  if (boxId.startsWith('range-')) return 'concrete';
  if (boxId.startsWith('pk-')) return 'concrete';
  return 'concrete';
}

export function classifyPropSurface(kind: PropKind): ImpactSurfaceType {
  if (kind === 'barrel' || kind === 'trashcan' || kind === 'target') return 'metal';
  if (kind === 'crate') return 'wood';
  if (kind === 'cardboard') return 'cardboard';
  return 'soft';
}

export function getImpactVisualProfile(surface: ImpactSurfaceType): ImpactVisualProfile {
  switch (surface) {
    case 'metal':
      return {
        decalHex: 0x1e222a,
        decalScale: 0.12,
        particleHex: 0xffd54a,
        secondaryParticleHex: 0xff7b22,
        particleCount: 9,
        particleSpeed: 7.2,
        gravityScale: 0.85,
        flashHex: 0xffe28a,
        flashScale: 0.24,
      };
    case 'car_metal':
      return {
        decalHex: 0x161920,
        decalScale: 0.13,
        particleHex: 0xffcf56,
        secondaryParticleHex: 0xff6b1a,
        particleCount: 10,
        particleSpeed: 7.8,
        gravityScale: 0.9,
        flashHex: 0xffdf78,
        flashScale: 0.26,
      };
    case 'wood':
      return {
        decalHex: 0x2b1d12,
        decalScale: 0.13,
        particleHex: 0xc28f54,
        secondaryParticleHex: 0x7c532c,
        particleCount: 8,
        particleSpeed: 5.0,
        gravityScale: 1.0,
        flashHex: 0xe6c79a,
        flashScale: 0.15,
      };
    case 'cardboard':
      return {
        decalHex: 0x35281c,
        decalScale: 0.14,
        particleHex: 0xb89062,
        secondaryParticleHex: 0xd6be8a,
        particleCount: 7,
        particleSpeed: 4.2,
        gravityScale: 0.75,
        flashHex: 0xdcc5a1,
        flashScale: 0.14,
      };
    case 'rubber':
      return {
        decalHex: 0x101216,
        decalScale: 0.11,
        particleHex: 0x2c3038,
        secondaryParticleHex: 0x454a54,
        particleCount: 6,
        particleSpeed: 4.5,
        gravityScale: 0.9,
        flashHex: 0x8b909a,
        flashScale: 0.12,
      };
    case 'soft':
      return {
        decalHex: 0x282624,
        decalScale: 0.11,
        particleHex: 0xe8621c,
        secondaryParticleHex: 0xe6e0d4,
        particleCount: 6,
        particleSpeed: 4.0,
        gravityScale: 0.85,
        flashHex: 0xf4c892,
        flashScale: 0.13,
      };
    case 'asphalt':
      return {
        decalHex: 0x14171c,
        decalScale: 0.14,
        particleHex: 0x9aa0aa,
        secondaryParticleHex: 0x3a3f47,
        particleCount: 7,
        particleSpeed: 4.8,
        gravityScale: 1.0,
        flashHex: 0xe6d6b5,
        flashScale: 0.18,
      };
    case 'concrete':
    default:
      return {
        decalHex: 0x1b1e24,
        decalScale: 0.14,
        particleHex: 0xd8d4c8,
        secondaryParticleHex: 0x7e838c,
        particleCount: 7,
        particleSpeed: 4.8,
        gravityScale: 1.0,
        flashHex: 0xf3e4c2,
        flashScale: 0.18,
      };
  }
}

interface ImpactDecalSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

interface ImpactFlashSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  maxScale: number;
  r: number;
  g: number;
  b: number;
}

const MAX_IMPACT_DECALS = 96;
const MAX_IMPACT_FLASHES = 24;
const DECAL_LIFETIME = 16.0;

const _dummy = new THREE.Object3D();
const _quat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();
const _normal = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _color = new THREE.Color();

function createBulletDecalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 64, 64);

  // Outer dust / scorch halo
  const halo = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  halo.addColorStop(0, 'rgba(18, 18, 20, 0.95)');
  halo.addColorStop(0.42, 'rgba(32, 30, 28, 0.72)');
  halo.addColorStop(0.75, 'rgba(65, 62, 58, 0.28)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();

  // Radial impact fracture lines
  ctx.strokeStyle = 'rgba(20, 20, 22, 0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const r1 = 10;
    const r2 = 20 + (i % 2) * 7;
    ctx.beginPath();
    ctx.moveTo(32 + Math.cos(a) * r1, 32 + Math.sin(a) * r1);
    ctx.lineTo(32 + Math.cos(a + 0.08) * r2, 32 + Math.sin(a + 0.08) * r2);
    ctx.stroke();
  }

  // Deep bullet core
  ctx.fillStyle = 'rgba(6, 7, 9, 0.98)';
  ctx.beginPath();
  ctx.arc(32, 32, 10, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createImpactFlashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 235, 170, 0.75)');
  grad.addColorStop(0.7, 'rgba(255, 190, 90, 0.25)');
  grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class BulletImpactSystem {
  private decalTex: THREE.CanvasTexture;
  private flashTex: THREE.CanvasTexture;
  private decalMesh: THREE.InstancedMesh;
  private flashMesh: THREE.InstancedMesh;
  private decals: ImpactDecalSlot[] = [];
  private flashes: ImpactFlashSlot[] = [];
  private decalCursor = 0;
  private flashCursor = 0;
  private activeDecals = 0;
  private activeFlashes = 0;

  constructor(scene: THREE.Scene) {
    this.decalTex = createBulletDecalTexture();
    this.flashTex = createImpactFlashTexture();

    const decalGeo = new THREE.PlaneGeometry(1, 1);
    const decalMat = new THREE.MeshBasicMaterial({
      map: this.decalTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, MAX_IMPACT_DECALS);
    this.decalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decalMesh.frustumCulled = false;

    const flashGeo = new THREE.PlaneGeometry(1, 1);
    const flashMat = new THREE.MeshBasicMaterial({
      map: this.flashTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, MAX_IMPACT_FLASHES);
    this.flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flashMesh.frustumCulled = false;

    for (let i = 0; i < MAX_IMPACT_DECALS; i++) {
      this.decals.push({
        active: false,
        life: 0,
        maxLife: DECAL_LIFETIME,
        x: 0,
        y: -50,
        z: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        scale: 0.001,
        r: 1,
        g: 1,
        b: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.decalMesh.setMatrixAt(i, _dummy.matrix);
      this.decalMesh.setColorAt(i, _color.setHex(0xffffff));
    }

    for (let i = 0; i < MAX_IMPACT_FLASHES; i++) {
      this.flashes.push({
        active: false,
        life: 0,
        maxLife: 0.08,
        x: 0,
        y: -50,
        z: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        maxScale: 0.2,
        r: 1,
        g: 1,
        b: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.flashMesh.setMatrixAt(i, _dummy.matrix);
      this.flashMesh.setColorAt(i, _color.setHex(0xffffff));
    }

    this.decalMesh.computeBoundingSphere();
    this.flashMesh.computeBoundingSphere();
    this.decalMesh.visible = false;
    this.flashMesh.visible = false;
    scene.add(this.decalMesh, this.flashMesh);
  }

  public spawnStaticImpact(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    surface: ImpactSurfaceType,
    withDecal = true
  ): ImpactVisualProfile {
    const profile = getImpactVisualProfile(surface);
    _normal.set(nx, ny, nz);
    if (_normal.lengthSq() < 1e-4) _normal.set(0, 1, 0);
    else _normal.normalize();

    _quat.setFromUnitVectors(_zAxis, _normal);
    _spinQuat.setFromAxisAngle(_normal, Math.random() * Math.PI * 2);
    _quat.premultiply(_spinQuat);

    if (withDecal) {
      const slot = this.decals[this.decalCursor];
      this.decalCursor = (this.decalCursor + 1) % MAX_IMPACT_DECALS;
      if (!slot.active) this.activeDecals += 1;

      slot.active = true;
      slot.maxLife = DECAL_LIFETIME;
      slot.life = DECAL_LIFETIME;
      // Offset slightly along surface normal so zero Z-fighting
      slot.x = px + _normal.x * 0.016;
      slot.y = py + _normal.y * 0.016;
      slot.z = pz + _normal.z * 0.016;
      slot.qx = _quat.x;
      slot.qy = _quat.y;
      slot.qz = _quat.z;
      slot.qw = _quat.w;
      slot.scale = profile.decalScale * (0.85 + Math.random() * 0.35);

      _color.setHex(profile.decalHex);
      slot.r = _color.r;
      slot.g = _color.g;
      slot.b = _color.b;

      const idx = (this.decalCursor - 1 + MAX_IMPACT_DECALS) % MAX_IMPACT_DECALS;
      _dummy.position.set(slot.x, slot.y, slot.z);
      _dummy.quaternion.set(slot.qx, slot.qy, slot.qz, slot.qw);
      _dummy.scale.setScalar(slot.scale);
      _dummy.updateMatrix();
      this.decalMesh.setMatrixAt(idx, _dummy.matrix);
      this.decalMesh.setColorAt(idx, _color);
      this.decalMesh.instanceMatrix.needsUpdate = true;
      if (this.decalMesh.instanceColor) this.decalMesh.instanceColor.needsUpdate = true;
      this.decalMesh.visible = true;
    }

    // Impact flash burst ring
    const fSlot = this.flashes[this.flashCursor];
    const fIdx = this.flashCursor;
    this.flashCursor = (this.flashCursor + 1) % MAX_IMPACT_FLASHES;
    if (!fSlot.active) this.activeFlashes += 1;

    fSlot.active = true;
    fSlot.maxLife = 0.075;
    fSlot.life = 0.075;
    fSlot.x = px + _normal.x * 0.028;
    fSlot.y = py + _normal.y * 0.028;
    fSlot.z = pz + _normal.z * 0.028;
    fSlot.qx = _quat.x;
    fSlot.qy = _quat.y;
    fSlot.qz = _quat.z;
    fSlot.qw = _quat.w;
    fSlot.maxScale = profile.flashScale * (0.85 + Math.random() * 0.35);
    _color.setHex(profile.flashHex);
    fSlot.r = _color.r;
    fSlot.g = _color.g;
    fSlot.b = _color.b;

    _dummy.position.set(fSlot.x, fSlot.y, fSlot.z);
    _dummy.quaternion.set(fSlot.qx, fSlot.qy, fSlot.qz, fSlot.qw);
    _dummy.scale.setScalar(fSlot.maxScale * 0.55);
    _dummy.updateMatrix();
    this.flashMesh.setMatrixAt(fIdx, _dummy.matrix);
    this.flashMesh.setColorAt(fIdx, _color);
    this.flashMesh.instanceMatrix.needsUpdate = true;
    if (this.flashMesh.instanceColor) this.flashMesh.instanceColor.needsUpdate = true;
    this.flashMesh.visible = true;

    return profile;
  }

  public update(dt: number): void {
    if (this.activeDecals > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_IMPACT_DECALS; i++) {
        const d = this.decals[i];
        if (!d.active) continue;
        d.life -= dt;
        if (d.life <= 0) {
          d.active = false;
          this.activeDecals = Math.max(0, this.activeDecals - 1);
          _dummy.position.set(0, -50, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          this.decalMesh.setMatrixAt(i, _dummy.matrix);
          dirty = true;
        } else if (d.life < 2.0) {
          const shrink = d.life / 2.0;
          _dummy.position.set(d.x, d.y, d.z);
          _dummy.quaternion.set(d.qx, d.qy, d.qz, d.qw);
          _dummy.scale.setScalar(Math.max(0.002, d.scale * shrink));
          _dummy.updateMatrix();
          this.decalMesh.setMatrixAt(i, _dummy.matrix);
          dirty = true;
        }
      }
      if (dirty) {
        this.decalMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.activeDecals === 0) {
        this.decalMesh.visible = false;
      }
    }

    if (this.activeFlashes > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_IMPACT_FLASHES; i++) {
        const f = this.flashes[i];
        if (!f.active) continue;
        dirty = true;
        f.life -= dt;
        if (f.life <= 0) {
          f.active = false;
          this.activeFlashes = Math.max(0, this.activeFlashes - 1);
          _dummy.position.set(0, -50, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          this.flashMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const progress = 1 - f.life / f.maxLife;
        const sc = f.maxScale * (0.45 + progress * 0.9) * (1 - progress * 0.45);
        _dummy.position.set(f.x, f.y, f.z);
        _dummy.quaternion.set(f.qx, f.qy, f.qz, f.qw);
        _dummy.scale.setScalar(Math.max(0.005, sc));
        _dummy.updateMatrix();
        this.flashMesh.setMatrixAt(i, _dummy.matrix);
      }
      if (dirty) {
        this.flashMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.activeFlashes === 0) {
        this.flashMesh.visible = false;
      }
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_IMPACT_DECALS; i++) {
      this.decals[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.decalMesh.setMatrixAt(i, _dummy.matrix);
    }
    for (let i = 0; i < MAX_IMPACT_FLASHES; i++) {
      this.flashes[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.flashMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.activeDecals = 0;
    this.activeFlashes = 0;
    this.decalMesh.instanceMatrix.needsUpdate = true;
    this.flashMesh.instanceMatrix.needsUpdate = true;
    this.decalMesh.visible = false;
    this.flashMesh.visible = false;
  }

  public dispose(): void {
    this.decalMesh.geometry.dispose();
    (this.decalMesh.material as THREE.Material).dispose();
    this.flashMesh.geometry.dispose();
    (this.flashMesh.material as THREE.Material).dispose();
    this.decalTex.dispose();
    this.flashTex.dispose();
  }
}
