/**
 * Pure anatomical finger-curl kinematics for the 76-bone humanoid hand rig.
 * Computes exact per-phalanx flexion angles (radians, positive = curl inward toward palm)
 * for all 5 fingers on a hand so punching, melee grips, firearm trigger/support holds,
 * multi-stage reloads, climbing, and idle sway animate all 30 real finger bones smoothly.
 */

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export interface HandFingerAngles {
  /** [opposition/abduction swing, MCP flexion, IP flexion] in radians */
  thumb: [number, number, number];
  /** [MCP, PIP, DIP] flexion angles in radians */
  index: [number, number, number];
  middle: [number, number, number];
  ring: [number, number, number];
  pinky: [number, number, number];
  /** Uniform splay factor: positive spreads fingers apart, negative presses tight into fist */
  splay: number;
  /** Scalar 0..1 summary grip tightness */
  grip: number;
}

export type HandContextWeapon =
  | 'fists'
  | 'bat'
  | 'crowbar'
  | 'pistol'
  | 'revolver'
  | 'smg'
  | 'shotgun'
  | 'rifle'
  | string;

export interface HandPoseQuery {
  side: 'left' | 'right';
  weaponId: HandContextWeapon;
  /** 0..1 raw rig curl target from FirstPersonRig (0.64 idle, 0.98 guard, 1.0 punch) */
  baseCurl: number;
  /** True while player is executing an attack */
  isAttacking: boolean;
  /** 0..1 normalized progress through current attack */
  attackProgress: number;
  /** Which hand is throwing the active punch ('left' | 'right' | null) */
  attackSide: 'left' | 'right' | null;
  /** 0..1 weapon recoil kick for trigger finger squeeze */
  recoilKick?: number;
  /** True while vaulting/climbing a ledge */
  isClimbing?: boolean;
  /** True while reloading current firearm */
  isReloading?: boolean;
  /** 0..1 normalized progress through reload animation */
  reloadProgress?: number;
  /** Continuous elapsed time (seconds) for subtle living finger micro-motion */
  time?: number;
  /** 0..1 movement intensity (0 = idle, 0.5 = walk, 1 = sprint) */
  moveSpeed?: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpTriplet(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

/**
 * Converts a normalized 0..1 finger closure factor into anatomically proportioned
 * [MCP, PIP, DIP] flexion angles (radians).
 * At curl = 1.0, fingers tuck completely inside the palm to form a tight boxing fist.
 */
function fingerAnglesFromCurl(
  curl: number,
  extraBase = 0,
  extraMid = 0,
  extraTip = 0,
): [number, number, number] {
  const c = clamp01(curl);
  return [
    lerp(0.06, 1.60, c) + extraBase,
    lerp(0.10, 1.86, c) + extraMid,
    lerp(0.08, 1.42, c) + extraTip,
  ];
}

/**
 * Cylindrical handle grip (bat / crowbar / gun grip): wraps comfortably around
 * a 2.8-3.8 cm grip diameter without folding fingertips too far into the palm.
 */
function cylinderWrapFromCurl(curl: number): [number, number, number] {
  const c = clamp01(curl);
  return [lerp(0.14, 0.96, c), lerp(0.18, 1.12, c), lerp(0.14, 0.78, c)];
}

/**
 * Converts a normalized 0..1 thumb closure factor into [oppose, MCP, IP] angles.
 * Above 0.55 the thumb actively locks across the index/middle knuckles like a real fist.
 */
function thumbAnglesFromCurl(curl: number, lockOverKnuckles: number): [number, number, number] {
  const c = clamp01(curl);
  const lock = clamp01(lockOverKnuckles);
  const oppose = lerp(0.05, 0.56, c) + lock * 0.32;
  const mcp = lerp(0.04, 0.40, c) + lock * 0.24;
  const ip = lerp(0.04, 0.30, c) + lock * 0.18;
  return [oppose, mcp, ip];
}

/**
 * Computes sequential fist closure weight for a given finger during a punch.
 * Real human fists close pinky -> ring -> middle -> index before the thumb locks across.
 */
export function computePunchFistClosure(attackProgress: number): {
  index: number;
  middle: number;
  ring: number;
  pinky: number;
  thumb: number;
  thumbLock: number;
} {
  const p = clamp01(attackProgress);

  const closeAt = (start: number, peak: number): number => {
    if (p <= peak) {
      return smoothstep(start, peak, p);
    }
    return 1.0 - 0.14 * smoothstep(0.58, 1.0, p);
  };

  const pinky = Math.max(0.28, closeAt(0.0, 0.08));
  const ring = Math.max(0.24, closeAt(0.015, 0.10));
  const middle = Math.max(0.20, closeAt(0.03, 0.125));
  const index = Math.max(0.16, closeAt(0.045, 0.15));
  const thumb = Math.max(0.22, closeAt(0.04, 0.165));
  const thumbLock = p <= 0.19 ? smoothstep(0.07, 0.19, p) : 1.0 - 0.18 * smoothstep(0.58, 1.0, p);

  return { index, middle, ring, pinky, thumb, thumbLock };
}

function computeLeftReloadFingers(weaponId: HandContextWeapon, reloadProgress: number): HandFingerAngles {
  const p = clamp01(reloadProgress);
  // Open reach (0..0.24) -> Pinch mag/shell/speedloader (0.24..0.60) ->
  // Release to slide/charging handle (0.60..0.70) -> Firm rack pinch (0.70..0.86) -> Return (0.86..1.0)
  let indexCurl: number;
  let otherCurl: number;
  let thumbCurl: number;
  let thumbLock: number;
  let splay = 0.02;

  if (p < 0.24) {
    const k = smoothstep(0, 0.24, p);
    indexCurl = lerp(0.75, 0.34, k);
    otherCurl = lerp(0.78, 0.42, k);
    thumbCurl = lerp(0.52, 0.28, k);
    thumbLock = 0.06;
    splay = lerp(-0.01, 0.04, k);
  } else if (p < 0.6) {
    const k = smoothstep(0.24, 0.42, p);
    if (weaponId === 'shotgun') {
      // Pinching individual 12-gauge shells between thumb + index/middle
      indexCurl = lerp(0.34, 0.64, k);
      otherCurl = lerp(0.42, 0.72, k);
      thumbCurl = lerp(0.28, 0.56, k);
      thumbLock = 0.15;
    } else {
      // Grasping pistol/SMG/AK magazine or speedloader firmly
      indexCurl = lerp(0.34, 0.78, k);
      otherCurl = lerp(0.42, 0.86, k);
      thumbCurl = lerp(0.28, 0.68, k);
      thumbLock = 0.22;
    }
    splay = -0.015;
  } else if (p < 0.7) {
    const k = smoothstep(0.6, 0.7, p);
    indexCurl = lerp(0.74, 0.50, k);
    otherCurl = lerp(0.82, 0.54, k);
    thumbCurl = lerp(0.64, 0.40, k);
    thumbLock = 0.12;
    splay = 0.025;
  } else if (p < 0.86) {
    const k = Math.sin(smoothstep(0.7, 0.86, p) * Math.PI);
    // Clenched claw gripping slide / charging handle / pump forend
    indexCurl = lerp(0.58, 0.90, k);
    otherCurl = lerp(0.62, 0.94, k);
    thumbCurl = lerp(0.45, 0.78, k);
    thumbLock = 0.35;
    splay = -0.03;
  } else {
    const k = smoothstep(0.86, 1.0, p);
    const endCurl = weaponId === 'revolver' ? 0.38 : 0.82;
    indexCurl = lerp(0.64, endCurl, k);
    otherCurl = lerp(0.68, endCurl + 0.04, k);
    thumbCurl = lerp(0.52, weaponId === 'revolver' ? 0.28 : 0.54, k);
    thumbLock = lerp(0.20, 0.16, k);
    splay = lerp(0.01, weaponId === 'revolver' ? 0.03 : -0.02, k);
  }

  return {
    index: cylinderWrapFromCurl(indexCurl),
    middle: cylinderWrapFromCurl(clamp01(otherCurl)),
    ring: cylinderWrapFromCurl(clamp01(otherCurl + 0.04)),
    pinky: cylinderWrapFromCurl(clamp01(otherCurl + 0.08)),
    thumb: thumbAnglesFromCurl(thumbCurl, thumbLock),
    splay,
    grip: (indexCurl + otherCurl * 3) * 0.25,
  };
}

/**
 * Computes exact per-phalanx flexion for all 5 fingers of one hand.
 */
export function computeHandFingerAngles(q: HandPoseQuery): HandFingerAngles {
  const t = q.time ?? 0;
  const move = clamp01(q.moveSpeed ?? 0);
  const sidePhase = q.side === 'left' ? 0 : 1.7;
  const breathe = Math.sin(t * 2.1 + sidePhase) * 0.025 + Math.sin(t * 4.3 + sidePhase) * 0.008;

  // Ledge grabbing during parkour vault/climb (if holding a weapon, left hand grabs ledge while right hand keeps grip!)
  if (q.isClimbing && (q.weaponId === 'fists' || q.side === 'left')) {
    const c = 0.72;
    return {
      index: fingerAnglesFromCurl(c, -0.04, 0.04, 0.02),
      middle: fingerAnglesFromCurl(c + 0.04),
      ring: fingerAnglesFromCurl(c + 0.06),
      pinky: fingerAnglesFromCurl(c + 0.08),
      thumb: thumbAnglesFromCurl(0.45, 0.12),
      splay: 0.04,
      grip: 0.76,
    };
  }

  // Fists combat / idle bare hands
  if (q.weaponId === 'fists') {
    const isPunchingThisHand = q.isAttacking && q.attackSide === q.side;
    const isGuardHandDuringPunch = q.isAttacking && q.attackSide !== null && q.attackSide !== q.side;

    if (isPunchingThisHand) {
      const seq = computePunchFistClosure(q.attackProgress);
      const baseBlend = smoothstep(0.5, 1.0, q.baseCurl);
      const idx = lerp(0.55, 1.0, Math.max(seq.index, baseBlend * 0.92));
      const mid = lerp(0.60, 1.0, Math.max(seq.middle, baseBlend * 0.95));
      const rng = lerp(0.64, 1.0, Math.max(seq.ring, baseBlend * 0.97));
      const pnk = lerp(0.68, 1.0, Math.max(seq.pinky, baseBlend * 1.0));
      const thm = lerp(0.58, 1.0, Math.max(seq.thumb, baseBlend * 0.95));
      const grip = (idx + mid + rng + pnk) * 0.25;
      return {
        index: fingerAnglesFromCurl(idx, 0.02, 0.04, 0.02),
        middle: fingerAnglesFromCurl(mid, 0.03, 0.05, 0.02),
        ring: fingerAnglesFromCurl(rng, 0.03, 0.06, 0.02),
        pinky: fingerAnglesFromCurl(pnk, 0.04, 0.06, 0.02),
        thumb: thumbAnglesFromCurl(thm, seq.thumbLock),
        splay: -0.055 * grip,
        grip,
      };
    }

    if (isGuardHandDuringPunch) {
      const g = 0.92;
      return {
        index: fingerAnglesFromCurl(g, 0.0, 0.02, 0.0),
        middle: fingerAnglesFromCurl(g + 0.03),
        ring: fingerAnglesFromCurl(g + 0.05),
        pinky: fingerAnglesFromCurl(g + 0.07),
        thumb: thumbAnglesFromCurl(0.90, 0.80),
        splay: -0.045,
        grip: 0.94,
      };
    }

    const guardTension = smoothstep(0.72, 0.98, q.baseCurl);
    const sprintClench = move * 0.22;
    const base = lerp(0.24 + sprintClench, 0.86, guardTension) + breathe * (1 - guardTension * 0.7);
    const idx = clamp01(base - 0.06);
    const mid = clamp01(base + 0.03);
    const rng = clamp01(base + 0.11);
    const pnk = clamp01(base + 0.18);
    const thm = clamp01(lerp(0.18 + sprintClench * 0.5, 0.82, guardTension));
    const lock = lerp(0.0, 0.65, guardTension);
    const grip = (idx + mid + rng + pnk) * 0.25;
    return {
      index: fingerAnglesFromCurl(idx),
      middle: fingerAnglesFromCurl(mid),
      ring: fingerAnglesFromCurl(rng),
      pinky: fingerAnglesFromCurl(pnk),
      thumb: thumbAnglesFromCurl(thm, lock),
      splay: lerp(0.035, -0.04, guardTension),
      grip,
    };
  }

  // Melee weapons (bat / crowbar): ergonomic cylindrical hammer grip around handle + offhand guard
  if (q.weaponId === 'bat' || q.weaponId === 'crowbar') {
    const isMain = q.side === 'right';
    if (isMain) {
      const impactClench = q.isAttacking
        ? Math.sin(clamp01(q.attackProgress) * Math.PI) * 0.10
        : 0;
      const base = clamp01((q.weaponId === 'bat' ? 0.86 : 0.90) + impactClench);
      return {
        index: cylinderWrapFromCurl(base - 0.04),
        middle: cylinderWrapFromCurl(base),
        ring: cylinderWrapFromCurl(base + 0.03),
        pinky: cylinderWrapFromCurl(base + 0.05),
        thumb: thumbAnglesFromCurl(0.54 + impactClench * 0.5, 0.16),
        splay: -0.02,
        grip: base,
      };
    }

    // Off-hand guard loosely coiled ready to balance swing
    const offBase = clamp01(0.62 + move * 0.14 + breathe * 0.6);
    return {
      index: fingerAnglesFromCurl(offBase - 0.08),
      middle: fingerAnglesFromCurl(offBase),
      ring: fingerAnglesFromCurl(offBase + 0.06),
      pinky: fingerAnglesFromCurl(offBase + 0.12),
      thumb: thumbAnglesFromCurl(0.56, 0.24),
      splay: 0.015,
      grip: offBase,
    };
  }

  // Firearms (pistol / revolver / smg / shotgun / rifle)
  if (q.side === 'left' && q.isReloading) {
    return computeLeftReloadFingers(q.weaponId, q.reloadProgress ?? 0);
  }

  const isTriggerHand = q.side === 'right';
  const recoil = clamp01(q.recoilKick ?? 0);
  const triggerSqueeze = clamp01(recoil + (q.isAttacking ? Math.max(0, 1 - q.attackProgress * 3.0) * 0.85 : 0));

  if (isTriggerHand) {
    // Trigger finger reaches smoothly along lower frame into trigger guard without piercing slide/frame
    const isTunedTwoHand = q.weaponId === 'pistol' || q.weaponId === 'rifle';
    const triggerPoise: [number, number, number] = isTunedTwoHand ? [0.06, 0.28, 0.30] : [0.04, 0.24, 0.18];
    const triggerPull: [number, number, number] = isTunedTwoHand ? [0.24, 0.48, 0.44] : [0.22, 0.52, 0.38];
    const gripTightness =
      q.weaponId === 'pistol'
        ? 0.88
        : q.weaponId === 'rifle'
          ? 0.88
          : q.weaponId === 'shotgun'
            ? 0.88
            : q.weaponId === 'revolver'
              ? 0.90
              : 0.88;
    const gunRecess = q.isReloading ? 0.04 : 0;

    return {
      index: lerpTriplet(triggerPoise, triggerPull, triggerSqueeze),
      middle: cylinderWrapFromCurl(gripTightness - gunRecess),
      ring: cylinderWrapFromCurl(clamp01(gripTightness - 0.02 - gunRecess)),
      pinky: cylinderWrapFromCurl(clamp01(gripTightness - 0.04 - gunRecess)),
      // Thumb rides cleanly along left side safety/tang without crossing through frame
      thumb: isTunedTwoHand
        ? [lerp(0.02, 0.06, triggerSqueeze), 0.06, 0.05]
        : [lerp(0.20, 0.26, triggerSqueeze), 0.22, 0.14],
      splay: -0.015,
      grip: lerp(0.84, 0.94, triggerSqueeze),
    };
  }

  // Left support hand tailored specifically per firearm!
  if (q.weaponId === 'revolver') {
    // One-handed duelist style on revolver: left hand relaxed at ready lower-left
    const rel = clamp01(0.36 + move * 0.14 + breathe);
    return {
      index: fingerAnglesFromCurl(rel - 0.06),
      middle: fingerAnglesFromCurl(rel + 0.02),
      ring: fingerAnglesFromCurl(rel + 0.09),
      pinky: fingerAnglesFromCurl(rel + 0.15),
      thumb: thumbAnglesFromCurl(0.28, 0.05),
      splay: 0.03,
      grip: rel,
    };
  }

  if (q.weaponId === 'pistol') {
    // Thumbs-forward Weaver cup wrapping smoothly outside right knuckles & below trigger guard
    const b = 0.72;
    return {
      index: cylinderWrapFromCurl(b - 0.04),
      middle: cylinderWrapFromCurl(b),
      ring: cylinderWrapFromCurl(b + 0.02),
      pinky: cylinderWrapFromCurl(b + 0.04),
      thumb: [-0.04, 0.04, 0.04],
      splay: -0.02,
      grip: 0.84,
    };
  }

  if (q.weaponId === 'shotgun') {
    // Deep pump-forend cup gripping ribs tightly (tightens further on pump action!)
    const pumpClench = q.isAttacking && q.attackProgress >= 0.2 && q.attackProgress <= 0.85
      ? Math.sin(((q.attackProgress - 0.2) / 0.65) * Math.PI) * 0.08
      : 0;
    const b = clamp01(0.82 + pumpClench);
    return {
      index: cylinderWrapFromCurl(b - 0.03),
      middle: cylinderWrapFromCurl(b + 0.02),
      ring: cylinderWrapFromCurl(b + 0.05),
      pinky: cylinderWrapFromCurl(b + 0.08),
      thumb: [0.46, 0.36, 0.24],
      splay: -0.015,
      grip: b,
    };
  }

  // SMG / AK Rifle handguard / vertical C-clamp support wrap
  const hgBase = q.weaponId === 'smg' ? 0.82 : 0.60;
  return {
    index: cylinderWrapFromCurl(hgBase - 0.04),
    middle: cylinderWrapFromCurl(hgBase),
    ring: cylinderWrapFromCurl(hgBase + 0.03),
    pinky: cylinderWrapFromCurl(hgBase + 0.05),
    thumb: q.weaponId === 'rifle' ? [-0.04, 0.06, 0.06] : [0.42, 0.30, 0.22],
    splay: -0.01,
    grip: q.weaponId === 'rifle' ? 0.78 : hgBase,
  };
}
