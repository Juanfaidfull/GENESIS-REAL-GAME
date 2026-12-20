import * as THREE from 'three';

export interface UpgradedWeaponBuild {
  group: THREE.Group;
  muzzleLocal: THREE.Vector3;
  sightLocalY: number;
}

/**
 * High-craft tactical two-tone semi-automatic pistol mesh in weaponSocket space:
 * - Forward: -Z, Up: +Y, Right: +X
 * - Ergonomic grip center at (0, -0.01, 0.005) sized (w=0.023m) so 76-bone fingers wrap cleanly around
 * - Open trigger guard window around (0, 0.028, -0.038) so index finger seats inside without clipping solid walls
 */
export function buildUpgradedPistol(): UpgradedWeaponBuild {
  const group = new THREE.Group();
  group.name = 'UpgradedPistol';

  // Materials
  const slideSteel = new THREE.MeshStandardMaterial({
    color: 0x9aa6b5,
    roughness: 0.26,
    metalness: 0.88,
  });
  const slideDarkFlank = new THREE.MeshStandardMaterial({
    color: 0x2a303a,
    roughness: 0.42,
    metalness: 0.72,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x232832,
    roughness: 0.62,
    metalness: 0.25,
  });
  const gripWoodMat = new THREE.MeshStandardMaterial({
    color: 0x733f22,
    roughness: 0.68,
    metalness: 0.06,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e0,
    roughness: 0.18,
    metalness: 0.94,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d11,
    roughness: 0.9,
    metalness: 0.2,
  });
  const rearDotMat = new THREE.MeshStandardMaterial({
    color: 0xa7f3d0,
    emissive: 0x34d399,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const frontDotMat = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    emissive: 0xf97316,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });

  // 1. Ergonomic Angled Pistol Grip (slim 2.2cm alloy frame + 2.5cm across walnut side scales)
  const gripGroup = new THREE.Group();
  gripGroup.position.set(0, -0.006, 0.006);
  gripGroup.rotation.x = -0.22; // natural forward rake: tang forward (-Z), heel rearward (+Z)

  const gripCore = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.098, 0.039), frameMat);
  gripGroup.add(gripCore);

  // Tapered frontstrap & rounded backstrap spine
  const backSpine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0095, 0.0105, 0.096, 8),
    frameMat
  );
  backSpine.position.set(0, 0, 0.017);
  gripGroup.add(backSpine);

  // Textured warm walnut side grip panels (left & right)
  for (const sx of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.076, 0.031), gripWoodMat);
    panel.position.set(sx * 0.0108, 0.002, 0.001);
    gripGroup.add(panel);

    // Three subtle vertical grip serrations on each panel
    for (let i = -1; i <= 1; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.056, 0.0035), frameMat);
      rib.position.set(sx * 0.0124, 0.001, i * 0.0085 + 0.001);
      gripGroup.add(rib);
    }
  }

  // Flared magwell collar & anodized extended magazine basepad
  const magwell = new THREE.Mesh(new THREE.BoxGeometry(0.0235, 0.009, 0.043), frameMat);
  magwell.position.set(0, -0.05, 0.001);
  gripGroup.add(magwell);

  const magPad = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.012, 0.038), slideDarkFlank);
  magPad.position.set(0, -0.058, 0.001);
  gripGroup.add(magPad);

  group.add(gripGroup);

  // 2. Frame Upper Receiver, Beavertail Tang & Underbarrel Picatinny Dust Cover
  const upperFrame = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.017, 0.194), frameMat);
  upperFrame.position.set(0, 0.050, -0.070);
  group.add(upperFrame);

  // Protective beavertail tang extending above grip web
  const beavertail = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.011, 0.028), frameMat);
  beavertail.position.set(0, 0.048, 0.030);
  beavertail.rotation.x = -0.16;
  group.add(beavertail);

  // Picatinny accessory rail notches under dust cover
  const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.005, 0.068), frameMat);
  railBase.position.set(0, 0.040, -0.125);
  group.add(railBase);
  for (let i = 0; i < 4; i++) {
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.0195, 0.0035, 0.008), slideDarkFlank);
    lug.position.set(0, 0.037, -0.098 - i * 0.017);
    group.add(lug);
  }

  // Side slide-stop & thumb safety levers
  const safety = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.007, 0.020), slideDarkFlank);
  safety.position.set(0, 0.053, 0.012);
  group.add(safety);

  const slideStop = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.006, 0.030), slideDarkFlank);
  slideStop.position.set(-0.0125, 0.054, -0.038);
  group.add(slideStop);

  // 3. Open Combat Trigger Guard & Curved Chrome Trigger
  const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0045, 0.056), frameMat);
  guardBottom.position.set(0, 0.014, -0.040);
  group.add(guardBottom);

  const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.030, 0.005), frameMat);
  guardFront.position.set(0, 0.028, -0.066);
  guardFront.rotation.x = 0.12;
  group.add(guardFront);

  const triggerTop = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.015, 0.0055), chromeMat);
  triggerTop.position.set(0, 0.036, -0.038);
  triggerTop.rotation.x = -0.35;
  group.add(triggerTop);

  const triggerShoe = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.012, 0.005), chromeMat);
  triggerShoe.position.set(0, 0.026, -0.036);
  triggerShoe.rotation.x = 0.38;
  group.add(triggerShoe);

  // 4. CNC Chamfered Brushed-Steel Slide (3-plane octagonal upper profile)
  const slideMain = new THREE.Mesh(new THREE.BoxGeometry(0.0235, 0.018, 0.198), slideSteel);
  slideMain.position.set(0, 0.0675, -0.072);
  group.add(slideMain);

  const slideCrown = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.009, 0.195), slideSteel);
  slideCrown.position.set(0, 0.080, -0.072);
  group.add(slideCrown);

  // 45-degree chamfer bevels joining main slide flanks to crown
  for (const sx of [-1, 1]) {
    const bevel = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.195), slideSteel);
    bevel.position.set(sx * 0.0085, 0.0782, -0.072);
    bevel.rotation.z = sx * (Math.PI / 4);
    group.add(bevel);
  }

  // Right-side Ejection Port & Exposed Chrome Barrel Hood
  const ejectionPort = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.011, 0.034), chromeMat);
  ejectionPort.position.set(0.0102, 0.076, -0.066);
  group.add(ejectionPort);

  const chamberTop = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.004, 0.034), chromeMat);
  chamberTop.position.set(0.002, 0.0835, -0.066);
  group.add(chamberTop);

  // Rear & Front machined cocking serrations
  for (let i = 0; i < 6; i++) {
    const rSerr = new THREE.Mesh(new THREE.BoxGeometry(0.0246, 0.014, 0.0028), slideDarkFlank);
    rSerr.position.set(0, 0.0675, 0.020 - i * 0.0055);
    rSerr.rotation.x = 0.18;
    group.add(rSerr);
  }
  for (let i = 0; i < 4; i++) {
    const fSerr = new THREE.Mesh(new THREE.BoxGeometry(0.0246, 0.013, 0.0026), slideDarkFlank);
    fSerr.position.set(0, 0.0675, -0.140 - i * 0.0052);
    fSerr.rotation.x = 0.18;
    group.add(fSerr);
  }

  // Exposed Skeletonized Hammer
  const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.012), chromeMat);
  hammer.position.set(0, 0.066, 0.030);
  hammer.rotation.x = 0.42;
  group.add(hammer);

  // 5. Three-Dot Fiber-Optic Combat Iron Sights
  const rearSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.011), slideDarkFlank);
  rearSightBase.position.set(0, 0.0865, 0.016);
  group.add(rearSightBase);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.0048, 0.007, 0.010), slideDarkFlank);
    ear.position.set(sx * 0.0052, 0.090, 0.016);
    group.add(ear);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0014, 6, 6), rearDotMat);
    dot.position.set(sx * 0.0052, 0.0905, 0.0212);
    group.add(dot);
  }

  const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.0085, 0.012), slideDarkFlank);
  frontPost.position.set(0, 0.0885, -0.159);
  group.add(frontPost);

  const fiberRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0014, 0.0014, 0.013, 6).rotateX(Math.PI / 2),
    frontDotMat
  );
  fiberRod.position.set(0, 0.091, -0.159);
  group.add(fiberRod);

  // 6. Stainless Inner Barrel Crown, Hollow Bore & Guide Rod Plug
  const barrelCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0068, 0.0068, 0.012, 12).rotateX(Math.PI / 2),
    chromeMat
  );
  barrelCrown.position.set(0, 0.070, -0.172);
  group.add(barrelCrown);

  const barrelBore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.0044, 0.005, 10).rotateX(Math.PI / 2),
    boreMat
  );
  barrelBore.position.set(0, 0.070, -0.1765);
  group.add(barrelBore);

  const recoilPlug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.0045, 0.008, 10).rotateX(Math.PI / 2),
    slideDarkFlank
  );
  recoilPlug.position.set(0, 0.056, -0.170);
  group.add(recoilPlug);

  return {
    group,
    muzzleLocal: new THREE.Vector3(0, 0.070, -0.179),
    sightLocalY: 0.094,
  };
}

