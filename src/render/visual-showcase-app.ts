import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { MapDocument } from "../game/map-types.js";
import type { BubbleColumnFxEvent } from "../game/bubble-column-fx-events.js";
import type { BubbleProjectileState } from "../game/bubble-projectiles.js";
import { spawnBubbleVolley } from "../game/bubble-projectiles.js";
import { auraRadiusTiles, fireIntervalFor } from "../game/damage-resolver.js";
import type { CannonProjectileState } from "../game/cannon-projectiles.js";
import type { EnemyTypeKey, GridPos } from "../game/types.js";
import { validateMapDocument } from "../game/map-validation.js";
import {
  buildMapBoard,
  createMapGroundFog,
  createPathCellMesh,
  MAP_TILE_SURFACE_Y,
  type MapBoard,
  type PathCellMaterialKey,
  worldFromGrid,
  worldGroundGridSpan,
} from "./board.js";
import { buildDecorationsGroup } from "./decorations.js";
import { CartoonOutline } from "./cartoon-outline.js";
import type { CitadelModels } from "./citadel-models.js";
import { createDecorationMotion, type DecorationMotion } from "./decoration-motion.js";
import type { MapTileModels } from "./map-tile-models.js";
import { createSeabedOverlay } from "./seabed-overlay.js";
import { COLORS, TIDEHEART_BEAM_FX_DURATION } from "./constants.js";
import {
  createDefenseTowerMesh,
  DEFENSE_TOWER_ANCHOR_Y,
  type DefenseTowerVisual,
} from "./defense-tower-visuals.js";
import type { BubbleShotgunModels } from "./bubble-shotgun-models.js";
import { BubbleShotgunTower } from "./bubble-shotgun-tower.js";
import {
  type AbyssalColossusSpriteTextures,
  updateAbyssalColossusWalkSprite,
} from "./abyssal-colossus-sprite-textures.js";
import type { EntitySpriteAtlas } from "./entity-sprite-atlas.js";
import type { RazoreelSpriteTextures } from "./razoreel-sprite-textures.js";
import { updateRazoreelWalkSprite } from "./razoreel-sprite-textures.js";
import { syncInkVeilAuraForDefense } from "./ink-veil-aura.js";
import {
  faceEnemyModel,
  releaseEnemyModel,
  seekEnemyModelMotion,
  type EnemyModelMotion,
  type EnemyModels,
} from "./enemy-models.js";
import { createEnemyVisual } from "./enemy-visuals.js";
import {
  ensureBubbleProjectilePool,
  spawnBubblePopRings,
  syncBubbleProjectileMeshes,
  updateBubblePopRings,
  type BubblePopRing,
} from "./bubble-attack-fx.js";
import { getBubbleAttackFxTuning } from "./bubble-attack-fx-tuning.js";
import {
  spawnBubbleColumns,
  updateBubbleColumns,
  type ActiveBubbleColumn,
} from "./bubble-column-fx.js";
import {
  ensureCannonProjectilePool,
  spawnCannonBlastDecals,
  syncCannonProjectileMeshes,
  updateCannonBlastDecals,
  type CannonBlastDecal,
} from "./cannon-attack-fx.js";
import {
  spawnCannonColumnHits,
  updateCannonColumnHits,
  type CannonColumnHitFx,
} from "./cannon-column-hit-fx.js";
import { createArcSpineLightningLine } from "./arc-spine-chain-fx.js";
import type { ArcSpineModels } from "./arc-spine-models.js";
import { ArcSpineTower } from "./arc-spine-tower.js";
import {
  ARC_SPINE_SPARKLE_BURST_DURATION_SEC,
  spawnArcSpineHitSparkles,
  updateArcSpineHitSparkles,
  type ArcSpineHitSparkleBurst,
} from "./arc-spine-hit-sparkles.js";
import { TideheartLaserBeam } from "./tideheart-laser-beam-fx.js";
import type { TideheartLaserModels } from "./tideheart-laser-models.js";
import { TideheartLaserTower } from "./tideheart-laser-tower.js";
import { VibrationZoneTower, type VibrationZoneModels } from "./vibration-zone-models.js";
import { VibrationZoneRipples } from "./vibration-zone-ripples.js";
import { registerVisualShowcaseRuntime } from "./visual-showcase-runtime.js";
import { getShowcaseFxLoopSeconds } from "./visual-showcase-tuning.js";

