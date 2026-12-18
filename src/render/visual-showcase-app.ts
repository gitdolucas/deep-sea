import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { MapDocument } from "../game/map-types.js";
import type { BubbleColumnFxEvent } from "../game/bubble-column-fx-events.js";
import type { BubblePopFx, BubbleProjectileState } from "../game/bubble-projectiles.js";
import { spawnBubbleVolley } from "../game/bubble-projectiles.js";
import { attackRangeTiles, auraRadiusTiles, fireIntervalFor } from "../game/damage-resolver.js";
import { sampleCannonFlight, spawnCannonProjectile, type CannonProjectileState } from "../game/cannon-projectiles.js";
import type { DefenseLevel, EnemyTypeKey, GridPos } from "../game/types.js";
import { CANNON_FIELD, CANNON_FIELD_FADE_SEC, VIBRATION_PULSE } from "../game/combat-balance.js";
import { vibrationCooldownRemainingSec } from "../game/vibration-pulses.js";
import type { CannonFieldState } from "../game/cannon-field.js";
import { cannonDnaHelixTuning } from "./cannon-dna-helix-tuning.js";
import { validateMapDocument } from "../game/map-validation.js";
import {
  buildMapBoard,
  createMapGroundFog,
  createMapGroundGrid,
  createPathCellMesh,
  MAP_SAND_SURFACE_Y,
  MAP_TILE_SURFACE_Y,
  type MapBoard,
  type PathCellMaterialKey,
  worldFromGrid,
} from "./board.js";
import { buildDecorationsGroup } from "./decorations.js";
import { ActorSeeThroughPreview } from "./actor-see-through-preview.js";
import type { SeeThroughTarget } from "./actor-see-through.js";
import { CartoonOutline } from "./cartoon-outline.js";
import type { CitadelModels } from "./citadel-models.js";
import { createDecorationMotion, type DecorationMotion } from "./decoration-motion.js";
import type { MapTileModels } from "./map-tile-models.js";
import { createSeabedOverlay } from "./seabed-overlay.js";
import { COLORS, MAP_STONE_BORDER_WIDTH, TIDEHEART_BEAM_FX_DURATION } from "./constants.js";
import {
  createDefenseTowerMesh,
  DEFENSE_TOWER_ANCHOR_Y,
  type DefenseTowerVisual,
} from "./defense-tower-visuals.js";
import type { BubbleShotgunModels } from "./bubble-shotgun-models.js";
import { BubbleShotgunTower } from "./bubble-shotgun-tower.js";
import type { CurrentCannonModels } from "./current-cannon-models.js";
import { CurrentCannonTower } from "./current-cannon-tower.js";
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
  type EnemyModels,
} from "./enemy-models.js";
import { createEnemyVisual, poseEnemyFloat, type EnemyVisualBuild } from "./enemy-visuals.js";
import { EnemyDazeFx } from "./enemy-daze-fx.js";
import { BubbleAttackFx } from "./bubble-attack-fx.js";
import { bubbleAttackFxTuning } from "./bubble-attack-fx-tuning.js";
import { bubbleColumnFxTuning } from "./bubble-column-fx-tuning.js";
import { CannonAttackFx } from "./cannon-attack-fx.js";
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
import { VibrationDazePreview } from "./vibration-daze-preview.js";
import { createVibrationLedgePreview, type VibrationLedgeOptions } from "./vibration-ledge-preview.js";
import { registerVisualShowcaseRuntime } from "./visual-showcase-runtime.js";
import { getShowcaseFxLoopSeconds } from "./visual-showcase-tuning.js";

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
          !obj.geometry.userData.sharedCurrentCannonModel &&
          !obj.geometry.userData.sharedTideheartLaserModel &&
          !obj.geometry.userData.sharedVibrationZoneModel) obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else (mat as THREE.Material).dispose();
    }
  });
}

