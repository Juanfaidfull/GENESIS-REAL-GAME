import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAR_SPECS,
  GameAssetBundle,
  hydrateCarModel,
  loadGameAssets,
} from './assets';
import { SoundEngine } from './audio';
import { buildPrototypeBaseplate, getBaseplateZoneName, PropMeshEntry } from './baseplate';
import { CharacterRig76Controller, createCharacterRig76 } from './characterRig76';
import {
  BODY_SHOTS_TO_EXPLODE,
  BURN_FUSE,
  CarDamage,
  carDamageFactor,
  createCarDamage,
  flatCount,
  localDirXZ,
  localFromWorld,
  registerImpact,
  tickCarDamage,
  TIRE_SHOTS_TO_POP,
} from './damage';
import {
  BulletImpactSystem,
  classifyPropSurface,
  classifyStaticBoxSurface,
  ImpactSurfaceType,
} from './impacts';
import {
  applyDents,
  applyTireState,
  ClimbGrip,
  createCarShell,
  createFirstPersonRagdollBody,
  createFirstPersonRig,
  FirstPersonRagdollBody,
  FirstPersonRig,
  PS2CarModel,
  worldToCameraLocal,
} from './models';
import {
  applyExplosionImpulse,
  applyImpulseToProp,
  CAR_HALF_L,
  CAR_HALF_W,
  CarContact,
  DebrisPieceState,
  findClimbableTarget,
  getPropEffectiveHalfH,
  initiateCarBurnMotion,
  isPlayerAtDriverDoor,
  PLAYER_EYE_HEIGHT,
  raycastAABB,
  raycastGround,
  resolveCarPair,
  SHELL_CASING_LIFETIME,
  ShellCasingState,
  stepCarPhysics,
  stepDebrisPhysics,
  stepDynamicProps,
  stepPlayerPhysics,
  stepShellCasingPhysics,
  triggerTireBlowout,
} from './physics';
import {
  computePoliceInput,
  createPoliceBrain,
  createPoliceCarState,
  findPoliceSpawn,
  PoliceBrain,
} from './police';
import {
  computeExplosionPlayerImpulse,
  createPlayerRagdollState,
  PlayerRagdollState,
  RAGDOLL_FALL_THRESHOLD,
  stepPlayerRagdoll,
  triggerPlayerRagdoll,
} from './ragdoll';
import {
  DeadEyeState,
  createDeadEyeState,
  activateDeadEye,
  stepDeadEye,
} from './deadeye';
import { createPS2TextureBundle, TextureBundle } from './textures';
import {
  CarKind,
  CarState,
  FirearmId,
  GamePhase,
  HudSnapshot,
  InputSnapshot,
  isFirearmWeapon,
  PhysicsPropState,
  PlayerState,
  PoliceVariant,
  StaticBox,
  WEAPON_ORDER,
  WeaponId,
  WEAPONS,
} from './types';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
  gravityScale: number;
}

interface WorldCarSlot {
  id: string;
  kind: CarKind;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  state: CarState;
  model: PS2CarModel;
  damage: CarDamage;
  respawnTimer: number;
}

const CIVILIAN_SPAWNS: Array<{ kind: CarKind; x: number; z: number; yaw: number }> = [
  { kind: 'tristar', x: 5.8, z: 16.5, yaw: 0.14 },
  { kind: 'hilux', x: -4.8, z: 22.0, yaw: -0.3 },
  { kind: 'landyroamer', x: 10.6, z: 25.5, yaw: 0.42 },
  { kind: 'beatall', x: 6.2, z: 33.5, yaw: -0.2 },
  { kind: 'landyroamer', x: 74.0, z: -65.0, yaw: 0.0 },
  { kind: 'hilux', x: 74.0, z: -85.0, yaw: 0.0 },
  { kind: 'tristar', x: -90.0, z: -30.0, yaw: -1.57 },
  { kind: 'beatall', x: -90.0, z: 5.0, yaw: -1.57 },
];

const CAR_DEBRIS_PAINT_FALLBACK: Record<CarKind, number> = {
  tristar: 0x2c66c4,
  beatall: 0xd4962a,
  landyroamer: 0x9b8054,
  hilux: 0xb92b27,
  police_car: 0x162447,
  police_pickup: 0x1a263e,
};

const WHEEL_CENTERS: Array<[number, number]> = [
  [-0.96, -1.36],
  [0.96, -1.36],
  [-0.96, 1.36],
  [0.96, 1.36],
];

const IDLE_CAR_INPUT: InputSnapshot = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  aimHeld: false,
  jumpJustPressed: false,
  attackHeld: false,
  attackJustPressed: false,
  reloadJustPressed: false,
  interactJustPressed: false,
  hornHeld: false,
  handbrakeHeld: false,
};

interface CarRayHit {
  who: 'civil' | 'police';
  slotIndex: number;
  car: CarState;
  kind: 'body' | 'wheel';
  index: number;
  dist: number;
  normalX: number;
  normalY: number;
  normalZ: number;
}

const MAX_PARTICLES = 260;
const MAX_CASINGS = 84;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _wheelWorldPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createParkedCarState(x: number, z: number, yaw: number): CarState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vz: 0,
    vy: 0,
    grounded: true,
    airTime: 0,
    yaw,
    speed: 0,
    driftAngle: 0,
    drifting: false,
    wasOnRamp: false,
    lastRampVy: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitchTilt: 0,
    rollTilt: 0,
    airPitch: 0,
    suspensionOffset: 0,
    braking: false,
    headlightsOn: true,
    flatTires: 0,
    flatMask: [false, false, false, false],
    damageFactor: 0,
  };
}