const SCENE_GRID_VISUAL_Y = 0.02;

type BarBillboard = {
  group: THREE.Group;
  fill: THREE.Mesh;
  setFillRatio: (ratio: number) => void;
};

function makeBarBillboard(
  width: number,
  height: number,
  bgColor: number,
  fillColor: number,
): BarBillboard {
  const group = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.02, height + 0.02),
    new THREE.MeshBasicMaterial({
      color: bgColor,
      side: THREE.DoubleSide,
      depthTest: true,
      transparent: true,
      opacity: 0.94,
    }),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({
      color: fillColor,
      side: THREE.DoubleSide,
      depthTest: true,
      transparent: true,
      opacity: 1,
    }),
  );
  fill.position.z = 0.003;
  group.add(bg);
  group.add(fill);
  const half = width / 2;
  return {
    group,
    fill,
    setFillRatio(ratio: number) {
      const r = Math.max(0, Math.min(1, ratio));
      fill.scale.x = r <= 0 ? 1e-6 : r;
      fill.position.x = half * (r - 1);
    },
  };
}

function disposeObject3DTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.Points
    ) {
      if (!obj.geometry.userData.sharedBubbleShotgunModel &&
          !obj.geometry.userData.sharedTideheartLaserModel &&
          !obj.geometry.userData.sharedVibrationZoneModel) obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else (mat as THREE.Material).dispose();
    }
  });
}

const ENEMY_TYPES: readonly EnemyTypeKey[] = [
  "stoneclaw",
  "razoreel",
  "abyssal_colossus",
];

const PATH_GALLERY_KINDS: readonly PathCellMaterialKey[] = [
  "empty",
  "straight",
  "corner",
  "end",
  "tee",
  "cross",
];

/** Bubble Shotgun showcase: L1 volley from tower → aim; matches impact column offset in `bubble-projectiles`. */
const BUBBLE_SHOTGUN_TOWER: GridPos = [17, 8];
const BUBBLE_SHOTGUN_AIM: GridPos = [23, 8];
const BUBBLE_SHOTGUN_FLIGHT_END_TICK = 0.55;
const BUBBLE_COLUMN_VEL_TILES = 0.4;

/**
 * Renders the full game scene (board, defenses, enemies, FX samples) without `GameSession.tick()`.
 * Global FX progression is driven by `fxTick` in [0, 1] (slider), not wall-clock time.
 */
