import * as THREE from 'three';
import { TextureBundle } from './textures';
import { PhysicsPropState, PropKind, StaticBox } from './types';

export interface MannequinRagdollRig {
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  armLPivot: THREE.Group;
  armRPivot: THREE.Group;
  legLPivot: THREE.Group;
  legRPivot: THREE.Group;
}

export interface PropMeshEntry {
  group: THREE.Group;
  flashMesh: THREE.Mesh;
  shadow: THREE.Mesh;
  mannequinRig?: MannequinRagdollRig;
}

export interface WorldBuildResult {
  staticBoxes: StaticBox[];
  dynamicProps: PhysicsPropState[];
  propMeshes: Map<string, PropMeshEntry>;
}

const TILE_METERS = 2.0; // Kenney 1024x1024 has 2x2 major meter quadrants -> 2m per repeat = 1m/square

function applyWorldPlaneUVs(geo: THREE.PlaneGeometry, w: number, d: number, tileMeters = TILE_METERS): void {
  const uv = geo.attributes.uv;
  const rx = w / tileMeters;
  const ry = d / tileMeters;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
  }
  uv.needsUpdate = true;
}

function applyWorldBoxUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number, tileMeters = TILE_METERS): void {
  const uv = geo.attributes.uv;
  // BoxGeometry face order: +X (d,h), -X (d,h), +Y (w,d), -Y (w,d), +Z (w,h), -Z (w,h)
  const scales: Array<[number, number]> = [
    [d / tileMeters, h / tileMeters],
    [d / tileMeters, h / tileMeters],
    [w / tileMeters, d / tileMeters],
    [w / tileMeters, d / tileMeters],
    [w / tileMeters, h / tileMeters],
    [w / tileMeters, h / tileMeters],
  ];
  for (let face = 0; face < 6; face++) {
    const [sx, sy] = scales[face];
    const base = face * 4;
    for (let v = 0; v < 4; v++) {
      const idx = base + v;
      uv.setXY(idx, uv.getX(idx) * sx, uv.getY(idx) * sy);
    }
  }
  uv.needsUpdate = true;
}

function applyWorldRampUVs(geo: THREE.BufferGeometry, tileMeters = TILE_METERS): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (nx > 0.7) {
      uv.setXY(i, pz / tileMeters, py / tileMeters);
    } else if (ny > 0.45) {
      uv.setXY(i, px / tileMeters, pz / tileMeters);
    } else {
      uv.setXY(i, px / tileMeters, py / tileMeters);
    }
  }
  uv.needsUpdate = true;
}

export function getBaseplateZoneName(x: number, z: number): string {
  if (x >= 5 && z >= -112 && z <= 102) return 'Pista de Rampas';
  if (x <= -4 && x >= -30 && z >= -42 && z <= 18) return 'Zona de Tiro';
  if (x <= -24 && z >= -90 && z <= 28) return 'Circuito Parkour';
  if (z >= 45) return 'Zona de Derrape';
  return 'Baseplate Central';
}

