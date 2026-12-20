import * as THREE from 'three';
import {
  buildArmAndHandPart,
  buildHeadAndFacePart,
  buildLegAndFootPart,
  buildTorsoPart,
  getArmBasisAndStations,
  getTorsoMetrics,
  SculptedPart,
  smoothstep,
} from './anatomy';
import { CharacterAtlasMaps, createCharacterAtlas } from './atlas';
import { buildAllClothingParts } from './clothes';
import { buildBeardPart, buildHairPart, buildMustachePart } from './hair';
import { computeVertexSkinWeights, createHumanoidRig, getJointPositions, MeshPartTag } from './rig';
import {
  BeardStyleId,
  CharacterConfig,
  CharacterMetrics,
  ClothingLoadout,
  ClothingSlotKey,
  createEmptyLoadout,
  Gender,
  HairStyleId,
  HatId,
  HUMANOID_BONE_NAMES,
  MODULAR_SOCKET_SPECS,
  MORPH_TARGET_NAMES,
  MorphParams,
  MorphTargetName,
  MustacheStyleId,
} from './types';

export const CLOTHING_SLOTS: ReadonlyArray<ClothingSlotKey> = [
  'shirt',
  'jacket',
  'vest',
  'pants',
  'skirt',
  'shoes',
  'gloves',
  'hat',
  'accessories',
];

export interface ModularCharacterMeshes {
  hair: THREE.SkinnedMesh | null;
  beard: THREE.SkinnedMesh | null;
  mustache: THREE.SkinnedMesh | null;
  shirt: THREE.SkinnedMesh | null;
  jacket: THREE.SkinnedMesh | null;
  vest: THREE.SkinnedMesh | null;
  pants: THREE.SkinnedMesh | null;
  skirt: THREE.SkinnedMesh | null;
  shoes: THREE.SkinnedMesh | null;
  gloves: THREE.SkinnedMesh | null;
  hat: THREE.SkinnedMesh | null;
  accessories: THREE.SkinnedMesh | null;
}

export interface BuiltCharacter {
  gender: Gender;
  group: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  modularMeshes: ModularCharacterMeshes;
  skeleton: THREE.Skeleton;
  material: THREE.MeshStandardMaterial;
  wireframeMaterial: THREE.MeshBasicMaterial;
  atlas: CharacterAtlasMaps;
  metrics: CharacterMetrics;
  wireframeOverlay: THREE.Group;
  dispose: () => void;
}

export function shouldSuppressFemaleBra(gender: Gender, clothing?: ClothingLoadout): boolean {
  if (gender !== 'female' || !clothing) return false;
  return (
    clothing.shirt.styleId !== 'none' ||
    clothing.jacket.styleId !== 'none' ||
    clothing.vest.styleId !== 'none'
  );
}

function mergeSculptedParts(parts: SculptedPart[]): {
  geometry: THREE.BufferGeometry;
  partTags: MeshPartTag[];
  positions: Float32Array;
} {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const p of parts) {
    totalVerts += p.positions.length / 3;
    totalIndices += p.indices.length;
  }

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
  const partTags: MeshPartTag[] = new Array(totalVerts);

  const morphTargets: Record<MorphTargetName, Float32Array> = {} as Record<MorphTargetName, Float32Array>;
  for (const name of MORPH_TARGET_NAMES) {
    morphTargets[name] = new Float32Array(totalVerts * 3);
  }

  let vOffset = 0;
  let iOffset = 0;

  for (const p of parts) {
    const pVerts = p.positions.length / 3;
    positions.set(p.positions, vOffset * 3);
    uvs.set(p.uvs, vOffset * 2);

    for (let k = 0; k < pVerts; k++) {
      partTags[vOffset + k] = p.partTags[k];
    }

    for (const name of MORPH_TARGET_NAMES) {
      const deltas = p.morphDeltas[name];
      const targetArr = morphTargets[name];
      for (let k = 0; k < pVerts * 3; k++) {
        const d = deltas && Number.isFinite(deltas[k]) ? deltas[k] : 0;
        targetArr[vOffset * 3 + k] = p.positions[k] + d;
      }
    }

    for (let k = 0; k < p.indices.length; k++) {
      indices[iOffset + k] = p.indices[k] + vOffset;
    }

    vOffset += pVerts;
    iOffset += p.indices.length;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  geometry.morphTargetsRelative = false;
  geometry.morphAttributes.position = MORPH_TARGET_NAMES.map((name) => {
    const attr = new THREE.BufferAttribute(morphTargets[name], 3);
    attr.name = name;
    return attr;
  });

  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i])) positions[i] = 0;
  }
  for (const name of MORPH_TARGET_NAMES) {
    const arr = morphTargets[name];
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) arr[i] = 0;
    }
  }

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return { geometry, partTags, positions };
}