const ENEMY_GALLERY = [
  ["skeleton_corsair", 12, 17],
  ["abyssal_captain", 15, 17],
  ["stoneclaw", 18, 17],
  ["razoreel", 21, 17],
  ["abyssal_colossus", 24, 17],
] as const satisfies readonly [EnemyTypeKey, number, number][];

const PATH_GALLERY_KINDS: readonly PathCellMaterialKey[] = [
  "empty",
  "straight",
  "corner",
  "end",
  "tee",
  "cross",
];

const BUBBLE_SHOTGUN_FLIGHT_END_TICK = 0.55;
const BUBBLE_DEMO_TRAVEL = 3.65;
const BUBBLE_IMPACT_AXIS_TILES = 0.4;

type BubbleDemo = {
  projectiles: BubbleProjectileState[];
  shot: BubbleColumnFxEvent;
  hit: BubbleColumnFxEvent;
  pop: BubblePopFx;
  muzzle?: THREE.Vector3;
};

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
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly enemyDaze = new EnemyDazeFx(this.scene);
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mount: HTMLElement;
  /** Single scrub control for all VFX / shader time (0 = start of loop, 1 = end). */
  /** Default highlights Bubble Shotgun mid-flight (volley visible before impact at ~0.55). */
  private fxTick = 0.18;
  private readonly orbitControls: OrbitControls;
  private readonly seabedMat: THREE.ShaderMaterial;
  private readonly decorationMotion: DecorationMotion;
  private readonly abortController = new AbortController();
  private readonly bubbleFx: BubbleAttackFx;
  private readonly bubbleDemos: BubbleDemo[] = [];
  private readonly bubbleMuzzles = new WeakMap<BubbleProjectileState, THREE.Vector3>();
  private readonly cannonFx: CannonAttackFx;
  private readonly cannonDemos = new Map<DefenseLevel, { shot: CannonProjectileState; field: CannonFieldState }>();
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
  private readonly enemies: { type: EnemyTypeKey; visual: EnemyVisualBuild; bar: THREE.Group }[] = [];
  private readonly entitySpriteAtlas: EntitySpriteAtlas | null;
  private readonly razoreelTextures: RazoreelSpriteTextures | null;
  private readonly abyssalColossusTextures: AbyssalColossusSpriteTextures | null;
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
  private readonly vibrationLedge?: ReturnType<typeof createVibrationLedgePreview>;
  private readonly vibrationDaze?: VibrationDazePreview;
  private readonly seeThroughPreview?: ActorSeeThroughPreview;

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
    private readonly currentCannonModels?: CurrentCannonModels,
    private readonly focusVibrationZone = false,
    ledgeWall?: THREE.Group,
    ledgeOptions: VibrationLedgeOptions = {},
    private readonly seeThroughWall?: THREE.Group,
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

    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: !!seeThroughWall });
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

    this.scene.add(createMapGroundGrid(doc));

    const seabed = createSeabedOverlay(doc);
    this.seabedMat = seabed.material;
    this.scene.add(seabed.mesh);

    this.bubbleFx = new BubbleAttackFx(this.scene, doc);
    this.cannonFx = new CannonAttackFx(this.scene, doc);

    this.wireFxTickControls();

    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 200);
    this.camera.position.set(10, 16, 14);
    const cameraTarget = new THREE.Vector3(8, 0, 6);
    let vibrationCenter: THREE.Vector3 | undefined;
    if (seeThroughWall) {
      cameraTarget.set(0, 0.45, -0.45);
      this.camera.position.copy(cameraTarget).add(new THREE.Vector3(1.5, 6.8, 13.8));
    } else if (focusVibrationZone) {
      const middle = doc.defenses.find((d) => d.type === "vibration_zone" && d.level === 2);
      if (middle) {
        cameraTarget.copy(worldFromGrid(middle.position[0], middle.position[1], doc, 0));
        vibrationCenter = cameraTarget.clone();
        this.camera.position.copy(cameraTarget).add(new THREE.Vector3(-4.8, 5.35, 0));
        if (ledgeWall) {
          this.vibrationLedge = createVibrationLedgePreview(vibrationCenter, ledgeWall, mapTileModels, ledgeOptions);
          this.scene.add(this.vibrationLedge.root);
          const tall = ledgeOptions.height === 2;
          cameraTarget.add(new THREE.Vector3(1.4, tall ? 0.95 : 0.5, 0));
          this.camera.position.copy(cameraTarget).add(tall ? new THREE.Vector3(-6.4, 5.2, 4.2) : new THREE.Vector3(-5.8, 4.7, 3.8));
        }
      }
    }
    this.camera.lookAt(cameraTarget);
    if (focusVibrationZone || seeThroughWall) this.onResize();

    this.orbitControls = new OrbitControls(
      this.camera,
      this.renderer.domElement,
    );
    this.orbitControls.target.copy(cameraTarget);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enableRotate = !!seeThroughWall;
    this.orbitControls.mouseButtons.LEFT = seeThroughWall ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    this.orbitControls.touches.ONE = seeThroughWall ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
    this.orbitControls.screenSpacePanning = true;
    this.orbitControls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.orbitControls.minDistance = 4;
    this.orbitControls.maxDistance = 72;
    this.orbitControls.update();
    this.orbitControls.saveState();

    if (seeThroughWall) {
      this.placeDefensesFromMap();
      const friendlies: SeeThroughTarget[] = [];
      if (this.board.citadel.model) friendlies.push({ root: this.board.citadel.model });
      for (const { tower, bar } of this.defenseRoots.values()) {
        bar.group.visible = false;
        friendlies.push({ root: tower });
      }
      this.seeThroughPreview = new ActorSeeThroughPreview(this.scene, seeThroughWall, mapTileModels, this.cartoonOutline,
        friendlies, (type, armored) => createEnemyVisual(type, this.entitySpriteAtlas, this.razoreelTextures,
          this.abyssalColossusTextures, this.enemyModels, armored));
      this.wireSeeThroughControls(this.seeThroughPreview);
    } else if (focusVibrationZone) {
      this.placeDefensesFromMap(vibrationCenter ?? cameraTarget);
      const ledge = this.vibrationLedge;
      const zones = doc.defenses.filter((defense) => defense.type === "vibration_zone" && this.defenseRoots.has(defense.id)).map((defense) => {
        const position = this.defenseRoots.get(defense.id)!.root.position;
        return { ...defense, position: [position.x, position.z] as GridPos, elevation: ledge?.gongElevation ?? 0 };
      });
      this.vibrationDaze = new VibrationDazePreview(this.scene, zones, this.enemyDaze, (enemyType) => {
        const visual = createEnemyVisual(enemyType, this.entitySpriteAtlas, this.razoreelTextures,
          this.abyssalColossusTextures, this.enemyModels, true, "standard", enemyType === "razoreel");
        this.cartoonOutline.apply(visual.root);
        return visual;
      }, ledge ? [
        { waypoints: ledge.edgeLane, surfaceY: ledge.edgeSurfaceY, elevation: ledge.edgeElevation, onStun: ledge.relayEdgeStun },
        { waypoints: ledge.lowerLane, surfaceY: MAP_TILE_SURFACE_Y, elevation: 0, enemyType: "razoreel" },
      ] : undefined);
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
    for (const { visual } of this.enemies) {
      releaseEnemyModel(visual.model, visual.motion);
    }
    this.orbitControls.dispose();
    for (const beam of this.tideheartBeams) beam.mesh.dispose();
    this.bubbleFx.dispose();
    this.cannonFx.dispose();
    for (const { tower } of this.defenseRoots.values()) {
      if (tower instanceof TideheartLaserTower || tower instanceof VibrationZoneTower || tower instanceof CurrentCannonTower) {
        disposeObject3DTree(tower);
      }
    }
    this.decorationMotion.dispose();
    this.vibrationRipples.dispose();
    this.vibrationDaze?.dispose();
    this.enemyDaze.dispose();
    this.vibrationLedge?.dispose();
    this.seeThroughPreview?.dispose();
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
    if (this.focusVibrationZone || this.seeThroughWall) this.camera.zoom = Math.min(1, this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private wireSeeThroughControls(preview: ActorSeeThroughPreview): void {
    const ac = { signal: this.abortController.signal };
    const effect = document.querySelector<HTMLButtonElement>("#showcaseSeeThroughToggle");
    const pause = document.querySelector<HTMLButtonElement>("#showcaseSeeThroughPause");
    const reset = document.querySelector<HTMLButtonElement>("#showcaseSeeThroughReset");
    effect?.addEventListener("click", () => {
      preview.enabled = !preview.enabled;
      effect.setAttribute("aria-pressed", String(preview.enabled));
      effect.textContent = preview.enabled ? "See-through on" : "See-through off";
    }, ac);
    pause?.addEventListener("click", () => {
      preview.paused = !preview.paused;
      pause.setAttribute("aria-pressed", String(preview.paused));
      pause.textContent = preview.paused ? "Resume" : "Pause";
    }, ac);
    reset?.addEventListener("click", () => this.orbitControls.reset(), ac);
    for (const button of [effect, pause, reset]) if (button) button.disabled = false;
  }

  private placePathCellGallery(): void {
    const doc = this.doc;
    let gx = 1;
    // Keep the reference meshes on the outer sand band, clear of the animated map tiles.
    const gz = doc.gridSize[1] + MAP_STONE_BORDER_WIDTH;
    for (const kind of PATH_GALLERY_KINDS) {
      const mesh = createPathCellMesh(kind);
      const w = worldFromGrid(gx, gz, doc, MAP_SAND_SURFACE_Y);
      mesh.position.set(w.x, w.y + mesh.position.y, w.z);
      this.scene.add(mesh);
      gx += 2;
    }
  }

  private placeDefensesFromMap(focus?: THREE.Vector3): void {
    this.vibrationRipples.beginEmitters();
    for (const d of this.doc.defenses) {
      if (focus && d.type !== "vibration_zone") continue;
      if (this.vibrationLedge && d.level !== 3) continue;
      const w = worldFromGrid(
        d.position[0],
        d.position[1],
        this.doc,
        DEFENSE_TOWER_ANCHOR_Y,
      );
      if (focus) {
        if (this.vibrationLedge) {
          const gong = this.vibrationLedge.gongPosition;
          w.set(gong.x, DEFENSE_TOWER_ANCHOR_Y + gong.y, gong.z);
        } else {
          w.x = focus.x;
          w.z = focus.z + (d.level - 2) * 2.7;
        }
      }
      if (d.type === "vibration_zone" && this.vibrationLedge?.groundReachable !== false) {
        this.vibrationRipples.addEmitter(w.x, w.z, auraRadiusTiles(d.type, d.level), this.vibrationLedge?.groundDelaySec ?? 0);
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
        this.currentCannonModels,
      );
      this.cartoonOutline.apply(tower);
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
      bar.group.visible = !focus || d.type === "vibration_zone";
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
    for (const [type, gx, gz] of ENEMY_GALLERY) {
      const visual = createEnemyVisual(
        type,
        this.entitySpriteAtlas,
        this.razoreelTextures,
        this.abyssalColossusTextures,
        this.enemyModels,
      );
      this.cartoonOutline.apply(visual.root);
      const w = worldFromGrid(gx, gz, this.doc, visual.model ? MAP_TILE_SURFACE_Y : 0);
      visual.root.position.copy(w);
      this.scene.add(visual.root);
      const bar = makeBarBillboard(0.5, 0.07, 0x1a2230, 0x39ff6e);
      visual.root.add(bar.group);
      bar.setFillRatio(0.75);
      this.enemies.push({ type, visual, bar: bar.group });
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

    for (const defense of doc.defenses) {
      if (defense.type !== "bubble_shotgun") continue;
      const [gx, gz] = defense.position;
      const target: GridPos = [gx - BUBBLE_DEMO_TRAVEL, gz];
      const seed = Math.imul(defense.level, 0x9e3779b9) >>> 0;
      const projectiles = spawnBubbleVolley(defense.position, target, defense.level, seed);
      const tower = this.defenseRoots.get(defense.id)?.tower;
      const nozzle = tower instanceof BubbleShotgunTower
        ? tower.attack(0, defense.position, target)
        : undefined;
      if (nozzle) {
        projectiles.forEach((p, i) => this.bubbleMuzzles.set(p, nozzle.spread[i] ?? nozzle.center));
      }
      const splash = defense.level === 3;
      this.bubbleDemos.push({
        projectiles,
        muzzle: nozzle?.center,
        shot: {
          preset: "bubble_shotgun_muzzle", seed,
          from: defense.position, to: target, axis: "segment", splash: false,
        },
        hit: {
          preset: "bubble_shotgun_impact", seed,
          from: target, to: [target[0] - BUBBLE_IMPACT_AXIS_TILES, target[1]], axis: "segment", splash,
        },
        pop: { gx: target[0], gz: target[1], splash },
      });
    }

    for (const cannon of doc.defenses) {
      if (cannon.type !== "current_cannon") continue;
      const range = attackRangeTiles(cannon.type, cannon.level);
      const landing: GridPos = [cannon.position[0] + range - 1, cannon.position[1] + 1];
      this.cannonDemos.set(cannon.level, {
        shot: spawnCannonProjectile(cannon.position, landing, cannon.level, cannon.id),
        field: { center: landing, level: cannon.level, ageSec: 0 },
      });
      const tower = this.defenseRoots.get(cannon.id)?.tower;
      if (tower instanceof CurrentCannonTower) tower.aimAt(cannon.position, landing);
    }

    spawnArcSpineHitSparkles(
      20,
      12,
      doc,
      this.scene,
      this.arcSpineSparkles,
      1,
    );
  }

  private updateBubbleDemo(time: number): void {
    const flight = this.fxTick < BUBBLE_SHOTGUN_FLIGHT_END_TICK;
    const flightProgress = Math.min(1, this.fxTick / BUBBLE_SHOTGUN_FLIGHT_END_TICK);
    const impactProgress = THREE.MathUtils.clamp(
      (this.fxTick - BUBBLE_SHOTGUN_FLIGHT_END_TICK) / (1 - BUBBLE_SHOTGUN_FLIGHT_END_TICK),
      0,
      1,
    );
    this.bubbleFx.clearTransientEffects();
    const projectiles: BubbleProjectileState[] = [];
    for (const demo of this.bubbleDemos) {
      if (flight) {
        for (const p of demo.projectiles) {
          p.traveled = BUBBLE_DEMO_TRAVEL * flightProgress;
          p.gx = p.origin[0] + p.vgx * p.traveled;
          p.gz = p.origin[1] + p.vgz * p.traveled;
          projectiles.push(p);
        }
        const fireAge = flightProgress * 0.64;
        this.bubbleFx.spawnColumns([demo.shot], time - fireAge, () => demo.muzzle);
      } else if (impactProgress < 1) {
        const plume = demo.hit.splash ? bubbleColumnFxTuning.impactSplash : bubbleColumnFxTuning.impact;
        const popDuration = demo.pop.splash ? bubbleAttackFxTuning.splashPopDuration : bubbleAttackFxTuning.popDuration;
        this.bubbleFx.spawnColumns([demo.hit], time - impactProgress * plume.duration);
        this.bubbleFx.spawnPops([demo.pop], time - impactProgress * popDuration);
      }
    }
    this.bubbleFx.syncProjectiles(projectiles, time, this.bubbleMuzzles);
    this.bubbleFx.update(time);
  }

  private frame(animationTime: number): void {
    if (this.seeThroughPreview) {
      this.orbitControls.update();
      const time = this.seeThroughPreview.update(animationTime, this.camera);
      this.seabedMat.uniforms.uTime.value = time;
      this.decorationMotion.update(time);
      for (const { tower } of this.defenseRoots.values()) {
        if (tower instanceof ArcSpineTower) tower.updateMotion(time, 1, false);
        else if (tower instanceof BubbleShotgunTower) tower.updateMotion(time, 1);
        else if (tower instanceof TideheartLaserTower) tower.updateMotion(time, 0, 1, false);
      }
      this.cartoonOutline.render(this.renderer, this.scene, this.camera);
      return;
    }
    const vibrationTime = this.vibrationDaze?.update(animationTime) ?? animationTime;
    this.vibrationRipples.update(vibrationTime, true, this.reduceMotion ? undefined : this.board);
    this.vibrationLedge?.update(vibrationTime, !this.reduceMotion);
    if (this.focusVibrationZone) {
      for (const { tower, bar } of this.defenseRoots.values()) {
        if (tower instanceof VibrationZoneTower) {
          tower.updateMotion(vibrationTime);
          bar.group.position.y = tower.getCooldownBarLocalY();
        }
        bar.setFillRatio(vibrationCooldownRemainingSec(vibrationTime) / VIBRATION_PULSE.cycleSec);
        bar.group.quaternion.copy(this.camera.quaternion);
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

    this.updateBubbleDemo(t);

    const cannonDemo = this.cannonDemos.get(cannonDnaHelixTuning.previewLevel);
    if (cannonDemo) {
      const { shot, field } = cannonDemo;
      const impactTick = 0.40;
      if (this.fxTick < impactTick) {
        sampleCannonFlight(shot, this.fxTick / impactTick * shot.flightSec);
        this.cannonFx.sync([shot], []);
      } else {
        const duration = CANNON_FIELD[field.level].durationSec + CANNON_FIELD_FADE_SEC;
        field.ageSec = (this.fxTick - impactTick) / (1 - impactTick) * duration;
        this.cannonFx.sync([], [field]);
      }
    }

    for (const b of this.arcSpineSparkles) {
      b.t = Math.max(
        1e-6,
        (1 - this.fxTick) * ARC_SPINE_SPARKLE_BURST_DURATION_SEC,
      );
    }
    updateArcSpineHitSparkles(this.arcSpineSparkles, 0, this.scene);

    const enemyAngle = t * 0.5;
    const enemyDirection = { dx: Math.cos(enemyAngle), dz: Math.sin(enemyAngle) };
    for (const { type, visual, bar } of this.enemies) {
      if (!visual.motion?.colossus) poseEnemyFloat(visual, type, animationTime);
      bar.position.copy(visual.body.position).y += visual.hpBarY;
      bar.quaternion.copy(this.camera.quaternion);
      if (visual.model) {
        faceEnemyModel(visual.model, enemyDirection);
        if (visual.motion) seekEnemyModelMotion(visual.motion, animationTime);
      } else if (type === "razoreel") {
        updateRazoreelWalkSprite(visual.spriteBillboard, enemyDirection, this.camera, t);
      } else if (type === "abyssal_colossus") {
        updateAbyssalColossusWalkSprite(visual.spriteBillboard, enemyDirection, this.camera, t);
      }
      this.enemyDaze.record(visual, type, animationTime);
    }
    this.enemyDaze.commit();
    const tideheartAge = this.fxTick * TIDEHEART_BEAM_FX_DURATION * 1.35;
    for (const d of this.doc.defenses) {
      const vis = this.defenseRoots.get(d.id);
      if (!vis) continue;
      vis.bar.group.quaternion.copy(this.camera.quaternion);
      if (d.type === "vibration_zone") {
        vis.bar.setFillRatio(vibrationCooldownRemainingSec(animationTime) / VIBRATION_PULSE.cycleSec);
      }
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
        vis.bar.group.position.y = vis.tower.getCooldownBarLocalY();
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