/**
 * Sleek high-craft AK-47 / AKM rifle mesh in weaponSocket space:
 * - Forward: -Z, Up: +Y, Right: +X
 * - Ergonomic bakelite grip centered around (0, -0.008, 0.006), w=0.023m
 * - Open trigger guard around (0, 0.026, -0.036)
 * - Curved 30-rd Bakelite banana mag at z = -0.115 (well behind left handguard support!)
 * - Contoured wood lower handguard at z = -0.175 .. -0.320 (clean grip zone z ~ -0.245)
 */
export function buildUpgradedRifle(): UpgradedWeaponBuild {
  const group = new THREE.Group();
  group.name = 'UpgradedAK47';

  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x262c35,
    roughness: 0.36,
    metalness: 0.84,
  });
  const steelMid = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.32,
    metalness: 0.86,
  });
  const chromeBolt = new THREE.MeshStandardMaterial({
    color: 0xaab4c2,
    roughness: 0.22,
    metalness: 0.92,
  });
  const woodStock = new THREE.MeshStandardMaterial({
    color: 0x8f4c22,
    roughness: 0.62,
    metalness: 0.06,
  });
  const woodGrain = new THREE.MeshStandardMaterial({
    color: 0x733a18,
    roughness: 0.68,
    metalness: 0.05,
  });
  const bakeliteMat = new THREE.MeshStandardMaterial({
    color: 0x87381a,
    roughness: 0.52,
    metalness: 0.12,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d11,
    roughness: 0.9,
    metalness: 0.2,
  });
  const frontPostGlow = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    emissive: 0xf97316,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });

  // 1. Ergonomic Bakelite AK Pistol Grip
  const gripGroup = new THREE.Group();
  gripGroup.position.set(0, -0.008, 0.006);
  gripGroup.rotation.x = -0.25; // natural AK forward rake: top tang forward (-Z), heel rearward (+Z)

  const gripCore = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.098, 0.035), bakeliteMat);
  gripGroup.add(gripCore);

  const gripBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.010, 0.096, 8),
    bakeliteMat
  );
  gripBack.position.set(0, 0, 0.015);
  gripGroup.add(gripBack);

  const gripFerrule = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.010, 0.038), steelDark);
  gripFerrule.position.set(0, 0.046, 0);
  gripGroup.add(gripFerrule);

  const gripCap = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.008, 0.037), steelDark);
  gripCap.position.set(0, -0.050, 0);
  gripGroup.add(gripCap);

  // Subtle grip checkering ribs
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.0232, 0.0032, 0.026), woodGrain);
    rib.position.set(0, i * 0.014, 0);
    gripGroup.add(rib);
  }
  group.add(gripGroup);

  // 2. Open Trigger Guard, Curved Trigger & Mag Release Latch
  const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0045, 0.050), steelDark);
  guardBottom.position.set(0, 0.013, -0.038);
  group.add(guardBottom);

  const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.024, 0.005), steelDark);
  guardFront.position.set(0, 0.024, -0.062);
  group.add(guardFront);

  const triggerShoe = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.017, 0.005), steelMid);
  triggerShoe.position.set(0, 0.026, -0.036);
  triggerShoe.rotation.x = 0.25;
  group.add(triggerShoe);

  const magLatch = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.015, 0.008), steelMid);
  magLatch.position.set(0, 0.028, -0.072);
  magLatch.rotation.x = -0.22;
  group.add(magLatch);

  // 3. Stamped Steel Receiver & Ribbed Tapered Dust Cover
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.029, 0.041, 0.204), steelDark);
  receiver.position.set(0, 0.055, -0.070);
  group.add(receiver);

  // Stamped magazine well dimples
  for (const sx of [-1, 1]) {
    const dimple = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.013, 0.028), steelMid);
    dimple.position.set(sx * 0.015, 0.050, -0.114);
    group.add(dimple);
  }

  // Dust cover (chamfered crown + 3 stamped reinforcement ribs)
  const dustBase = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.014, 0.172), steelDark);
  dustBase.position.set(0, 0.081, -0.054);
  group.add(dustBase);

  const dustCrown = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.009, 0.168), steelDark);
  dustCrown.position.set(0, 0.091, -0.054);
  group.add(dustCrown);

  for (let i = 0; i < 3; i++) {
    const dustRib = new THREE.Mesh(new THREE.BoxGeometry(0.0282, 0.005, 0.0045), steelMid);
    dustRib.position.set(0, 0.087, -0.005 - i * 0.032);
    group.add(dustRib);
  }

  // Exposed Chrome Bolt Carrier & Hooked Charging Handle on +X side
  const boltCarrier = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.014, 0.058), chromeBolt);
  boltCarrier.position.set(0.0138, 0.077, -0.092);
  group.add(boltCarrier);

  const chargeStem = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.008), chromeBolt);
  chargeStem.position.set(0.020, 0.076, -0.095);
  group.add(chargeStem);

  const chargeKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.0045, 0.010, 8),
    chromeBolt
  );
  chargeKnob.position.set(0.026, 0.079, -0.095);
  group.add(chargeKnob);

  // Classic AK Safety Selector Lever on right flank
  const selectorBar = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.009, 0.092), steelMid);
  selectorBar.position.set(0.0155, 0.062, -0.044);
  selectorBar.rotation.x = 0.08;
  group.add(selectorBar);

  // Rear Tangent Leaf Sight Block (gives crisp sightline up to front post)
  const rearSightBlock = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.018, 0.038), steelDark);
  rearSightBlock.position.set(0, 0.089, -0.155);
  group.add(rearSightBlock);

  for (const sx of [-1, 1]) {
    const notchWall = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.007, 0.014), steelMid);
    notchWall.position.set(sx * 0.0045, 0.100, -0.145);
    group.add(notchWall);
  }

  // 4. Laminated Hardwood AKM Buttstock & Stamped Buttplate
  const stockGroup = new THREE.Group();
  stockGroup.position.set(0, 0.048, 0.032);

  const stockNeck = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.040, 0.056), woodStock);
  stockNeck.position.set(0, 0.002, 0.028);
  stockNeck.rotation.x = 0.08;
  stockGroup.add(stockNeck);

  const stockBody = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.062, 0.155), woodStock);
  stockBody.position.set(0, -0.014, 0.125);
  stockBody.rotation.x = 0.14;
  stockGroup.add(stockBody);

  const stockTrim = new THREE.Mesh(new THREE.BoxGeometry(0.0272, 0.012, 0.145), woodGrain);
  stockTrim.position.set(0, -0.015, 0.125);
  stockTrim.rotation.x = 0.14;
  stockGroup.add(stockTrim);

  const buttplate = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.068, 0.009), steelDark);
  buttplate.position.set(0, -0.025, 0.203);
  buttplate.rotation.x = 0.14;
  stockGroup.add(buttplate);

  group.add(stockGroup);

  // 5. Iconic Curved 30-Round Bakelite Banana Magazine (clears handguard forend by >5cm!)
  const magSegs = [
    { y: 0.016, z: -0.114, rx: -0.10, h: 0.048 },
    { y: -0.026, z: -0.122, rx: -0.26, h: 0.048 },
    { y: -0.066, z: -0.138, rx: -0.44, h: 0.048 },
    { y: -0.102, z: -0.162, rx: -0.60, h: 0.044 },
  ];
  for (const s of magSegs) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.023, s.h, 0.052), bakeliteMat);
    seg.position.set(0, s.y, s.z);
    seg.rotation.x = s.rx;
    group.add(seg);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.025, s.h * 0.96, 0.010), woodGrain);
    spine.position.set(0, s.y, s.z + Math.cos(s.rx) * 0.018);
    spine.rotation.x = s.rx;
    group.add(spine);
  }
  const magBaseplate = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.008, 0.056), steelDark);
  magBaseplate.position.set(0, -0.122, -0.174);
  magBaseplate.rotation.x = -0.62;
  group.add(magBaseplate);

  // 6. Contoured Two-Piece Hardwood Handguard (Grip Zone z = -0.245, rounded edges for clean palm cup)
  const rearFerr = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.010), steelDark);
  rearFerr.position.set(0, 0.066, -0.176);
  group.add(rearFerr);

  const lowerHG = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.028, 0.138), woodStock);
  lowerHG.position.set(0, 0.054, -0.248);
  group.add(lowerHG);

  // Soft beveled palm swell under lower handguard
  const lowerBelly = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.010, 0.130), woodGrain);
  lowerBelly.position.set(0, 0.039, -0.248);
  group.add(lowerBelly);

  // Upper wooden gas-tube cover
  const upperHG = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.020, 0.134), woodStock);
  upperHG.position.set(0, 0.082, -0.248);
  group.add(upperHG);

  const frontFerr = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.044, 0.012), steelDark);
  frontFerr.position.set(0, 0.068, -0.320);
  group.add(frontFerr);

  // 7. Barrel, Gas Tube, 45° Gas Block, Cleaning Rod, Hooded Front Sight & Slant Muzzle Brake
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0086, 0.0092, 0.282, 10).rotateX(Math.PI / 2),
    steelDark
  );
  barrel.position.set(0, 0.065, -0.312);
  group.add(barrel);

  const gasTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0068, 0.0068, 0.155, 8).rotateX(Math.PI / 2),
    steelDark
  );
  gasTube.position.set(0, 0.086, -0.252);
  group.add(gasTube);

  const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.028, 0.024), steelDark);
  gasBlock.position.set(0, 0.075, -0.332);
  gasBlock.rotation.x = 0.55;
  group.add(gasBlock);

  const cleaningRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0028, 0.0028, 0.112, 6).rotateX(Math.PI / 2),
    steelMid
  );
  cleaningRod.position.set(0, 0.049, -0.376);
  group.add(cleaningRod);

  // Hooded AK Front Sight Tower
  const sightTowerBase = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 0.022), steelDark);
  sightTowerBase.position.set(0, 0.078, -0.425);
  group.add(sightTowerBase);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.018, 0.014), steelDark);
    ear.position.set(sx * 0.0065, 0.097, -0.425);
    ear.rotation.z = sx * 0.16;
    group.add(ear);
  }

  const frontPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0014, 0.0016, 0.014, 6),
    frontPostGlow
  );
  frontPost.position.set(0, 0.098, -0.425);
  group.add(frontPost);

  // Iconic Slanted AKM Muzzle Compensator
  const muzzleBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0108, 0.0102, 0.028, 10).rotateX(Math.PI / 2),
    steelMid
  );
  muzzleBody.position.set(0, 0.065, -0.461);
  group.add(muzzleBody);

  const muzzleBore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0054, 0.0054, 0.008, 8).rotateX(Math.PI / 2),
    boreMat
  );
  muzzleBore.position.set(0, 0.065, -0.473);
  group.add(muzzleBore);

  return {
    group,
    muzzleLocal: new THREE.Vector3(0, 0.065, -0.476),
    sightLocalY: 0.106,
  };
}