export class VisualShowcaseApp {
  private readonly doc: MapDocument;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cartoonOutline = new CartoonOutline();
  private readonly vibrationRipples = new VibrationZoneRipples(this.scene);
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mount: HTMLElement;
  /** Single scrub control for all VFX / shader time (0 = start of loop, 1 = end). */
  /** Default highlights Bubble Shotgun mid-flight (volley visible before impact at ~0.55). */
  private fxTick = 0.18;
  private readonly orbitControls: OrbitControls;
  private readonly seabedMat: THREE.ShaderMaterial;
  private readonly decorationMotion: DecorationMotion;
  private readonly abortController = new AbortController();
  private readonly bubbleProjectileGroup = new THREE.Group();
  private readonly bubbleColumnGroup = new THREE.Group();
  private bubbleProjectilePool: THREE.Points[] = [];
  private bubbleColumnActive: ActiveBubbleColumn[] = [];
  private bubbleColumnFreePool: THREE.Points[] = [];
  private bubblePopRings: BubblePopRing[] = [];
  private readonly bubbleShotgunBase: readonly BubbleProjectileState[];
  private readonly bubbleShotgunFlightDist: number;
  private readonly cannonProjectileGroup = new THREE.Group();
  private cannonProjectilePool: THREE.Mesh[] = [];
  private cannonBlastDecals: CannonBlastDecal[] = [];
  private readonly cannonColumnGroup = new THREE.Group();
  private cannonColumnHits: CannonColumnHitFx[] = [];
  private readonly chainLines: {
    obj: THREE.Mesh;
    mat: THREE.ShaderMaterial;
  }[] = [];
  private readonly tideheartBeams: {
    mesh: TideheartLaserBeam;
    tower?: TideheartLaserTower;
    emitterIndex: number;
    start: THREE.Vector3;
    end: THREE.Vector3;
  }[] = [];
  private arcSpineSparkles: ArcSpineHitSparkleBurst[] = [];
  private enemyBars: THREE.Group[] = [];
  private readonly enemyModelInstances: {
    model: THREE.Group;
    motion?: EnemyModelMotion;
  }[] = [];
  private readonly entitySpriteAtlas: EntitySpriteAtlas | null;
  private readonly razoreelTextures: RazoreelSpriteTextures | null;
  private readonly abyssalColossusTextures: AbyssalColossusSpriteTextures | null;
  private razoreelShowcaseSprite: THREE.Sprite | null = null;
  private abyssalColossusShowcaseSprite: THREE.Sprite | null = null;
  private defenseRoots = new Map<
    string,
    {
      root: THREE.Group;
      tower: DefenseTowerVisual;
      bar: BarBillboard;
      inkVeilAura?: THREE.Group;
      inkVeilAuraKey?: string;
    }
  >();

  private readonly board: MapBoard;

  constructor(
    doc: MapDocument,
    mount: HTMLElement,
    entitySpriteAtlas?: EntitySpriteAtlas | null,
    razoreelTextures?: RazoreelSpriteTextures | null,
    abyssalColossusTextures?: AbyssalColossusSpriteTextures | null,
    private readonly enemyModels?: EnemyModels,
    private readonly arcSpineModels?: ArcSpineModels,
    mapTileModels?: MapTileModels,
    private readonly bubbleShotgunModels?: BubbleShotgunModels,
    citadelModels?: CitadelModels,
    private readonly tideheartLaserModels?: TideheartLaserModels,
    private readonly vibrationZoneModels?: VibrationZoneModels,
    private readonly focusVibrationZone = false,
  ) {
    const issues = validateMapDocument(doc);
    if (issues.length > 0) {
      console.warn("Showcase map validation:", issues);
    }
    this.doc = doc;
    this.mount = mount;
    this.entitySpriteAtlas = entitySpriteAtlas ?? null;
    this.razoreelTextures = razoreelTextures ?? null;
    this.abyssalColossusTextures = abyssalColossusTextures ?? null;

    const aimDx = BUBBLE_SHOTGUN_AIM[0] - BUBBLE_SHOTGUN_TOWER[0];
    const aimDz = BUBBLE_SHOTGUN_AIM[1] - BUBBLE_SHOTGUN_TOWER[1];
    this.bubbleShotgunFlightDist = Math.max(0.2, Math.hypot(aimDx, aimDz));
    this.bubbleShotgunBase = spawnBubbleVolley(
      BUBBLE_SHOTGUN_TOWER,
      BUBBLE_SHOTGUN_AIM,
      1,
    );

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.mount.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(COLORS.background);
    this.scene.fog = createMapGroundFog(doc);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0).texture;
    pmrem.dispose();

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const sun = new THREE.DirectionalLight(0xffffff, 0.85);
    sun.position.set(8, 18, 10);
    this.scene.add(sun);

    this.board = buildMapBoard(doc, { tileModels: mapTileModels, citadelModels });
    this.cartoonOutline.apply(this.board.citadel.root);
    this.scene.add(this.board.root);
    const decorations = buildDecorationsGroup(doc, mapTileModels);
    this.scene.add(decorations);
    this.decorationMotion = createDecorationMotion(decorations);