function createBoundSkinnedMesh(
  parts: SculptedPart[],
  name: string,
  gender: Gender,
  skeleton: THREE.Skeleton,
  material: THREE.MeshStandardMaterial,
  wireframeMaterial: THREE.MeshBasicMaterial,
  wireframeOverlay: THREE.Group,
  sharedBindMatrix?: THREE.Matrix4,
): THREE.SkinnedMesh {
  const { geometry, partTags, positions } = mergeSculptedParts(parts);
  const { skinIndices, skinWeights } = computeVertexSkinWeights(positions, partTags, gender);

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  if (name.startsWith('BaseBody_')) {
    const restPos = new Float32Array(positions);
    const morphAttrs = geometry.morphAttributes.position ?? [];
    const restMorphs = morphAttrs.map((a) => new Float32Array(a.array as Float32Array));
    mesh.userData.restBasePositions = restPos;
    mesh.userData.restBaseMorphs = restMorphs;
    mesh.userData.restPartTags = partTags;
  }

  mesh.morphTargetDictionary = {};
  mesh.morphTargetInfluences = new Array(MORPH_TARGET_NAMES.length).fill(0);
  MORPH_TARGET_NAMES.forEach((mName, idx) => {
    mesh.morphTargetDictionary![mName] = idx;
  });

  if (sharedBindMatrix) {
    mesh.bind(skeleton, sharedBindMatrix);
  } else {
    mesh.bind(skeleton);
  }

  const wireMesh = new THREE.Mesh(geometry, wireframeMaterial);
  wireMesh.name = `Wire_${name}`;
  wireMesh.castShadow = false;
  wireMesh.receiveShadow = false;
  wireMesh.userData.sourceMeshName = name;
  wireMesh.morphTargetDictionary = { ...mesh.morphTargetDictionary };
  wireMesh.morphTargetInfluences = [...mesh.morphTargetInfluences];
  wireframeOverlay.add(wireMesh);

  return mesh;
}

function removeModularMesh(
  built: Pick<BuiltCharacter, 'group' | 'wireframeOverlay'>,
  mesh: THREE.SkinnedMesh | null,
): void {
  if (!mesh) return;
  const wireChild = built.wireframeOverlay.children.find(
    (c) => c.userData.sourceMeshName === mesh.name,
  );
  if (wireChild) {
    built.wireframeOverlay.remove(wireChild);
  }
  built.group.remove(mesh);
  mesh.geometry.dispose();
}

export function getActiveCharacterMeshes(built: BuiltCharacter): THREE.SkinnedMesh[] {
  const activeMeshes: THREE.SkinnedMesh[] = [built.skinnedMesh];
  if (built.modularMeshes.hair) activeMeshes.push(built.modularMeshes.hair);
  if (built.modularMeshes.beard) activeMeshes.push(built.modularMeshes.beard);
  if (built.modularMeshes.mustache) activeMeshes.push(built.modularMeshes.mustache);
  for (const slot of CLOTHING_SLOTS) {
    const m = built.modularMeshes[slot];
    if (m) activeMeshes.push(m);
  }
  return activeMeshes;
}

function recomputeCharacterMetrics(built: BuiltCharacter, morphs: MorphParams): void {
  const activeMeshes = getActiveCharacterMeshes(built);

  let vertices = 0;
  let triangles = 0;
  for (const m of activeMeshes) {
    vertices += m.geometry.attributes.position.count;
    triangles += m.geometry.index
      ? m.geometry.index.count / 3
      : m.geometry.attributes.position.count / 3;
  }

  const box = built.skinnedMesh.geometry.boundingBox!;
  const baseHeight = box.max.y - box.min.y;

  built.metrics = {
    vertices,
    triangles,
    bones: HUMANOID_BONE_NAMES.length,
    morphTargets: MORPH_TARGET_NAMES.length,
    materials: 1,
    heightMeters: Number((baseHeight * morphs.heightScale).toFixed(2)),
    modularSockets: MODULAR_SOCKET_SPECS.length,
  };
}