export class SandboxEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onToggleWeaponWheel?: () => void;
  private wheelOpen = false;
  private isSoftwareGl: boolean;
  private isMobile: boolean;
  private envTexture: THREE.Texture | null = null;
  private lastDrawMs = 0;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureBundle;
  private assetBundle: GameAssetBundle | null = null;
  private assetsLoaded = false;
  private sound: SoundEngine;

  private fpRig: FirstPersonRig;
  private characterRig76: CharacterRig76Controller;
  private fpRagdollBody: FirstPersonRagdollBody;
  private ragdoll: PlayerRagdollState = createPlayerRagdollState();
  private ragdollTime = 0;
  private worldCars: WorldCarSlot[] = [];
  private activeCarIndex = 0;

  private policeCarModel: PS2CarModel;
  private policePickupModel: PS2CarModel;
  private policeVariant: PoliceVariant | null = null;
  private policeSpawnCounter = 0;
  private policeCar: CarState | null = null;
  private policeBrain: PoliceBrain = createPoliceBrain();
  private policeHeat = 0;
  private policeDispatchTimer = -1;
  private policeKnockCd = 0;
  private policeLightTime = 0;
  private policeDamage: CarDamage = createCarDamage();

  private debris: Array<{
    obj: THREE.Object3D;
    state: DebrisPieceState;
  }> = [];
  private staticBoxes: StaticBox[] = [];
  private dynamicProps: PhysicsPropState[] = [];
  private propMeshes = new Map<string, PropMeshEntry>();
  private texturesLoaded = false;
  private deadEyeState: DeadEyeState = createDeadEyeState();

  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private hadActiveParticles = false;

  private casingMesh: THREE.InstancedMesh;
  private shellCasings: ShellCasingState[] = [];
  private casingCursor = 0;
  private hadActiveCasings = false;

  private impactSystem: BulletImpactSystem;
  private solidCarsScratch: CarState[] = [];
  private extraCarsScratch: CarState[] = [];
  private debrisStatesScratch: DebrisPieceState[] = [];
  private carRayCandsScratch: Array<{ who: 'civil' | 'police'; slotIndex: number; car: CarState }> = [];
  private sharedDebrisGeo = new THREE.BoxGeometry(1, 1, 1);
  private sharedDebrisMats = new Map<number, THREE.MeshStandardMaterial>();

  private carEntryTimer = 0;
  private carEntryDuration = 0.42;
  private carEntryStartPos = new THREE.Vector3();
  private carEntryStartLook = new THREE.Vector3();

  private muzzleLight: THREE.PointLight;
  private explosionLight: THREE.PointLight;
  private explosionLightTimer = 0;

  private phase: GamePhase = 'title';
  private weaponId: WeaponId = 'fists';
  private ammoByWeapon: Record<FirearmId, number> = {
    pistol: WEAPONS.pistol.magSize,
    revolver: WEAPONS.revolver.magSize,
    smg: WEAPONS.smg.magSize,
    shotgun: WEAPONS.shotgun.magSize,
    rifle: WEAPONS.rifle.magSize,
  };
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.15;
  private attackCooldown = 0;
  private attackAnimTimer = -1;
  private attackAnimDuration = 0.3;
  private attackHitTriggered = false;
  private attackSide = 0;
  private recoilKick = 0;
  private muzzleTimer = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private hitsCount = 0;
  private explosionsCount = 0;
  private footstepDistAccum = 0;
  private tourAngle = 0;
  private swayX = 0;
  private swayY = 0;

  private player: PlayerState;

  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseDown = false;
  private rightMouseDown = false;
  private mouseJustPressed = false;
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private pointerLocked = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchHeld = new Set<string>();
  private touchJustPressed = new Set<string>();
  private carLookYawOffset = 0;
  private lastIsSprinting = false;
  private lastIsAiming = false;
  private aimToggled = false;
  private pointerLockGraceUntil = 0;

  private frameId = 0;
  private isTimeoutId = false;
  private disposed = false;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private renderCount = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HudSnapshot) => void,
    autostart = false,
    onToggleWeaponWheel?: () => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onToggleWeaponWheel = onToggleWeaponWheel;
    this.sound = new SoundEngine();

    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || /Mobi|Android|iPhone/i.test(navigator.userAgent));
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(
      this.isSoftwareGl || this.isMobile ? 1 : Math.min(window.devicePixelRatio, 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xcad7e3);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0xcad7e3, 0.0036);

    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.06, 360);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xdff0ff, 0x454a54, 0.68);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d9, 1.38);
    sun.position.set(48, 62, 34);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      const shadowSize = this.isMobile ? 512 : 1024;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      const d = 68;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.near = 4;
      sun.shadow.camera.far = 180;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xc2dcff, 0.32);
    rim.position.set(-42, 24, -36);
    this.scene.add(rim);

    const rawAniso = this.renderer.capabilities.getMaxAnisotropy();
    const maxAniso = this.isSoftwareGl ? 1 : this.isMobile ? Math.min(2, rawAniso) : Math.min(4, rawAniso);
    this.textures = createPS2TextureBundle(maxAniso);
    this.textures.readyPromise.then(() => {
      this.texturesLoaded = true;
    });

    const world = buildPrototypeBaseplate(this.scene, this.textures);
    this.staticBoxes = world.staticBoxes;
    this.dynamicProps = world.dynamicProps;
    this.propMeshes = world.propMeshes;

    this.fpRig = createFirstPersonRig();
    this.fpRig.setArmMeshesVisible(false);
    this.camera.add(this.fpRig.root);
    this.characterRig76 = createCharacterRig76({
      isMobile: this.isMobile,
      anisotropy: maxAniso,
    });
    this.characterRig76.root.visible = false;
    this.scene.add(this.characterRig76.root);
    this.fpRagdollBody = createFirstPersonRagdollBody();
    this.scene.add(this.fpRagdollBody.root);

    // Spawn all civilian car shells & both police vehicle shells
    this.worldCars = CIVILIAN_SPAWNS.map((sp, idx) => {
      const shell = createCarShell(this.textures.contactShadow);
      shell.root.visible = false;
      this.scene.add(shell.root);
      return {
        id: `car-${sp.kind}-${idx}`,
        kind: sp.kind,
        spawnX: sp.x,
        spawnZ: sp.z,
        spawnYaw: sp.yaw,
        state: createParkedCarState(sp.x, sp.z, sp.yaw),
        model: shell,
        damage: createCarDamage(),
        respawnTimer: 0,
      };
    });

    this.policeCarModel = createCarShell(this.textures.contactShadow);
    this.policeCarModel.root.visible = false;
    this.scene.add(this.policeCarModel.root);

    this.policePickupModel = createCarShell(this.textures.contactShadow);
    this.policePickupModel.root.visible = false;
    this.scene.add(this.policePickupModel.root);

    // Load 3D OBJ/FBX weapon and car assets
    loadGameAssets()
      .then((bundle) => {
        if (this.disposed) return;
        this.assetBundle = bundle;
        this.fpRig.setFirearmTemplates(bundle.weapons);
        this.characterRig76.setThirdPersonWeapons(
          this.fpRig.batMesh,
          this.fpRig.crowbarMesh,
          bundle.weapons
        );
        this.fpRig.setActiveWeapon(this.weaponId);

        for (const slot of this.worldCars) {
          hydrateCarModel(slot.model, bundle, slot.kind);
          slot.model.root.visible = !slot.damage.destroyed;
          this.applyCarPose(slot.model, slot.state);
        }

        hydrateCarModel(this.policeCarModel, bundle, 'police_car');
        hydrateCarModel(this.policePickupModel, bundle, 'police_pickup');
        this.assetsLoaded = true;
      })
      .catch(() => {
        this.assetsLoaded = true;
      });

    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 6);
    this.muzzleLight.position.set(0.15, -0.1, -0.5);
    this.camera.add(this.muzzleLight);

    this.explosionLight = new THREE.PointLight(0xff7722, 0, 18);
    this.scene.add(this.explosionLight);

    const pGeo = new THREE.BoxGeometry(1, 1, 1);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1,
        size: 0.01,
        r: 1, g: 1, b: 1,
        gravityScale: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.particleMesh.computeBoundingSphere();
    this.particleMesh.visible = false;
    this.scene.add(this.particleMesh);

    const casingGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.0, 6);
    const casingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.72,
    });
    this.casingMesh = new THREE.InstancedMesh(casingGeo, casingMat, MAX_CASINGS);
    this.casingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.casingMesh.frustumCulled = false;
    for (let i = 0; i < MAX_CASINGS; i++) {
      this.shellCasings.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 0,
        sy: 0,
        sz: 0,
        life: 0,
        isShotgunHull: false,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.casingMesh.setMatrixAt(i, _dummy.matrix);
      this.casingMesh.setColorAt(i, _color.setHex(0xe2b144));
    }
    this.casingMesh.computeBoundingSphere();
    this.casingMesh.visible = false;
    this.scene.add(this.casingMesh);

    this.impactSystem = new BulletImpactSystem(this.scene);

    this.player = this.createInitialPlayer();
    this.syncAllCarMeshes();

    if (autostart) {
      this.startGame();
    } else {
      this.phase = 'title';
      this.fpRig.root.visible = false;
      this.characterRig76.root.visible = false;
      document.body.dataset.state = 'title';
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitHud();
    this.scheduleNextFrame();
  }

  private get activeCarSlot(): WorldCarSlot {
    return this.worldCars[this.activeCarIndex] ?? this.worldCars[0];
  }

  private get activeCar(): CarState {
    return this.activeCarSlot.state;
  }

  private get activePoliceModel(): PS2CarModel {
    return this.policeVariant === 'pickup' ? this.policePickupModel : this.policeCarModel;
  }

  private createInitialPlayer(): PlayerState {
    return {
      x: 0,
      y: 0,
      z: 24,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: -0.04,
      grounded: true,
      coyoteTimer: 0.1,
      jumpBuffer: 0,
      stamina: 100,
      isClimbing: false,
      climbTimer: 0,
      climbDuration: 0.38,
      climbStartX: 0,
      climbStartY: 0,
      climbStartZ: 0,
      climbEndX: 0,
      climbEndY: 0,
      climbEndZ: 0,
      walkDistance: 0,
      inCar: false,
    };
  }

  public startGame(): void {
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.fpRig.root.visible = !this.player.inCar;
    this.keys.clear();
    this.justPressed.clear();
    this.mouseDown = false;
    this.mouseJustPressed = false;
    this.camera.position.set(this.player.x, this.player.y + PLAYER_EYE_HEIGHT, this.player.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      document.body.dataset.state = 'paused';
      this.keys.clear();
      this.mouseDown = false;
      this.wheelOpen = false;
      this.sound.updateCarEngine(false, 0);
      this.sound.updateCarDrift(false, 0);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
      this.keys.clear();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.resetWorld();
    this.phase = 'title';
    document.body.dataset.state = 'title';
    this.fpRig.root.visible = false;
    this.characterRig76.root.visible = false;
    this.wheelOpen = false;
    this.sound.updateCarEngine(false, 0);
    this.sound.updateCarDrift(false, 0);
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public resetWorld(): void {
    this.player = this.createInitialPlayer();
    this.ragdoll = createPlayerRagdollState();
    this.fpRagdollBody.root.visible = false;
    this.activeCarIndex = 0;
    this.ammoByWeapon = {
      pistol: WEAPONS.pistol.magSize,
      revolver: WEAPONS.revolver.magSize,
      smg: WEAPONS.smg.magSize,
      shotgun: WEAPONS.shotgun.magSize,
      rifle: WEAPONS.rifle.magSize,
    };
    this.reloading = false;
    this.reloadTimer = 0;
    this.aimToggled = false;
    this.hitsCount = 0;
    this.explosionsCount = 0;
    this.carLookYawOffset = 0;
    this.fpRig.root.visible = this.phase === 'playing';
    for (const p of this.dynamicProps) {
      p.exploded = false;
      p.hp = p.maxHp;
      p.x = p.spawnX;
      p.y = p.spawnY;
      p.z = p.spawnZ;
      p.vx = p.vy = p.vz = 0;
      p.rx = p.ry = p.rz = 0;
      p.avx = p.avy = p.avz = 0;
      p.hitFlash = 0;
      if (p.ragdoll) {
        p.ragdoll.headPitch = 0;
        p.ragdoll.headRoll = 0;
        p.ragdoll.torsoTwist = 0;
        p.ragdoll.armLPitch = 0;
        p.ragdoll.armLRoll = 0;
        p.ragdoll.armRPitch = 0;
        p.ragdoll.armRRoll = 0;
        p.ragdoll.legLPitch = 0;
        p.ragdoll.legRPitch = 0;
      }
    }
    this.despawnPolice();
    this.clearDebris();
    this.clearShellCasings();
    this.impactSystem.clear();
    this.carEntryTimer = 0;
    for (const slot of this.worldCars) {
      slot.state = createParkedCarState(slot.spawnX, slot.spawnZ, slot.spawnYaw);
      slot.damage = createCarDamage();
      slot.respawnTimer = 0;
      if (this.assetBundle) {
        applyDents(slot.model, []);
        applyTireState(slot.model, slot.damage.flat);
        slot.model.root.visible = true;
      }
    }
    this.syncAllCarMeshes();
    this.emitHud();
  }

  public setWheelOpen(open: boolean): void {
    this.resetTouchInput();
    this.wheelOpen = open;
    if (open) {
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.draggingLook = false;
      this.touchHeld.clear();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
  }

  public selectWeapon(id: WeaponId): void {
    this.resetTouchInput();
    if (this.weaponId === id) return;
    this.weaponId = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.aimToggled = false;
    this.lastIsAiming = false;
    this.attackCooldown = 0;
    this.attackAnimTimer = -1;
    this.fpRig.setActiveWeapon(id);
    this.emitHud();
  }

  public cycleWeapon(dir = 1): void {
    const idx = WEAPON_ORDER.indexOf(this.weaponId);
    const next = WEAPON_ORDER[(idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length];
    this.selectWeapon(next);
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
    this.emitHud();
  }

  public requestPointerLock(): void {
    if (this.phase === 'playing' && !this.player.inCar) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag look remains active
      }
    }
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  public addTouchLook(dx: number, dy: number): void {
    const isGun = isFirearmWeapon(this.weaponId);
    const aimScale = this.lastIsAiming && isGun ? 0.55 : 1.0;
    const sens = 0.0052 * aimScale;
    if (this.player.inCar) {
      this.carLookYawOffset = Math.max(-1.6, Math.min(1.6, this.carLookYawOffset - dx * sens));
    } else {
      this.player.yaw -= dx * sens;
      this.player.pitch = Math.max(-1.35, Math.min(1.35, this.player.pitch - dy * sens));
      this.swayX = Math.max(-0.03, Math.min(0.03, this.swayX - dx * 0.0004));
      this.swayY = Math.max(-0.03, Math.min(0.03, this.swayY + dy * 0.0004));
    }
  }

  public triggerTouchAction(action: 'attack' | 'jump' | 'interact' | 'reload' | 'horn' | 'police'): void {
    this.touchJustPressed.add(action);
  }

  public setTouchHeld(
    action: 'attack' | 'sprint' | 'aim' | 'brake' | 'gas' | 'reverse' | 'steerLeft' | 'steerRight' | 'horn',
    held: boolean
  ): void {
    if (action === 'aim' && !isFirearmWeapon(this.weaponId)) {
      this.touchHeld.delete('aim');
      return;
    }
    if (held) this.touchHeld.add(action);
    else this.touchHeld.delete(action);
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (this.wheelOpen) {
        this.onToggleWeaponWheel?.();
        return;
      }
      this.togglePause();
      return;
    }

    if (this.phase !== 'playing') return;

    if ((e.code === 'Tab' || e.code === 'KeyQ') && !this.player.inCar) {
      e.preventDefault();
      if (!e.repeat) {
        this.onToggleWeaponWheel?.();
      }
      return;
    }

    if (!this.keys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.keys.add(e.code);

    const digitMatch = /^Digit([1-8])$/.exec(e.code);
    if (digitMatch) {
      const idx = Number(digitMatch[1]) - 1;
      if (WEAPON_ORDER[idx]) this.selectWeapon(WEAPON_ORDER[idx]);
    }
    if (e.code === 'KeyG' && !e.repeat) {
      this.callPolice();
    }
    if (e.code === 'KeyZ' && !e.repeat) {
      activateDeadEye(this.deadEyeState);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || this.player.inCar) return;
    this.cycleWeapon(e.deltaY > 0 ? 1 : -1);
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLockGraceUntil = performance.now() + 180;
    this.emitHud();
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.wheelOpen) return;
    if (e.target !== this.renderer.domElement) return;

    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseJustPressed = true;
      this.draggingLook = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      if (!this.player.inCar && !this.pointerLocked && !window.matchMedia('(pointer: coarse)').matches) {
        this.requestPointerLock();
      }
    } else if (e.button === 2) {
      this.rightMouseDown = true;
      this.draggingLook = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false;
    if (e.button === 2) this.rightMouseDown = false;
    if (!this.mouseDown && !this.rightMouseDown) {
      this.draggingLook = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.wheelOpen) return;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      if (performance.now() < this.pointerLockGraceUntil) return;
      dx = e.movementX;
      dy = e.movementY;
      if (Math.hypot(dx, dy) > 140) return;
    } else if (this.draggingLook) {
      dx = e.clientX - this.lastDragX;
      dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    } else {
      return;
    }

    const isGun = isFirearmWeapon(this.weaponId);
    const aimScale = this.lastIsAiming && isGun ? 0.55 : 1.0;
    const sens = 0.0026 * aimScale;
    if (this.player.inCar) {
      this.carLookYawOffset = Math.max(-1.6, Math.min(1.6, this.carLookYawOffset - dx * sens));
    } else {
      this.player.yaw -= dx * sens;
      this.player.pitch = Math.max(-1.38, Math.min(1.38, this.player.pitch - dy * sens));
      this.swayX = Math.max(-0.028, Math.min(0.028, this.swayX - dx * 0.00025));
      this.swayY = Math.max(-0.028, Math.min(0.028, this.swayY + dy * 0.00025));
    }
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.justPressed.clear();
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.draggingLook = false;
    this.touchHeld.clear();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private collectInput(): InputSnapshot {
    let moveX = this.touchMoveX;
    let moveY = this.touchMoveY;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY -= 1;
    if (this.touchHeld.has('steerLeft')) moveX -= 1;
    if (this.touchHeld.has('steerRight')) moveX += 1;
    if (this.touchHeld.has('gas')) moveY += 1;
    if (this.touchHeld.has('reverse')) moveY -= 1;

    moveX = Math.max(-1, Math.min(1, moveX));
    moveY = Math.max(-1, Math.min(1, moveY));

    const stickAutoSprint = !this.player.inCar && Math.hypot(this.touchMoveX, this.touchMoveY) > 0.84;
    const isGun = isFirearmWeapon(this.weaponId);

    const snap: InputSnapshot = {
      moveX,
      moveY,
      sprint:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.touchHeld.has('sprint') ||
        stickAutoSprint,
      aimHeld:
        !this.wheelOpen &&
        isGun &&
        (this.rightMouseDown || this.touchHeld.has('aim') || this.aimToggled),
      jumpJustPressed: !this.wheelOpen && (this.justPressed.has('Space') || this.touchJustPressed.has('jump')),
      attackHeld: !this.wheelOpen && (this.mouseDown || this.touchHeld.has('attack')),
      attackJustPressed: !this.wheelOpen && (this.mouseJustPressed || this.touchJustPressed.has('attack')),
      reloadJustPressed: !this.wheelOpen && (this.justPressed.has('KeyR') || this.touchJustPressed.has('reload')),
      interactJustPressed:
        !this.wheelOpen &&
        (this.justPressed.has('KeyE') ||
          this.justPressed.has('KeyF') ||
          this.touchJustPressed.has('interact')),
      hornHeld: this.keys.has('KeyH') || this.touchHeld.has('horn') || this.touchJustPressed.has('horn'),
      handbrakeHeld: this.keys.has('Space') || this.touchHeld.has('brake'),
    };

    this.justPressed.clear();
    this.touchJustPressed.clear();
    this.mouseJustPressed = false;
    return snap;
  }

  private beginReload(): void {
    if (!isFirearmWeapon(this.weaponId)) return;
    const spec = WEAPONS[this.weaponId];
    if (this.reloading || this.ammoByWeapon[this.weaponId] >= spec.magSize) return;
    this.reloading = true;
    this.reloadDuration = spec.reloadDuration;
    this.reloadTimer = spec.reloadDuration;
    this.aimToggled = false;
    this.sound.playReload(this.weaponId);
    this.emitHud();
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    colorHex: number,
    size = 0.08,
    gravityScale = 1
  ): void {
    _color.setHex(colorHex);
    this.particleMesh.visible = true;
    this.hadActiveParticles = true;
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      const theta = Math.random() * Math.PI * 2;
      const up = 0.3 + Math.random() * 0.9;
      const mag = speed * (0.45 + Math.random() * 0.75);
      slot.vx = Math.cos(theta) * mag;
      slot.vy = up * mag;
      slot.vz = Math.sin(theta) * mag;
      slot.maxLife = 0.25 + Math.random() * 0.45;
      slot.life = slot.maxLife;
      slot.size = size * (0.7 + Math.random() * 0.7);
      slot.r = _color.r;
      slot.g = _color.g;
      slot.b = _color.b;
      slot.gravityScale = gravityScale;
    }
  }

  private spawnImpactParticles(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    count: number,
    speed: number,
    hex1: number,
    hex2: number,
    size = 0.055,
    gravityScale = 1
  ): void {
    this.particleMesh.visible = true;
    this.hadActiveParticles = true;
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      _color.setHex(i % 2 === 0 ? hex1 : hex2);
      slot.active = true;
      slot.x = x + nx * 0.025;
      slot.y = y + ny * 0.025;
      slot.z = z + nz * 0.025;

      const spread = 0.65;
      let vx = nx + (Math.random() - 0.5) * spread;
      let vy = ny + 0.18 + Math.random() * 0.48;
      let vz = nz + (Math.random() - 0.5) * spread;
      const inv = 1 / (Math.hypot(vx, vy, vz) || 1);
      const mag = speed * (0.42 + Math.random() * 0.68);
      slot.vx = vx * inv * mag;
      slot.vy = vy * inv * mag;
      slot.vz = vz * inv * mag;
      slot.maxLife = 0.16 + Math.random() * 0.28;
      slot.life = slot.maxLife;
      slot.size = size * (0.65 + Math.random() * 0.7);
      slot.r = _color.r;
      slot.g = _color.g;
      slot.b = _color.b;
      slot.gravityScale = gravityScale;
    }
  }

  private triggerExplosionAt(originX: number, originY: number, originZ: number, sourceId: string): void {
    this.explosionsCount += 1;
    this.sound.playExplosion();
    this.addHeat(10);
    this.trauma = Math.min(1, this.trauma + 0.78);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
    this.explosionLight.position.set(originX, originY + 0.8, originZ);
    this.explosionLight.intensity = 12;
    this.explosionLightTimer = 0.28;

    this.spawnParticles(originX, originY + 0.4, originZ, 20, 11, 0xff7b29, 0.2, 0.6);
    this.spawnParticles(originX, originY + 0.6, originZ, 12, 8, 0x38383c, 0.28, -0.15);

    const imp = !this.player.inCar
      ? computeExplosionPlayerImpulse(
          this.player.x,
          this.player.y,
          this.player.z,
          this.player.yaw,
          originX,
          originY,
          originZ
        )
      : null;

    if (imp && imp.intensity > 0) {
      if (imp.shouldRagdoll) {
        if (this.ragdoll.phase === 'none') {
          this.reloading = false;
          this.reloadTimer = 0;
          this.attackAnimTimer = -1;
          this.aimToggled = false;
          triggerPlayerRagdoll(
            this.ragdoll,
            this.player,
            'explosion',
            imp.pushVx,
            imp.pushVy,
            imp.pushVz
          );
          this.sound.playBodyFallImpact(Math.max(0.75, imp.intensity));
          this.policeKnockCd = Math.max(this.policeKnockCd, 0.8);
          this.emitHud();
        } else {
          this.ragdoll.vx += imp.pushVx * 0.65;
          this.ragdoll.vy = Math.max(this.ragdoll.vy, imp.pushVy * 0.85);
          this.ragdoll.vz += imp.pushVz * 0.65;
          this.ragdoll.impactPulse = 1.0;
          this.ragdoll.timer = Math.min(this.ragdoll.timer, 0.22);
        }
      } else {
        this.player.vx += imp.pushVx;
        this.player.vz += imp.pushVz;
        this.player.vy = Math.max(this.player.vy, imp.pushVy);
      }
    }

    this.knockCarsNear(originX, originZ, 7.5, 10.5);
    const chained = applyExplosionImpulse(originX, originY, originZ, 8.0, 26, this.dynamicProps, sourceId);
    for (const cid of chained) {
      const cp = this.dynamicProps.find((p) => p.id === cid);
      if (cp) {
        this.triggerExplosionAt(cp.x, cp.y + 0.5, cp.z, cp.id);
      }
    }
  }

  private performAttackHit(): void {
    const spec = WEAPONS[this.weaponId];
    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;

    const cp = Math.cos(this.player.pitch);
    const baseDx = -Math.sin(this.player.yaw) * cp;
    const baseDy = Math.sin(this.player.pitch);
    const baseDz = -Math.cos(this.player.yaw) * cp;

    const pellets = spec.pellets ?? 1;
    const spread = spec.spread ?? 0;

    for (let p = 0; p < pellets; p++) {
      let dx = baseDx;
      let dy = baseDy;
      let dz = baseDz;
      if (spread > 0) {
        const sMult = this.lastIsAiming ? 0.5 : 1.0;
        dx += (Math.random() - 0.5) * spread * sMult;
        dy += (Math.random() - 0.5) * spread * sMult;
        dz += (Math.random() - 0.5) * spread * sMult;
        const n = Math.hypot(dx, dy, dz) || 1;
        dx /= n;
        dy /= n;
        dz /= n;
      }
      this.castSingleRay(ox, oy, oz, dx, dy, dz, spec);
    }
  }

  private castSingleRay(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    spec: (typeof WEAPONS)[WeaponId]
  ): void {
    let bestDist = spec.range;
    let hitProp: PhysicsPropState | null = null;
    let hitBox: StaticBox | null = null;
    let hitGround = false;
    let hitNormalX = 0;
    let hitNormalY = 1;
    let hitNormalZ = 0;
    let hitPoint = { x: ox + dx * bestDist, y: oy + dy * bestDist, z: oz + dz * bestDist };

    for (const box of this.staticBoxes) {
      const res = raycastAABB(
        ox, oy, oz, dx, dy, dz,
        box.minX, box.minY, box.minZ,
        box.maxX, box.maxY, box.maxZ,
        bestDist
      );
      if (res && res.distance < bestDist) {
        bestDist = res.distance;
        hitPoint = { x: res.pointX, y: res.pointY, z: res.pointZ };
        hitNormalX = res.normalX;
        hitNormalY = res.normalY;
        hitNormalZ = res.normalZ;
        hitProp = null;
        hitBox = box;
        hitGround = false;
      }
    }

    const groundHit = raycastGround(ox, oy, oz, dx, dy, dz, bestDist);
    if (groundHit && groundHit.distance < bestDist) {
      bestDist = groundHit.distance;
      hitPoint = { x: groundHit.pointX, y: groundHit.pointY, z: groundHit.pointZ };
      hitNormalX = groundHit.normalX;
      hitNormalY = groundHit.normalY;
      hitNormalZ = groundHit.normalZ;
      hitProp = null;
      hitBox = null;
      hitGround = true;
    }

    for (const prop of this.dynamicProps) {
      if (prop.exploded) continue;
      const pad = spec.isFirearm ? 0.06 : 0.25;
      const effHalfH = getPropEffectiveHalfH(prop);
      const tiltBoost =
        Math.abs(prop.rx) > 0.35 || Math.abs(prop.rz) > 0.35
          ? Math.max(prop.halfW, prop.halfH, prop.halfD) * 0.45
          : 0;
      const res = raycastAABB(
        ox, oy, oz, dx, dy, dz,
        prop.x - prop.halfW - pad - tiltBoost,
        prop.y - 0.05,
        prop.z - prop.halfD - pad - tiltBoost,
        prop.x + prop.halfW + pad + tiltBoost,
        prop.y + effHalfH * 2 + 0.05,
        prop.z + prop.halfD + pad + tiltBoost,
        bestDist
      );
      if (res && res.distance < bestDist) {
        bestDist = res.distance;
        hitPoint = { x: res.pointX, y: res.pointY, z: res.pointZ };
        hitNormalX = res.normalX;
        hitNormalY = res.normalY;
        hitNormalZ = res.normalZ;
        hitProp = prop;
        hitBox = null;
        hitGround = false;
      }
    }

    const carHit = this.carRayHit(ox, oy, oz, dx, dy, dz, bestDist);
    if (carHit) {
      this.onCarHit(
        carHit,
        spec.isFirearm,
        spec.damage,
        dx,
        dz,
        ox + dx * carHit.dist,
        oy + dy * carHit.dist,
        oz + dz * carHit.dist
      );
      return;
    }


    if (hitProp) {
      this.hitsCount += 1;
      if (hitProp.kind === 'mannequin') this.addHeat(3);
      const surface = classifyPropSurface(hitProp.kind);
      const matType =
        surface === 'metal' ? 'metal' : surface === 'soft' ? 'soft' : 'wood';
      this.sound.playImpact(matType);
      if (spec.isFirearm) {
        this.sound.playBulletSurfaceImpact(surface);
      }

      if (!spec.isFirearm) {
        this.hitstopTimer = Math.max(this.hitstopTimer, this.weaponId === 'fists' ? 0.03 : 0.048);
        this.trauma = Math.min(1, this.trauma + (this.weaponId === 'fists' ? 0.16 : 0.28));
      } else {
        this.trauma = Math.min(1, this.trauma + 0.08);
      }

      const profile = this.impactSystem.spawnStaticImpact(
        hitPoint.x,
        hitPoint.y,
        hitPoint.z,
        hitNormalX,
        hitNormalY,
        hitNormalZ,
        surface,
        false
      );
      this.spawnImpactParticles(
        hitPoint.x,
        hitPoint.y,
        hitPoint.z,
        hitNormalX,
        hitNormalY,
        hitNormalZ,
        profile.particleCount,
        profile.particleSpeed,
        profile.particleHex,
        profile.secondaryParticleHex,
        0.062,
        profile.gravityScale
      );

      const res = applyImpulseToProp(hitProp, dx, dy, dz, spec.impulse, spec.damage);
      if (res.explodedNow) {
        this.triggerExplosionAt(hitProp.x, hitProp.y + 0.5, hitProp.z, hitProp.id);
      }
      this.emitHud();
    } else if ((hitBox || hitGround) && bestDist < spec.range) {
      const surface: ImpactSurfaceType = hitBox
        ? classifyStaticBoxSurface(hitBox.id)
        : Math.abs(hitPoint.x) < 48 && Math.abs(hitPoint.z) < 110
        ? 'asphalt'
        : 'concrete';

      if (spec.isFirearm) {
        const profile = this.impactSystem.spawnStaticImpact(
          hitPoint.x,
          hitPoint.y,
          hitPoint.z,
          hitNormalX,
          hitNormalY,
          hitNormalZ,
          surface,
          true
        );
        this.spawnImpactParticles(
          hitPoint.x,
          hitPoint.y,
          hitPoint.z,
          hitNormalX,
          hitNormalY,
          hitNormalZ,
          profile.particleCount,
          profile.particleSpeed,
          profile.particleHex,
          profile.secondaryParticleHex,
          0.054,
          profile.gravityScale
        );
        this.sound.playBulletSurfaceImpact(surface);
      } else {
        this.spawnImpactParticles(
          hitPoint.x,
          hitPoint.y,
          hitPoint.z,
          hitNormalX,
          hitNormalY,
          hitNormalZ,
          5,
          3.8,
          0xd4d0c5,
          0x8f949c,
          0.055,
          1
        );
        this.sound.playImpact(surface === 'metal' ? 'metal' : 'wood');
        this.trauma = Math.min(1, this.trauma + 0.12);
      }
    }
  }

  // ---------------- Police: heat, dispatch, chase ----------------

  private addHeat(amount: number): void {
    this.policeHeat = Math.min(40, this.policeHeat + amount);
    if (!this.policeCar && this.policeDispatchTimer < 0) {
      this.policeDispatchTimer = 2.5;
    }
  }

  private callPolice(): void {
    if (this.phase !== 'playing') return;
    this.policeHeat = Math.max(this.policeHeat, 30);
    if (!this.policeCar && this.policeDispatchTimer < 0) {
      this.policeDispatchTimer = 1.6;
    }
    this.emitHud();
  }

  private getWantedLevel(): number {
    if (!this.policeCar && this.policeDispatchTimer < 0) return 0;
    return Math.min(3, 1 + Math.floor(this.policeHeat / 12));
  }

  private chaseTarget(): { x: number; z: number; yaw: number; inCar: boolean } {
    const inCar = this.player.inCar;
    const car = this.activeCar;
    return {
      x: inCar ? car.x : this.player.x,
      z: inCar ? car.z : this.player.z,
      yaw: inCar ? car.yaw : this.player.yaw,
      inCar,
    };
  }

  private spawnPolice(): void {
    const t = this.chaseTarget();
    const spot = findPoliceSpawn(
      { x: t.x, z: t.z },
      this.staticBoxes,
      t.yaw + (Math.random() - 0.5) * 0.9
    );
    this.policeCar = createPoliceCarState(spot.x, spot.z, spot.yaw);
    this.policeBrain = createPoliceBrain();
    this.policeDamage = createCarDamage();
    this.policeDispatchTimer = -1;

    // Alternate / vary between Patrol Car (Cop.obj) and Police Pickup (Toyoyo Highlight converted)
    this.policeSpawnCounter += 1;
    this.policeVariant = this.policeSpawnCounter % 2 === 1 ? 'pickup' : 'car';

    this.policeCarModel.root.visible = this.policeVariant === 'car' && this.assetsLoaded;
    this.policePickupModel.root.visible = this.policeVariant === 'pickup' && this.assetsLoaded;
    this.applyCarPose(this.activePoliceModel, this.policeCar);
    if (this.assetsLoaded) {
      applyDents(this.activePoliceModel, []);
      applyTireState(this.activePoliceModel, this.policeDamage.flat);
    }
    this.emitHud();
  }

  private teleportPolice(): void {
    const p = this.policeCar;
    if (!p) return;
    const t = this.chaseTarget();
    const spot = findPoliceSpawn(
      { x: t.x, z: t.z },
      this.staticBoxes,
      t.yaw + (Math.random() - 0.5) * 1.2,
      38
    );
    p.x = spot.x;
    p.z = spot.z;
    p.y = 0;
    p.yaw = spot.yaw;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.speed = 0;
    p.grounded = true;
    p.airTime = 0;
    this.policeBrain = createPoliceBrain();
  }

  private despawnPolice(): void {
    this.policeCar = null;
    this.policeVariant = null;
    this.policeDamage = createCarDamage();
    this.policeCarModel.root.visible = false;
    this.policePickupModel.root.visible = false;
    this.policeHeat = 0;
    this.policeDispatchTimer = -1;
    this.policeKnockCd = 0;
    this.sound.updateSiren(false, 0);
  }

  private updatePolice(dt: number, subSteps: number, subDt: number): void {
    const police = this.policeCar;
    if (!police) return;
    this.policeKnockCd = Math.max(0, this.policeKnockCd - dt);
    const inCar = this.player.inCar;
    const pCar = this.activeCar;

    for (let s = 0; s < subSteps; s++) {
      const t = this.chaseTarget();
      const tvx = inCar ? pCar.vx : this.player.vx;
      const tvz = inCar ? pCar.vz : this.player.vz;
      const pin = computePoliceInput(
        police,
        this.policeBrain,
        { x: t.x, z: t.z, vx: tvx, vz: tvz, inCar: t.inCar },
        this.staticBoxes,
        subDt
      );
      const polRes = stepCarPhysics(police, pin, this.staticBoxes, subDt);
      this.registerWallImpact(this.policeDamage, police, polRes);

      for (const slot of this.worldCars) {
        if (slot.damage.destroyed) continue;
        const pair = resolveCarPair(slot.state, police, 1, this.policeVariant === 'pickup' ? 1.8 : 1.6);
        if (pair.collided && pair.contact && pair.impact > 2.5) {
          this.onCarCrash(slot.state, slot.damage, police, this.policeDamage, pair.contact);
        }
      }

      if (!inCar) {
        const dxp = this.player.x - police.x;
        const dzp = this.player.z - police.z;
        const cosY = Math.cos(police.yaw);
        const sinY = Math.sin(police.yaw);
        const localX = dxp * cosY - dzp * sinY;
        const localZ = dxp * sinY + dzp * cosY;
        const pSpeed = Math.abs(police.speed);
        const dp = Math.hypot(dxp, dzp);
        if (
          Math.abs(localX) < 1.38 &&
          Math.abs(localZ) < 2.55 &&
          Math.abs(this.player.y - police.y) < 1.65 &&
          pSpeed > 2.8 &&
          this.policeKnockCd <= 0 &&
          this.ragdoll.phase === 'none'
        ) {
          const nx = dp > 0.001 ? dxp / dp : -Math.sin(police.yaw);
          const nz = dp > 0.001 ? dzp / dp : -Math.cos(police.yaw);
          const throwSpd = Math.max(5.0, pSpeed * 0.94);
          this.reloading = false;
          this.reloadTimer = 0;
          this.attackAnimTimer = -1;
          this.aimToggled = false;
          triggerPlayerRagdoll(
            this.ragdoll,
            this.player,
            'vehicle',
            nx * throwSpd + police.vx * 0.25,
            Math.max(4.4, 3.0 + pSpeed * 0.22),
            nz * throwSpd + police.vz * 0.25
          );
          this.trauma = Math.min(1, this.trauma + 0.65);
          this.sound.playImpact('metal');
          this.sound.playBodyFallImpact(1.0);
          this.policeKnockCd = 1.1;
          this.emitHud();
        }
      }
    }

    if (this.policeBrain.teleportRequest || police.y < -5) {
      this.teleportPolice();
    }

    const t = this.chaseTarget();
    const dFar = Math.hypot(police.x - t.x, police.z - t.z);
    if (dFar > 80) {
      this.policeHeat -= dt * 2;
      if (this.policeHeat <= 0 || dFar > 150) this.despawnPolice();
    }
  }

  private updatePoliceVisuals(dt: number): void {
    this.policeCarModel.root.visible = Boolean(this.policeCar && this.policeVariant === 'car' && this.assetsLoaded);
    this.policePickupModel.root.visible = Boolean(this.policeCar && this.policeVariant === 'pickup' && this.assetsLoaded);

    if (!this.policeCar) {
      this.sound.updateSiren(false, 0);
      return;
    }

    const m = this.activePoliceModel;
    this.applyCarPose(m, this.policeCar);

    const t = this.chaseTarget();
    const dist = Math.hypot(this.policeCar.x - t.x, this.policeCar.z - t.z);
    const playing = this.phase === 'playing' && !this.policeDamage.burning;
    this.sound.updateSiren(playing, dist);
    if (playing) this.policeLightTime += dt;

    const flash = Math.sin(this.policeLightTime * Math.PI * 2 * 2.6);
    const blueOn = flash > 0;
    const redOn = flash < 0;
    if (m.lightBlueMat) m.lightBlueMat.emissiveIntensity = playing && blueOn ? 3.2 : 0.25;
    if (m.lightRedMat) m.lightRedMat.emissiveIntensity = playing && redOn ? 3.2 : 0.25;
    if (m.blueLight) m.blueLight.intensity = playing && blueOn ? 9 : 0;
    if (m.redLight) m.redLight.intensity = playing && redOn ? 9 : 0;
  }

  private computeClimbGrip(): ClimbGrip {
    const p = this.player;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);
    const gx = (p.climbGrabX ?? p.x) + fx * 0.48;
    const gz = (p.climbGrabZ ?? p.z) + fz * 0.48;
    const gy = p.climbEndY + 0.045;
    const cx = p.x;
    const cy = p.y + PLAYER_EYE_HEIGHT;
    const cz = p.z;
    const clampGrip = (pt: { x: number; y: number; z: number }) => ({
      x: pt.x,
      y: Math.max(-0.24, Math.min(0.22, pt.y)),
      z: Math.max(-0.54, Math.min(-0.34, pt.z)),
    });
    return {
      left: clampGrip(this.worldToCamLocal(gx - rx * 0.22, gy, gz - rz * 0.22, cx, cy, cz, p.yaw, p.pitch)),
      right: clampGrip(this.worldToCamLocal(gx + rx * 0.22, gy, gz + rz * 0.22, cx, cy, cz, p.yaw, p.pitch)),
    };
  }

  private worldToCamLocal(
    wx: number,
    wy: number,
    wz: number,
    cx: number,
    cy: number,
    cz: number,
    yaw: number,
    pitch: number
  ): { x: number; y: number; z: number } {
    return worldToCameraLocal(wx, wy, wz, cx, cy, cz, yaw, pitch);
  }

  // ---------------- Car damage, tires & burning motion ----------------

  private solidCarsForPlayer(): CarState[] {
    const list = this.solidCarsScratch;
    list.length = 0;
    for (const slot of this.worldCars) {
      if (!slot.damage.destroyed) list.push(slot.state);
    }
    if (this.policeCar) list.push(this.policeCar);
    return list;
  }

  private syncFlatOnCar(car: CarState, d: CarDamage): void {
    car.flatTires = flatCount(d);
    car.flatMask = [d.flat[0], d.flat[1], d.flat[2], d.flat[3]];
    car.damageFactor = carDamageFactor(d);
    d.dirty = true;
  }

  private registerWallImpact(
    d: CarDamage,
    car: CarState,
    res: { wallImpactSpeed: number; wallNX: number; wallNZ: number }
  ): void {
    if (res.wallImpactSpeed < 2.6) return;
    const px = car.x - res.wallNX * 1.42;
    const pz = car.z - res.wallNZ * 1.42;
    const loss = registerImpact(d, car, px, car.y + 0.6, pz, -res.wallNX, -res.wallNZ, res.wallImpactSpeed);
    car.damageFactor = carDamageFactor(d);
    if (loss > 0 || res.wallImpactSpeed > 6) {
      this.sound.playImpact('metal');
      this.trauma = Math.min(1, this.trauma + 0.2);
      this.spawnParticles(px, car.y + 0.5, pz, 6, 4, 0xcfcac0, 0.08, 1);
    }
  }

  private onCarCrash(a: CarState, dA: CarDamage, b: CarState, dB: CarDamage, c: CarContact): void {
    registerImpact(dA, a, c.pax, a.y + 0.6, c.paz, c.nx, c.nz, c.impact);
    registerImpact(dB, b, c.pbx, b.y + 0.6, c.pbz, -c.nx, -c.nz, c.impact);
    a.damageFactor = carDamageFactor(dA);
    b.damageFactor = carDamageFactor(dB);
    this.sound.playImpact('metal');
    this.trauma = Math.min(1, this.trauma + Math.min(0.5, c.impact * 0.04));
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.03);
    this.spawnParticles((c.pax + c.pbx) / 2, a.y + 0.5, (c.paz + c.pbz) / 2, 8, 5, 0xffcf56, 0.07, 1);
  }

  private carRayHit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): CarRayHit | null {
    const cands = this.carRayCandsScratch;
    cands.length = 0;
    for (let idx = 0; idx < this.worldCars.length; idx++) {
      const slot = this.worldCars[idx];
      const playerInsideThis = this.player.inCar && this.activeCarIndex === idx;
      if (!slot.damage.destroyed && !playerInsideThis) {
        cands.push({ who: 'civil', slotIndex: idx, car: slot.state });
      }
    }
    if (this.policeCar) {
      cands.push({ who: 'police', slotIndex: -1, car: this.policeCar });
    }

    let best: CarRayHit | null = null;
    for (const c of cands) {
      const car = c.car;
      const o = localFromWorld(car, ox, oy, oz);
      const dl = localDirXZ(car, dx, dz);
      let local: { kind: 'body' | 'wheel'; index: number; dist: number; nx: number; ny: number; nz: number } | null = null;

      const body = raycastAABB(
        o.x, o.y, o.z, dl.x, dy, dl.z,
        -CAR_HALF_W, 0.05, -CAR_HALF_L - 0.05,
        CAR_HALF_W, 1.55, CAR_HALF_L + 0.05,
        maxDist
      );
      if (body) {
        local = { kind: 'body', index: -1, dist: body.distance, nx: body.normalX, ny: body.normalY, nz: body.normalZ };
      }

      for (let w = 0; w < WHEEL_CENTERS.length; w++) {
        const [cx, cz] = WHEEL_CENTERS[w];
        const hit = raycastAABB(
          o.x, o.y, o.z, dl.x, dy, dl.z,
          cx - 0.24, 0, cz - 0.42,
          cx + 0.24, 0.78, cz + 0.42,
          maxDist
        );
        if (hit && (!local || hit.distance < local.dist)) {
          local = { kind: 'wheel', index: w, dist: hit.distance, nx: hit.normalX, ny: hit.normalY, nz: hit.normalZ };
        }
      }

      if (local && (!best || local.dist < best.dist)) {
        const cy = Math.cos(car.yaw);
        const sy = Math.sin(car.yaw);
        best = {
          who: c.who,
          slotIndex: c.slotIndex,
          car,
          kind: local.kind,
          index: local.index,
          dist: local.dist,
          normalX: cy * local.nx + sy * local.nz,
          normalY: local.ny,
          normalZ: -sy * local.nx + cy * local.nz,
        };
      }
    }
    return best;
  }

  private onCarHit(
    hit: CarRayHit,
    firearm: boolean,
    damageAmount: number,
    dirX: number,
    dirZ: number,
    px: number,
    py: number,
    pz: number
  ): void {
    const d = hit.who === 'civil' ? this.worldCars[hit.slotIndex].damage : this.policeDamage;

    if (hit.kind === 'wheel') {
      if (firearm) {
        const profile = this.impactSystem.spawnStaticImpact(
          px, py, pz, hit.normalX, hit.normalY, hit.normalZ, 'rubber', false
        );
        this.sound.playBulletSurfaceImpact('rubber');
        if (!d.flat[hit.index]) {
          d.tireShots[hit.index] += 1;
          if (d.tireShots[hit.index] >= TIRE_SHOTS_TO_POP) {
            d.flat[hit.index] = true;
            this.sound.playTirePop();
            this.trauma = Math.min(1, this.trauma + 0.22);
            this.spawnParticles(px, py, pz, 12, 4.5, 0x2f3238, 0.1, 0.4);
            this.syncFlatOnCar(hit.car, d);
            triggerTireBlowout(hit.car, hit.index);
          } else {
            this.spawnImpactParticles(
              px, py, pz, hit.normalX, hit.normalY, hit.normalZ,
              profile.particleCount, profile.particleSpeed, profile.particleHex, profile.secondaryParticleHex, 0.05, profile.gravityScale
            );
          }
          d.dirty = true;
        }
      }
      return;
    }

    this.hitsCount += 1;
    if (d.burning) {
      d.fuse -= firearm ? (damageAmount >= 65 ? 1.45 : 0.85) : 0.7;
      hit.car.vy = Math.max(hit.car.vy, 1.3);
      if (hit.car.vy > 0.4) hit.car.grounded = false;
      this.sound.playImpact('metal');
      this.spawnParticles(px, py, pz, 10, 6.2, 0xff8b24, 0.09, 0.7);
      this.trauma = Math.min(1, this.trauma + 0.14);
      return;
    }

    if (firearm) {
      const shotWeight = damageAmount >= 65 ? 2 : 1;
      d.bodyShots += shotWeight;
      d.health = Math.max(0, d.health - damageAmount * 0.45);
      this.sound.playImpact('metal');
      this.sound.playBulletSurfaceImpact('car_metal');
      const profile = this.impactSystem.spawnStaticImpact(
        px, py, pz, hit.normalX, hit.normalY, hit.normalZ, 'car_metal', false
      );
      this.spawnImpactParticles(
        px, py, pz, hit.normalX, hit.normalY, hit.normalZ,
        profile.particleCount, profile.particleSpeed, profile.particleHex, profile.secondaryParticleHex, 0.056, profile.gravityScale
      );
    } else {
      const len = Math.hypot(dirX, dirZ) || 1;
      registerImpact(d, hit.car, px, py, pz, -dirX / len, -dirZ / len, 5.5);
      this.sound.playImpact('metal');
      this.trauma = Math.min(1, this.trauma + 0.18);
      this.spawnParticles(px, py, pz, 8, 5, 0xffcf56, 0.07, 1);
    }
    hit.car.damageFactor = carDamageFactor(d);
  }

  private knockCarsNear(ox: number, oz: number, radius: number, strength: number): void {
    const list: CarState[] = [];
    for (const slot of this.worldCars) {
      if (!slot.damage.destroyed) list.push(slot.state);
    }
    if (this.policeCar) list.push(this.policeCar);
    for (const c of list) {
      const dx = c.x - ox;
      const dz = c.z - oz;
      const d = Math.hypot(dx, dz);
      if (d > radius || d < 0.01) continue;
      const f = (1 - d / radius) * strength;
      c.vx += (dx / d) * f;
      c.vz += (dz / d) * f;
      c.speed = c.vx * -Math.sin(c.yaw) + c.vz * -Math.cos(c.yaw);
    }
  }

  private startBurningCar(car: CarState, d: CarDamage, isActivePlayerCar: boolean): void {
    if (d.burning || d.destroyed) return;
    d.burning = true;
    d.fuse = BURN_FUSE;

    if (isActivePlayerCar && this.player.inCar) {
      // Bail out cleanly while car keeps its forward momentum!
      this.tryToggleCar();
    }
    this.resetTouchInput();

    // Keep moving, swerve, and possibly roll over instead of stopping at zero velocity!
    initiateCarBurnMotion(car, Math.random());

    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      d.dents.push({
        x: Math.cos(a) * 0.9,
        y: 0.6 + Math.random() * 0.4,
        z: Math.sin(a) * 1.6,
        nx: Math.cos(a),
        nz: Math.sin(a),
        depth: 0.24,
        radius: 1.2,
      });
    }
    d.dirty = true;
    this.sound.playImpact('metal');
    this.trauma = Math.min(1, this.trauma + 0.4);
    this.emitHud();
  }

  private resolveCarDebrisPaintHex(model: PS2CarModel | undefined, fallbackHex: number): number {
    if (!model) return fallbackHex;
    let bestHex = fallbackHex;
    let bestScore = 0;
    const hsl = { h: 0, s: 0, l: 0 };
    for (const dm of model.deform) {
      const mat = dm.mesh.material;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std?.color) continue;
        std.color.getHSL(hsl);
        const score = hsl.s * 1.4 + (hsl.l > 0.16 && hsl.l < 0.82 ? 0.5 : 0);
        if (hsl.s > 0.16 && score > bestScore) {
          bestScore = score;
          bestHex = std.color.getHex();
        }
      }
    }
    return bestHex;
  }

  private triggerBurningPop(car: CarState, d: CarDamage): void {
    this.sound.playExplosion();
    this.trauma = Math.min(1, this.trauma + 0.34);
    this.spawnParticles(car.x, car.y + 0.85, car.z, 16, 9.2, 0xff7b29, 0.2, 0.55);
    this.spawnParticles(car.x, car.y + 1.05, car.z, 9, 5.8, 0x2c2c30, 0.26, -0.15);
    car.vy = Math.max(car.vy, 2.7);
    car.grounded = false;
    car.vx += (Math.random() - 0.5) * 3.4;
    car.vz += (Math.random() - 0.5) * 3.4;
    const chained = applyExplosionImpulse(car.x, car.y + 0.5, car.z, 5.0, 12, this.dynamicProps, '');
    for (const cid of chained) {
      const cp = this.dynamicProps.find((p) => p.id === cid);
      if (cp) this.triggerExplosionAt(cp.x, cp.y + 0.5, cp.z, cp.id);
    }
    d.dirty = true;
  }

  private explodeCivilCar(slot: WorldCarSlot): void {
    const car = slot.state;
    const { x, y, z, yaw } = car;
    const paintHex = this.resolveCarDebrisPaintHex(slot.model, CAR_DEBRIS_PAINT_FALLBACK[slot.kind]);
    this.spawnDebris(x, y, z, yaw, paintHex, slot.model, car.vx, car.vz);
    slot.damage.burning = false;
    slot.damage.destroyed = true;
    slot.respawnTimer = 14;
    slot.model.root.visible = false;
    car.x = 9999;
    car.z = 9999;
    car.vx = 0;
    car.vz = 0;
    car.speed = 0;
    car.flatTires = 0;
    car.burnActive = false;
    car.burnRollAngle = 0;
    car.burnRollRate = 0;
    car.burnRollTarget = 0;
    this.triggerExplosionAt(x, y + 0.6, z, slot.id);
    this.emitHud();
  }

  private explodePoliceCar(): void {
    const car = this.policeCar;
    if (!car) return;
    const { x, y, z, yaw } = car;
    const activeModel = this.activePoliceModel;
    const paintHex = this.resolveCarDebrisPaintHex(
      activeModel,
      this.policeVariant === 'pickup' ? CAR_DEBRIS_PAINT_FALLBACK.police_pickup : CAR_DEBRIS_PAINT_FALLBACK.police_car
    );
    this.spawnDebris(x, y, z, yaw, paintHex, activeModel, car.vx, car.vz);
    this.policeCar = null;
    this.policeVariant = null;
    this.policeCarModel.root.visible = false;
    this.policePickupModel.root.visible = false;
    this.policeDamage = createCarDamage();
    if (this.policeHeat > 0) this.policeDispatchTimer = 6;
    this.triggerExplosionAt(x, y + 0.6, z, 'car-police');
    this.emitHud();
  }

  private checkCarWrecks(): void {
    this.worldCars.forEach((slot, idx) => {
      const d = slot.damage;
      const rolledOver = Math.abs(slot.state.rollTilt) > 1.38;
      if (!d.burning && !d.destroyed && (d.health <= 0 || d.bodyShots >= BODY_SHOTS_TO_EXPLODE || rolledOver)) {
        this.startBurningCar(slot.state, d, this.player.inCar && this.activeCarIndex === idx);
      }
    });
    const od = this.policeDamage;
    if (
      this.policeCar &&
      !od.burning &&
      (od.health <= 0 || od.bodyShots >= BODY_SHOTS_TO_EXPLODE || Math.abs(this.policeCar.rollTilt) > 1.38)
    ) {
      this.startBurningCar(this.policeCar, od, false);
    }
  }

  private respawnCivilCar(slot: WorldCarSlot): void {
    slot.damage = createCarDamage();
    slot.respawnTimer = 0;
    slot.state = createParkedCarState(slot.spawnX, slot.spawnZ, slot.spawnYaw);
    if (this.assetsLoaded) {
      applyDents(slot.model, []);
      applyTireState(slot.model, slot.damage.flat);
      slot.model.root.visible = true;
    }
    this.applyCarPose(slot.model, slot.state);
    this.emitHud();
  }

  private updateCarDamage(dt: number): void {
    for (const slot of this.worldCars) {
      tickCarDamage(slot.damage, dt);
      if (slot.damage.destroyed) {
        slot.respawnTimer -= dt;
        if (slot.respawnTimer <= 0) this.respawnCivilCar(slot);
      }
    }
    tickCarDamage(this.policeDamage, dt);
    this.checkCarWrecks();

    for (const slot of this.worldCars) {
      const d = slot.damage;
      const car = slot.state;
      if (!d.destroyed && d.burning) {
        d.fuse -= dt;
        const heat = 1 - Math.max(0, d.fuse) / BURN_FUSE;
        const stage = d.popStage ?? 0;
        if (heat >= 0.34 && stage < 1) {
          d.popStage = 1;
          this.triggerBurningPop(car, d);
        } else if (heat >= 0.72 && stage < 2) {
          d.popStage = 2;
          this.triggerBurningPop(car, d);
        }
        if (Math.random() < dt * (20 + heat * 34)) {
          this.spawnRisingPuff(car.x, car.y + 0.9, car.z, 0.44 + heat * 0.22, 0.55, 2.3, 0xff7a1f, -0.02);
        }
        if (Math.random() < dt * (11 + heat * 16)) {
          this.spawnRisingPuff(car.x, car.y + 1.3, car.z, 0.62, 1.9, 1.7, 0x2c2c30, -0.02);
        }
        if (d.fuse <= 0) this.explodeCivilCar(slot);
      } else if (!d.destroyed && !d.burning && d.health < 90 && Math.random() < dt * 8) {
        this.spawnRisingPuff(car.x, car.y + 1.1, car.z, 0.5, 1.6, 1.2, 0x5c5c60, -0.02);
      }

      if (d.dirty && this.assetsLoaded) {
        applyDents(slot.model, d.dents);
        applyTireState(slot.model, d.flat);
        d.dirty = false;
      }
    }

    if (this.policeCar) {
      const pd = this.policeDamage;
      if (pd.burning) {
        pd.fuse -= dt;
        const heat = 1 - Math.max(0, pd.fuse) / BURN_FUSE;
        const stage = pd.popStage ?? 0;
        if (heat >= 0.34 && stage < 1) {
          pd.popStage = 1;
          this.triggerBurningPop(this.policeCar, pd);
        } else if (heat >= 0.72 && stage < 2) {
          pd.popStage = 2;
          this.triggerBurningPop(this.policeCar, pd);
        }
        if (Math.random() < dt * (20 + heat * 34)) {
          this.spawnRisingPuff(this.policeCar.x, this.policeCar.y + 0.9, this.policeCar.z, 0.44 + heat * 0.22, 0.55, 2.3, 0xff7a1f, -0.02);
        }
        if (Math.random() < dt * (11 + heat * 16)) {
          this.spawnRisingPuff(this.policeCar.x, this.policeCar.y + 1.3, this.policeCar.z, 0.62, 1.9, 1.7, 0x2c2c30, -0.02);
        }
        if (pd.fuse <= 0) this.explodePoliceCar();
      } else if (pd.health < 90 && Math.random() < dt * 8) {
        this.spawnRisingPuff(this.policeCar.x, this.policeCar.y + 1.1, this.policeCar.z, 0.5, 1.6, 1.2, 0x5c5c60, -0.02);
      }
      if (this.policeCar && pd.dirty && this.assetsLoaded) {
        applyDents(this.activePoliceModel, pd.dents);
        applyTireState(this.activePoliceModel, pd.flat);
        pd.dirty = false;
      }
    }

    this.updateDebris(dt);
  }

  private spawnRisingPuff(
    x: number,
    y: number,
    z: number,
    size: number,
    life: number,
    rise: number,
    colorHex: number,
    gravityScale: number
  ): void {
    _color.setHex(colorHex);
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x + (Math.random() - 0.5) * 0.45;
    slot.y = y;
    slot.z = z + (Math.random() - 0.5) * 0.45;
    slot.vx = (Math.random() - 0.5) * 0.9;
    slot.vy = rise * (0.8 + Math.random() * 0.4);
    slot.vz = (Math.random() - 0.5) * 0.9;
    slot.maxLife = life * (0.8 + Math.random() * 0.4);
    slot.life = slot.maxLife;
    slot.size = size * (0.85 + Math.random() * 0.3);
    slot.r = _color.r;
    slot.g = _color.g;
    slot.b = _color.b;
    slot.gravityScale = gravityScale;
  }

  private getDebrisMaterial(hex: number, roughness = 0.48, metalness = 0.32): THREE.MeshStandardMaterial {
    let mat = this.sharedDebrisMats.get(hex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
      this.sharedDebrisMats.set(hex, mat);
    }
    return mat;
  }

  private spawnDebris(
    x: number,
    y: number,
    z: number,
    yaw: number,
    paintHex: number,
    model?: PS2CarModel,
    baseVx = 0,
    baseVz = 0
  ): void {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    if (model) {
      model.root.updateMatrixWorld(true);
    }

    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);

    // 1. Detach all 4 real car wheels as physical ragdoll pieces (inherit car velocity + outward blast)
    const wheelCount = Math.max(4, model?.wheelSpinMeshes.length ?? 0);
    for (let i = 0; i < Math.min(4, wheelCount); i++) {
      const spinGroup = model?.wheelSpinMeshes[i];
      let wheelObj: THREE.Object3D;
      let startX = x + (i % 2 === 0 ? -0.95 : 0.95);
      let startY = y + 0.36;
      let startZ = z + (i < 2 ? -1.35 : 1.35);

      if (spinGroup && spinGroup.children.length > 0) {
        spinGroup.getWorldPosition(_wheelWorldPos);
        startX = _wheelWorldPos.x;
        startY = Math.max(y + 0.36, _wheelWorldPos.y);
        startZ = _wheelWorldPos.z;
        const cloneWrap = new THREE.Group();
        for (const ch of spinGroup.children) {
          if ((ch as THREE.Mesh).isMesh) {
            const src = ch as THREE.Mesh;
            const m = new THREE.Mesh(src.geometry, src.material);
            m.castShadow = false;
            cloneWrap.add(m);
          }
        }
        wheelObj = cloneWrap;
      } else {
        const geo = new THREE.CylinderGeometry(0.35, 0.35, 0.26, 10);
        geo.rotateZ(Math.PI / 2);
        wheelObj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.9 }));
      }

      const outSide = i % 2 === 0 ? -1 : 1;
      const outFwd = i < 2 ? 1 : -1;
      const outSpeed = rnd(5.0, 9.5);

      const state: DebrisPieceState = {
        x: startX,
        y: startY,
        z: startZ,
        vx: baseVx * 0.72 + rightX * outSide * outSpeed + fwdX * outFwd * rnd(2.0, 5.0) + rnd(-1.4, 1.4),
        vy: rnd(6.0, 11.2),
        vz: baseVz * 0.72 + rightZ * outSide * outSpeed + fwdZ * outFwd * rnd(2.0, 5.0) + rnd(-1.4, 1.4),
        rx: rnd(0, 6.28),
        ry: yaw + rnd(-0.6, 0.6),
        rz: rnd(-0.4, 0.4),
        sx: rnd(-14, 14),
        sy: rnd(-8, 8),
        sz: rnd(-7, 7),
        halfW: 0.14,
        halfH: 0.14,
        halfD: 0.35,
        radius: 0.35,
        isWheel: true,
        bounciness: 0.48,
        life: 9.0,
        smoking: i % 2 === 0,
      };
      wheelObj.position.set(state.x, state.y, state.z);
      wheelObj.rotation.set(state.rx, state.ry, state.rz);
      this.scene.add(wheelObj);
      this.debris.push({ obj: wheelObj, state });
    }

    // 2. Recognizable structural car body parts: hood, trunk, doors, roof, bumpers, smoking engine & charred chassis
    const paintMat = this.getDebrisMaterial(paintHex, 0.44, 0.36);
    const trimMat = this.getDebrisMaterial(0x16191f, 0.65, 0.38);
    const engineMat = this.getDebrisMaterial(0x2b303a, 0.52, 0.68);
    const chassisMat = this.getDebrisMaterial(0x1b1d22, 0.85, 0.25);

    const parts: Array<{
      dims: [number, number, number];
      mat: THREE.MeshStandardMaterial;
      localX: number;
      localY: number;
      localZ: number;
      fwdPush: number;
      sidePush: number;
      upMin: number;
      upMax: number;
      velKeep: number;
      bounciness: number;
      life: number;
      smoking?: boolean;
      secondaryBlast?: boolean;
    }> = [
      // Hood (capó)
      { dims: [1.38, 0.08, 1.05], mat: paintMat, localX: 0, localY: 0.95, localZ: -1.3, fwdPush: rnd(3.5, 7.5), sidePush: rnd(-2.5, 2.5), upMin: 8.5, upMax: 13.8, velKeep: 0.72, bounciness: 0.32, life: 9.2, smoking: true },
      // Trunk (maletero)
      { dims: [1.32, 0.08, 0.82], mat: paintMat, localX: 0, localY: 0.95, localZ: 1.35, fwdPush: rnd(-7.5, -3.5), sidePush: rnd(-2.5, 2.5), upMin: 7.2, upMax: 12.2, velKeep: 0.72, bounciness: 0.32, life: 9.0 },
      // Left door
      { dims: [0.11, 0.62, 1.08], mat: paintMat, localX: -0.98, localY: 0.72, localZ: 0.0, fwdPush: rnd(-2.5, 2.5), sidePush: rnd(-9.5, -5.5), upMin: 5.5, upMax: 10.5, velKeep: 0.72, bounciness: 0.3, life: 9.0 },
      // Right door
      { dims: [0.11, 0.62, 1.08], mat: paintMat, localX: 0.98, localY: 0.72, localZ: 0.0, fwdPush: rnd(-2.5, 2.5), sidePush: rnd(5.5, 9.5), upMin: 5.5, upMax: 10.5, velKeep: 0.72, bounciness: 0.3, life: 9.0 },
      // Roof panel
      { dims: [1.36, 0.08, 1.38], mat: paintMat, localX: 0, localY: 1.48, localZ: 0.1, fwdPush: rnd(-2.0, 2.0), sidePush: rnd(-3.0, 3.0), upMin: 10.0, upMax: 15.2, velKeep: 0.7, bounciness: 0.28, life: 9.5, smoking: true },
      // Front bumper
      { dims: [1.68, 0.22, 0.26], mat: trimMat, localX: 0, localY: 0.38, localZ: -2.0, fwdPush: rnd(5.5, 9.5), sidePush: rnd(-2.5, 2.5), upMin: 5.0, upMax: 9.2, velKeep: 0.72, bounciness: 0.35, life: 8.5 },
      // Rear bumper
      { dims: [1.68, 0.22, 0.26], mat: trimMat, localX: 0, localY: 0.38, localZ: 2.0, fwdPush: rnd(-9.5, -5.5), sidePush: rnd(-2.5, 2.5), upMin: 5.0, upMax: 9.2, velKeep: 0.72, bounciness: 0.35, life: 8.5 },
      // Engine block (explodes again on hard landing!)
      { dims: [0.68, 0.48, 0.72], mat: engineMat, localX: 0, localY: 0.72, localZ: -1.15, fwdPush: rnd(2.5, 6.0), sidePush: rnd(-3.5, 3.5), upMin: 9.0, upMax: 14.0, velKeep: 0.78, bounciness: 0.42, life: 10.0, smoking: true, secondaryBlast: true },
      // Charred main chassis (slides/tumbles with car's momentum)
      { dims: [1.42, 0.28, 2.35], mat: chassisMat, localX: 0, localY: 0.52, localZ: 0.0, fwdPush: rnd(-1.5, 2.5), sidePush: rnd(-2.0, 2.0), upMin: 4.2, upMax: 7.4, velKeep: 0.86, bounciness: 0.24, life: 10.5, smoking: true },
    ];

    for (const part of parts) {
      const mesh = new THREE.Mesh(this.sharedDebrisGeo, part.mat);
      mesh.scale.set(part.dims[0], part.dims[1], part.dims[2]);
      mesh.castShadow = false;
      const sxWorld = x + rightX * part.localX - fwdX * part.localZ;
      const szWorld = z + rightZ * part.localX - fwdZ * part.localZ;
      const state: DebrisPieceState = {
        x: sxWorld,
        y: y + part.localY,
        z: szWorld,
        vx: baseVx * part.velKeep + fwdX * part.fwdPush + rightX * part.sidePush + rnd(-1.2, 1.2),
        vy: rnd(part.upMin, part.upMax),
        vz: baseVz * part.velKeep + fwdZ * part.fwdPush + rightZ * part.sidePush + rnd(-1.2, 1.2),
        rx: rnd(-0.6, 0.6),
        ry: yaw + rnd(-0.5, 0.5),
        rz: rnd(-0.6, 0.6),
        sx: rnd(-11, 11),
        sy: rnd(-10, 10),
        sz: rnd(-11, 11),
        halfW: part.dims[0] * 0.5,
        halfH: part.dims[1] * 0.5,
        halfD: part.dims[2] * 0.5,
        radius: Math.max(part.dims[0], part.dims[2]) * 0.46,
        isWheel: false,
        bounciness: part.bounciness,
        life: part.life,
        smoking: part.smoking,
        secondaryBlast: part.secondaryBlast,
      };
      mesh.position.set(state.x, state.y, state.z);
      mesh.rotation.set(state.rx, state.ry, state.rz);
      this.scene.add(mesh);
      this.debris.push({ obj: mesh, state });
    }
  }

  private disposeDebrisObject(obj: THREE.Object3D): void {
    this.scene.remove(obj);
  }

  private updateDebris(dt: number): void {
    if (this.debris.length === 0) return;
    const states = this.debrisStatesScratch;
    states.length = 0;
    for (let i = 0; i < this.debris.length; i++) {
      states.push(this.debris[i].state);
    }
    const blasts = stepDebrisPhysics(states, this.staticBoxes, dt, this.dynamicProps);
    for (const b of blasts) {
      this.sound.playExplosion();
      this.trauma = Math.min(1, this.trauma + 0.36);
      this.spawnParticles(b.x, b.y + 0.25, b.z, 14, 8.8, 0xff7b29, 0.18, 0.6);
      this.spawnParticles(b.x, b.y + 0.4, b.z, 8, 5.4, 0x2c2c30, 0.24, -0.15);
      const chained = applyExplosionImpulse(b.x, b.y, b.z, 5.5, 16, this.dynamicProps, '');
      for (const cid of chained) {
        const cp = this.dynamicProps.find((p) => p.id === cid);
        if (cp) this.triggerExplosionAt(cp.x, cp.y + 0.5, cp.z, cp.id);
      }
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const entry = this.debris[i];
      const st = entry.state;
      entry.obj.position.set(st.x, st.y, st.z);
      entry.obj.rotation.set(st.rx, st.ry, st.rz);
      if (st.smoking && st.life > 3.2 && Math.random() < dt * 13) {
        const isFire = st.life > 6.5 && Math.random() < 0.45;
        this.spawnRisingPuff(
          st.x,
          st.y + 0.12,
          st.z,
          isFire ? 0.28 : 0.38,
          isFire ? 0.35 : 0.95,
          isFire ? 1.8 : 1.3,
          isFire ? 0xff7a1f : 0x35363c,
          -0.02
        );
      }
      if (st.life <= 0) {
        this.disposeDebrisObject(entry.obj);
        this.debris.splice(i, 1);
      }
    }
  }

  private clearDebris(): void {
    for (const d of this.debris) {
      this.disposeDebrisObject(d.obj);
    }
    this.debris = [];
  }

  private spawnShellCasing(weapon: FirearmId): void {
    const slot = this.shellCasings[this.casingCursor];
    this.casingCursor = (this.casingCursor + 1) % MAX_CASINGS;

    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);
    const fwdX = -Math.sin(this.player.yaw);
    const fwdZ = -Math.cos(this.player.yaw);

    const aimScale = this.lastIsAiming ? 0.45 : 1.0;
    slot.active = true;
    slot.life = SHELL_CASING_LIFETIME;
    slot.isShotgunHull = weapon === 'shotgun';

    slot.x = this.camera.position.x + rightX * (0.14 * aimScale) + fwdX * 0.32;
    slot.y = this.camera.position.y - 0.14;
    slot.z = this.camera.position.z + rightZ * (0.14 * aimScale) + fwdZ * 0.32;

    const ejectSpeed = weapon === 'shotgun' ? 2.4 : 2.9 + Math.random() * 1.1;
    slot.vx = this.player.vx * 0.45 + rightX * ejectSpeed - fwdX * (0.35 + Math.random() * 0.55);
    slot.vy = 1.9 + Math.random() * 1.1;
    slot.vz = this.player.vz * 0.45 + rightZ * ejectSpeed - fwdZ * (0.35 + Math.random() * 0.55);

    this.casingMesh.visible = true;
    this.hadActiveCasings = true;
    slot.rx = Math.random() * Math.PI;
    slot.ry = this.player.yaw + Math.random() * Math.PI;
    slot.rz = Math.PI * 0.45;
    slot.sx = (Math.random() - 0.5) * 26;
    slot.sy = (Math.random() - 0.5) * 20;
    slot.sz = (Math.random() - 0.5) * 26;
  }

  private updateShellCasings(dt: number): void {
    if (!this.hadActiveCasings) return;
    const bounces = stepShellCasingPhysics(this.shellCasings, dt, this.staticBoxes);
    for (let b = 0; b < Math.min(3, bounces.length); b++) {
      this.sound.playShellCasingBounce(bounces[b].isShotgunHull, bounces[b].intensity);
    }

    let anyActive = false;
    for (let i = 0; i < MAX_CASINGS; i++) {
      const c = this.shellCasings[i];
      if (!c.active) {
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.casingMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      anyActive = true;
      _dummy.position.set(c.x, c.y, c.z);
      _dummy.rotation.set(c.rx, c.ry, c.rz);
      if (c.isShotgunHull) {
        _dummy.scale.set(0.022, 0.056, 0.022);
        _color.setHex(0xc9251e);
      } else {
        _dummy.scale.set(0.011, 0.028, 0.011);
        _color.setHex(0xe5b842);
      }
      _dummy.updateMatrix();
      this.casingMesh.setMatrixAt(i, _dummy.matrix);
      this.casingMesh.setColorAt(i, _color);
    }
    this.casingMesh.instanceMatrix.needsUpdate = true;
    if (anyActive && this.casingMesh.instanceColor) {
      this.casingMesh.instanceColor.needsUpdate = true;
    }
    if (!anyActive) {
      this.casingMesh.visible = false;
      this.hadActiveCasings = false;
    }
  }

  private clearShellCasings(): void {
    for (let i = 0; i < MAX_CASINGS; i++) {
      this.shellCasings[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.casingMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.casingMesh.instanceMatrix.needsUpdate = true;
    this.casingMesh.visible = false;
    this.hadActiveCasings = false;
  }

  public resetTouchInput(): void {
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchHeld.clear();
    this.touchJustPressed.clear();
  }

  private findNearestEnterableCarIndex(): number {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.worldCars.length; i++) {
      const slot = this.worldCars[i];
      if (slot.damage.destroyed || slot.damage.burning) continue;
      if (!isPlayerAtDriverDoor(this.player, slot.state)) continue;
      const d = Math.hypot(this.player.x - slot.state.x, this.player.z - slot.state.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private tryToggleCar(): void {
    this.resetTouchInput();
    if (this.player.inCar) {
      const car = this.activeCar;
      const sideX = -Math.cos(car.yaw) * 1.9;
      const sideZ = Math.sin(car.yaw) * 1.9;
      this.player.inCar = false;
      this.carEntryTimer = 0;
      this.player.x = car.x + sideX;
      this.player.y = car.y;
      this.player.z = car.z + sideZ;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.vz = 0;
      this.player.yaw = car.yaw;
      this.player.pitch = -0.04;
      car.suspensionOffset = -0.05;
      car.rollTilt = -0.035;
      this.fpRig.root.visible = true;
      this.sound.playCarDoor(false);
      this.sound.updateCarEngine(false, 0);
      this.sound.updateCarDrift(false, 0);
      this.emitHud();
      return;
    }

    const nearestIdx = this.findNearestEnterableCarIndex();
    if (nearestIdx >= 0) {
      this.activeCarIndex = nearestIdx;
      const car = this.activeCar;
      this.carEntryStartPos.copy(this.camera.position);
      this.carEntryStartLook.set(
        this.camera.position.x - Math.sin(this.player.yaw) * 3.5,
        this.camera.position.y + Math.sin(this.player.pitch) * 3.5,
        this.camera.position.z - Math.cos(this.player.yaw) * 3.5
      );
      this.carEntryDuration = 0.42;
      this.carEntryTimer = this.carEntryDuration;
      // Suspension dip & driver-side lean when stepping into cabin
      car.suspensionOffset = -0.11;
      car.rollTilt = -0.075;

      this.player.inCar = true;
      this.player.isClimbing = false;
      this.aimToggled = false;
      this.wheelOpen = false;
      this.carLookYawOffset = 0;
      this.fpRig.root.visible = false;
      this.sound.playCarDoor(true);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
    }
  }

  private syncAllCarMeshes(): void {
    for (const slot of this.worldCars) {
      this.applyCarPose(slot.model, slot.state);
    }
  }

  private applyCarPose(model: PS2CarModel, car: CarState): void {
    model.root.position.set(car.x, car.y, car.z);
    model.root.rotation.y = car.yaw;
    model.chassisPivot.rotation.x = car.airPitch;
    model.chassisPivot.position.y = car.suspensionOffset;
    model.bodyGroup.rotation.x = car.pitchTilt;
    model.bodyGroup.rotation.z = car.rollTilt;
    // Lift bodyGroup slightly if rolled over so roof/doors sit cleanly on the ground instead of clipping under Y=0
    const absRoll = Math.abs(car.rollTilt);
    model.bodyGroup.position.y = absRoll > 0.35 ? Math.sin(Math.min(Math.PI * 0.5, absRoll)) * 0.72 : 0;
    model.shadowPlane.position.y = Math.max(-car.y + 0.025, -4.5);
    const shadowMat = model.shadowPlane.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = Math.max(0.16, 0.65 - car.y * 0.11);
    model.wheelFLPivot.rotation.y = car.steerAngle;
    model.wheelFRPivot.rotation.y = car.steerAngle;
    for (const w of model.wheelSpinMeshes) {
      w.rotation.x = -car.wheelSpin;
    }
    for (const tl of model.brakeLights) {
      const m = tl.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = car.braking ? 2.4 : 0.45;
    }
  }

  private updateParticles(dt: number): void {
    if (!this.hadActiveParticles) return;
    let dirty = false;
    let anyAlive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      anyAlive = true;
      p.vy -= 18 * p.gravityScale * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.04) {
        p.y = 0.04;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      const t = p.life / p.maxLife;
      const scale = p.size * (p.gravityScale < 0 ? 0.4 + (1 - t) * 1.3 : t);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(Math.max(0.01, scale));
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(p.r, p.g, p.b);
      this.particleMesh.setColorAt(i, _color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
    if (!anyAlive) {
      this.particleMesh.visible = false;
      this.hadActiveParticles = false;
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      this.fpRagdollBody.root.visible = false;
      this.tourAngle += dt * 0.14;
      const r = 42;
      this.camera.position.set(
        2 + Math.sin(this.tourAngle) * r,
        14.5 + Math.sin(this.tourAngle * 0.6) * 2.5,
        -6 + Math.cos(this.tourAngle) * r
      );
      this.camera.lookAt(0, 2.2, -10);
      return;
    }

    const shake = this.trauma * this.trauma;
    const shakeX = (Math.random() * 2 - 1) * 0.045 * shake;
    const shakeY = (Math.random() * 2 - 1) * 0.045 * shake;

    if (this.player.inCar) {
      this.fpRagdollBody.root.visible = false;
      const car = this.activeCar;
      if (!this.draggingLook && Math.abs(car.speed) > 1.8) {
        this.carLookYawOffset *= Math.exp(-2.6 * dt);
      }

      const camYaw = car.yaw + this.carLookYawOffset;
      const airLift = car.grounded ? 0 : Math.min(1.1, car.airTime * 0.65);
      const distBack = 4.1 + Math.min(0.35, Math.abs(car.speed) * 0.012) + airLift * 0.25;
      const anchorX = car.x;
      const anchorY = car.y + 1.5;
      const anchorZ = car.z;

      let desiredX = anchorX + Math.sin(camYaw) * distBack;
      let desiredY = car.y + 2.85 + airLift * 0.55;
      let desiredZ = anchorZ + Math.cos(camYaw) * distBack;

      const rdx = desiredX - anchorX;
      const rdy = desiredY - anchorY;
      const rdz = desiredZ - anchorZ;
      const rayLen = Math.hypot(rdx, rdy, rdz);
      if (rayLen > 0.1) {
        const ndx = rdx / rayLen;
        const ndy = rdy / rayLen;
        const ndz = rdz / rayLen;
        let hitDist = rayLen;
        for (const box of this.staticBoxes) {
          if (box.isRamp || box.maxY < 1.8) continue;
          const res = raycastAABB(
            anchorX, anchorY, anchorZ, ndx, ndy, ndz,
            box.minX, box.minY, box.minZ, box.maxX, box.maxY, box.maxZ, hitDist
          );
          if (res && res.distance > 0.6 && res.distance < hitDist) {
            hitDist = res.distance - 0.35;
          }
        }
        if (hitDist < rayLen) {
          const safeDist = Math.max(1.8, hitDist);
          desiredX = anchorX + ndx * safeDist;
          desiredY = anchorY + ndy * safeDist;
          desiredZ = anchorZ + ndz * safeDist;
        }
      }

      _camTargetPos.set(desiredX, desiredY, desiredZ);
      const lookFwdX = car.x - Math.sin(car.yaw) * 3.5;
      const lookFwdZ = car.z - Math.cos(car.yaw) * 3.5;
      _camLookTarget.set(lookFwdX + shakeX, car.y + 1.22 + shakeY, lookFwdZ);

      if (this.carEntryTimer > 0) {
        this.carEntryTimer = Math.max(0, this.carEntryTimer - dt);
        const u = 1 - this.carEntryTimer / this.carEntryDuration;
        const ease = u * u * (3 - 2 * u);
        this.camera.position.lerpVectors(this.carEntryStartPos, _camTargetPos, ease);
        const curLook = this.carEntryStartLook.clone().lerp(_camLookTarget, ease);
        this.camera.lookAt(curLook);
      } else {
        const damp = 1 - Math.exp(-9.0 * dt);
        this.camera.position.lerp(_camTargetPos, damp);
        this.camera.lookAt(_camLookTarget);
      }

      const targetFov = 72 + Math.min(11, Math.abs(car.speed) * 0.42 + (car.grounded ? 0 : 3));
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const spec = WEAPONS[this.weaponId];
    const isGun = spec.isFirearm;
    const isRagdoll = this.ragdoll.phase !== 'none';
    const targetFov =
      isRagdoll
        ? 78
        : isGun && this.lastIsAiming && !this.reloading
        ? spec.adsFov
        : this.lastIsSprinting
        ? 76
        : 72;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-11 * dt));
      this.camera.updateProjectionMatrix();
    }

    if (isRagdoll) {
      this.camera.position.set(
        this.ragdoll.eyeX + shakeX,
        this.ragdoll.eyeY + shakeY,
        this.ragdoll.eyeZ
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(
        this.ragdoll.camPitch,
        this.player.yaw + this.ragdoll.camYawOffset,
        this.ragdoll.camRoll
      );
      this.fpRagdollBody.update({
        x: this.ragdoll.x,
        y: Math.max(0.18, this.ragdoll.eyeY - 0.14),
        z: this.ragdoll.z,
        yaw: this.player.yaw + this.ragdoll.camYawOffset,
        bodyPitch: this.ragdoll.bodyPitch,
        bodyRoll: this.ragdoll.bodyRoll,
        impactPulse: this.ragdoll.impactPulse,
        timeSec: this.ragdollTime,
        visible: true,
      });
      return;
    }

    this.fpRagdollBody.root.visible = false;

    const bobAmp = isGun && this.lastIsAiming ? 0.012 : this.lastIsSprinting ? 0.048 : 0.032;
    const headBobY =
      this.player.grounded && !this.player.isClimbing
        ? Math.pow(Math.sin(this.player.walkDistance * 2.1), 2) *
          bobAmp *
          Math.min(1, Math.hypot(this.player.vx, this.player.vz) / 6)
        : 0;

    const climbT = this.player.isClimbing
      ? Math.min(1, this.player.climbTimer / Math.max(0.01, this.player.climbDuration))
      : 0;
    const climbPitch = this.player.isClimbing ? -0.22 * Math.sin(climbT * Math.PI) : 0;
    const climbRoll =
      this.player.isClimbing && this.weaponId !== 'fists'
        ? -0.045 * Math.sin(climbT * Math.PI)
        : 0;

    this.camera.position.set(
      this.player.x + shakeX,
      this.player.y + PLAYER_EYE_HEIGHT + headBobY + shakeY,
      this.player.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(
      this.player.pitch + climbPitch + this.recoilKick * (this.lastIsAiming ? 0.055 : 0.1),
      this.player.yaw,
      climbRoll
    );
  }

  private emitHud(): void {
    const isRagdoll = !this.player.inCar && this.ragdoll.phase !== 'none';
    const nearestIdx = !this.player.inCar && !isRagdoll ? this.findNearestEnterableCarIndex() : -1;
    const canEnterCar = nearestIdx >= 0;
    const climbTarget = !this.player.inCar && !isRagdoll ? findClimbableTarget(this.player, this.staticBoxes) : null;
    const weaponId = this.weaponId;
    const isGun = isFirearmWeapon(weaponId);
    const aimingNow = !isRagdoll && isGun && this.lastIsAiming && !this.reloading;
    const spec = WEAPONS[weaponId];
    const currentAmmo = isGun ? this.ammoByWeapon[weaponId] : 0;

    const targetCarSlot = this.player.inCar
      ? this.activeCarSlot
      : nearestIdx >= 0
      ? this.worldCars[nearestIdx]
      : this.activeCarSlot;
    const targetCarName = CAR_SPECS[targetCarSlot.kind].displayName;

    const activeCamMode = this.player.inCar
      ? 'third_person_car'
      : 'first_person';
    document.body.dataset.mode = activeCamMode;
    document.body.dataset.pos = `${this.player.x.toFixed(1)},${this.player.y.toFixed(1)},${this.player.z.toFixed(1)}`;
    document.body.dataset.aiming = aimingNow ? '1' : '0';
    document.body.dataset.weapon = this.weaponId;
    document.body.dataset.policeVariant = this.policeVariant ?? 'none';
    document.body.dataset.ragdoll = this.player.inCar ? 'none' : this.ragdoll.phase;

    let contextPrompt: string | null = null;
    if (this.player.inCar) {
      contextPrompt = 'E · Salir del Auto';
    } else if (canEnterCar) {
      contextPrompt = `E · Subir (${targetCarName})`;
    } else if (climbTarget) {
      contextPrompt = 'ESPACIO · Escalar';
    }

    const car = this.activeCar;
    const activeX = this.player.inCar ? car.x : this.player.x;
    const activeZ = this.player.inCar ? car.z : this.player.z;

    this.onHudUpdate({
      phase: this.phase,
      cameraMode: activeCamMode,
      weaponId: this.weaponId,
      ammo: currentAmmo,
      magSize: spec.magSize,
      reloading: this.reloading,
      aiming: aimingNow,
      stamina: Math.round(this.player.stamina),
      carSpeedKmh: Math.round(Math.abs(car.speed) * 4.8),
      carAirborne: !car.grounded,
      canEnterCar,
      canClimb: Boolean(climbTarget),
      wantedLevel: this.getWantedLevel(),
      policeActive: this.policeCar !== null,
      policeVariant: this.policeVariant,
      activeCarName: targetCarName,
      contextPrompt,
      zoneName: getBaseplateZoneName(activeX, activeZ),
      hitsCount: this.hitsCount,
      explosionsCount: this.explosionsCount,
      muted: this.sound.isMuted(),
      pointerLocked: this.pointerLocked,
      playerElevation: Number((this.player.inCar ? car.y : this.player.y).toFixed(1)),
    });
  }

  private tick = (): void => {
    if (this.disposed) return;

    if (typeof document !== 'undefined' && document.hidden) {
      this.lastTime = performance.now();
      this.scheduleNextFrame();
      return;
    }

    const now = performance.now();
    // Cap redundant 90-120Hz mobile draws to ~60fps to prevent overheating & battery drain
    if (this.isMobile && !this.isSoftwareGl && now - this.lastDrawMs < 15) {
      this.scheduleNextFrame();
      return;
    }
    this.lastDrawMs = now;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const baseDt = Math.min(this.isSoftwareGl ? 0.18 : 0.05, Math.max(0.001, rawDt));

    stepDeadEye(this.deadEyeState, baseDt);
    const dt = this.deadEyeState.active ? baseDt * 0.32 : baseDt;

    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.recoilKick *= Math.exp(-16 * dt);
    this.swayX *= Math.exp(-10 * dt);
    this.swayY *= Math.exp(-10 * dt);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
      this.muzzleLight.intensity = this.muzzleTimer > 0 ? 5.5 : 0;
    } else {
      this.muzzleLight.intensity = 0;
    }

    if (this.explosionLightTimer > 0) {
      this.explosionLightTimer = Math.max(0, this.explosionLightTimer - dt);
      this.explosionLight.intensity = (this.explosionLightTimer / 0.28) * 12;
    } else {
      this.explosionLight.intensity = 0;
    }

    if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        if (this.touchJustPressed.has('police')) {
          this.touchJustPressed.delete('police');
          this.callPolice();
        }
        const input = this.collectInput();

        if (input.interactJustPressed && (this.player.inCar || this.ragdoll.phase === 'none')) {
          this.tryToggleCar();
        }

        const subSteps = Math.max(1, Math.ceil(dt / 0.035));
        const subDt = dt / subSteps;

        if (this.player.inCar) {
          this.lastIsSprinting = false;
          this.lastIsAiming = false;
          const car = this.activeCar;
          const slot = this.activeCarSlot;
          const prevCarSpeed = Math.abs(car.speed);
          let anyCollided = false;
          let maxLandedIntensity = 0;

          for (let s = 0; s < subSteps; s++) {
            const carRes = stepCarPhysics(car, input, this.staticBoxes, subDt);
            if (carRes.collided) anyCollided = true;
            this.registerWallImpact(slot.damage, car, carRes);
            if (carRes.landedIntensity > maxLandedIntensity) {
              maxLandedIntensity = carRes.landedIntensity;
            }
          }

          if (anyCollided && prevCarSpeed > 4) {
            this.sound.playImpact('metal');
            this.trauma = Math.min(1, this.trauma + 0.35);
          }
          if (maxLandedIntensity > 0.25) {
            this.sound.playCarLand(maxLandedIntensity);
            this.trauma = Math.min(1, this.trauma + Math.min(0.45, maxLandedIntensity * 0.25));
            this.spawnParticles(car.x, car.y + 0.18, car.z, 10, 4.5, 0x8f8a7d, 0.14, 0.45);
          }
          if (input.hornHeld) {
            if (Math.random() < dt * 5.5) this.sound.playHorn();
          }
          if (car.drifting) {
            const rearX = car.x + Math.sin(car.yaw) * 1.45;
            const rearZ = car.z + Math.cos(car.yaw) * 1.45;
            const sideOffX = Math.cos(car.yaw) * 0.72;
            const sideOffZ = -Math.sin(car.yaw) * 0.72;
            if (Math.random() < dt * 26) {
              this.spawnParticles(rearX - sideOffX, car.y + 0.12, rearZ - sideOffZ, 1, 1.4, 0xd4d4d8, 0.18, -0.05);
              this.spawnParticles(rearX + sideOffX, car.y + 0.12, rearZ + sideOffZ, 1, 1.4, 0xd4d4d8, 0.18, -0.05);
            }
          }
          this.sound.updateCarEngine(true, Math.abs(car.speed));
          this.sound.updateCarDrift(car.drifting, Math.abs(car.driftAngle) * 2.4);
          this.player.x = car.x;
          this.player.y = car.y;
          this.player.z = car.z;
        } else {
          this.sound.updateCarEngine(false, 0);
          this.sound.updateCarDrift(false, 0);
          this.ragdollTime += dt;

          if (this.ragdoll.phase !== 'none') {
            this.reloading = false;
            this.reloadTimer = 0;
            this.attackAnimTimer = -1;
            this.aimToggled = false;
            this.lastIsSprinting = false;
            this.lastIsAiming = false;

            const solidCars = this.solidCarsForPlayer();
            for (let s = 0; s < subSteps; s++) {
              const ragRes = stepPlayerRagdoll(
                this.ragdoll,
                this.player,
                this.staticBoxes,
                solidCars,
                subDt
              );
              if (ragRes.bounced) {
                this.sound.playBodyFallImpact(ragRes.bounceIntensity);
                this.trauma = Math.min(1, this.trauma + ragRes.bounceIntensity * 0.45);
                this.spawnParticles(this.ragdoll.x, this.ragdoll.y + 0.08, this.ragdoll.z, 6, 3.0, 0x9ca3af, 0.08, 0.3);
              }
              if (ragRes.stoodUpNow) {
                this.policeKnockCd = Math.max(this.policeKnockCd, 0.75);
                this.emitHud();
                break;
              }
            }
          } else {
            const horizMove = Math.hypot(input.moveX, input.moveY);
            const wantsSprint = input.sprint && horizMove > 0.15;
            const isGun = isFirearmWeapon(this.weaponId);

            if (!isGun) {
              this.aimToggled = false;
              this.touchHeld.delete('aim');
            }
            if (wantsSprint && !this.rightMouseDown && !this.touchHeld.has('aim')) {
              this.aimToggled = false;
            }
            const activeAimInput = isGun && (this.rightMouseDown || this.touchHeld.has('aim') || this.aimToggled);
            this.lastIsSprinting = wantsSprint && (!isGun || (!this.rightMouseDown && !this.touchHeld.has('aim')));
            this.lastIsAiming = activeAimInput && !this.lastIsSprinting;

            for (let s = 0; s < subSteps; s++) {
              const stepInput = s === 0 ? input : { ...input, jumpJustPressed: false };
              const pRes = stepPlayerPhysics(
                this.player,
                stepInput,
                this.staticBoxes,
                subDt,
                this.dynamicProps,
                this.solidCarsForPlayer()
              );
              if (pRes.climbedNow) {
                this.sound.playClimb();
                this.trauma = Math.min(1, this.trauma + 0.12);
              }
              if (pRes.jumpedNow) this.sound.playJump();
              if (pRes.landedNow) {
                if (pRes.impactSpeed >= RAGDOLL_FALL_THRESHOLD) {
                  const impInt = Math.min(1.2, pRes.impactSpeed / 14);
                  this.reloading = false;
                  this.reloadTimer = 0;
                  this.attackAnimTimer = -1;
                  this.aimToggled = false;
                  triggerPlayerRagdoll(
                    this.ragdoll,
                    this.player,
                    'fall',
                    this.player.vx * 0.7,
                    Math.max(1.8, pRes.impactSpeed * 0.18),
                    this.player.vz * 0.7
                  );
                  this.sound.playBodyFallImpact(impInt);
                  this.trauma = Math.min(1, this.trauma + 0.58);
                  this.spawnParticles(this.player.x, this.player.y + 0.1, this.player.z, 8, 3.8, 0x8f8a7d, 0.09, 0.35);
                  this.emitHud();
                  break;
                } else {
                  this.sound.playFootstep(true);
                }
              }
            }

            if (this.ragdoll.phase === 'none') {
              if (this.player.walkDistance - this.footstepDistAccum > 1.75) {
                this.footstepDistAccum = this.player.walkDistance;
                this.sound.playFootstep(this.lastIsSprinting);
              }

              if (this.reloading && isFirearmWeapon(this.weaponId)) {
                this.reloadTimer -= dt;
                if (this.reloadTimer <= 0) {
                  this.reloading = false;
                  this.ammoByWeapon[this.weaponId] = WEAPONS[this.weaponId].magSize;
                  this.emitHud();
                }
              }

              this.attackCooldown = Math.max(0, this.attackCooldown - dt);
              const spec = WEAPONS[this.weaponId];
              const wantsAttack =
                spec.isFirearm && !spec.automatic
                  ? input.attackJustPressed
                  : input.attackJustPressed || input.attackHeld;

              if (wantsAttack && this.attackCooldown <= 0 && !this.reloading && !this.player.isClimbing) {
                if (isFirearmWeapon(this.weaponId) && this.ammoByWeapon[this.weaponId] <= 0) {
                  this.beginReload();
                } else {
                  this.attackCooldown = spec.cooldown;
                  this.attackAnimTimer = 0;
                  this.attackAnimDuration = Math.max(0.08, spec.cooldown * 0.92);
                  this.attackHitTriggered = false;
                  this.attackSide = 1 - this.attackSide;

                  if (isFirearmWeapon(this.weaponId)) {
                    this.ammoByWeapon[this.weaponId] -= 1;
                    const kickHeavy = this.weaponId === 'shotgun' || this.weaponId === 'revolver' ? 1.25 : 0.9;
                    this.recoilKick = (this.lastIsAiming ? 0.58 : 0.95) * kickHeavy;
                    this.muzzleTimer = 0.055;
                    this.sound.playGunshot(this.weaponId);
                    this.addHeat(6);
                    this.spawnShellCasing(this.weaponId);
                    this.performAttackHit();
                    this.attackHitTriggered = true;
                    if (this.ammoByWeapon[this.weaponId] === 0) {
                      this.beginReload();
                    } else {
                      this.emitHud();
                    }
                  } else {
                    this.sound.playMeleeSwing(this.weaponId !== 'fists');
                  }
                }
              }

              if (input.reloadJustPressed) {
                this.beginReload();
              }

              if (this.attackAnimTimer >= 0) {
                this.attackAnimTimer += dt;
                const prog = this.attackAnimTimer / this.attackAnimDuration;
                if (!this.attackHitTriggered && prog >= 0.34) {
                  this.attackHitTriggered = true;
                  this.performAttackHit();
                }
                if (prog >= 1) {
                  this.attackAnimTimer = -1;
                }
              }
            }
          }
        }

        // Step unmanned / burning / coasting civilian cars so burning wrecks keep moving, skidding, and rolling!
        for (let i = 0; i < this.worldCars.length; i++) {
          const slot = this.worldCars[i];
          if (slot.damage.destroyed) continue;
          if (this.player.inCar && i === this.activeCarIndex) continue;
          const c = slot.state;
          if (
            slot.damage.burning ||
            Math.hypot(c.vx, c.vz) > 0.05 ||
            !c.grounded ||
            Math.abs(c.vy) > 0.05 ||
            c.y > 0.01
          ) {
            for (let s = 0; s < subSteps; s++) {
              const res = stepCarPhysics(c, IDLE_CAR_INPUT, this.staticBoxes, subDt);
              this.registerWallImpact(slot.damage, c, res);
            }
            if (!this.player.inCar && this.ragdoll.phase === 'none' && this.policeKnockCd <= 0) {
              const spd = Math.abs(c.speed);
              const dxp = this.player.x - c.x;
              const dzp = this.player.z - c.z;
              const cosY = Math.cos(c.yaw);
              const sinY = Math.sin(c.yaw);
              const localX = dxp * cosY - dzp * sinY;
              const localZ = dxp * sinY + dzp * cosY;
              const dPlayer = Math.hypot(dxp, dzp);
              if (
                spd > 3.8 &&
                Math.abs(localX) < 1.38 &&
                Math.abs(localZ) < 2.55 &&
                Math.abs(this.player.y - c.y) < 1.65
              ) {
                const nx = dPlayer > 0.001 ? dxp / dPlayer : -Math.sin(c.yaw);
                const nz = dPlayer > 0.001 ? dzp / dPlayer : -Math.cos(c.yaw);
                this.reloading = false;
                this.attackAnimTimer = -1;
                this.aimToggled = false;
                triggerPlayerRagdoll(
                  this.ragdoll,
                  this.player,
                  'vehicle',
                  nx * Math.max(4.5, spd * 0.9) + c.vx * 0.25,
                  Math.max(4.2, 2.8 + spd * 0.2),
                  nz * Math.max(4.5, spd * 0.9) + c.vz * 0.25
                );
                this.trauma = Math.min(1, this.trauma + 0.6);
                this.sound.playImpact('metal');
                this.sound.playBodyFallImpact(1.0);
                this.policeKnockCd = 1.0;
                this.emitHud();
              }
            }
          }
        }

        // Pairwise collisions among all civilian cars
        for (let i = 0; i < this.worldCars.length; i++) {
          const a = this.worldCars[i];
          if (a.damage.destroyed) continue;
          for (let j = i + 1; j < this.worldCars.length; j++) {
            const b = this.worldCars[j];
            if (b.damage.destroyed) continue;
            const pair = resolveCarPair(a.state, b.state, 1, 1);
            if (pair.collided && pair.contact && pair.impact > 2.5) {
              this.onCarCrash(a.state, a.damage, b.state, b.damage, pair.contact);
            }
          }
        }

        // Police dispatch countdown, chase AI, and burning police car coasting
        if (this.policeDispatchTimer >= 0) {
          this.policeDispatchTimer -= dt;
          if (this.policeDispatchTimer <= 0) this.spawnPolice();
        }
        if (this.policeCar) {
          if (!this.policeDamage.burning) {
            this.updatePolice(dt, subSteps, subDt);
          } else {
            for (let s = 0; s < subSteps; s++) {
              const res = stepCarPhysics(this.policeCar, IDLE_CAR_INPUT, this.staticBoxes, subDt);
              this.registerWallImpact(this.policeDamage, this.policeCar, res);
              for (const slot of this.worldCars) {
                if (slot.damage.destroyed) continue;
                const pair = resolveCarPair(slot.state, this.policeCar, 1, this.policeVariant === 'pickup' ? 1.8 : 1.6);
                if (pair.collided && pair.contact && pair.impact > 2.5) {
                  this.onCarCrash(slot.state, slot.damage, this.policeCar, this.policeDamage, pair.contact);
                }
              }
            }
          }
        }

        // Dynamic physics props step
        let anyCarHit = false;
        const extraCars = this.extraCarsScratch;
        extraCars.length = 0;
        for (let i = 0; i < this.worldCars.length; i++) {
          if (i !== this.activeCarIndex && !this.worldCars[i].damage.destroyed) {
            extraCars.push(this.worldCars[i].state);
          }
        }
        if (this.policeCar) extraCars.push(this.policeCar);

        for (let s = 0; s < subSteps; s++) {
          const dynRes = stepDynamicProps(
            this.dynamicProps,
            this.staticBoxes,
            this.activeCar,
            subDt,
            extraCars
          );
          if (dynRes.carHitProp) anyCarHit = true;
        }
        if (anyCarHit && Math.abs(this.activeCar.speed) > 2.5) {
          this.sound.playImpact('wood');
          this.trauma = Math.min(1, this.trauma + 0.18);
        }
      }


      for (const p of this.dynamicProps) {
        const entry = this.propMeshes.get(p.id);
        if (!entry) continue;
        entry.group.visible = !p.exploded;
        entry.shadow.visible = !p.exploded;
        if (!p.exploded) {
          const effHalfH = getPropEffectiveHalfH(p);
          entry.group.position.set(p.x, p.y + effHalfH, p.z);
          entry.group.rotation.set(p.rx, p.ry, p.rz);
          entry.shadow.position.set(p.x, 0.015, p.z);
          entry.flashMesh.visible = p.hitFlash > 0;
          if (entry.mannequinRig && p.ragdoll) {
            entry.mannequinRig.torsoPivot.rotation.y = p.ragdoll.torsoTwist;
            entry.mannequinRig.headPivot.rotation.set(p.ragdoll.headPitch, 0, p.ragdoll.headRoll);
            entry.mannequinRig.armLPivot.rotation.set(p.ragdoll.armLPitch, 0, p.ragdoll.armLRoll);
            entry.mannequinRig.armRPivot.rotation.set(p.ragdoll.armRPitch, 0, p.ragdoll.armRRoll);
            entry.mannequinRig.legLPivot.rotation.x = p.ragdoll.legLPitch;
            entry.mannequinRig.legRPivot.rotation.x = p.ragdoll.legRPitch;
          }
        } else {
          entry.flashMesh.visible = false;
        }
      }

      this.syncAllCarMeshes();
      this.updateParticles(dt);
      this.updateShellCasings(dt);
      this.impactSystem.update(dt);

      if (!this.player.inCar) {
        const horizSpeed = Math.hypot(this.player.vx, this.player.vz);
        const reloadProg =
          this.reloading && this.reloadDuration > 0
            ? Math.max(0, Math.min(1, 1 - this.reloadTimer / this.reloadDuration))
            : -1;
        const climbProg = this.player.isClimbing
          ? Math.min(1, this.player.climbTimer / this.player.climbDuration)
          : -1;
        const atkProg =
          this.attackAnimTimer >= 0
            ? Math.min(1, this.attackAnimTimer / this.attackAnimDuration)
            : -1;

        this.fpRig.updateAnimation({
          weapon: this.weaponId,
          walkDist: this.player.walkDistance,
          speedRatio: Math.min(1, horizSpeed / 7),
          isSprinting: this.lastIsSprinting,
          aiming: this.lastIsAiming,
          grounded: this.player.grounded,
          airVelY: this.player.vy,
          attackProgress: atkProg,
          attackSide: this.attackSide,
          reloadProgress: reloadProg,
          climbProgress: climbProg,
          climbGrip: this.player.isClimbing ? this.computeClimbGrip() : null,
          ragdoll:
            this.ragdoll.phase !== 'none'
              ? {
                  phase: this.ragdoll.phase,
                  progress:
                    this.ragdoll.phase === 'getting_up'
                      ? Math.min(1, this.ragdoll.timer / this.ragdoll.getUpDuration)
                      : 0,
                  bodyPitch: this.ragdoll.bodyPitch,
                  bodyRoll: this.ragdoll.bodyRoll,
                  impactPulse: this.ragdoll.impactPulse,
                  velY: this.ragdoll.vy,
                }
              : null,
          recoilKick: this.recoilKick,
          swayX: this.swayX,
          swayY: this.swayY,
          muzzleTimer: this.muzzleTimer,
          dt,
          cameraAspect: this.camera.aspect,
        });
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.1) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }

    if (this.phase === 'playing') this.updateCarDamage(dt);
    this.updatePoliceVisuals(dt);
    this.updateCamera(dt);

    // Sync 76-bone rigged character AFTER camera update so 1P hands have zero lag
    const charMode =
      this.phase === 'title' || this.player.inCar || this.ragdoll.phase !== 'none'
        ? 'hidden'
        : 'first_person';
    this.fpRig.root.visible = charMode === 'first_person';
    const horizSpd = Math.hypot(this.player.vx, this.player.vz);
    const climbP = this.player.isClimbing
      ? Math.min(1, this.player.climbTimer / this.player.climbDuration)
      : -1;
    const atkP =
      this.attackAnimTimer >= 0
        ? Math.min(1, this.attackAnimTimer / this.attackAnimDuration)
        : -1;
    const reloadP =
      this.reloading && this.reloadDuration > 0
        ? Math.max(0, Math.min(1, 1 - this.reloadTimer / this.reloadDuration))
        : -1;
    const strafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    this.characterRig76.update({
      dt,
      timeSec: this.ragdollTime + performance.now() * 0.001,
      mode: charMode,
      camera: this.camera,
      fpState: this.fpRig.getHandState(),
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      playerYaw: this.player.yaw,
      playerPitch: this.player.pitch,
      walkDist: this.player.walkDistance,
      speedRatio: Math.min(1, horizSpd / 7),
      isSprinting: this.lastIsSprinting,
      grounded: this.player.grounded,
      airVelY: this.player.vy,
      climbProgress: climbP,
      attackProgress: atkP,
      attackSide: this.attackSide,
      reloadProgress: reloadP,
      weapon: this.weaponId,
      aiming: this.lastIsAiming,
      recoilKick: this.recoilKick,
      strafeInput: strafe,
    });

    this.renderer.render(this.scene, this.camera);
    this.renderCount += 1;
    if (this.renderCount >= 2 && this.texturesLoaded && this.assetsLoaded && document.body.dataset.rendered !== '1') {
      document.body.dataset.rendered = '1';
    }
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.isTimeoutId = false;
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.isTimeoutId = true;
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.isTimeoutId = true;
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.isTimeoutId = true;
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.isTimeoutId = true;
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutId) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);

    this.characterRig76.dispose();
    this.impactSystem.dispose();
    this.sharedDebrisGeo.dispose();
    this.sharedDebrisMats.forEach((m) => m.dispose());
    this.envTexture?.dispose();
    this.sound.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