    const gridSpan = worldGroundGridSpan(doc);
    const grid = new THREE.GridHelper(
      gridSpan,
      gridSpan,
      COLORS.gridMajor,
      COLORS.gridMinor,
    );
    grid.position.y = SCENE_GRID_VISUAL_Y;
    this.scene.add(grid);

    const seabed = createSeabedOverlay(doc);
    this.seabedMat = seabed.material;
    this.scene.add(seabed.mesh);

    this.scene.add(this.bubbleProjectileGroup);
    this.scene.add(this.bubbleColumnGroup);
    this.scene.add(this.cannonProjectileGroup);
    this.scene.add(this.cannonColumnGroup);

    this.wireFxTickControls();

    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 200);
    this.camera.position.set(10, 16, 14);
    const cameraTarget = new THREE.Vector3(8, 0, 6);
    if (focusVibrationZone) {
      const middle = doc.defenses.find((d) => d.type === "vibration_zone" && d.level === 2);
      if (middle) {
        cameraTarget.copy(worldFromGrid(middle.position[0], middle.position[1], doc, 0));
        this.camera.position.copy(cameraTarget).add(new THREE.Vector3(-4.8, 5.35, 0));
      }
    }
    this.camera.lookAt(cameraTarget);
    if (focusVibrationZone) this.onResize();

    this.orbitControls = new OrbitControls(
      this.camera,
      this.renderer.domElement,
    );
    this.orbitControls.target.copy(cameraTarget);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enableRotate = false;
    this.orbitControls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    this.orbitControls.touches.ONE = THREE.TOUCH.PAN;
    this.orbitControls.screenSpacePanning = true;
    this.orbitControls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.orbitControls.minDistance = 4;
    this.orbitControls.maxDistance = 72;
    this.orbitControls.update();

    if (focusVibrationZone) {
      this.placeDefensesFromMap(cameraTarget);
    } else {
      this.placePathCellGallery();
      this.placeDefensesFromMap();
      this.placeEnemies();
      this.setupFxSamples();
    }

    const ac = { signal: this.abortController.signal };
    window.addEventListener("resize", () => this.onResize(), ac);
    window.visualViewport?.addEventListener("resize", () => this.onResize(), ac);

    registerVisualShowcaseRuntime({
      setFxTick: (v) => {
        this.fxTick = Math.max(0, Math.min(1, v));
      },
      getFxTick: () => this.fxTick,
      syncFxTickToDom: () => {
        this.syncFxTickToDom();
      },
      getSeabedMaterial: () => this.seabedMat,
    });

    this.renderer.setAnimationLoop((time) => this.frame(time / 1000));
  }

  dispose(): void {
    registerVisualShowcaseRuntime(null);
    this.abortController.abort();
    this.renderer.setAnimationLoop(null);
    for (const { model, motion } of this.enemyModelInstances) {
      releaseEnemyModel(model, motion);
    }
    this.orbitControls.dispose();
    for (const beam of this.tideheartBeams) beam.mesh.dispose();
    for (const { tower } of this.defenseRoots.values()) {
      if (tower instanceof TideheartLaserTower || tower instanceof VibrationZoneTower) {
        disposeObject3DTree(tower);
      }
    }
    this.decorationMotion.dispose();
    this.vibrationRipples.dispose();
    this.board.disposeTileVisuals();
    this.cartoonOutline.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private getFxTimeSec(): number {
    return this.fxTick * getShowcaseFxLoopSeconds();
  }

  private syncFxTickToDom(): void {
    if (typeof document === "undefined") return;
    const input = document.getElementById(
      "showcaseFxTick",
    ) as HTMLInputElement | null;
    const valueOut = document.getElementById("showcaseFxTickValue");
    if (input) {
      input.value = String(this.fxTick);
      input.setAttribute("aria-valuenow", String(this.fxTick));
    }
    if (valueOut) valueOut.textContent = this.fxTick.toFixed(3);
  }

  private wireFxTickControls(): void {
    if (typeof document === "undefined") return;
    const input = document.getElementById(
      "showcaseFxTick",
    ) as HTMLInputElement | null;
    if (input) {
      const v = Number(input.value);
      if (Number.isFinite(v)) this.fxTick = Math.max(0, Math.min(1, v));
      this.syncFxTickToDom();
      input.addEventListener("input", () => {
        const n = Number(input.value);
        this.fxTick = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
        this.syncFxTickToDom();
      });
    }
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    if (this.focusVibrationZone) this.camera.zoom = Math.min(1, this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private placePathCellGallery(): void {
    const doc = this.doc;
    let gx = 1;
    const gz = 12;
    for (const kind of PATH_GALLERY_KINDS) {
      const mesh = createPathCellMesh(kind);
      const w = worldFromGrid(gx, gz, doc, 0);
      mesh.position.set(w.x, w.y + mesh.position.y, w.z);
      this.scene.add(mesh);
      gx += 2;
    }
  }

  private placeDefensesFromMap(focus?: THREE.Vector3): void {
    this.vibrationRipples.beginEmitters();
    for (const d of this.doc.defenses) {
      if (focus && d.type !== "vibration_zone") continue;
      const w = worldFromGrid(
        d.position[0],
        d.position[1],
        this.doc,
        DEFENSE_TOWER_ANCHOR_Y,
      );
      if (focus) {
        w.x = focus.x;
        w.z = focus.z + (d.level - 2) * 2.7;
      }
      if (d.type === "vibration_zone") {
        this.vibrationRipples.addEmitter(w.x, w.z, auraRadiusTiles(d.type, d.level));
      }
      const root = new THREE.Group();
      const tower = createDefenseTowerMesh(
        d.id,
        d.type,
        d.level,
        this.entitySpriteAtlas,
        this.arcSpineModels,
        this.bubbleShotgunModels,
        this.tideheartLaserModels,
        this.vibrationZoneModels,
      );
      this.cartoonOutline.apply(tower);
      if (tower instanceof BubbleShotgunTower) {
        tower.aimAt(d.position, BUBBLE_SHOTGUN_AIM);
      }
      root.add(tower);
      const bar = makeBarBillboard(
        0.44,
        0.062,
        COLORS.cooldownBarBg,
        COLORS.cooldownBarFill,
      );
      const barY =
        typeof tower.userData.cooldownBarLocalY === "number"
          ? tower.userData.cooldownBarLocalY
          : 0.44;
      bar.group.position.set(0, barY, 0);
      bar.group.visible = !focus;
      root.add(bar.group);
      bar.setFillRatio(0.35);
      root.position.set(w.x, w.y, w.z);
      this.scene.add(root);
      const vis = { root, tower, bar };
      this.defenseRoots.set(d.id, vis);
      if (focus) continue;
      syncInkVeilAuraForDefense(
        vis,
        d,
        this.doc,
        disposeObject3DTree,
        this.getFxTimeSec(),
      );
    }
    this.vibrationRipples.commitEmitters();
  }

  private placeEnemies(): void {
    const positions: [number, number][] = [
      [18, 17],
      [21, 17],
      [24, 17],
    ];
    for (let i = 0; i < ENEMY_TYPES.length; i++) {
      const t = ENEMY_TYPES[i]!;
      const [gx, gz] = positions[i]!;
      const { root, hpBarY, model, motion, spriteBillboard } = createEnemyVisual(
        t,
        this.entitySpriteAtlas,
        this.razoreelTextures,
        this.abyssalColossusTextures,
        this.enemyModels,
      );
      this.cartoonOutline.apply(root);
      if (model) this.enemyModelInstances.push({ model, motion });
      if (t === "razoreel") {
        this.razoreelShowcaseSprite = spriteBillboard ?? null;
      } else if (t === "abyssal_colossus") {
        this.abyssalColossusShowcaseSprite = spriteBillboard ?? null;
      }
      const w = worldFromGrid(gx, gz, this.doc, model ? MAP_TILE_SURFACE_Y : 0);
      root.position.set(w.x, w.y, w.z);
      this.scene.add(root);
      const bar = makeBarBillboard(0.5, 0.07, 0x1a2230, 0x39ff6e);
      bar.group.position.set(0, hpBarY, 0);
      root.add(bar.group);
      bar.setFillRatio(0.75);
      this.enemyBars.push(bar.group);
    }
  }

  private setupFxSamples(): void {
    const doc = this.doc;

    const a = worldFromGrid(18, 14, doc, 0.6);
    const b = worldFromGrid(22, 14, doc, 0.6);
    const c = worldFromGrid(20, 14, doc, 0.6);
    const chain = createArcSpineLightningLine(
      [a, c, b],
      COLORS.chainLightningPrimary,
      COLORS.chainLightningBounce,
    );
    const chainMat = chain.material as THREE.ShaderMaterial;
    chainMat.uniforms.uFade.value = 1;
    this.scene.add(chain);
    this.chainLines.push({ obj: chain, mat: chainMat });

    for (const d of doc.defenses) {
      if (d.type !== "tideheart_laser") continue;
      const visual = this.defenseRoots.get(d.id)?.tower;
      const tower = visual instanceof TideheartLaserTower ? visual : undefined;
      const [gx, gz] = d.position;
      tower?.aimAt(worldFromGrid(gx + 6, gz, doc, 0.6), true);
      for (let i = 0; i < d.level; i++) {
        const mesh = new TideheartLaserBeam(d.level);
        this.scene.add(mesh);
        this.tideheartBeams.push({
          mesh, tower, emitterIndex: i,
          start: worldFromGrid(gx, gz, doc, 0.6),
          end: worldFromGrid(gx + 6, gz + (i - (d.level - 1) / 2) * 1.4, doc, 0.6),
        });
      }
    }

    ensureBubbleProjectilePool(
      this.bubbleProjectileGroup,
      this.bubbleProjectilePool,
      this.bubbleShotgunBase.length,
    );
    syncBubbleProjectileMeshes(
      this.bubbleProjectilePool,
      this.buildBubbleShotgunProjectiles(),
      doc,
      this.getFxTimeSec(),
    );

    const sdx = BUBBLE_SHOTGUN_AIM[0] - BUBBLE_SHOTGUN_TOWER[0];
    const sdz = BUBBLE_SHOTGUN_AIM[1] - BUBBLE_SHOTGUN_TOWER[1];
    const slen = Math.hypot(sdx, sdz) || 1;
    const sux = sdx / slen;
    const suz = sdz / slen;
    const bubbleColumnEvent: BubbleColumnFxEvent = {
      preset: "bubble_shotgun_impact",
      seed: 0x5f356495,
      from: [BUBBLE_SHOTGUN_AIM[0], BUBBLE_SHOTGUN_AIM[1]],
      to: [
        BUBBLE_SHOTGUN_AIM[0] + sux * BUBBLE_COLUMN_VEL_TILES,
        BUBBLE_SHOTGUN_AIM[1] + suz * BUBBLE_COLUMN_VEL_TILES,
      ],
      axis: "segment",
      splash: false,
    };
    spawnBubbleColumns(
      [bubbleColumnEvent],
      doc,
      this.bubbleColumnGroup,
      this.bubbleColumnActive,
      this.bubbleColumnFreePool,
    );
    spawnBubblePopRings(
      [
        {
          gx: BUBBLE_SHOTGUN_AIM[0],
          gz: BUBBLE_SHOTGUN_AIM[1],
          splash: false,
        },
      ],
      doc,
      this.scene,
      this.bubblePopRings,
    );

    const cannonSamples: CannonProjectileState[] = [
      {
        gx: 24,
        gz: 8,
        vgx: 0,
        vgz: 1,
        defenseId: "showcase_current_cannon",
        targetEnemyId: "showcase_dummy",
        level: 2,
        traveled: 1.4,
        timeAlive: 0.9,
        flightLengthProgress: 0.68,
      },
    ];
    ensureCannonProjectilePool(
      this.cannonProjectileGroup,
      this.cannonProjectilePool,
      cannonSamples.length,
    );
    syncCannonProjectileMeshes(
      this.cannonProjectilePool,
      cannonSamples,
      doc,
      this.getFxTimeSec(),
    );

    spawnCannonBlastDecals(
      [{ gx: 16, gz: 10, radiusTiles: 2.2 }],
      doc,
      this.scene,
      this.cannonBlastDecals,
    );
    spawnCannonColumnHits(
      [{ gx: 14, gz: 10, fromGx: 14, fromGz: 4 }],
      doc,
      this.cannonColumnGroup,
      this.cannonColumnHits,
      this.getFxTimeSec(),
    );

    spawnArcSpineHitSparkles(
      20,
      12,
      doc,
      this.scene,
      this.arcSpineSparkles,
      1,
    );
  }

  private buildBubbleShotgunProjectiles(): BubbleProjectileState[] {
    const tick = this.fxTick;
    if (tick > BUBBLE_SHOTGUN_FLIGHT_END_TICK) {
      return [];
    }
    const flightT = Math.min(1, tick / BUBBLE_SHOTGUN_FLIGHT_END_TICK);
    const dist = this.bubbleShotgunFlightDist * flightT;
    const sx = BUBBLE_SHOTGUN_TOWER[0];
    const sz = BUBBLE_SHOTGUN_TOWER[1];
    return this.bubbleShotgunBase.map((p) => ({
      ...p,
      traveled: dist,
      gx: sx + p.vgx * dist,
      gz: sz + p.vgz * dist,
    }));
  }

  private bubbleShotgunImpactU(): number {
    return Math.max(
      0,
      (this.fxTick - BUBBLE_SHOTGUN_FLIGHT_END_TICK) /
        (1 - BUBBLE_SHOTGUN_FLIGHT_END_TICK),
    );
  }

  private frame(animationTime: number): void {
    this.vibrationRipples.update(animationTime);
    if (this.focusVibrationZone) {
      for (const { tower } of this.defenseRoots.values()) {
        if (tower instanceof VibrationZoneTower) tower.updateMotion(animationTime);
      }
      this.seabedMat.uniforms.uTime.value = animationTime;
      this.orbitControls.update();
      this.cartoonOutline.render(this.renderer, this.scene, this.camera);
      return;
    }
    const t = this.getFxTimeSec();

    this.seabedMat.uniforms.uTime.value = t;
    this.decorationMotion.update(animationTime);

    for (const c of this.chainLines) {
      c.mat.uniforms.uTime.value = t;
      c.mat.uniforms.uFade.value = 1;
    }

    syncBubbleProjectileMeshes(
      this.bubbleProjectilePool,
      this.buildBubbleShotgunProjectiles(),
      this.doc,
      t,
    );

    const bubbleImpactU = this.bubbleShotgunImpactU();
    const popDur = getBubbleAttackFxTuning().popDuration;
    for (const a of this.bubbleColumnActive) {
      const showColumn = bubbleImpactU > 0.02;
      a.points.visible = showColumn;
      a.age = bubbleImpactU * a.duration * 0.999;
    }
    updateBubbleColumns(
      this.bubbleColumnGroup,
      this.bubbleColumnActive,
      this.bubbleColumnFreePool,
      0,
      t,
    );
    for (const r of this.bubblePopRings) {
      r.age = bubbleImpactU * popDur * 0.999;
      r.mesh.visible = bubbleImpactU > 0.001;
    }
    updateBubblePopRings(this.bubblePopRings, 0, this.scene);

    const cannonSamples: CannonProjectileState[] = [
      {
        gx: 24,
        gz: 8,
        vgx: 0,
        vgz: 1,
        defenseId: "showcase_current_cannon",
        targetEnemyId: "showcase_dummy",
        level: 2,
        traveled: 1.4 + Math.sin(t * 1.8) * 0.04,
        timeAlive: 0.9,
        flightLengthProgress: 0.55 + this.fxTick * 0.25,
      },
    ];
    syncCannonProjectileMeshes(
      this.cannonProjectilePool,
      cannonSamples,
      this.doc,
      t,
    );

    for (const d of this.cannonBlastDecals) {
      d.age = this.fxTick * d.duration * 0.999;
    }
    updateCannonBlastDecals(this.cannonBlastDecals, 0, this.scene, t);

    for (const x of this.cannonColumnHits) {
      x.age = this.fxTick * x.duration * 0.999;
    }
    updateCannonColumnHits(
      this.cannonColumnHits,
      0,
      this.cannonColumnGroup,
      t,
    );

    for (const b of this.arcSpineSparkles) {
      b.t = Math.max(
        1e-6,
        (1 - this.fxTick) * ARC_SPINE_SPARKLE_BURST_DURATION_SEC,
      );
    }
    updateArcSpineHitSparkles(this.arcSpineSparkles, 0, this.scene);

    for (const g of this.enemyBars) {
      g.quaternion.copy(this.camera.quaternion);
    }
    const fxT = this.getFxTimeSec();
    {
      const ang = fxT * 0.5;
      const dir = { dx: Math.cos(ang), dz: Math.sin(ang) };
      for (const { model, motion } of this.enemyModelInstances) {
        faceEnemyModel(model, dir);
        if (motion) seekEnemyModelMotion(motion, animationTime);
      }
      updateRazoreelWalkSprite(
        this.razoreelShowcaseSprite ?? undefined,
        dir,
        this.camera,
        fxT,
      );
      updateAbyssalColossusWalkSprite(
        this.abyssalColossusShowcaseSprite ?? undefined,
        dir,
        this.camera,
        fxT,
      );
    }
    const tideheartAge = this.fxTick * TIDEHEART_BEAM_FX_DURATION * 1.35;
    for (const d of this.doc.defenses) {
      const vis = this.defenseRoots.get(d.id);
      if (!vis) continue;
      vis.bar.group.quaternion.copy(this.camera.quaternion);
      if (vis.tower instanceof ArcSpineTower) {
        vis.tower.updateMotion(animationTime, this.fxTick, false);
      } else if (vis.tower instanceof BubbleShotgunTower) {
        const age = this.fxTick * fireIntervalFor(d.type, d.level);
        vis.tower.updateMotion(animationTime, this.fxTick, animationTime - age);
        vis.bar.setFillRatio(1 - this.fxTick);
      } else if (vis.tower instanceof TideheartLaserTower) {
        const ready = Math.min(1, tideheartAge / fireIntervalFor(d.type, d.level));
        vis.tower.updateMotion(animationTime, 0, ready, false, tideheartAge);
        vis.bar.setFillRatio(1 - ready);
      } else if (vis.tower instanceof VibrationZoneTower) {
        vis.tower.updateMotion(animationTime);
      } else if (vis.tower instanceof THREE.Sprite) {
        vis.tower.material.color.setRGB(1, 1, 1);
      } else if (vis.tower instanceof THREE.Mesh) {
        const mat = vis.tower.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.22;
      }
      syncInkVeilAuraForDefense(vis, d, this.doc, disposeObject3DTree, t);
    }

    this.orbitControls.update();
    const beamFade = 1 - THREE.MathUtils.smoothstep(tideheartAge / TIDEHEART_BEAM_FX_DURATION, 0.52, 1);
    for (const beam of this.tideheartBeams) {
      beam.tower?.writeEmitterPosition(beam.emitterIndex, beam.start);
      beam.mesh.update(beam.start, beam.end, this.camera, t, beamFade);
    }
    this.cartoonOutline.render(this.renderer, this.scene, this.camera);
  }
}