/**
 * Builds the complete Modular Human Character (A-pose, single atlas/material,
 * 76-bone Unity/Unreal Humanoid rig, 14 blendshape morph targets, modular hair/facial hair & clothing).
 */
export function buildBaseCharacter(
  config: CharacterConfig,
  anisotropy = 4,
  atlasTargetSize?: number,
): BuiltCharacter {
  const baseParts: SculptedPart[] = [
    buildTorsoPart(config.gender),
    buildHeadAndFacePart(config.gender),
    buildArmAndHandPart(config.gender, 1),
    buildArmAndHandPart(config.gender, -1),
    buildLegAndFootPart(config.gender, 1),
    buildLegAndFootPart(config.gender, -1),
  ];

  const hairColorHex = config.hairColorHex ?? '#3b281e';
  const hairGrayscale = config.hairGrayscale ?? false;
  const clothing = config.clothing ?? createEmptyLoadout();

  const atlas = createCharacterAtlas(
    config.gender,
    config.skinToneId,
    config.eyeColorId,
    config.baseFinish,
    anisotropy,
    hairColorHex,
    hairGrayscale,
    clothing,
    { suppressBra: shouldSuppressFemaleBra(config.gender, clothing), targetSize: atlasTargetSize },
  );

  const material = new THREE.MeshStandardMaterial({
    name: `BaseAtlas_${config.gender}`,
    color: 0xffffff,
    map: atlas.map,
    roughnessMap: atlas.roughnessMap,
    bumpMap: atlas.bumpMap,
    bumpScale: 0.0018,
    roughness: atlas.roughnessMap ? 1.0 : 0.68,
    metalness: 0.02,
    envMapIntensity: 0.54,
  });

  const wireframeMaterial = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    wireframe: true,
    transparent: true,
    opacity: 0.24,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rig = createHumanoidRig(config.gender);

  const group = new THREE.Group();
  group.name = `GenesisCharacter_${config.gender}`;
  group.userData.step = 7;
  group.userData.pose = 'A-Pose';
  group.userData.modularSlots = MODULAR_SOCKET_SPECS.map((s) => s.name);

  const wireframeOverlay = new THREE.Group();
  wireframeOverlay.name = `Wireframe_${config.gender}`;
  wireframeOverlay.visible = false;

  group.add(rig.rootBone);
  group.updateMatrixWorld(true);

  const skinnedMesh = createBoundSkinnedMesh(
    baseParts,
    `BaseBody_${config.gender}`,
    config.gender,
    rig.skeleton,
    material,
    wireframeMaterial,
    wireframeOverlay,
  );
  group.add(skinnedMesh);
  group.add(wireframeOverlay);

  const modularMeshes: ModularCharacterMeshes = {
    hair: null,
    beard: null,
    mustache: null,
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

  const built: BuiltCharacter = {
    gender: config.gender,
    group,
    skinnedMesh,
    modularMeshes,
    skeleton: rig.skeleton,
    material,
    wireframeMaterial,
    atlas,
    metrics: {
      vertices: 0,
      triangles: 0,
      bones: HUMANOID_BONE_NAMES.length,
      morphTargets: MORPH_TARGET_NAMES.length,
      materials: 1,
      heightMeters: 0,
      modularSockets: MODULAR_SOCKET_SPECS.length,
    },
    wireframeOverlay,
    dispose: () => {
      built.skinnedMesh.geometry.dispose();
      if (built.modularMeshes.hair) built.modularMeshes.hair.geometry.dispose();
      if (built.modularMeshes.beard) built.modularMeshes.beard.geometry.dispose();
      if (built.modularMeshes.mustache) built.modularMeshes.mustache.geometry.dispose();
      for (const slot of CLOTHING_SLOTS) {
        const m = built.modularMeshes[slot];
        if (m) m.geometry.dispose();
      }
      built.material.dispose();
      built.wireframeMaterial.dispose();
      built.atlas.dispose();
    },
  };

  refreshCharacterHair(built, {
    hairStyle: config.hairStyle ?? 'bald',
    beardStyle: config.beardStyle ?? 'none',
    mustacheStyle: config.mustacheStyle ?? 'none',
    hatStyle: clothing.hat.styleId,
    morphs: config.morphs,
  });

  refreshCharacterClothing(built, clothing, config.morphs);

  applyCharacterMorphs(built, config.morphs);
  recomputeCharacterMetrics(built, config.morphs);

  return built;
}

export function refreshCharacterHair(
  built: BuiltCharacter,
  opts: {
    hairStyle?: HairStyleId;
    beardStyle?: BeardStyleId;
    mustacheStyle?: MustacheStyleId;
    hatStyle?: HatId;
    morphs: MorphParams;
  },
): void {
  const hairStyle = opts.hairStyle ?? 'bald';
  const beardStyle = opts.beardStyle ?? 'none';
  const mustacheStyle = opts.mustacheStyle ?? 'none';
  const hatStyle = opts.hatStyle ?? 'none';

  const sharedBindMatrix = built.skinnedMesh.bindMatrix;

  // Swap Hair Mesh (tuck crown cleanly when wearing a hat/helmet)
  removeModularMesh(built, built.modularMeshes.hair);
  built.modularMeshes.hair = null;
  const hairPart = buildHairPart(built.gender, hairStyle, hatStyle);
  if (hairPart) {
    const hairMesh = createBoundSkinnedMesh(
      [hairPart],
      `Hair_${built.gender}_${hairStyle}`,
      built.gender,
      built.skeleton,
      built.material,
      built.wireframeMaterial,
      built.wireframeOverlay,
      sharedBindMatrix,
    );
    built.group.add(hairMesh);
    built.modularMeshes.hair = hairMesh;
  }

  // Swap Beard Mesh
  removeModularMesh(built, built.modularMeshes.beard);
  built.modularMeshes.beard = null;
  const beardPart = buildBeardPart(built.gender, beardStyle);
  if (beardPart) {
    const beardMesh = createBoundSkinnedMesh(
      [beardPart],
      `Beard_${built.gender}_${beardStyle}`,
      built.gender,
      built.skeleton,
      built.material,
      built.wireframeMaterial,
      built.wireframeOverlay,
      sharedBindMatrix,
    );
    built.group.add(beardMesh);
    built.modularMeshes.beard = beardMesh;
  }

  // Swap Mustache Mesh
  removeModularMesh(built, built.modularMeshes.mustache);
  built.modularMeshes.mustache = null;
  const mustachePart = buildMustachePart(built.gender, mustacheStyle);
  if (mustachePart) {
    const mustacheMesh = createBoundSkinnedMesh(
      [mustachePart],
      `Mustache_${built.gender}_${mustacheStyle}`,
      built.gender,
      built.skeleton,
      built.material,
      built.wireframeMaterial,
      built.wireframeOverlay,
      sharedBindMatrix,
    );
    built.group.add(mustacheMesh);
    built.modularMeshes.mustache = mustacheMesh;
  }

  applyCharacterMorphs(built, opts.morphs);
  recomputeCharacterMetrics(built, opts.morphs);
}

function projectPointToSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): { cx: number; cy: number; cz: number; along: number; len: number; dist: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  const len = Math.sqrt(lenSq) || 1;
  const u = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq)) : 0;
  const cx = ax + abx * u;
  const cy = ay + aby * u;
  const cz = az + abz * u;
  const dist = Math.hypot(px - cx, py - cy, pz - cz);
  return { cx, cy, cz, along: u * len, len, dist };
}

