import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  ARENA_D,
  ARENA_W,
  CM_PER_UNIT,
  HALF_D,
  HALF_W,
  HAZARD_TRACK_CURVE,
  HAZARD_TRACK_SAMPLES,
  ITEM_BLUEPRINTS,
  ItemAssetLibrary,
  LOW_DIVIDERS,
  PLATFORM,
  RAMP,
  buildDeskArena,
  createContactShadowTexture,
  createGlowRingTexture,
  createStickyBallTexture,
  createStudioSkyDome,
  createWindupHazard,
  type HazardVisual,
  type ItemBlueprint,
  type ItemTier,
} from './models';

export type GamePhase = 'title' | 'playing' | 'ended';
export type RankGrade = 'S' | 'A' | 'B' | 'C';

export interface PerfStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  isSoftwareGl: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  diameterCm: number;
  targetCm: number;
  timeLeft: number;
  dashCharge: number;
  itemsCollected: number;
  totalItems: number;
  stageCleared: boolean;
  stageClearJustTriggered: boolean;
  rank: RankGrade;
  biggestItemLabel: string;
  biggestItemSizeCm: number;
  muted: boolean;
  pointerLocked: boolean;
  perf: PerfStats;
}

export interface ToastEvent {
  id: number;
  text: string;
  tone: 'gain' | 'danger' | 'clear';
}

interface DeskItem {
  id: number;
  ringIndex: number;
  ringBaseScale: number;
  ringVisible: boolean;
  blueprint: ItemBlueprint;
  group: THREE.Group;
  pos: THREE.Vector3;
  baseY: number;
  state: 'free' | 'attached' | 'scattered';
  pickupCooldown: number;
  scatterVel: THREE.Vector3;
  scatterSpin: THREE.Vector3;
  volumeAdded: number;
}

interface PooledParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  life: number;
  maxLife: number;
}

const START_DIAMETER_CM = 5.0;
const TARGET_DIAMETER_CM = 40.0;
const ROUND_DURATION_SEC = 60.0;
const VOLUME_GROWTH_K = 8.6;
const GRAVITY = -44;
const MAX_RINGS = 180;
const MAX_PARTICLES = 96;

const TIER_RING_COLORS: Record<ItemTier, number> = {
  1: 0x34f5a8,
  2: 0x38d9ff,
  3: 0xffc83d,
  4: 0xff5ec4,
};

// Reusable zero-GC math helpers
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _rollAxis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _instMat = new THREE.Matrix4();
const _instQuat = new THREE.Quaternion();
const _instPos = new THREE.Vector3();
const _instScale = new THREE.Vector3();
const _instColor = new THREE.Color();
const _flatRingQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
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

export function computeRank(diameterCm: number): RankGrade {
  if (diameterCm >= 56.0) return 'S';
  if (diameterCm >= 47.0) return 'A';
  if (diameterCm >= TARGET_DIAMETER_CM) return 'B';
  return 'C';
}