export function buildPrototypeBaseplate(scene: THREE.Scene, tex: TextureBundle): WorldBuildResult {
  const staticBoxes: StaticBox[] = [];
  const dynamicProps: PhysicsPropState[] = [];
  const propMeshes = new Map<string, PropMeshEntry>();

  // =========================================================================
  // KENNEY PROTOTYPE MATERIALS (ONLY for Baseplate, Ramps & Blocks)
  // =========================================================================
  const makeProtoMat = (map: THREE.Texture, roughness = 0.85, metalness = 0.03, tint = 0xffffff) =>
    new THREE.MeshStandardMaterial({
      color: tint,
      map,
      roughness,
      metalness,
    });

  const floorDarkMat = makeProtoMat(tex.kenney.darkGrid, 0.9, 0.02);
  const runwayCheckerMat = makeProtoMat(tex.kenney.darkChecker, 0.86, 0.03);
  const darkDiagMat = makeProtoMat(tex.kenney.darkDiag, 0.86, 0.04);
  const lightGridMat = makeProtoMat(tex.kenney.lightGrid, 0.84, 0.03, 0xd8dce2);
  const lightCheckerMat = makeProtoMat(tex.kenney.lightChecker, 0.84, 0.03, 0xd4d8de);
  const orangeGridMat = makeProtoMat(tex.kenney.orangeGrid, 0.76, 0.05);
  const orangeDiagMat = makeProtoMat(tex.kenney.orangeDiag, 0.76, 0.05);
  const greenGridMat = makeProtoMat(tex.kenney.greenGrid, 0.78, 0.04);
  const greenDiagMat = makeProtoMat(tex.kenney.greenDiag, 0.78, 0.04);
  const purpleGridMat = makeProtoMat(tex.kenney.purpleGrid, 0.78, 0.05);
  const purpleDiagMat = makeProtoMat(tex.kenney.purpleDiag, 0.78, 0.05);
  const redGridMat = makeProtoMat(tex.kenney.redGrid, 0.76, 0.05);
  const redDiagMat = makeProtoMat(tex.kenney.redDiag, 0.76, 0.05);

  const addStaticBox = (
    id: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    climbable = true
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    applyWorldBoxUVs(geo, w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    staticBoxes.push({
      id,
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      climbable,
    });
    return mesh;
  };

  const addFloorPad = (x: number, y: number, z: number, w: number, d: number, mat: THREE.Material) => {
    const geo = new THREE.PlaneGeometry(w, d);
    applyWorldPlaneUVs(geo, w, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  };

  const addStuntRamp = (
    id: string,
    rx: number,
    rz: number,
    rw: number,
    rl: number,
    rh: number,
    axis: 'z-' | 'z+' | 'x+',
    mat: THREE.Material
  ) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(rl, 0);
    shape.lineTo(rl, rh);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: rw, bevelEnabled: false });

    if (axis === 'z-') {
      // Low at maxZ, high at minZ
      geo.rotateY(Math.PI / 2);
      geo.translate(-rw / 2, 0, rl / 2);
    } else if (axis === 'z+') {
      // Low at minZ, high at maxZ
      geo.rotateY(-Math.PI / 2);
      geo.translate(rw / 2, 0, -rl / 2);
    } else {
      // 'x+': low at minX, high at maxX
      geo.translate(-rl / 2, 0, -rw / 2);
    }
    applyWorldRampUVs(geo);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(rx, 0, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);

    const halfX = axis === 'x+' ? rl / 2 : rw / 2;
    const halfZ = axis === 'x+' ? rw / 2 : rl / 2;
    staticBoxes.push({
      id,
      minX: rx - halfX,
      maxX: rx + halfX,
      minY: 0,
      maxY: rh,
      minZ: rz - halfZ,
      maxZ: rz + halfZ,
      climbable: false,
      isRamp: true,
      rampAxis: axis,
      rampLowY: 0,
      rampHighY: rh,
    });
  };

  // =========================================================================
  // 1. LONG KENNEY PROTOTYPE BASEPLATE FLOOR & MARKED TESTING STRIPS
  // =========================================================================
  // Continuous extended horizon baseplate (480m x 560m) so no void edge ever shows
  addFloorPad(0, 0, 0, 480, 560, floorDarkMat);

  // Marked Testing Runway Lanes (y = 0.015 so zero Z-fighting)
  // Long Ramp Highway (East side: x = +18, 18m x 210m)
  addFloorPad(18, 0.015, -4, 18, 210, runwayCheckerMat);
  // Parallel Return Ramp Track (x = +34, 12m x 190m)
  addFloorPad(34, 0.015, 0, 12, 190, darkDiagMat);
  // Central Spawn & Shooting Range Apron (dark checker keeps crisp contrast for white targets & cardboard)
  addFloorPad(-12, 0.015, -8, 28, 66, darkDiagMat);
  // Parkour Compound Pad (West side)
  addFloorPad(-37, 0.015, -24, 22, 120, runwayCheckerMat);

  // Open outer boundary enabling free traversal across expanded airfield and river zones
  addStaticBox('outer-w', -130, 0, 0, 2.0, 4.0, 380, lightCheckerMat, false);
  addStaticBox('outer-e', 130, 0, 0, 2.0, 4.0, 380, lightCheckerMat, false);
  addStaticBox('outer-n', 0, 0, -180, 260, 4.0, 2.0, lightCheckerMat, false);
  addStaticBox('outer-s', 0, 0, 180, 260, 4.0, 2.0, lightCheckerMat, false);

  // =========================================================================
  // 2. LONG STUNT RAMP RUNWAY & ELEVATED BRIDGE JUMP COURSE (East Side)
  // =========================================================================
  // Ramp 1: Medium Warm-Up Launch Ramp (drives North -Z)
  addStuntRamp('ramp-warmup', 18, -14, 6.4, 9.0, 2.35, 'z-', orangeGridMat);

  // Tabletop Landing Bridge after Ramp 1 (gap z = -18.5 .. -27, deck z = -27 .. -41)
  addStaticBox('ramp-bridge-deck', 18, 0, -34, 7.6, 2.1, 14.0, purpleGridMat, true);
  // Replacement ramp on open ground east of the bridge: its top no longer runs into the deck wall
  addStuntRamp('ramp-east-open', 42, -40, 7.6, 9.0, 2.1, 'x+', orangeGridMat);

  // Ramp 2: High-Speed Mega Jump Ramp near far North end (z = -78)
  addStuntRamp('ramp-mega', 18, -78, 7.2, 12.5, 3.4, 'z-', redDiagMat);

  // Return Ramp on Parallel Lane (drives South +Z)
  addStuntRamp('ramp-return', 34, 12, 6.4, 9.5, 2.45, 'z+', orangeDiagMat);

  // Cross-Baseplate Side Ramp at South Drift Zone (drives East +X)
  addStuntRamp('ramp-cross-east', 2, 62, 6.0, 9.2, 2.25, 'x+', orangeGridMat);

  // Low stunt kicker block & side quarter-platform
  addStaticBox('drift-guide-wall', 44, 0, 62, 1.2, 1.4, 24, lightGridMat, true);

  // =========================================================================
  // 3. SHOOTING RANGE & PHYSICS BAY STRUCTURES (Kenney Blocks)
  // =========================================================================
  // Shooting Range Backstop Wall (z = -38, behind far targets)
  addStaticBox('range-backstop', -14, 0, -38.5, 28, 4.2, 1.4, redGridMat, false);
  // Side wing walls framing the range cleanly
  addStaticBox('range-wall-w', -27.5, 0, -14, 1.2, 2.8, 48, lightGridMat, true);
  // Low range firing counter / cover barrier right ahead-left of spawn
  addStaticBox('range-counter-1', -10, 0, 15.5, 5.2, 0.95, 1.0, lightGridMat, true);
  addStaticBox('range-counter-2', -18.5, 0, 15.5, 5.2, 0.95, 1.0, lightGridMat, true);
  // Raised firing platform to shoot from above
  addStaticBox('range-overlook-step', -25.2, 0, 4.0, 2.4, 1.25, 2.4, greenGridMat, true);
  addStaticBox('range-overlook-deck', -25.2, 0, -1.0, 3.4, 2.45, 5.6, purpleGridMat, true);

  // =========================================================================
  // 4. CLIMBABLE PARKOUR & MANTLE OBSTACLE COURSE (West Side)
  // =========================================================================
  // Quick Vault Barriers near spawn (1.1m & 1.45m)
  addStaticBox('vault-1', -6.5, 0, 19.5, 3.2, 1.1, 0.85, greenGridMat, true);
  addStaticBox('vault-2', -6.5, 0, 15.5, 3.2, 1.5, 0.85, greenDiagMat, true);

  // Progressive Parkour Staircase Tower (1.2 -> 2.4 -> 3.6 -> 4.8 -> Skybridge -> 4.8 Tower)
  addStaticBox('pk-step-1', -34, 0, 16, 3.2, 1.2, 3.2, greenGridMat, true);
  addStaticBox('pk-step-2', -34, 0, 12.2, 3.2, 2.4, 3.2, greenDiagMat, true);
  addStaticBox('pk-step-3', -34, 0, 8.4, 3.2, 3.6, 3.2, orangeGridMat, true);
  addStaticBox('pk-tower-a', -34, 0, 2.8, 5.2, 4.8, 6.4, purpleGridMat, true);

  // Elevated Skybridge & Second Parkour Tower
  addStaticBox('pk-bridge', -34, 4.4, -7.4, 2.8, 0.4, 14.0, purpleDiagMat, true);
  addStaticBox('pk-tower-b', -34, 0, -19.4, 5.6, 4.8, 6.4, purpleGridMat, true);
  addStaticBox('pk-tower-top', -34, 4.8, -20.4, 3.2, 1.35, 3.2, redGridMat, true);

  // North Parkour Stepping Blocks & Jump Gaps (z = -30 .. -70)
  addStaticBox('pk-hop-1', -34, 0, -32, 3.0, 1.8, 3.0, greenGridMat, true);
  addStaticBox('pk-hop-2', -34, 0, -39, 3.0, 2.6, 3.0, greenDiagMat, true);
  addStaticBox('pk-hop-3', -34, 0, -46, 3.0, 3.2, 3.0, orangeGridMat, true);
  addStaticBox('pk-platform-n', -34, 0, -56, 6.5, 3.2, 10.0, lightGridMat, true);

  // Prototype landmark monoliths at far ends for depth perception along the 230m baseplate
  addStaticBox('landmark-north', 0, 0, -104, 10, 8.5, 5, darkDiagMat, false);
  addStaticBox('landmark-north-crown', 0, 8.5, -104, 6, 3.5, 3.5, orangeGridMat, false);
  addStaticBox('landmark-south', -18, 0, 96, 8, 6.0, 6, darkDiagMat, false);

  // =========================================================================
  // 5. UNTOUCHED DYNAMIC PHYSICS PROPS (Shared geometries & materials for GPU efficiency)
  // =========================================================================
  const steelFrameMat = new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.45, metalness: 0.72 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.barrel, roughness: 0.45, metalness: 0.35 });
  const cardboardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.cardboard, roughness: 0.9, metalness: 0.02 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.woodCrate, roughness: 0.82, metalness: 0.05 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xe8621c, roughness: 0.55, metalness: 0.05 });
  const coneBandMat = new THREE.MeshStandardMaterial({ color: 0xf1f2f4, roughness: 0.35 });
  const trashMat = new THREE.MeshStandardMaterial({ color: 0x626b75, roughness: 0.45, metalness: 0.65 });
  const targetMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.target, roughness: 0.6 });
  const mannequinMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.5, metalness: 0.02 });
  const sharedFlashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false });
  const sharedShadowGeo = new THREE.CircleGeometry(1, 12);
  const sharedShadowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  // Pooled per-kind geometries
  const barrelBodyGeo = new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12);
  const barrelCapGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8);
  const barrelFlashGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.22, 10);
  barrelFlashGeo.translate(0, 0.6, 0);

  const cardboardGeo = new THREE.BoxGeometry(0.84, 0.84, 0.84);
  const cardboardFlashGeo = new THREE.BoxGeometry(0.86, 0.86, 0.86);
  cardboardFlashGeo.translate(0, 0.42, 0);

  const crateGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
  const crateFlashGeo = new THREE.BoxGeometry(1.02, 1.02, 1.02);
  crateFlashGeo.translate(0, 0.5, 0);

  const coneBaseGeo = new THREE.BoxGeometry(0.46, 0.06, 0.46);
  const coneBodyGeo = new THREE.ConeGeometry(0.19, 0.74, 10);
  const coneBandGeo = new THREE.CylinderGeometry(0.09, 0.13, 0.16, 10);
  const coneFlashGeo = new THREE.ConeGeometry(0.21, 0.78, 8);
  coneFlashGeo.translate(0, 0.42, 0);

  const trashCanGeo = new THREE.CylinderGeometry(0.32, 0.27, 0.86, 10);
  const trashLidGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.08, 10);
  const trashFlashGeo = new THREE.CylinderGeometry(0.35, 0.29, 0.92, 10);
  trashFlashGeo.translate(0, 0.46, 0);

  const mqBaseGeo = new THREE.CylinderGeometry(0.3, 0.32, 0.06, 12);
  const mqLegGeo = new THREE.CylinderGeometry(0.07, 0.06, 0.72, 8);
  const mqPelvisGeo = new THREE.CylinderGeometry(0.19, 0.16, 0.24, 10);
  const mqTorsoGeo = new THREE.CylinderGeometry(0.2, 0.15, 0.46, 10);
  const mqNeckGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8);
  const mqHeadGeo = new THREE.SphereGeometry(0.13, 12, 10);
  const mqArmGeo = new THREE.CylinderGeometry(0.05, 0.045, 0.6, 8);
  const mqFlashGeo = new THREE.BoxGeometry(0.52, 1.8, 0.52);
  mqFlashGeo.translate(0, 0.9, 0);

  const tarBaseGeo = new THREE.BoxGeometry(0.7, 0.08, 0.55);
  const tarPoleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6);
  const tarBoardGeo = new THREE.BoxGeometry(0.86, 0.86, 0.08);
  const tarFlashGeo = new THREE.BoxGeometry(0.88, 0.88, 0.12);
  tarFlashGeo.translate(0, 1.25, 0);

  const spawnProp = (id: string, kind: PropKind, x: number, y: number, z: number) => {
    const group = new THREE.Group();
    let halfW = 0.4;
    let halfH = 0.4;
    let halfD = 0.4;
    let mass = 1.5;
    let maxHp = 100;
    let flashGeo: THREE.BufferGeometry;

    let mannequinRig: MannequinRagdollRig | undefined;

    if (kind === 'barrel') {
      halfW = 0.42; halfH = 0.6; halfD = 0.42; mass = 2.6; maxHp = 55;
      const body = new THREE.Mesh(barrelBodyGeo, barrelMat);
      body.position.y = 0.6;
      body.castShadow = true;
      group.add(body);
      const topCap = new THREE.Mesh(barrelCapGeo, steelFrameMat);
      topCap.position.set(0.16, 1.22, 0.12);
      group.add(topCap);
      flashGeo = barrelFlashGeo;
    } else if (kind === 'cardboard') {
      halfW = 0.42; halfH = 0.42; halfD = 0.42; mass = 0.85; maxHp = 60;
      const box = new THREE.Mesh(cardboardGeo, cardboardMat);
      box.position.y = 0.42;
      group.add(box);
      flashGeo = cardboardFlashGeo;
    } else if (kind === 'crate') {
      halfW = 0.5; halfH = 0.5; halfD = 0.5; mass = 1.8; maxHp = 110;
      const box = new THREE.Mesh(crateGeo, crateMat);
      box.position.y = 0.5;
      box.castShadow = true;
      group.add(box);
      flashGeo = crateFlashGeo;
    } else if (kind === 'cone') {
      halfW = 0.25; halfH = 0.4; halfD = 0.25; mass = 0.5; maxHp = 80;
      const base = new THREE.Mesh(coneBaseGeo, coneMat);
      base.position.y = 0.03;
      group.add(base);
      const cone = new THREE.Mesh(coneBodyGeo, coneMat);
      cone.position.y = 0.42;
      group.add(cone);
      const band = new THREE.Mesh(coneBandGeo, coneBandMat);
      band.position.y = 0.46;
      group.add(band);
      flashGeo = coneFlashGeo;
    } else if (kind === 'trashcan') {
      halfW = 0.34; halfH = 0.48; halfD = 0.34; mass = 1.2; maxHp = 90;
      const can = new THREE.Mesh(trashCanGeo, trashMat);
      can.position.y = 0.43;
      group.add(can);
      const lid = new THREE.Mesh(trashLidGeo, steelFrameMat);
      lid.position.y = 0.88;
      group.add(lid);
      flashGeo = trashFlashGeo;
    } else if (kind === 'mannequin') {
      halfW = 0.26; halfH = 0.9; halfD = 0.26; mass = 1.1; maxHp = 70;
      const baseMesh = new THREE.Mesh(mqBaseGeo, steelFrameMat);
      baseMesh.position.set(0, 0.03, 0);
      group.add(baseMesh);

      const pelvis = new THREE.Mesh(mqPelvisGeo, mannequinMat);
      pelvis.position.set(0, 0.84, 0);
      pelvis.castShadow = true;
      group.add(pelvis);

      const legLPivot = new THREE.Group();
      legLPivot.position.set(-0.09, 0.78, 0);
      const legL = new THREE.Mesh(mqLegGeo, mannequinMat);
      legL.position.set(0, -0.36, 0);
      legL.castShadow = true;
      legLPivot.add(legL);
      group.add(legLPivot);

      const legRPivot = new THREE.Group();
      legRPivot.position.set(0.09, 0.78, 0);
      const legR = new THREE.Mesh(mqLegGeo, mannequinMat);
      legR.position.set(0, -0.36, 0);
      legR.castShadow = true;
      legRPivot.add(legR);
      group.add(legRPivot);

      const torsoPivot = new THREE.Group();
      torsoPivot.position.set(0, 0.94, 0);
      const torso = new THREE.Mesh(mqTorsoGeo, mannequinMat);
      torso.position.set(0, 0.23, 0);
      torso.castShadow = true;
      torsoPivot.add(torso);

      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.48, 0);
      const neck = new THREE.Mesh(mqNeckGeo, mannequinMat);
      neck.position.set(0, 0.03, 0);
      const head = new THREE.Mesh(mqHeadGeo, mannequinMat);
      head.position.set(0, 0.18, 0);
      head.castShadow = true;
      headPivot.add(neck, head);
      torsoPivot.add(headPivot);

      const armLPivot = new THREE.Group();
      armLPivot.position.set(-0.24, 0.42, 0);
      const armL = new THREE.Mesh(mqArmGeo, mannequinMat);
      armL.position.set(-0.03, -0.22, 0);
      armL.rotation.z = 0.12;
      armL.castShadow = true;
      armLPivot.add(armL);
      torsoPivot.add(armLPivot);

      const armRPivot = new THREE.Group();
      armRPivot.position.set(0.24, 0.42, 0);
      const armR = new THREE.Mesh(mqArmGeo, mannequinMat);
      armR.position.set(0.03, -0.22, 0);
      armR.rotation.z = -0.12;
      armR.castShadow = true;
      armRPivot.add(armR);
      torsoPivot.add(armRPivot);

      group.add(torsoPivot);
      mannequinRig = { torsoPivot, headPivot, armLPivot, armRPivot, legLPivot, legRPivot };
      flashGeo = mqFlashGeo;
    } else {
      halfW = 0.45; halfH = 0.85; halfD = 0.2; mass = 2.0; maxHp = 140;
      const standBase = new THREE.Mesh(tarBaseGeo, steelFrameMat);
      standBase.position.y = 0.04;
      group.add(standBase);
      const pole = new THREE.Mesh(tarPoleGeo, steelFrameMat);
      pole.position.y = 0.58;
      group.add(pole);
      const board = new THREE.Mesh(tarBoardGeo, targetMat);
      board.position.y = 1.25;
      board.castShadow = true;
      group.add(board);
      flashGeo = tarFlashGeo;
    }

    const visualRoot = new THREE.Group();
    visualRoot.position.y = -halfH;
    while (group.children.length > 0) {
      visualRoot.add(group.children[0]);
    }
    const flashMesh = new THREE.Mesh(flashGeo, sharedFlashMat);
    flashMesh.visible = false;
    visualRoot.add(flashMesh);
    group.add(visualRoot);
    group.position.set(x, y + halfH, z);
    scene.add(group);

    const shadow = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
    const shadowRadius = Math.max(halfW, halfD) * 1.45;
    shadow.scale.set(shadowRadius, shadowRadius, 1);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(x, 0.025, z);
    scene.add(shadow);

    dynamicProps.push({
      id,
      kind,
      x, y, z,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      avx: 0, avy: 0, avz: 0,
      halfW, halfH, halfD,
      mass, hp: maxHp, maxHp,
      exploded: false, respawnTimer: 0, hitFlash: 0,
      spawnX: x, spawnY: y, spawnZ: z,
      ragdoll: kind === 'mannequin' ? {
        headPitch: 0, headRoll: 0, torsoTwist: 0,
        armLPitch: 0, armLRoll: 0, armRPitch: 0, armRRoll: 0,
        legLPitch: 0, legRPitch: 0,
      } : undefined,
    });
    propMeshes.set(id, { group, flashMesh, shadow, mannequinRig });
  };

  // Cardboard Pyramid right ahead-left of player spawn
  spawnProp('cb-1', 'cardboard', -4.2, 0.015, 10.0);
  spawnProp('cb-2', 'cardboard', -3.3, 0.015, 10.0);
  spawnProp('cb-3', 'cardboard', -2.4, 0.015, 10.0);
  spawnProp('cb-4', 'cardboard', -3.75, 0.855, 10.0);
  spawnProp('cb-5', 'cardboard', -2.85, 0.855, 10.0);
  spawnProp('cb-6', 'cardboard', -3.3, 1.695, 10.0);

  // Wooden Crate Stack
  spawnProp('cr-1', 'crate', -13.5, 0.015, 9.5);
  spawnProp('cr-2', 'crate', -12.4, 0.015, 9.5);
  spawnProp('cr-3', 'crate', -12.95, 1.015, 9.5);

  // Explosive Gas Barrels (main cluster + chain pair + runway stunt barrels)
  spawnProp('bar-1', 'barrel', -8.8, 0.015, 1.5);
  spawnProp('bar-2', 'barrel', -7.8, 0.015, 1.2);
  spawnProp('bar-3', 'barrel', -8.3, 0.015, 2.4);
  spawnProp('bar-4', 'barrel', -16.5, 0.015, -8.5);
  spawnProp('bar-5', 'barrel', -15.5, 0.015, -9.0);
  spawnProp('bar-6', 'barrel', 14.2, 0.015, 42.0);
  spawnProp('bar-7', 'barrel', 21.8, 0.015, 42.0);

  // Staggered Shooting Range Targets (14m -> 52m from spawn for ADS accuracy testing!)
  spawnProp('tar-1', 'target', -6.0, 0.015, 6.5);
  spawnProp('tar-2', 'target', -10.5, 0.015, -3.5);
  spawnProp('tar-3', 'target', -15.0, 0.015, -13.5);
  spawnProp('tar-4', 'target', -11.0, 0.015, -24.0);
  spawnProp('tar-5', 'target', -19.5, 0.015, -31.0);

  // Metal Trash Cans & Traffic Cones (runway markers + slalom cones)
  spawnProp('tc-1', 'trashcan', -2.5, 0.015, 15.5);
  spawnProp('tc-2', 'trashcan', -22.5, 0.015, 13.0);

  spawnProp('cone-1', 'cone', 12.2, 0.015, 6.0);
  spawnProp('cone-2', 'cone', 23.8, 0.015, 6.0);
  spawnProp('cone-3', 'cone', 12.2, 0.015, -6.0);
  spawnProp('cone-4', 'cone', 23.8, 0.015, -6.0);
  spawnProp('cone-5', 'cone', 14.0, 0.015, 55.0);
  spawnProp('cone-6', 'cone', 18.0, 0.015, 64.0);
  spawnProp('cone-7', 'cone', 22.0, 0.015, 73.0);
  spawnProp('cone-8', 'cone', 18.0, 0.015, 82.0);

  // Shootable mannequins: solid, knocked over by hits, stand back up after a few seconds
  spawnProp('mq-1', 'mannequin', -17.0, 0.015, 4.5);
  spawnProp('mq-2', 'mannequin', -4.5, 0.015, -6.0);
  spawnProp('mq-3', 'mannequin', -28.0, 0.015, 22.0);
  spawnProp('mq-4', 'mannequin', -20.0, 0.015, -18.0);

  return { staticBoxes, dynamicProps, propMeshes };
}