/**
 * Dynamically tucks covered BaseBody interior vertices softly beneath equipped garments
 * (matching hair-under-hat crown tucking) so extreme bends never cause skin poke-through,
 * while restoring exact naked proportions when garments are removed ('none').
 */
export function applyCoveredSkinTuck(built: BuiltCharacter, clothing: ClothingLoadout): void {
  const mesh = built.skinnedMesh;
  const restPos = mesh.userData.restBasePositions as Float32Array | undefined;
  const restMorphs = mesh.userData.restBaseMorphs as Float32Array[] | undefined;
  const partTags = mesh.userData.restPartTags as MeshPartTag[] | undefined;
  if (!restPos || !restMorphs || !partTags) return;

  const geo = mesh.geometry;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const dstPos = posAttr.array as Float32Array;
  const morphAttrs = (geo.morphAttributes.position ?? []) as THREE.BufferAttribute[];

  // Start from exact untucked rest geometry & morph buffers
  dstPos.set(restPos);
  for (let m = 0; m < morphAttrs.length; m++) {
    const srcM = restMorphs[m];
    if (srcM) (morphAttrs[m].array as Float32Array).set(srcM);
  }

  const shirtId = clothing.shirt.styleId;
  const jacketId = clothing.jacket.styleId;
  const vestId = clothing.vest.styleId;
  const pantsId = clothing.pants.styleId;
  const skirtId = clothing.skirt.styleId;
  const shoesId = clothing.shoes.styleId;
  const glovesId = clothing.gloves.styleId;

  const isBare =
    shirtId === 'none' &&
    jacketId === 'none' &&
    vestId === 'none' &&
    pantsId === 'none' &&
    skirtId === 'none' &&
    shoesId === 'none' &&
    glovesId === 'none';

  if (isBare) {
    posAttr.needsUpdate = true;
    for (const ma of morphAttrs) ma.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return;
  }

  const gender = built.gender;
  const j = getJointPositions(gender);
  const { yStart, yTop } = getTorsoMetrics(gender);
  const armL = getArmBasisAndStations(gender, 1);
  const armR = getArmBasisAndStations(gender, -1);

  const hasLongPants = pantsId !== 'none' && pantsId !== 'shorts' && pantsId !== 'swim_trunks';
  const hasShorts = pantsId === 'shorts' || pantsId === 'swim_trunks';
  const hasSkirt = skirtId !== 'none';
  const skirtHemY =
    skirtId === 'pencil'
      ? j.kneeY + 0.035
      : skirtId === 'pleated'
        ? j.kneeY + 0.10
        : skirtId === 'sarong'
          ? j.kneeY + 0.02
          : j.hipY - 0.19;

  const isClosedJacket =
    jacketId === 'firefighter_coat' || jacketId === 'military_jacket' || jacketId === 'priest_cassock';
  const hasJacket = jacketId !== 'none';
  const hasShirt = shirtId !== 'none';
  const hasUntuckedShirt =
    shirtId === 'chef_coat' ||
    shirtId === 'hawaiian' ||
    shirtId === 'scrub_top' ||
    shirtId === 'prisoner_shirt';

  const sleeveMode: 'none' | 'cap' | 'short' | 'long' = hasJacket
    ? 'long'
    : !hasShirt || shirtId === 'bikini_halter'
      ? 'none'
      : shirtId === 'tank_top'
        ? 'cap'
        : shirtId === 'wetsuit_top' || shirtId === 'chef_coat' || shirtId === 'dress_shirt'
          ? 'long'
          : 'short';

  const vCount = partTags.length;
  for (let i = 0; i < vCount; i++) {
    const tag = partTags[i];
    const idx3 = i * 3;
    const x = restPos[idx3];
    const y = restPos[idx3 + 1];
    const z = restPos[idx3 + 2];

    let dx = 0;
    let dy = 0;
    let dz = 0;

    if (tag === 'torso') {
      const t = (y - yStart) / (yTop - yStart);
      if (t > -0.02 && t < 0.802) {
        const angle = Math.atan2(x, z + 0.004);
        const cosA = Math.cos(angle);
        const radX = x;
        const radZ = z + 0.004;
        const rLen = Math.hypot(radX, radZ);

        if (pantsId !== 'none' && t < 0.065) {
          dy += 0.0028 * (1 - smoothstep(0.015, 0.065, t));
        }

        if (rLen > 1e-4) {
          let coverW = 0;

          // Lower pelvis/hip zone (t <= 0.258)
          if (t <= 0.258) {
            if (pantsId !== 'none') {
              coverW = Math.max(
                coverW,
                1 - smoothstep(0.228, 0.258, t),
              );
            } else if (hasSkirt && t > 0.025) {
              coverW = Math.max(
                coverW,
                smoothstep(0.035, 0.075, t) * (1 - smoothstep(0.224, 0.252, t)) * 0.9,
              );
            }
          }

          // Upper torso zone
          if (t >= 0.17) {
            let upperW = 0;
            if (isClosedJacket) {
              upperW = smoothstep(0.175, 0.21, t) * (1 - smoothstep(0.76, 0.798, t));
            } else {
              if (hasShirt && shirtId !== 'bikini_halter') {
                const tMinSafe = hasUntuckedShirt ? 0.178 : 0.218;
                const frontFrac = Math.max(0, cosA);
                if (shirtId === 'hawaiian') {
                  const openHalfKeep = smoothstep(0.032, 0.068, Math.abs(x));
                  const frontSideMask = cosA <= 0.15 ? 1 : openHalfKeep;
                  const topSafe = THREE.MathUtils.lerp(0.76, 0.67, frontFrac);
                  upperW = Math.max(
                    upperW,
                    smoothstep(tMinSafe, tMinSafe + 0.035, t) *
                      (1 - smoothstep(topSafe - 0.03, topSafe, t)) *
                      frontSideMask,
                  );
                } else {
                  const frontTop =
                    shirtId === 'chef_coat' || shirtId === 'wetsuit_top'
                      ? 0.76
                      : shirtId === 'dress_shirt' || shirtId === 'polo' || shirtId === 'prisoner_shirt'
                        ? 0.735
                        : shirtId === 'tshirt'
                          ? 0.685
                          : 0.635;
                  const backTop =
                    shirtId === 'chef_coat' || shirtId === 'wetsuit_top' ? 0.785 : 0.775;
                  const topSafe = THREE.MathUtils.lerp(backTop, frontTop, frontFrac);
                  upperW = Math.max(
                    upperW,
                    smoothstep(tMinSafe, tMinSafe + 0.035, t) *
                      (1 - smoothstep(topSafe - 0.03, topSafe, t)),
                  );
                }
              }

              if (hasJacket) {
                const openFrontHalf = smoothstep(0.042, 0.085, Math.abs(x));
                const jacketFrontMask = cosA <= 0.22 ? 1 : t < 0.46 ? Math.max(0.5, openFrontHalf) : openFrontHalf;
                const jW =
                  smoothstep(0.175, 0.21, t) *
                  (1 - smoothstep(0.74, 0.785, t)) *
                  jacketFrontMask;
                upperW = Math.max(upperW, jW);
              }

              if (vestId === 'tactical_vest' || vestId === 'life_vest') {
                const vW = smoothstep(0.27, 0.31, t) * (1 - smoothstep(0.64, 0.69, t)) * 0.9;
                upperW = Math.max(upperW, vW);
              }
            }
            coverW = Math.max(coverW, upperW);
          }

          if (coverW > 0.001) {
            const tuckAmt = 0.0046 * coverW;
            dx = -(radX / rLen) * tuckAmt;
            dz = -(radZ / rLen) * tuckAmt;
          }
        }
      }
    } else if (tag === 'armL' || tag === 'armR') {
      const ab = tag === 'armL' ? armL : armR;
      const wrOff = (x - ab.wr.x) * ab.T.x + (y - ab.wr.y) * ab.T.y + (z - ab.wr.z) * ab.T.z;

      if (wrOff < -0.012 && sleeveMode !== 'none') {
        const upProj = projectPointToSegment(
          x,
          y,
          z,
          ab.shIn.x,
          ab.shIn.y,
          ab.shIn.z,
          ab.el.x,
          ab.el.y,
          ab.el.z,
        );
        const loProj = projectPointToSegment(
          x,
          y,
          z,
          ab.el.x,
          ab.el.y,
          ab.el.z,
          ab.wr.x,
          ab.wr.y,
          ab.wr.z,
        );
        const useUpper = upProj.dist <= loProj.dist;
        const chosen = useUpper ? upProj : loProj;
        const alongArm = useUpper ? upProj.along : upProj.len + loProj.along;

        let coverW = 0;
        const shoulderFade = smoothstep(0.0, 0.032, alongArm);
        if (sleeveMode === 'long') {
          coverW = shoulderFade * (1 - smoothstep(upProj.len + loProj.len - 0.055, upProj.len + loProj.len - 0.025, alongArm));
        } else if (sleeveMode === 'short') {
          coverW = shoulderFade * (1 - smoothstep(upProj.len * 0.60, upProj.len * 0.74, alongArm));
        } else if (sleeveMode === 'cap') {
          coverW = shoulderFade * (1 - smoothstep(upProj.len * 0.18, upProj.len * 0.30, alongArm));
        }

        if (coverW > 0.001 && chosen.dist > 1e-4) {
          const tuckAmt = 0.0038 * coverW;
          dx = -((x - chosen.cx) / chosen.dist) * tuckAmt;
          dy = -((y - chosen.cy) / chosen.dist) * tuckAmt;
          dz = -((z - chosen.cz) / chosen.dist) * tuckAmt;
        }
      } else if (wrOff >= -0.025 && glovesId !== 'none') {
        const handProj = projectPointToSegment(
          x,
          y,
          z,
          ab.wr.x,
          ab.wr.y,
          ab.wr.z,
          ab.wr.x + ab.T.x * 0.16 * ab.scaleM,
          ab.wr.y + ab.T.y * 0.16 * ab.scaleM,
          ab.wr.z + ab.T.z * 0.16 * ab.scaleM,
        );
        if (handProj.dist > 1e-4) {
          const gloveW = smoothstep(-0.025, 0.005, wrOff) * 0.0016;
          dx = -((x - handProj.cx) / handProj.dist) * gloveW;
          dy = -((y - handProj.cy) / handProj.dist) * gloveW;
          dz = -((z - handProj.cz) / handProj.dist) * gloveW;
        }
      }
    } else if (tag === 'legL' || tag === 'legR') {
      const s = tag === 'legL' ? 1 : -1;
      if (y >= j.ankleY - 0.012) {
        let legW = 0;
        const topW = 1.0; // Upper thigh blends cleanly into pelvis/waist coverage
        if (hasLongPants) {
          const bottomLim = shoesId === 'boots' ? j.ankleY - 0.008 : j.ankleY + 0.012;
          legW = topW * smoothstep(bottomLim, bottomLim + 0.032, y);
        } else {
          if (hasShorts) {
            legW = Math.max(legW, topW * smoothstep(0.655, 0.695, y));
          }
          if (hasSkirt) {
            legW = Math.max(legW, topW * smoothstep(skirtHemY + 0.035, skirtHemY + 0.075, y) * 0.92);
          }
        }

        if (legW > 0.001) {
          const thighFrac = Math.max(0, Math.min(1, (y - j.kneeY) / Math.max(0.1, j.hipY - j.kneeY)));
          const shinFrac = Math.max(0, Math.min(1, (y - j.ankleY) / Math.max(0.1, j.kneeY - j.ankleY)));
          const cx =
            y >= j.kneeY
              ? THREE.MathUtils.lerp(s * j.kneeX, s * j.hipX * 0.90, thighFrac)
              : THREE.MathUtils.lerp(s * j.ankleX, s * j.kneeX, shinFrac);
          const cz =
            y >= j.kneeY
              ? THREE.MathUtils.lerp(j.kneeZ, 0.0, thighFrac)
              : THREE.MathUtils.lerp(j.ankleZ, j.kneeZ, shinFrac);
          const rLen = Math.hypot(x - cx, z - cz);
          const topHipFade = hasLongPants ? smoothstep(j.hipY - 0.08, j.hipY - 0.015, y) : 0;
          if (rLen > 1e-4) {
            const tuckAmt = (0.0044 + 0.0024 * topHipFade) * legW;
            dx = -((x - cx) / rLen) * tuckAmt;
            dz = -((z - cz) / rLen) * tuckAmt;
          }
          if (hasLongPants && topHipFade > 0.001 && Math.abs(x) < j.hipX * 0.92) {
            dy += 0.0042 * topHipFade;
          }
        }
      } else if (y > 0.012 && shoesId !== 'none' && shoesId !== 'sandals') {
        // Tuck foot dorsum & sides inside closed shoes while keeping sole y = 0.000 flat
        const ax = s * j.ankleX;
        const soleFade = smoothstep(0.012, 0.025, y);
        const rLen = Math.hypot(x - ax, z - 0.05);
        if (rLen > 1e-4) {
          const tuckAmt = 0.0022 * soleFade;
          dx = -((x - ax) / rLen) * tuckAmt;
          dz = -((z - 0.05) / rLen) * tuckAmt * 0.45;
        }
        dy = -0.0016 * smoothstep(0.020, 0.055, y);
      }
    }

    if (dx !== 0 || dy !== 0 || dz !== 0) {
      dstPos[idx3] = x + dx;
      dstPos[idx3 + 1] = y + dy;
      dstPos[idx3 + 2] = z + dz;
      for (let m = 0; m < morphAttrs.length; m++) {
        const mArr = morphAttrs[m].array as Float32Array;
        mArr[idx3] += dx;
        mArr[idx3 + 1] += dy;
        mArr[idx3 + 2] += dz;
      }
    }
  }

  posAttr.needsUpdate = true;
  for (const ma of morphAttrs) ma.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

export function refreshCharacterClothing(
  built: BuiltCharacter,
  clothing: ClothingLoadout,
  morphs: MorphParams,
): void {
  const sharedBindMatrix = built.skinnedMesh.bindMatrix;
  const builtParts = buildAllClothingParts(built.gender, clothing);

  for (const slot of CLOTHING_SLOTS) {
    removeModularMesh(built, built.modularMeshes[slot]);
    built.modularMeshes[slot] = null;

    const part = builtParts[slot];
    if (part && part.positions.length > 0 && part.indices.length > 0) {
      const styleId = clothing[slot].styleId;
      const mesh = createBoundSkinnedMesh(
        [part],
        `Cloth_${built.gender}_${slot}_${styleId}`,
        built.gender,
        built.skeleton,
        built.material,
        built.wireframeMaterial,
        built.wireframeOverlay,
        sharedBindMatrix,
      );
      built.group.add(mesh);
      built.modularMeshes[slot] = mesh;
    }
  }

  applyCoveredSkinTuck(built, clothing);
  applyCharacterMorphs(built, morphs);
  recomputeCharacterMetrics(built, morphs);
}

export function applyCharacterMorphs(
  target: Pick<BuiltCharacter, 'group' | 'skinnedMesh' | 'wireframeOverlay'> & {
    modularMeshes?: ModularCharacterMeshes;
  },
  morphs: MorphParams,
): void {
  const applyToMesh = (mesh: THREE.Mesh | THREE.SkinnedMesh | null | undefined) => {
    if (!mesh) return;
    const dict = mesh.morphTargetDictionary;
    const inf = mesh.morphTargetInfluences;
    if (!dict || !inf) return;

    inf[dict.body_slim] = morphs.bodyType === 'slim' ? 1 : 0;
    inf[dict.body_robust] = morphs.bodyType === 'robust' ? 1 : 0;
    inf[dict.face_jaw] = morphs.jawWidth;
    inf[dict.face_cheekbones] = morphs.cheekbones;
    inf[dict.face_eyes] = morphs.eyeSize;
    inf[dict.face_nose] = morphs.noseWidth;
    inf[dict.face_lips] = morphs.mouthFullness;
    inf[dict.expr_smile] = morphs.testExpression;
  };

  applyToMesh(target.skinnedMesh);
  applyToMesh(target.modularMeshes?.hair);
  applyToMesh(target.modularMeshes?.beard);
  applyToMesh(target.modularMeshes?.mustache);
  if (target.modularMeshes) {
    for (const slot of CLOTHING_SLOTS) {
      applyToMesh(target.modularMeshes[slot]);
    }
  }

  for (const child of target.wireframeOverlay.children) {
    if (child instanceof THREE.Mesh) {
      applyToMesh(child);
    }
  }

  target.group.scale.setScalar(morphs.heightScale);
}

export function refreshCharacterAtlas(
  built: BuiltCharacter,
  config: CharacterConfig,
  anisotropy = 4,
): void {
  const nextAtlas = createCharacterAtlas(
    config.gender,
    config.skinToneId,
    config.eyeColorId,
    config.baseFinish,
    anisotropy,
    config.hairColorHex ?? '#3b281e',
    config.hairGrayscale ?? false,
    config.clothing,
    { suppressBra: shouldSuppressFemaleBra(config.gender, config.clothing) },
  );
  built.atlas.dispose();
  built.atlas = nextAtlas;
  built.material.map = nextAtlas.map;
  built.material.roughnessMap = nextAtlas.roughnessMap;
  built.material.bumpMap = nextAtlas.bumpMap;
  built.material.needsUpdate = true;
}