export class StickyBallEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private sound = new SoundEngine();
  private assetLib = new ItemAssetLibrary();

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onToast: (toast: ToastEvent) => void;
  private onContextLost?: (lost: boolean) => void;

  // Player hierarchy
  private ballVisualRoot = new THREE.Group();
  private ballPivot = new THREE.Group();
  private coreSphere!: THREE.Mesh;
  private contactShadow!: THREE.Mesh;
  private chargeRing!: THREE.Mesh;
  private chargeRingMat!: THREE.MeshBasicMaterial;

  // World & entities
  private skyDome!: THREE.Mesh;
  private arenaGroup!: THREE.Group;
  private items: DeskItem[] = [];
  private attachedHistory: DeskItem[] = [];
  private hazard!: HazardVisual;
  private hazardPos = new THREE.Vector3();
  private hazardVel = new THREE.Vector3();
  private hazardAngle = 0;

  // InstancedMesh for ALL pulsing absorbable rings + grounded item contact AO (1 draw call each!)
  private glowRingTex!: THREE.CanvasTexture;
  private contactShadowTex!: THREE.CanvasTexture;
  private ringInstanced!: THREE.InstancedMesh;
  private ringMat!: THREE.MeshBasicMaterial;
  private itemShadowInstanced!: THREE.InstancedMesh;
  private itemShadowMat!: THREE.MeshBasicMaterial;

  // InstancedMesh pool for ALL burst particles (1 draw call total, zero GC!)
  private particleInstanced!: THREE.InstancedMesh;
  private particlePool: PooledParticle[] = [];
  private particleCursor = 0;
  private activeParticleCount = 0;

  // Game state
  private phase: GamePhase = 'title';
  private ballPos = new THREE.Vector3(-4, 0.625, 18);
  private ballVel = new THREE.Vector3();
  private camYaw = 0;
  private camPitch = 0.52;
  private camZoom = 1.0;
  private dashAimX = 0;
  private dashAimZ = -1;
  private ballDiameterCm = START_DIAMETER_CM;
  private ballVolume = Math.pow(START_DIAMETER_CM, 3);
  private grounded = true;
  private dashCharge = 0;
  private isCharging = false;
  private dashBoostTimer = 0;
  private hazardInvulnTimer = 0;
  private screenShake = 0;

  private timeLeft = ROUND_DURATION_SEC;
  private lastTickSecond = 6;
  private stageCleared = false;
  private stageClearJustTriggered = false;
  private itemsCollected = 0;
  private biggestItemLabel = 'None yet';
  private biggestItemSizeCm = 0;
  private toastCounter = 0;

  // Camera smooth state
  private camPos = new THREE.Vector3(-4, 7, 29);
  private camLook = new THREE.Vector3(-4, 1, 18);
  private titleOrbitAngle = 0.35;

  // Input state
  private keys = new Set<string>();
  private isDraggingCamera = false;
  private isPointerLocked = false;
  private isMouseCharging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private elapsedTime = 0;

  // Lightweight rolling performance telemetry
  private perfFrameCount = 0;
  private perfWindowStart = 0;
  private perfFrameMsAccum = 0;
  private perfStats: PerfStats = {
    fps: 0,
    frameMs: 0,
    drawCalls: 0,
    triangles: 0,
    isSoftwareGl: false,
  };

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (snap: HudSnapshot) => void;
      onToast: (toast: ToastEvent) => void;
      onContextLost?: (lost: boolean) => void;
    },
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onToast = callbacks.onToast;
    this.onContextLost = callbacks.onContextLost;

    this.isSoftwareGl = detectSoftwareWebGL();

    // High-FPS renderer configuration: cap pixel ratio at 1.5 on HiDPI GPUs (44-75% less fill cost)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );

    container.appendChild(this.renderer.domElement);

    // Scene & sunlit studio sky dome (distant linear fog keeps desk crisp)
    this.scene = new THREE.Scene();
    const bgHex = 0xcbd9ea;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, 85, 220);
    this.skyDome = createStudioSkyDome();
    this.scene.add(this.skyDome);

    // Camera
    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.25, 280);

    // Tight studio environment reflection for metallic glints without lifting shadows
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Three-point warm/cool studio lighting
    this.setupLighting();

    // Build Arena, Player Ball, Hazard, Instanced Rings, Instanced Particles, and Items
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.arenaGroup = buildDeskArena(maxAniso, this.assetLib);
    this.scene.add(this.arenaGroup);

    this.setupPlayerBall(maxAniso);
    this.setupHazard();
    this.setupInstancedEffects();
    this.populateDeskItems();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.perfStats.isSoftwareGl = this.isSoftwareGl;
    this.emitHud();
    this.lastTimestamp = performance.now();
    this.perfWindowStart = this.lastTimestamp;
    this.tick();
  }

  private setupLighting(): void {
    // Low, deep shadow-side fill (cool sky + dark walnut bounce) for punchy diorama contrast
    const hemi = new THREE.HemisphereLight(0x6b9bd2, 0x3b2212, 0.24);
    hemi.position.set(0, 50, 0);
    this.scene.add(hemi);

    // Punchy raking golden-afternoon sunlight with crisp 2048x2048 shadows across the 100 x 70 desk
    const keyLight = new THREE.DirectionalLight(0xffe7bd, 3.1);
    keyLight.position.set(44, 34, 24);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 155;
    keyLight.shadow.camera.left = -60;
    keyLight.shadow.camera.right = 60;
    keyLight.shadow.camera.top = 50;
    keyLight.shadow.camera.bottom = -50;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    this.scene.add(keyLight);

    // Crisp cool rim backlight opposite the sun to carve clean silhouettes
    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
    rimLight.position.set(-48, 18, -32);
    this.scene.add(rimLight);
  }

  private setupPlayerBall(maxAniso: number): void {
    const ballTex = createStickyBallTexture(maxAniso);
    const coreGeo = new THREE.SphereGeometry(1, 28, 20);
    const coreMat = new THREE.MeshPhysicalMaterial({
      map: ballTex,
      roughness: 0.26,
      metalness: 0.06,
      clearcoat: 0.55,
      clearcoatRoughness: 0.16,
    });
    this.coreSphere = new THREE.Mesh(coreGeo, coreMat);
    this.coreSphere.castShadow = true;
    this.coreSphere.receiveShadow = true;

    this.ballPivot.add(this.coreSphere);
    this.ballVisualRoot.add(this.ballPivot);
    this.scene.add(this.ballVisualRoot);

    this.contactShadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(2.6, 2.6);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.contactShadow);

    this.glowRingTex = createGlowRingTexture();

    this.chargeRingMat = new THREE.MeshBasicMaterial({
      color: 0xff9b42,
      map: this.glowRingTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.chargeRing = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), this.chargeRingMat);
    this.chargeRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.chargeRing);

    this.syncBallVisualRadius();
  }

  private setupHazard(): void {
    this.hazard = createWindupHazard(this.assetLib);
    this.scene.add(this.hazard.group);
    this.updateHazardPosition(0);
  }

  private setupInstancedEffects(): void {
    // Single InstancedMesh for ALL luminous absorbable glow rings (1 draw call!)
    const ringGeo = new THREE.PlaneGeometry(2.9, 2.9);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.glowRingTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.ringInstanced = new THREE.InstancedMesh(ringGeo, this.ringMat, MAX_RINGS);
    this.ringInstanced.frustumCulled = false;
    for (let i = 0; i < MAX_RINGS; i++) {
      this.ringInstanced.setMatrixAt(i, _zeroMat);
      this.ringInstanced.setColorAt(i, _instColor.setHex(0x10b981));
    }
    this.ringInstanced.instanceMatrix.needsUpdate = true;
    if (this.ringInstanced.instanceColor) this.ringInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.ringInstanced);

    // Single InstancedMesh for grounded Contact AO Shadows under all desk items (1 draw call!)
    const itemShadowGeo = new THREE.PlaneGeometry(2.3, 2.3);
    this.itemShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.itemShadowInstanced = new THREE.InstancedMesh(itemShadowGeo, this.itemShadowMat, MAX_RINGS);
    this.itemShadowInstanced.frustumCulled = false;
    for (let i = 0; i < MAX_RINGS; i++) {
      this.itemShadowInstanced.setMatrixAt(i, _zeroMat);
    }
    this.itemShadowInstanced.instanceMatrix.needsUpdate = true;
    this.scene.add(this.itemShadowInstanced);

    // Single pooled InstancedMesh for ALL burst particles (1 draw call, zero GC!)
    const pGeo = new THREE.OctahedronGeometry(0.18, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInstanced = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleInstanced.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particleInstanced.setMatrixAt(i, _zeroMat);
      this.particleInstanced.setColorAt(i, _instColor.setHex(0xffffff));
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        life: 0,
        maxLife: 0.65,
      });
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.particleInstanced);
  }

  private get ballRadius(): number {
    return this.ballDiameterCm / (2 * CM_PER_UNIT);
  }

  private syncBallVisualRadius(): void {
    const r = this.ballRadius;
    this.coreSphere.scale.setScalar(r * 0.94);
    this.contactShadow.scale.setScalar(r * 1.15);
  }

  private populateDeskItems(): void {
    // Remove old item groups cleanly (geometries & materials are shared inside assetLib!)
    for (const item of this.items) {
      if (item.group.parent) item.group.parent.remove(item.group);
    }
    this.items = [];
    this.attachedHistory = [];

    for (let i = 0; i < MAX_RINGS; i++) {
      this.ringInstanced.setMatrixAt(i, _zeroMat);
      this.itemShadowInstanced.setMatrixAt(i, _zeroMat);
    }

    let idCounter = 1;
    let ringSlot = 0;
    const occupied: { x: number; z: number; r: number }[] = [];

    const spawnItem = (kind: string, x: number, z: number, rotY?: number): boolean => {
      const bp = ITEM_BLUEPRINTS[kind];
      if (!bp || ringSlot >= MAX_RINGS) return false;
      const surfaceY = this.getStaticSpawnHeight(x, z);
      // Cast shadows on all items on GPU for grounded miniature-diorama depth
      const group = this.assetLib.createItemGroup(kind, idCounter, !this.isSoftwareGl);
      group.position.set(x, surfaceY, z);
      group.rotation.y = rotY ?? (idCounter * 1.618) % (Math.PI * 2);
      this.scene.add(group);

      const myRingIdx = ringSlot++;
      this.ringInstanced.setColorAt(myRingIdx, _instColor.setHex(TIER_RING_COLORS[bp.tier]));

      // Grounded Contact AO Shadow directly underneath each resting desk item
      const shadowScale = Math.max(0.45, bp.pickupRadius * 1.15);
      _instPos.set(x, surfaceY + 0.025, z);
      _instScale.set(shadowScale, shadowScale, 1);
      _instMat.compose(_instPos, _flatRingQuat, _instScale);
      this.itemShadowInstanced.setMatrixAt(myRingIdx, _instMat);

      this.items.push({
        id: idCounter++,
        ringIndex: myRingIdx,
        ringBaseScale: Math.max(0.55, bp.pickupRadius * 0.92),
        ringVisible: false,
        blueprint: bp,
        group,
        pos: new THREE.Vector3(x, surfaceY, z),
        baseY: surfaceY,
        state: 'free',
        pickupCooldown: 0,
        scatterVel: new THREE.Vector3(),
        scatterSpin: new THREE.Vector3(),
        volumeAdded: 0,
      });
      occupied.push({ x, z, r: bp.pickupRadius + 0.55 });
      return true;
    };

    const isClear = (x: number, z: number, pad: number, tier: ItemTier): boolean => {
      // Clear immediate spawn radius around player ball (-4, 18)
      if (Math.hypot(x - -4, z - 18) < 3.6 + pad) return false;

      // Keep the starting camera sightline corridor behind/around the ball completely unobstructed
      if (
        x > -10.5 - pad &&
        x < 2.5 + pad &&
        z > 15.0 - pad &&
        z < 30.5 + pad
      ) {
        return false;
      }

      // Keep taller/larger items (Tier 2+) out of the immediate starter runway ahead of the ball
      if (
        tier >= 2 &&
        x > -9.5 - pad &&
        x < 2.5 + pad &&
        z > 5.0 - pad &&
        z < 18.0 + pad
      ) {
        return false;
      }

      for (const d of LOW_DIVIDERS) {
        if (Math.abs(x - d.cx) < d.hx + pad + 0.7 && Math.abs(z - d.cz) < d.hz + pad + 0.7) {
          return false;
        }
      }
      const inPlatBounds =
        x > PLATFORM.minX - pad - 1.2 &&
        x < PLATFORM.maxX + pad + 1.2 &&
        z > PLATFORM.minZ - pad - 1.2 &&
        z < PLATFORM.maxZ + pad + 1.2;
      const cleanlyInsidePlat =
        x > PLATFORM.minX + pad + 1.1 &&
        x < PLATFORM.maxX - pad - 1.1 &&
        z > PLATFORM.minZ + pad + 1.1 &&
        z < PLATFORM.maxZ - pad - 1.1;
      if (inPlatBounds && !cleanlyInsidePlat) return false;

      const nearRamp =
        x > RAMP.minX - pad - 1.0 &&
        x < RAMP.maxX + pad + 1.0 &&
        z > RAMP.minZ - pad - 1.0 &&
        z < RAMP.maxZ + pad + 1.0;
      if (nearRamp) return false;

      // Keep the wind-up car's patrol roadway completely clear of desk items
      const trackClear = 3.2 + pad;
      const trackClearSq = trackClear * trackClear;
      for (let i = 0; i < HAZARD_TRACK_SAMPLES.length; i++) {
        const s = HAZARD_TRACK_SAMPLES[i];
        const tdx = x - s.x;
        const tdz = z - s.z;
        if (tdx * tdx + tdz * tdz < trackClearSq) return false;
      }

      for (const o of occupied) {
        const dx = x - o.x;
        const dz = z - o.z;
        const minD = o.r + pad;
        if (dx * dx + dz * dz < minD * minD) return false;
      }
      return true;
    };

    // 1. Inviting starter runway directly ahead of spawn
    const starterRunway: [string, number, number][] = [
      ['staple', -4.0, 14.5],
      ['thumbtack', -3.1, 12.6],
      ['staple', -5.0, 11.4],
      ['paperclip', -3.6, 9.8],
      ['thumbtack', -2.0, 8.8],
      ['paperclip', -5.2, 8.2],
      ['microsd', -3.5, 6.6],
      ['paperclip', -1.2, 6.2],
      ['staple', -6.4, 13.8],
      ['thumbtack', -7.2, 11.8],
      ['paperclip', -8.0, 9.6],
      ['microsd', -6.8, 7.4],
      ['staple', -0.8, 14.8],
      ['thumbtack', 0.6, 13.0],
      ['paperclip', 1.4, 10.6],
      ['microsd', 0.2, 8.2],
    ];
    for (const [kind, x, z] of starterRunway) {
      spawnItem(kind, x, z);
    }

    // 2. Breadcrumb trail leading right up the Laptop Stand Ramp
    const rampBreadcrumbs: [string, number, number][] = [
      ['thumbtack', 3.5, -20.5],
      ['paperclip', 6.5, -21.2],
      ['dice', 9.5, -19.8],
      ['aa_battery', 12.6, -20.6],
    ];
    for (const [kind, x, z] of rampBreadcrumbs) {
      spawnItem(kind, x, z, 0.3);
    }

    // 3. Curated High-Value Rewards on the Raised Platform
    const platformLoot: [string, number, number][] = [
      ['microsd', 20, -16],
      ['dice', 22.5, -14.5],
      ['usb_drive', 26, -15],
      ['sticky_note', 39, -15.5],
      ['aa_battery', 34, -14.5],
      ['pencil', 39.5, -21.5],
      ['pen', 42, -25.5],
      ['mouse', 27, -18.5],
      ['succulent', 21, -26.5],
      ['smartphone', 39.5, -27.5],
      ['coffee_mug', 32, -26.5],
      ['tape_dispenser', 23, -21.5],
    ];
    for (const [kind, x, z] of platformLoot) {
      spawnItem(kind, x, z);
    }

    // 4. Scatter remaining curated tier items cleanly across the wooden desk
    const scatterBatch = (kinds: string[], count: number) => {
      let placed = 0;
      let attempts = 0;
      while (placed < count && attempts < count * 45) {
        attempts++;
        const kind = kinds[placed % kinds.length];
        const bp = ITEM_BLUEPRINTS[kind];
        const margin = bp.pickupRadius + 2.6;
        const x = -HALF_W + margin + Math.random() * (ARENA_W - margin * 2);
        const z = -HALF_D + margin + Math.random() * (ARENA_D - margin * 2);
        if (isClear(x, z, bp.pickupRadius, bp.tier)) {
          spawnItem(kind, x, z, Math.random() * Math.PI * 2);
          placed++;
        }
      }
    };

    scatterBatch(['staple', 'thumbtack', 'paperclip', 'microsd'], 36);
    scatterBatch(['dice', 'eraser', 'aa_battery', 'usb_drive', 'sticky_note'], 32);
    scatterBatch(['binder_clip', 'pencil', 'pen', 'succulent', 'mouse'], 22);
    scatterBatch(['tape_dispenser', 'smartphone', 'stapler', 'coffee_mug', 'desk_lamp'], 16);

    this.ringInstanced.instanceMatrix.needsUpdate = true;
    if (this.ringInstanced.instanceColor) this.ringInstanced.instanceColor.needsUpdate = true;
    this.itemShadowInstanced.instanceMatrix.needsUpdate = true;
  }

  private getStaticSpawnHeight(x: number, z: number): number {
    if (x >= PLATFORM.minX && x <= PLATFORM.maxX && z >= PLATFORM.minZ && z <= PLATFORM.maxZ) {
      return PLATFORM.height;
    }
    if (x >= RAMP.minX && x <= RAMP.maxX && z >= RAMP.minZ && z <= RAMP.maxZ) {
      const t = THREE.MathUtils.clamp((x - RAMP.minX) / (RAMP.maxX - RAMP.minX), 0, 1);
      return t * RAMP.height;
    }
    return 0;
  }

  public startGame(): void {
    this.sound.unlock();
    this.resetRoundState();
    this.phase = 'playing';
    this.emitHud();
  }

  public restartGame(): void {
    this.sound.unlock();
    this.resetRoundState();
    this.phase = 'playing';
    this.emitHud();
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.emitHud();
    return next;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  private resetRoundState(): void {
    this.populateDeskItems();

    this.ballDiameterCm = START_DIAMETER_CM;
    this.ballVolume = Math.pow(START_DIAMETER_CM, 3);
    this.syncBallVisualRadius();

    this.ballPos.set(-4, this.ballRadius, 18);
    this.ballVel.set(0, 0, 0);
    this.camYaw = 0;
    this.camPitch = 0.52;
    this.camZoom = 1.0;
    this.dashAimX = 0;
    this.dashAimZ = -1;
    this.grounded = true;
    this.dashCharge = 0;
    this.isCharging = false;
    this.dashBoostTimer = 0;
    this.hazardInvulnTimer = 0;
    this.screenShake = 0;

    this.ballPivot.quaternion.identity();
    this.ballVisualRoot.scale.set(1, 1, 1);
    this.ballVisualRoot.position.copy(this.ballPos);

    this.timeLeft = ROUND_DURATION_SEC;
    this.lastTickSecond = 6;
    this.stageCleared = false;
    this.stageClearJustTriggered = false;
    this.itemsCollected = 0;
    this.biggestItemLabel = 'None yet';
    this.biggestItemSizeCm = 0;

    this.camPos.set(-4, 5.8, 25.5);
    this.camLook.set(-4, 1.2, 16);

    // Clear pooled particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool[i].active = false;
      this.particleInstanced.setMatrixAt(i, _zeroMat);
    }
    this.activeParticleCount = 0;
    this.particleInstanced.instanceMatrix.needsUpdate = true;

    this.hazardAngle = 0;
    this.updateHazardPosition(0);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (code === 'KeyR' && !e.repeat && this.phase === 'playing') {
      this.restartGame();
      return;
    }

    if (code === 'Enter' && !e.repeat) {
      if (this.phase === 'title' || this.phase === 'ended') {
        this.startGame();
        return;
      }
    }

    if (this.phase === 'playing') {
      this.sound.unlock();
      if (code === 'Space' && !this.keys.has('Space')) {
        this.isCharging = true;
      }
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);

    if (code === 'Space' && this.isCharging && this.phase === 'playing') {
      this.releaseSpinDash();
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.isCharging = false;
    this.isMouseCharging = false;
    this.dashCharge = 0;
    this.isDraggingCamera = false;
    this.activePointerId = null;
  };

  private handlePointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.isPointerLocked && this.isMouseCharging) {
      this.isMouseCharging = false;
      this.isCharging = false;
      this.dashCharge = 0;
    }
    this.emitHud();
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.isPointerLocked || this.phase !== 'playing') return;
    this.camYaw -= e.movementX * 0.0034;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0028, 0.24, 1.05);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.button !== 0 && e.button !== 2) return;
    this.sound.unlock();

    // If already in Pointer Lock mouse-look mode, Left Click charges Spin-Dash!
    if (this.isPointerLocked) {
      if (e.button === 0 && !this.isCharging) {
        this.isCharging = true;
        this.isMouseCharging = true;
      }
      return;
    }

    // Left-click enters Pointer Lock mouse look (gracefully falls back to drag-to-orbit if unavailable)
    if (e.button === 0 && typeof this.renderer.domElement.requestPointerLock === 'function') {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Fallback to drag-to-orbit below
      }
    }

    this.isDraggingCamera = true;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isPointerLocked) return;
    if (!this.isDraggingCamera || this.activePointerId !== e.pointerId) return;
    if (this.phase !== 'playing') {
      this.isDraggingCamera = false;
      this.activePointerId = null;
      return;
    }
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, 0.24, 1.05);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.isMouseCharging && e.button === 0) {
      this.isMouseCharging = false;
      if (this.isCharging && this.phase === 'playing') {
        this.releaseSpinDash();
      }
    }
    if (this.activePointerId === e.pointerId) {
      this.isDraggingCamera = false;
      this.activePointerId = null;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    e.preventDefault();
    this.camZoom = THREE.MathUtils.clamp(this.camZoom + e.deltaY * 0.0008, 0.72, 1.45);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.onContextLost?.(false);
  };

  private releaseSpinDash(): void {
    const charge = this.dashCharge;
    this.isCharging = false;
    this.dashCharge = 0;
    this.sound.updateCharge(0);

    if (charge < 0.1) return;

    const r = this.ballRadius;
    const boostSpeed = (22 + r * 3.6) * (0.48 + 0.58 * charge);

    this.ballVel.x = this.dashAimX * boostSpeed;
    this.ballVel.z = this.dashAimZ * boostSpeed;
    if (this.grounded) {
      this.ballVel.y = 8.5 + charge * 7.8;
      this.grounded = false;
    }
    this.dashBoostTimer = 0.42;
    this.sound.playDash(charge);
    this.spawnBurst(this.ballPos, 0xff8c42, 10, 7.5);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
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
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawFrameMs = Math.max(0.1, now - this.lastTimestamp);
    const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
    this.lastTimestamp = now;
    this.elapsedTime += dt;

    this.update(dt);
    this.renderer.render(this.scene, this.camera);

    this.perfFrameCount++;
    this.perfFrameMsAccum += rawFrameMs;
    const perfElapsed = now - this.perfWindowStart;
    if (perfElapsed >= 400) {
      this.perfStats = {
        fps: Math.round((this.perfFrameCount * 1000) / perfElapsed),
        frameMs: Number((this.perfFrameMsAccum / this.perfFrameCount).toFixed(1)),
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        isSoftwareGl: this.isSoftwareGl,
      };
      this.perfFrameCount = 0;
      this.perfFrameMsAccum = 0;
      this.perfWindowStart = now;
      if (this.phase !== 'playing') {
        this.emitHud();
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private update(dt: number): void {
    this.updateHazardPosition(dt);
    if (this.activeParticleCount > 0) {
      this.updateParticles(dt);
    }

    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.14;
      const dist = 42;
      this.camera.position.set(
        Math.sin(this.titleOrbitAngle) * dist,
        24 + Math.sin(this.elapsedTime * 0.45) * 2.2,
        Math.cos(this.titleOrbitAngle) * dist * 0.78 + 4,
      );
      this.camera.lookAt(2, 1.5, -2);
      this.sound.updateRolling(0, false, this.ballDiameterCm);
      this.sound.updateCharge(0);
      return;
    }

    if (this.phase === 'ended') {
      this.titleOrbitAngle += dt * 0.45;
      const r = this.ballRadius;
      const orbitDist = 6.5 + r * 3.1;
      const orbitH = 3.2 + r * 1.45;
      _camGoalPos.set(
        this.ballPos.x + Math.sin(this.titleOrbitAngle) * orbitDist,
        this.ballPos.y + orbitH,
        this.ballPos.z + Math.cos(this.titleOrbitAngle) * orbitDist,
      );
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camGoalPos.x, 4, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camGoalPos.y, 4, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camGoalPos.z, 4, dt);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.ballPos.x, this.ballPos.y + r * 0.2, this.ballPos.z);
      this.sound.updateRolling(0, false, this.ballDiameterCm);
      this.sound.updateCharge(0);
      return;
    }

    // === PLAYING PHASE ===
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 5.0 && this.timeLeft > 0) {
      const secCeil = Math.ceil(this.timeLeft);
      if (secCeil < this.lastTickSecond) {
        this.lastTickSecond = secCeil;
        this.sound.playCountdownTick(secCeil <= 3);
      }
    }
    if (this.timeLeft <= 0) {
      this.phase = 'ended';
      this.isCharging = false;
      this.isMouseCharging = false;
      this.dashCharge = 0;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.sound.updateRolling(0, false, this.ballDiameterCm);
      this.sound.updateCharge(0);
      this.sound.playRoundEnd(this.stageCleared);
      this.emitHud();
      return;
    }

    if (this.hazardInvulnTimer > 0) this.hazardInvulnTimer = Math.max(0, this.hazardInvulnTimer - dt);
    if (this.dashBoostTimer > 0) this.dashBoostTimer = Math.max(0, this.dashBoostTimer - dt);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 2.8);

    this.updatePlayerMovement(dt);
    this.updateItems(dt);
    this.checkHazardCollision();
    this.updateChaseCamera(dt);

    // Emit HUD at ~15Hz (66ms) to minimize React DOM reconciliation overhead during 60fps gameplay
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.066) {
      this.hudEmitAccum = 0;
      this.emitHud();
      this.stageClearJustTriggered = false;
    }
  }

  private updatePlayerMovement(dt: number): void {
    // Twin-stick camera controls via Arrow keys (plus mouse drag/wheel handlers)
    const camYawInput =
      (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0);
    const camPitchInput =
      (this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0);

    const camYawRate = this.isCharging ? 2.85 : 2.45;
    this.camYaw += camYawInput * camYawRate * dt;
    if (camPitchInput !== 0) {
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + camPitchInput * 1.15 * dt, 0.24, 1.05);
    }

    const camFwdX = -Math.sin(this.camYaw);
    const camFwdZ = -Math.cos(this.camYaw);
    const camRightX = Math.cos(this.camYaw);
    const camRightZ = -Math.sin(this.camYaw);

    // Camera-relative 8-way WASD movement
    const moveForward =
      (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const moveRight =
      (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);

    let wishX = camFwdX * moveForward + camRightX * moveRight;
    let wishZ = camFwdZ * moveForward + camRightZ * moveRight;
    const wishLen = Math.hypot(wishX, wishZ);
    const hasMoveInput = wishLen > 0.001;
    if (hasMoveInput) {
      wishX /= wishLen;
      wishZ /= wishLen;
      this.dashAimX = wishX;
      this.dashAimZ = wishZ;
    } else if (this.isCharging) {
      // Aim Spin-Dash along camera forward when no WASD direction is held
      this.dashAimX = camFwdX;
      this.dashAimZ = camFwdZ;
    }

    const r = this.ballRadius;
    const maxSpeed = 16.5 + Math.pow(r, 0.72) * 5.2;
    const accel = (this.grounded ? 42 : 20) + r * 6.5;

    if (this.isCharging) {
      this.dashCharge = Math.min(1, this.dashCharge + dt / 0.8);
      this.sound.updateCharge(this.dashCharge);
      const brake = Math.exp(-6.5 * dt);
      this.ballVel.x *= brake;
      this.ballVel.z *= brake;
    } else {
      this.sound.updateCharge(0);
      if (hasMoveInput) {
        this.ballVel.x += wishX * accel * dt;
        this.ballVel.z += wishZ * accel * dt;
      }
      const drag = this.grounded
        ? Math.exp((!hasMoveInput ? -4.2 : -2.1) * dt)
        : Math.exp(-0.65 * dt);
      this.ballVel.x *= drag;
      this.ballVel.z *= drag;

      const hSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);
      const speedCap = this.dashBoostTimer > 0 ? maxSpeed * 1.95 : maxSpeed;
      if (hSpeed > speedCap) {
        const s = speedCap / hSpeed;
        this.ballVel.x *= s;
        this.ballVel.z *= s;
      }
    }

    this.ballVel.y += GRAVITY * dt;

    const prevX = this.ballPos.x;
    const prevZ = this.ballPos.z;

    this.ballPos.x += this.ballVel.x * dt;
    this.ballPos.z += this.ballVel.z * dt;
    this.ballPos.y += this.ballVel.y * dt;

    // Arena Perimeter Walls
    const wallPad = r + 0.15;
    if (this.ballPos.x < -HALF_W + wallPad) {
      this.ballPos.x = -HALF_W + wallPad;
      if (this.ballVel.x < -4) this.sound.playBounce();
      this.ballVel.x = Math.abs(this.ballVel.x) * 0.45;
    } else if (this.ballPos.x > HALF_W - wallPad) {
      this.ballPos.x = HALF_W - wallPad;
      if (this.ballVel.x > 4) this.sound.playBounce();
      this.ballVel.x = -Math.abs(this.ballVel.x) * 0.45;
    }
    if (this.ballPos.z < -HALF_D + wallPad) {
      this.ballPos.z = -HALF_D + wallPad;
      if (this.ballVel.z < -4) this.sound.playBounce();
      this.ballVel.z = Math.abs(this.ballVel.z) * 0.45;
    } else if (this.ballPos.z > HALF_D - wallPad) {
      this.ballPos.z = HALF_D - wallPad;
      if (this.ballVel.z > 4) this.sound.playBounce();
      this.ballVel.z = -Math.abs(this.ballVel.z) * 0.45;
    }

    // Low Wooden Desk Dividers
    for (const div of LOW_DIVIDERS) {
      const nearestX = THREE.MathUtils.clamp(this.ballPos.x, div.cx - div.hx, div.cx + div.hx);
      const nearestZ = THREE.MathUtils.clamp(this.ballPos.z, div.cz - div.hz, div.cz + div.hz);
      const dx = this.ballPos.x - nearestX;
      const dz = this.ballPos.z - nearestZ;
      const distSq = dx * dx + dz * dz;
      const bottomY = this.ballPos.y - r;
      if (distSq < r * r && bottomY < div.height - 0.35 && r < 1.85) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const nx = dx / dist;
          const nz = dz / dist;
          this.ballPos.x = nearestX + nx * r;
          this.ballPos.z = nearestZ + nz * r;
          const vn = this.ballVel.x * nx + this.ballVel.z * nz;
          if (vn < 0) {
            this.ballVel.x -= 1.45 * vn * nx;
            this.ballVel.z -= 1.45 * vn * nz;
            if (Math.abs(vn) > 4) this.sound.playBounce();
          }
        }
      }
    }

    // Raised Platform Vertical Walls
    const onRampApproachZ = this.ballPos.z >= RAMP.minZ - 0.3 && this.ballPos.z <= RAMP.maxZ + 0.3;
    const bottomY = this.ballPos.y - r;
    if (bottomY < PLATFORM.height - 0.85) {
      const nearPX = THREE.MathUtils.clamp(this.ballPos.x, PLATFORM.minX, PLATFORM.maxX);
      const nearPZ = THREE.MathUtils.clamp(this.ballPos.z, PLATFORM.minZ, PLATFORM.maxZ);
      const pdx = this.ballPos.x - nearPX;
      const pdz = this.ballPos.z - nearPZ;
      const pDistSq = pdx * pdx + pdz * pdz;
      const approachingViaRamp = onRampApproachZ && this.ballPos.x <= PLATFORM.minX + 1.2;
      if (pDistSq < r * r && !approachingViaRamp) {
        const pDist = Math.sqrt(pDistSq);
        if (pDist > 0.0001) {
          const nx = pdx / pDist;
          const nz = pdz / pDist;
          this.ballPos.x = nearPX + nx * r;
          this.ballPos.z = nearPZ + nz * r;
          const vn = this.ballVel.x * nx + this.ballVel.z * nz;
          if (vn < 0) {
            this.ballVel.x -= 1.4 * vn * nx;
            this.ballVel.z -= 1.4 * vn * nz;
            if (Math.abs(vn) > 4) this.sound.playBounce();
          }
        }
      }
    }

    // Surface Height Sampling
    let floorY = 0;
    let onRamp = false;

    if (
      this.ballPos.x >= PLATFORM.minX - 0.25 &&
      this.ballPos.x <= PLATFORM.maxX + 0.25 &&
      this.ballPos.z >= PLATFORM.minZ - 0.25 &&
      this.ballPos.z <= PLATFORM.maxZ + 0.25 &&
      this.ballPos.y - r >= PLATFORM.height - 1.25
    ) {
      floorY = PLATFORM.height;
    } else if (
      this.ballPos.x >= RAMP.minX - 0.2 &&
      this.ballPos.x <= RAMP.maxX + 0.5 &&
      this.ballPos.z >= RAMP.minZ - 0.2 &&
      this.ballPos.z <= RAMP.maxZ + 0.2
    ) {
      const t = THREE.MathUtils.clamp((this.ballPos.x - RAMP.minX) / (RAMP.maxX - RAMP.minX), 0, 1);
      floorY = t * RAMP.height;
      onRamp = true;
    } else {
      for (const div of LOW_DIVIDERS) {
        if (
          Math.abs(this.ballPos.x - div.cx) <= div.hx + r * 0.45 &&
          Math.abs(this.ballPos.z - div.cz) <= div.hz + r * 0.45 &&
          this.ballPos.y - r >= div.height - 0.55
        ) {
          floorY = Math.max(floorY, div.height);
        }
      }
    }

    if (this.ballPos.y - r <= floorY) {
      if (!this.grounded && this.ballVel.y < -12) {
        this.sound.playBounce();
        this.spawnBurst(_v1.set(this.ballPos.x, floorY + 0.15, this.ballPos.z), 0xfef3c7, 6, 4.0);
      }
      this.ballPos.y = floorY + r;
      if (onRamp && this.ballVel.x > 6 && this.ballPos.x > RAMP.maxX - 1.2) {
        this.ballVel.y = Math.max(this.ballVel.y, 4.2);
      } else {
        this.ballVel.y = 0;
      }
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // Exact Quaternion Rolling Rotation
    const moveX = this.ballPos.x - prevX;
    const moveZ = this.ballPos.z - prevZ;
    const moveDist = Math.hypot(moveX, moveZ);

    if (moveDist > 0.0001) {
      _v1.set(moveX, 0, moveZ);
      _rollAxis.crossVectors(_up, _v1).normalize();
      const angle = moveDist / Math.max(0.35, r);
      _dq.setFromAxisAngle(_rollAxis, angle);
      this.ballPivot.quaternion.premultiply(_dq);
      this.ballPivot.quaternion.normalize();
    } else if (this.isCharging && this.dashCharge > 0.02) {
      _v1.set(this.dashAimX, 0, this.dashAimZ);
      _rollAxis.crossVectors(_up, _v1).normalize();
      _dq.setFromAxisAngle(_rollAxis, (7 + this.dashCharge * 18) * dt);
      this.ballPivot.quaternion.premultiply(_dq);
      this.ballPivot.quaternion.normalize();
    }

    // Visual squash/stretch for spin-dash
    let targetScaleY = 1;
    let targetScaleXZ = 1;
    if (this.isCharging) {
      const pulse = Math.sin(this.elapsedTime * 28) * 0.03 * this.dashCharge;
      targetScaleY = 1 - 0.28 * this.dashCharge + pulse;
      targetScaleXZ = 1 + 0.18 * this.dashCharge - pulse * 0.5;
    } else if (this.dashBoostTimer > 0) {
      targetScaleY = 0.92;
      targetScaleXZ = 1.07;
    }
    const sy = THREE.MathUtils.damp(this.ballVisualRoot.scale.y, targetScaleY, 16, dt);
    const sxz = THREE.MathUtils.damp(this.ballVisualRoot.scale.x, targetScaleXZ, 16, dt);
    this.ballVisualRoot.scale.set(sxz, sy, sxz);
    const squashOffset = (1 - sy) * r;
    this.ballVisualRoot.position.set(this.ballPos.x, this.ballPos.y - squashOffset, this.ballPos.z);

    if (this.hazardInvulnTimer > 0) {
      this.ballVisualRoot.visible = Math.floor(this.hazardInvulnTimer * 18) % 2 === 0;
    } else {
      this.ballVisualRoot.visible = true;
    }

    this.contactShadow.position.set(this.ballPos.x, floorY + 0.04, this.ballPos.z);
    const heightAboveFloor = Math.max(0, this.ballPos.y - r - floorY);
    const shadowFade = THREE.MathUtils.clamp(1 - heightAboveFloor / 10, 0.2, 1);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.78 * shadowFade;

    if (this.isCharging && this.dashCharge > 0.02) {
      this.chargeRing.visible = true;
      this.chargeRing.position.set(this.ballPos.x, floorY + 0.07, this.ballPos.z);
      const ringScale = r * (1.05 + this.dashCharge * 0.85 + Math.sin(this.elapsedTime * 24) * 0.06);
      this.chargeRing.scale.setScalar(ringScale);
      this.chargeRingMat.opacity = 0.35 + this.dashCharge * 0.55;
      this.chargeRingMat.color.setHex(this.dashCharge > 0.85 ? 0xfacc15 : 0xff7b36);
    } else {
      this.chargeRing.visible = false;
    }

    const speedNorm = Math.hypot(this.ballVel.x, this.ballVel.z) / maxSpeed;
    this.sound.updateRolling(speedNorm, this.grounded && !this.isCharging, this.ballDiameterCm);
  }

  private updateItems(dt: number): void {
    const r = this.ballRadius;
    const absorbLimitCm = this.ballDiameterCm / 3.0;
    const pulseWave = 0.5 + 0.5 * Math.sin(this.elapsedTime * 5.2);
    const ringPulseScale = 0.94 + pulseWave * 0.16;
    this.ringMat.opacity = 0.62 + pulseWave * 0.36;

    const bx = this.ballPos.x;
    const by = this.ballPos.y;
    const bz = this.ballPos.z;
    let ringsDirty = false;

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (item.state === 'attached') continue;

      if (item.state === 'scattered') {
        item.pickupCooldown = Math.max(0, item.pickupCooldown - dt);
        item.scatterVel.y += GRAVITY * dt;
        item.pos.addScaledVector(item.scatterVel, dt);
        item.group.rotation.x += item.scatterSpin.x * dt;
        item.group.rotation.y += item.scatterSpin.y * dt;
        item.group.rotation.z += item.scatterSpin.z * dt;

        const pad = item.blueprint.pickupRadius + 1.0;
        if (item.pos.x < -HALF_W + pad || item.pos.x > HALF_W - pad) {
          item.pos.x = THREE.MathUtils.clamp(item.pos.x, -HALF_W + pad, HALF_W - pad);
          item.scatterVel.x *= -0.5;
        }
        if (item.pos.z < -HALF_D + pad || item.pos.z > HALF_D - pad) {
          item.pos.z = THREE.MathUtils.clamp(item.pos.z, -HALF_D + pad, HALF_D - pad);
          item.scatterVel.z *= -0.5;
        }

        const landY = this.getStaticSpawnHeight(item.pos.x, item.pos.z);
        if (item.pos.y <= landY) {
          item.pos.y = landY;
          item.baseY = landY;
          if (Math.abs(item.scatterVel.y) > 3.5) {
            item.scatterVel.y = -item.scatterVel.y * 0.35;
            item.scatterVel.x *= 0.65;
            item.scatterVel.z *= 0.65;
          } else {
            item.scatterVel.set(0, 0, 0);
            item.scatterSpin.set(0, 0, 0);
            item.group.rotation.x = 0;
            item.group.rotation.z = 0;
            item.state = 'free';
            const shadowScale = Math.max(0.45, item.blueprint.pickupRadius * 1.15);
            _instPos.set(item.pos.x, landY + 0.025, item.pos.z);
            _instScale.set(shadowScale, shadowScale, 1);
            _instMat.compose(_instPos, _flatRingQuat, _instScale);
            this.itemShadowInstanced.setMatrixAt(item.ringIndex, _instMat);
            this.itemShadowInstanced.instanceMatrix.needsUpdate = true;
          }
        }
        item.group.position.copy(item.pos);
        if (item.pickupCooldown > 0) {
          if (item.ringVisible) {
            this.ringInstanced.setMatrixAt(item.ringIndex, _zeroMat);
            item.ringVisible = false;
            ringsDirty = true;
          }
          continue;
        }
      }

      if (item.pickupCooldown > 0) {
        item.pickupCooldown = Math.max(0, item.pickupCooldown - dt);
      }

      const canAbsorb = item.blueprint.effectiveSizeCm <= absorbLimitCm;

      // Update instanced pulsing ring in 1 matrix write (skip redundant hides)
      if (canAbsorb && item.pickupCooldown <= 0) {
        const s = item.ringBaseScale * ringPulseScale;
        _instPos.set(item.pos.x, item.baseY + 0.05, item.pos.z);
        _instScale.set(s, s, 1);
        _instMat.compose(_instPos, _flatRingQuat, _instScale);
        this.ringInstanced.setMatrixAt(item.ringIndex, _instMat);
        item.ringVisible = true;
        ringsDirty = true;
      } else if (item.ringVisible) {
        this.ringInstanced.setMatrixAt(item.ringIndex, _zeroMat);
        item.ringVisible = false;
        ringsDirty = true;
      }

      // Fast squared-distance collision check
      const itemCenterY = item.pos.y + Math.min(item.blueprint.visualHeight * 0.45, 1.2);
      const dx = bx - item.pos.x;
      const dy = by - itemCenterY;
      const dz = bz - item.pos.z;
      const hitDist = r + item.blueprint.pickupRadius * (canAbsorb ? 0.92 : 0.78);
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < hitDist * hitDist && item.pickupCooldown <= 0) {
        if (canAbsorb) {
          this.absorbItem(item);
          ringsDirty = true;
        } else {
          const dist = Math.sqrt(distSq);
          const horizDist = Math.hypot(dx, dz);
          if (horizDist > 0.001) {
            const nx = dx / horizDist;
            const nz = dz / horizDist;
            const push = hitDist - dist + 0.08;
            this.ballPos.x += nx * push;
            this.ballPos.z += nz * push;
            const vn = this.ballVel.x * nx + this.ballVel.z * nz;
            if (vn < 0) {
              this.ballVel.x -= 1.65 * vn * nx;
              this.ballVel.z -= 1.65 * vn * nz;
            } else {
              this.ballVel.x += nx * 5.5;
              this.ballVel.z += nz * 5.5;
            }
            this.screenShake = Math.max(this.screenShake, 0.16);
            this.sound.playBounce();
            this.spawnBurst(_v1.set(item.pos.x, itemCenterY + 0.4, item.pos.z), 0xf97316, 6, 4.8);
          }
        }
      }
    }

    if (ringsDirty) {
      this.ringInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private absorbItem(item: DeskItem): void {
    item.state = 'attached';
    item.ringVisible = false;
    this.ringInstanced.setMatrixAt(item.ringIndex, _zeroMat);
    this.itemShadowInstanced.setMatrixAt(item.ringIndex, _zeroMat);
    this.itemShadowInstanced.instanceMatrix.needsUpdate = true;

    const oldDiameter = this.ballDiameterCm;
    const s = item.blueprint.effectiveSizeCm;
    const deltaVol = VOLUME_GROWTH_K * s * s * s;
    item.volumeAdded = deltaVol;
    this.ballVolume += deltaVol;
    this.ballDiameterCm = Math.cbrt(this.ballVolume);
    this.itemsCollected++;

    if (s > this.biggestItemSizeCm) {
      this.biggestItemSizeCm = s;
      this.biggestItemLabel = item.blueprint.label;
    }

    this.syncBallVisualRadius();
    const newR = this.ballRadius;

    _v1.set(item.pos.x, item.pos.y + item.blueprint.visualHeight * 0.25, item.pos.z);
    _v2.subVectors(_v1, this.ballPos);
    if (_v2.lengthSq() < 0.0001) {
      _v2.set(Math.random() - 0.5, 0.5, Math.random() - 0.5);
    }
    _v2.normalize().multiplyScalar(newR * 0.86);
    item.group.position.copy(this.ballPos).add(_v2);

    this.ballVisualRoot.position.copy(this.ballPos);
    this.ballVisualRoot.updateMatrixWorld(true);
    item.group.updateMatrixWorld(true);
    this.ballPivot.attach(item.group);

    this.attachedHistory.push(item);

    this.sound.playPop(this.ballDiameterCm, item.blueprint.tier);
    this.spawnBurst(
      _v3.copy(this.ballPos).add(_v2),
      TIER_RING_COLORS[item.blueprint.tier],
      item.blueprint.tier >= 3 ? 9 : 5,
      5.5,
    );

    const gainedCm = this.ballDiameterCm - oldDiameter;
    if (gainedCm >= 0.85) {
      this.pushToast(`+${gainedCm.toFixed(1)} cm · ${item.blueprint.label}`, 'gain');
    }

    if (!this.stageCleared && this.ballDiameterCm >= TARGET_DIAMETER_CM) {
      this.stageCleared = true;
      this.stageClearJustTriggered = true;
      this.sound.playStageClear();
      this.spawnBurst(this.ballPos, 0xfacc15, 16, 12);
      this.spawnBurst(this.ballPos, 0x34d399, 12, 10);
      this.spawnBurst(this.ballPos, 0xff5c5c, 12, 11);
      this.emitHud();
    }
  }

  private updateHazardPosition(dt: number): void {
    const prevX = this.hazardPos.x;
    const prevZ = this.hazardPos.z;
    // Constant-speed lap progression along the obstacle-free closed roadway spline
    this.hazardAngle = (this.hazardAngle + 0.092 * dt) % 1;

    HAZARD_TRACK_CURVE.getPointAt(this.hazardAngle, _v1);
    HAZARD_TRACK_CURVE.getTangentAt(this.hazardAngle, _v2);
    this.hazardPos.set(_v1.x, 0, _v1.z);

    if (dt > 0.0001) {
      this.hazardVel.set((this.hazardPos.x - prevX) / dt, 0, (this.hazardPos.z - prevZ) / dt);
    }

    this.hazard.group.position.copy(this.hazardPos);
    this.hazard.group.rotation.y = Math.atan2(_v2.x, _v2.z);

    this.hazard.windupKey.rotation.y += dt * 7.5;
    for (const w of this.hazard.wheels) {
      w.rotation.x += dt * 14;
    }
  }

  private checkHazardCollision(): void {
    if (this.hazardInvulnTimer > 0) return;

    const hazardR = 2.1;
    const r = this.ballRadius;
    const dx = this.ballPos.x - this.hazardPos.x;
    const dz = this.ballPos.z - this.hazardPos.z;
    const dy = this.ballPos.y - 1.25;
    const sumR = r + hazardR;

    if (dx * dx + dy * dy + dz * dz < sumR * sumR) {
      const relVx = this.ballVel.x - this.hazardVel.x;
      const relVz = this.ballVel.z - this.hazardVel.z;
      const impactSpeed = Math.hypot(relVx, relVz);

      const horiz = Math.max(0.001, Math.hypot(dx, dz));
      const nx = dx / horiz;
      const nz = dz / horiz;
      this.ballPos.x = this.hazardPos.x + nx * (sumR + 0.35);
      this.ballPos.z = this.hazardPos.z + nz * (sumR + 0.35);
      this.ballVel.x = nx * 16 + this.hazardVel.x * 0.4;
      this.ballVel.z = nz * 16 + this.hazardVel.z * 0.4;
      this.ballVel.y = Math.max(this.ballVel.y, 7.5);
      this.grounded = false;

      this.hazardInvulnTimer = 1.45;
      this.screenShake = 0.42;

      if (impactSpeed >= 9.5 && this.attachedHistory.length > 0) {
        const knockCount = Math.min(this.attachedHistory.length, impactSpeed >= 18 ? 3 : 2);
        let knocked = 0;
        for (let i = 0; i < knockCount; i++) {
          const detached = this.attachedHistory.pop();
          if (!detached) break;
          this.detachItemFromBall(detached, nx, nz);
          knocked++;
        }
        this.sound.playHazardHit();
        this.spawnBurst(this.ballPos, 0xef4444, 14, 9.5);
        if (knocked > 0) {
          this.pushToast(`-${knocked} ${knocked === 1 ? 'item' : 'items'} knocked off!`, 'danger');
          this.emitHud();
        }
      } else {
        this.sound.playBounce();
        this.spawnBurst(this.ballPos, 0xf97316, 8, 6);
      }
    }
  }

  private detachItemFromBall(item: DeskItem, pushX: number, pushZ: number): void {
    this.ballVisualRoot.updateMatrixWorld(true);
    this.scene.attach(item.group);

    item.state = 'scattered';
    item.pickupCooldown = 1.85;
    item.pos.copy(item.group.position);

    const spreadAngle = Math.atan2(pushZ, pushX) + (Math.random() - 0.5) * 1.9;
    const launchSpd = 9 + Math.random() * 7;
    item.scatterVel.set(
      Math.cos(spreadAngle) * launchSpd,
      10 + Math.random() * 6,
      Math.sin(spreadAngle) * launchSpd,
    );
    item.scatterSpin.set(
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10,
    );

    this.ballVolume = Math.max(
      Math.pow(START_DIAMETER_CM, 3),
      this.ballVolume - item.volumeAdded,
    );
    this.ballDiameterCm = Math.cbrt(this.ballVolume);
    this.itemsCollected = Math.max(0, this.itemsCollected - 1);
    this.syncBallVisualRadius();
  }

  private updateChaseCamera(dt: number): void {
    const r = this.ballRadius;
    const growthFactor = Math.max(0, (this.ballDiameterCm - START_DIAMETER_CM) / 35);

    const orbitRadius = (7.9 + r * 3.55 + growthFactor * 4.3) * this.camZoom;
    const followDist = Math.cos(this.camPitch) * orbitRadius;
    const followHeight = Math.sin(this.camPitch) * orbitRadius;

    const backX = Math.sin(this.camYaw);
    const backZ = Math.cos(this.camYaw);

    _camGoalPos.set(
      this.ballPos.x + backX * followDist,
      Math.max(2.2, this.ballPos.y + followHeight),
      this.ballPos.z + backZ * followDist,
    );

    _camGoalLook.set(
      this.ballPos.x - backX * (1.8 + r * 0.9),
      this.ballPos.y + r * 0.25,
      this.ballPos.z - backZ * (1.8 + r * 0.9),
    );

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camGoalPos.x, 6.8, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camGoalPos.y, 6.2, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camGoalPos.z, 6.8, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _camGoalLook.x, 9.5, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _camGoalLook.y, 9.5, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _camGoalLook.z, 9.5, dt);

    let shakeX = 0;
    let shakeY = 0;
    if (this.screenShake > 0.005) {
      const mag = this.screenShake * 0.65;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
    }

    const targetFov = this.dashBoostTimer > 0 ? 64 : this.isCharging ? 53 : 56;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private spawnBurst(origin: THREE.Vector3, colorHex: number, count: number, speed: number): void {
    _instColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const p = this.particlePool[idx];
      if (!p.active) this.activeParticleCount++;
      p.active = true;
      p.pos.copy(origin);
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.vel.set(Math.cos(a) * spd, 2.5 + Math.random() * speed * 0.85, Math.sin(a) * spd);
      p.rot.set(Math.random() * 6, Math.random() * 6, 0);
      p.maxLife = 0.45 + Math.random() * 0.3;
      p.life = p.maxLife;
      this.particleInstanced.setColorAt(idx, _instColor);
    }
    if (this.particleInstanced.instanceColor) {
      this.particleInstanced.instanceColor.needsUpdate = true;
    }
  }

  private updateParticles(dt: number): void {
    let alive = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.particleInstanced.setMatrixAt(i, _zeroMat);
        continue;
      }
      alive++;
      p.vel.y += GRAVITY * 0.45 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += dt * 7;
      p.rot.y += dt * 6;
      const s = Math.max(0.05, p.life / p.maxLife);
      _instQuat.setFromEuler(p.rot);
      _instScale.setScalar(s);
      _instMat.compose(p.pos, _instQuat, _instScale);
      this.particleInstanced.setMatrixAt(i, _instMat);
    }
    this.activeParticleCount = alive;
    this.particleInstanced.instanceMatrix.needsUpdate = true;
  }

  private pushToast(text: string, tone: ToastEvent['tone']): void {
    this.toastCounter++;
    this.onToast({ id: this.toastCounter, text, tone });
  }

  private emitHud(): void {
    this.onHudUpdate({
      phase: this.phase,
      diameterCm: this.ballDiameterCm,
      targetCm: TARGET_DIAMETER_CM,
      timeLeft: this.timeLeft,
      dashCharge: this.dashCharge,
      itemsCollected: this.itemsCollected,
      totalItems: this.items.length,
      stageCleared: this.stageCleared,
      stageClearJustTriggered: this.stageClearJustTriggered,
      rank: computeRank(this.ballDiameterCm),
      biggestItemLabel: this.biggestItemLabel,
      biggestItemSizeCm: this.biggestItemSizeCm,
      muted: this.sound.isMuted(),
      pointerLocked: this.isPointerLocked,
      perf: this.perfStats,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.sound.dispose();

    const sharedMats = new Set<THREE.Material>([this.assetLib.satinMat, this.assetLib.metalMat]);
    const disposeObjectTree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat || sharedMats.has(mat)) continue;
            if ('map' in mat && mat.map instanceof THREE.Texture) {
              mat.map.dispose();
            }
            if ('bumpMap' in mat && mat.bumpMap instanceof THREE.Texture) {
              mat.bumpMap.dispose();
            }
            mat.dispose();
          }
        }
      });
    };

    disposeObjectTree(this.arenaGroup);
    disposeObjectTree(this.hazard.group);
    this.assetLib.dispose();

    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }

    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();

    this.ringInstanced.geometry.dispose();
    this.ringMat.dispose();
    this.glowRingTex.dispose();
    this.itemShadowInstanced.geometry.dispose();
    this.itemShadowMat.dispose();
    this.particleInstanced.geometry.dispose();
    (this.particleInstanced.material as THREE.Material).dispose();

    this.coreSphere.geometry.dispose();
    const coreMat = this.coreSphere.material as THREE.MeshPhysicalMaterial;
    coreMat.map?.dispose();
    coreMat.dispose();

    this.contactShadow.geometry.dispose();
    const shadowMat = this.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.dispose();
    this.contactShadowTex.dispose();

    this.chargeRing.geometry.dispose();
    this.chargeRingMat.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
