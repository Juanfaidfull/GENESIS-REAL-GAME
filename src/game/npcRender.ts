import * as THREE from 'three';
import { NpcState, NpcVariant } from './npc';

export interface NpcMeshEntry {
  group: THREE.Group;
  torsoMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
}

const VARIANT_COLORS: Record<NpcVariant, { jacket: number; pants: number; skin: number; hair: number }> = {
  casual_crimson: { jacket: 0xb82828, pants: 0x1b2230, skin: 0xd6a37f, hair: 0x1b1d22 },
  tactical_navy: { jacket: 0x162a4a, pants: 0x11161d, skin: 0xc6936f, hair: 0x2e251e },
  civilian_olive: { jacket: 0x4d6633, pants: 0x3d3528, skin: 0xe0b18c, hair: 0x3b2b1a },
  runner_charcoal: { jacket: 0x282c34, pants: 0x141619, skin: 0xcf9b76, hair: 0x111215 },
};

export function createNpcMesh(variant: NpcVariant = 'casual_crimson'): NpcMeshEntry {
  const group = new THREE.Group();
  const colors = VARIANT_COLORS[variant];

  const jacketMat = new THREE.MeshStandardMaterial({ color: colors.jacket, roughness: 0.78, metalness: 0.08 });
  const innerShirtMat = new THREE.MeshStandardMaterial({ color: 0xdde2e8, roughness: 0.85, metalness: 0.02 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: colors.pants, roughness: 0.82, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: colors.skin, roughness: 0.68, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: colors.hair, roughness: 0.85, metalness: 0.06 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111316, roughness: 0.15, metalness: 0.8 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.72, metalness: 0.15 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.5, metalness: 0.3 });

  // Torso with layered shirt peak & jacket
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.12, 0);

  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.25), jacketMat);
  torsoMesh.castShadow = true;
  torsoGroup.add(torsoMesh);

  // Inner shirt V-neck peak
  const shirtPeak = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.26), innerShirtMat);
  shirtPeak.position.set(0, 0.2, 0.01);
  torsoGroup.add(shirtPeak);

  // Belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 0.26), beltMat);
  belt.position.set(0, -0.24, 0);
  torsoGroup.add(belt);
  group.add(torsoGroup);

  // Head & Face features
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.55, 0);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Eyes
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.04), eyeMat);
  leftEye.position.set(-0.06, 0.03, 0.122);
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.04), eyeMat);
  rightEye.position.set(0.06, 0.03, 0.122);
  headGroup.add(rightEye);

  // Hair / Cap
  const hairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.26), hairMat);
  hairMesh.position.set(0, 0.1, 0);
  headGroup.add(hairMesh);
  group.add(headGroup);

  // Arms (Left & Right with hands)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.3, 1.32, 0);
  const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.46, 0.14), jacketMat);
  lArmMesh.position.set(0, -0.2, 0);
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);
  const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), skinMat);
  lHand.position.set(0, -0.46, 0);
  leftArm.add(lHand);
  group.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.3, 1.32, 0);
  const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.46, 0.14), jacketMat);
  rArmMesh.position.set(0, -0.2, 0);
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);
  const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), skinMat);
  rHand.position.set(0, -0.46, 0);
  rightArm.add(rHand);
  group.add(rightArm);

  // Legs (Left & Right with boots)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.12, 0.82, 0);
  const lLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.17), pantsMat);
  lLegMesh.position.set(0, -0.24, 0);
  lLegMesh.castShadow = true;
  leftLeg.add(lLegMesh);
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.25), bootMat);
  lBoot.position.set(0, -0.52, 0.04);
  leftLeg.add(lBoot);
  group.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.12, 0.82, 0);
  const rLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.17), pantsMat);
  rLegMesh.position.set(0, -0.24, 0);
  rLegMesh.castShadow = true;
  rightLeg.add(rLegMesh);
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.25), bootMat);
  rBoot.position.set(0, -0.52, 0.04);
  rightLeg.add(rBoot);
  group.add(rightLeg);

  return {
    group,
    torsoMesh,
    headMesh,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftEye,
    rightEye,
  };
}

export function updateNpcMeshPose(entry: NpcMeshEntry, npc: NpcState, dt: number): void {
  entry.group.position.set(npc.x, npc.y, npc.z);
  entry.group.rotation.order = 'YXZ';
  entry.group.rotation.y = npc.yaw;

  if (npc.isDead) {
    entry.group.rotation.x = npc.bodyPitch;
    entry.group.rotation.z = npc.bodyRoll;
    entry.leftArm.rotation.set(0.5, 0, -0.7);
    entry.rightArm.rotation.set(-0.5, 0, 0.7);
    entry.leftLeg.rotation.set(0.3, 0, 0.2);
    entry.rightLeg.rotation.set(-0.3, 0, -0.2);
    
    // Fade out during last 2s of despawnTimer
    const alpha = Math.max(0, Math.min(1, npc.despawnTimer / 2.0));
    entry.group.visible = alpha > 0.01;
    return;
  }

  entry.group.visible = true;
  entry.group.rotation.x = 0;
  entry.group.rotation.z = 0;
  const swing = Math.sin(npc.walkCycle) * 0.62;
  entry.leftArm.rotation.set(swing, 0, 0.12);
  entry.rightArm.rotation.set(-swing, 0, -0.12);
  entry.leftLeg.rotation.set(-swing * 0.85, 0, 0);
  entry.rightLeg.rotation.set(swing * 0.85, 0, 0);
}
