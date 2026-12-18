import * as THREE from "three";
import Stats from "stats.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ENEMY_VARIANTS, type EnemyVariantKey } from "../game/enemy-variants.js";
import type { MapDocument } from "../game/map-types.js";
import { defenseCoverageAt, defenseEngagementRadius, SIGHT_HEIGHT, usesTerrainLineOfSight } from "../game/defense-coverage.js";
import { terrainHeightAt, terrainHeightBounds, terrainImpactFraction, terrainSlopeAt } from "../game/map-terrain.js";
import { TerrainDither } from "./terrain-dither.js";
import { addRouteCoverage, ArcBlockedHopsPreview } from "./route-coverage-preview.js";
import type { TutorialObjective } from "../game/tutorial-objectives.js";
import type { EnemyKill, KillShellPop } from "../game/kill-shell-pop.js";
import { GameSession, type DefenseAction, type GameOutcome, type MatchStats } from "../game/game-session.js";
import { AREA_SUPPLY_RADIUS_TILES, isInSupplyArea, type AreaSupplyCardId, type SupplyCardId, type SupplyCardImpact } from "../game/supply-cards.js";
import type { CampaignSupplies, MissionShellReward } from "./campaign-supplies.js";
import { SupplyCardsUi } from "./supply-cards-ui.js";
import { ARMOR_BAR_RETRACT_SEC, SUPPLY_FX_COLORS, SupplyCardFx, iceSlipAngle, realignIceSlipYaw } from "./supply-card-fx.js";
import {
  DefenseController,
  arcSpineChainSearchRadius,
} from "../game/defense-controller.js";
import {
  attackRangeTiles,
  auraRadiusTiles,
  fireIntervalFor,
  primaryDamageFor,
  type TowerHitRecord,
} from "../game/damage-resolver.js";
import { INK_CITADEL_DAMAGE_MULT, VIBRATION_SLOW } from "../game/combat-balance.js";
import {
  ARMORY_DEFENSE_ORDER,
  buildCostL1,
} from "../game/defense-build-costs.js";
import {
  ARMORY_CARD_PERK,
  ARMORY_DISPLAY_NAME,
  ARMORY_ROLE_TAGS,
} from "../game/defense-armory-meta.js";
import {
  buildDefenseUpgradeCompare,
  buildPlacedDefenseTooltipSpec,
  formatTideheartDamageBonus,
} from "../game/placed-defense-tooltip.js";
import { hotbarIndexFromKey } from "../game/hotbar-key.js";
import type {
  DefenseLevel,
  DefenseSnapshot,
  DefenseTypeKey,
  EnemyTypeKey,
  GridPos,
} from "../game/types.js";
import type { WaveFeedbackUiState } from "../game/wave-types.js";
import {
  buildMapBoard,
  createMapGroundFog,
  createMapGroundGrid,
  MAP_SAND_SURFACE_Y,
  MAP_TILE_SURFACE_Y,
  type MapBoard,
  worldFromGrid,
} from "./board.js";
import {
  buildMapBoardIntro,
  stepMapBoardIntro,
  type MapBoardIntroPiece,
} from "./map-board-intro.js";
import {
  playCitadelDestroyedSfx,
  playCombatSfx,
  playDefenseBuySfx,
  playDefenseDetailCloseSfx,
  playDefenseDetailOpenSfx,
  playDefenseUpgradeSfx,
  playMobDieSfx,
  playTileLandSubtle,
  playWaveReleaseSfx,
  prefetchGameSfx,
  shouldPlayCitadelDestroyedSfx,
  type CombatSfxId,
} from "./game-sfx.js";
import { fitPlayableBoardFrame, placementCinematicPivotForCellWorld, playableBoardFramePoints } from "./placement-camera-math.js";
import { TutorialBlockedBeam } from "./tutorial-blocked-beam.js";
import { TutorialCombatLesson } from "./tutorial-combat-lesson.js";
import { TUTORIAL_TIDEHEART_MISSION_ID } from "./tutorial-levels.js";
import { WaveCamera, waveReachableDefenses, type RemainingWavePath, type WaveCameraArea, type WaveCoverageCache } from "./wave-camera.js";
import { TutorialObjectivesUi } from "./tutorial-objectives-ui.js";
import { buildDecorationsGroup } from "./decorations.js";
import { CartoonOutline } from "./cartoon-outline.js";
import { ActorSeeThrough, type SeeThroughTarget } from "./actor-see-through.js";
import type { CitadelModels } from "./citadel-models.js";
import { createDecorationMotion, type DecorationMotion } from "./decoration-motion.js";
import type { MapTileModels } from "./map-tile-models.js";
import { createSeabedOverlay } from "./seabed-overlay.js";
import {
  COLORS,
  MAP_CAMERA_OFFSET,
  MAP_CAMERA_TURN_SEC,
  MAP_BOARD_BORDER_WIDTH,
  MAP_STONE_BORDER_WIDTH,
  campaignAtmosphereFor,
  ARC_SPINE_TIER_FX,
  DAMAGE_POP_DURATION_SEC,
  SHELL_EARN_POP_DURATION_SEC,
  TIDEHEART_BEAM_FX_DURATION,
  TUTORIAL_ARMOR_LESSON,
  TUTORIAL_CITADEL_OPENING,
  TUTORIAL_RANGE_LESSON,
} from "./constants.js";
import { BubbleAttackFx } from "./bubble-attack-fx.js";
import { CannonAttackFx } from "./cannon-attack-fx.js";
import { createArcSpineLightningLine } from "./arc-spine-chain-fx.js";
import type { ArcSpineModels } from "./arc-spine-models.js";
import { ArcSpineTower } from "./arc-spine-tower.js";
import {
  spawnArcSpineHitSparkles,
  updateArcSpineHitSparkles,
  type ArcSpineHitSparkleBurst,
} from "./arc-spine-hit-sparkles.js";
import { TideheartLaserBeam } from "./tideheart-laser-beam-fx.js";
import type { TideheartLaserModels } from "./tideheart-laser-models.js";
import { TideheartLaserTower } from "./tideheart-laser-tower.js";
import { VibrationZoneTower, type VibrationZoneModels } from "./vibration-zone-models.js";
import {
  faceEnemyModel,
  releaseEnemyModel,
  startEnemyModelDeath,
  stepEnemyModelDeath,
  stepEnemyModelMotion,
  type EnemyModelMotion,
  type EnemyModels,
} from "./enemy-models.js";
import {
  createEnemyVisual, enemyAnimationState, poseEnemyCannonDaze, poseEnemyIceStun, poseEnemyOnSlope,
  setEnemyGroundRotation, type EnemyVisualBuild,
} from "./enemy-visuals.js";
import { createPreviewEel } from "./preview-eel.js";
import { startEnemyEntranceVisual, type EnemyEntranceVisual } from "./enemy-entrance-visual.js";
import { COLOSSUS_RIM_EXIT } from "./colossus-climb.js";
import { SPAWN_SHAFT_RADIUS } from "./spawn-shaft.js";
import { EnemyArmorBreakFx } from "./enemy-armor-break-fx.js";
import { EnemyDazeFx } from "./enemy-daze-fx.js";
import {
  type AbyssalColossusSpriteTextures,
  updateAbyssalColossusWalkSprite,
} from "./abyssal-colossus-sprite-textures.js";
import type { EntitySpriteAtlas } from "./entity-sprite-atlas.js";
import type { RazoreelSpriteTextures } from "./razoreel-sprite-textures.js";
import { updateRazoreelWalkSprite } from "./razoreel-sprite-textures.js";
import {
  createDefenseTowerMesh,
  DEFENSE_TOWER_ANCHOR_Y,
  type DefenseTowerVisual,
} from "./defense-tower-visuals.js";
import type { BubbleShotgunModels } from "./bubble-shotgun-models.js";
import { BubbleShotgunTower } from "./bubble-shotgun-tower.js";
import type { CurrentCannonModels } from "./current-cannon-models.js";
import { CurrentCannonTower } from "./current-cannon-tower.js";
import type { CannonProjectileState } from "../game/cannon-projectiles.js";
import type { BubbleProjectileState } from "../game/bubble-projectiles.js";
import { syncInkVeilAuraForDefense } from "./ink-veil-aura.js";
import { VibrationZoneRipples } from "./vibration-zone-ripples.js";
import { EnemyTrails } from "./enemy-trails.js";
import { GAMEPLAY_TIPS } from "./gameplay-tips.js";
import { ArmoryThumbnails } from "./armory-thumbnails.js";
import { DefenseCellUi, usesTargetPriority } from "./defense-cell-ui.js";
import { DefenseLevelMarker, prioritizeActorOverLevelMarkers } from "./defense-level-marker.js";
import { SpawnWavePreview } from "./spawn-wave-preview.js";
import {
  mountDefenseCardIcon,
  mountDefenseInventoryThumb,
} from "./entity-sprite-dom.js";

type BarBillboard = {
  group: THREE.Group;
  fill: THREE.Mesh;
  setFillRatio: (ratio: number) => void;
};

type EnemyDeathVisual = {
  root: THREE.Group;
  body: THREE.Group;
  model: THREE.Group;
  motion: EnemyModelMotion;
  action: THREE.AnimationAction;
  elapsed: number;
  liftY: number;
  liftRotation: THREE.Quaternion;
  floatPosition: THREE.Vector3;
  floatRotation: THREE.Quaternion;
  groundY: number;
  groundRotation: THREE.Quaternion;
};

const DEATH_SETTLE_SECONDS = 0.22;
const NEUTRAL_ENEMY_ROTATION = new THREE.Quaternion();
const ENEMY_BAR_WIDTH = 0.52;
const ENEMY_BAR_HEIGHT = 0.072;
const ENEMY_ARMOR_BAR_OFFSET = 0.11;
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
    if (obj instanceof THREE.Sprite) {
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else (mat as THREE.Material).dispose();
      return;
    }
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.Points
    ) {
      if (!obj.geometry.userData.sharedArcSpineModel &&
          !obj.geometry.userData.sharedBubbleShotgunModel &&
          !obj.geometry.userData.sharedCurrentCannonModel &&
          !obj.geometry.userData.sharedTideheartLaserModel &&
          !obj.geometry.userData.sharedVibrationZoneModel) {
        obj.geometry.dispose();
      }
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else (mat as THREE.Material).dispose();
    }
  });
}

/** Simulation time scale while defense focus UI is active (design: slow tactics). */
const DEFENSE_FOCUS_TICK_SCALE = 0.25;
const SEND_WAVE_SWEEP_SEC = 0.24;

/** User-selectable simulation speeds (real-time factor after focus scale). */
const SIM_TIME_SCALES = [0, 0.15, 0.25, 0.5, 1, 2, 5, 10] as const;
const TUTORIAL_SLOW_SCALE = SIM_TIME_SCALES[1];
const COMBAT_STEP_SEC = 1 / 30;
const MAX_COMBAT_FRAME_SEC = 0.1;
const STONECLAW_WALL_OFFSET = SPAWN_SHAFT_RADIUS - 0.14;
const STONECLAW_RIM_EXIT = SPAWN_SHAFT_RADIUS + 0.06;
const RIM_ROUTE_JOIN_DISTANCE = 1.5;
const MODEL_FROST_GLOW = 0.36;
const FROST_GLOW_ENEMIES = new Set<EnemyTypeKey>(["stoneclaw", "skeleton_corsair", "abyssal_captain"]);
type SimTimeScale = (typeof SIM_TIME_SCALES)[number];

const SIM_TIME_SCALE_SET = new Set<number>(SIM_TIME_SCALES);

function isSimTimeScale(n: number): n is SimTimeScale {
  return SIM_TIME_SCALE_SET.has(n);
}

/**
 * Orthographic zoom while a defense is focused: target zoom = baseZoom / this value
 * (same framing intent as the old perspective FOV halving).
 */
const DEFENSE_FOCUS_FOV_SCALE = 0.5;

/**
 * Fixed ortho zoom targets for hold-to-place preview (independent of zoom before hold).
 * Three.js orthographic: larger value = closer / tighter view.
 * See {@link GameApp.syncDefenseFocusCamera}.
 */
const PLACEMENT_PREVIEW_ORTHO_ZOOM = 8;
/** Touch/pen (mobile): wider framing than mouse — smaller ortho zoom, more board visible. */
const PLACEMENT_PREVIEW_ORTHO_ZOOM_TOUCH = 6;

/** Dwell on a new tile before moving the placement camera (s). */
const PLACEMENT_CELL_DWELL_SEC = 0.3;
/** After camera cruise finishes, wait before accepting another cell change (s). */
const PLACEMENT_POST_CAMERA_SETTLE_SEC = 0.3;
/** Duration of slow pivot cruise between locked placement cells (s). */
const PLACEMENT_CAMERA_CRUISE_DURATION_SEC = 0.75;

/** Vertical half-extent of ortho frustum at zoom=1 (world units); width follows aspect. */
const ORTHO_VIEW_HALF_HEIGHT = 14;

/** Near/far planes for the gameplay orthographic camera. */
const ORTHO_CAMERA_NEAR = 0.1;
const ORTHO_CAMERA_FAR = 200;
const MAP_ROTATION_AXIS = new THREE.Vector3(0, 1, 0);

/** Zoom in limit (larger = closer view). Must be >= placement preview targets. */
const ORTHO_MAX_ZOOM = 20;

const CITADEL_DEFEAT_APPROACH_SEC = 0.55;
const CITADEL_DEFEAT_FRAME_WIDTH = 2.35;
const CITADEL_DEFEAT_FRAME_HEIGHT = 2.65;
const MATCH_STAT_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** NDC margin for map-fit probe (1 = use full view width/height). */
const ORTHO_MAP_FIT_NDC_MARGIN = 0.9;

/** Clearance from the outermost cell center when fitting the map in frame. */
const ORTHO_MAP_FIT_GRID_PAD = 0.72;
/** Show the playable grid and nearby sand at the start of a mission. */
const ORTHO_MAP_START_BORDER_PAD = 5;
const ORTHO_TERRAIN_START_BORDER_PAD = 3;

const ORTHO_MAP_FIT_Z_LO = MAP_SAND_SURFACE_Y;
const ORTHO_MAP_FIT_Z_HI = 2.08;

/** Lowest zoom tried in binary search (wider view numerically in three.js). */
const ORTHO_ZOOM_SEARCH_LO = 0.08;
const ORTHO_ZOOM_SEARCH_HI = 48;
const ORTHO_ZOOM_SEARCH_STEPS = 26;

/** Shrink computed fit slightly so the map is comfortably inside the frame. */
const ORTHO_MAP_FIT_ZOOM_SAFETY = 0.96;

/** Hard floor so computed fit never underflows. */
const ORTHO_MAP_FIT_ABSOLUTE_FLOOR = 0.12;

const WAVE_CAMERA_IDLE_RESUME_MS = 3000;
const MAP_PAN_ZOOM_SENS = 1;
const MAP_TAP_SLOP_PX = 5;
const TOUCH_MAP_TAP_SLOP_PX = 12;

/** Ignore finger pairs closer than this when starting a pinch (px). */
const PINCH_MIN_START_SEP_PX = 8;

/** Exponential smoothing when auto-recentering pan (off-map or zoom-out full frame). */
const MAP_PAN_RECENTER_SMOOTH_RATE = 7;

/** Samples per axis when checking if any map tile lies in the viewport (works at any zoom). */
const MAP_VIEWPORT_TILE_SAMPLES = 24;

/**
 * Exponential smoothing for orbit target + zoom when entering/leaving defense focus.
 * Larger = snappier (still smooth in/out).
 */
const DEFENSE_FOCUS_CAMERA_SMOOTH_RATE = 6.5;

/** Press-hold duration before placement preview zoom (mouse). */
const PLACEMENT_HOLD_SEC_MOUSE = 0.18;
/** Press-hold duration before placement preview zoom (touch/pen — slower for mobile). */
const PLACEMENT_HOLD_SEC_TOUCH = 0.45;
/** Ease rate for placement preview camera (mouse). */
const PLACEMENT_CAMERA_SMOOTH_RATE_MOUSE = 5.2;
/** Ease rate for placement preview camera (touch/pen). */
const PLACEMENT_CAMERA_SMOOTH_RATE_TOUCH = 3.2;
/** Ghost tower opacity during placement preview. */
const PLACEMENT_GHOST_OPACITY = 0.58;
/** userData.defenseId for preview mesh (no session id). */
const PLACEMENT_PREVIEW_DEFENSE_ID = "__preview__";

/** World Y for look-at point on a tower (matches {@link GameApp.syncDefenses} root height). */
const DEFENSE_FOCUS_LOOK_AT_Y = DEFENSE_TOWER_ANCHOR_Y;

/** Wired from main: post-mission navigation (overlay buttons). */
export type MissionEndNavigation = {
  retry: () => void;
  nextMap: () => void;
  menu: () => void;
  /** True when another level exists after the current map in the campaign list. */
  hasNextMap: boolean;
  /** Playtest from map builder — return to editor with draft in sessionStorage. */
  returnToMapBuilder?: () => void;
  /** Submit the tested snapshot only from a winning result. */
  submitPlaytestVictory?: () => void;
  /** Save progress and indicate when the campaign has been unlocked. */
  onVictory?: (shellsLeft: number) => {
    tutorialComplete: boolean;
    reward: Promise<MissionShellReward | null>;
  };
  onResult?: (outcome: Exclude<GameOutcome, "playing">, defenseActions: readonly DefenseAction[]) => void;
  openShop?: () => void;
  supplyCard?: { id: SupplyCardId; supplies: CampaignSupplies };
  returnToDescent?: boolean;
  autoReturnOnVictory?: boolean;
  /** Use the same combat timestep as the campaign balance simulations. */
  fixedCombatStep?: boolean;
  /** When supplied, teach the first armor break and record the player's acknowledgment. */
  onTutorialArmorLessonContinue?: () => void;
  onTutorialRangeLessonContinue?: () => void;
};

type TutorialCombatCue =
  | { kind: "armor"; enemyId: string }
  | { kind: "range"; enemyId: string; tower: DefenseSnapshot; enemyPosition: GridPos };

const RANGE_PREVIEW_Y = 0.14;

function makeRangeRingMesh(
  innerR: number,
  outerR: number,
  color: number,
  opacity: number,
): THREE.Mesh {
  const geom = new THREE.RingGeometry(innerR, outerR, 64);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    /** Ortho diagonal view: floor tiles otherwise win depth and hide the ring on grid cells. */
    depthTest: false,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 8;
  return mesh;
}

export class GameApp {
  readonly session: GameSession;
  private readonly doc: MapDocument;
  private readonly hasTerrain: boolean;
  private placementCoverageKey: string | null = null;
  private readonly armoryDefenses: readonly DefenseTypeKey[];
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cartoonOutline = new CartoonOutline();
  private readonly actorSeeThrough: ActorSeeThrough;
  private readonly vibrationRipples: VibrationZoneRipples;
  private readonly enemyTrails = new EnemyTrails(this.scene);
  private readonly enemyDaze = new EnemyDazeFx(this.scene);
  private readonly camera: THREE.OrthographicCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private clock = new THREE.Clock();
  /** Simulation time scale (0 = pause gameplay tick; visuals still run). */
  private simTimeScale: SimTimeScale = 1;
  private readonly fixedCombatStep: boolean;
  private combatRemainder = 0;
  private readonly tutorialArmorLesson?: TutorialCombatLesson;
  private readonly tutorialRangeLesson?: TutorialCombatLesson;
  private readonly tutorialRangeTarget?: GridPos;
  private tutorialRangeSight?: {
    beam: TutorialBlockedBeam;
    coverage: THREE.Group;
    blindSpotMaterial?: THREE.MeshBasicMaterial;
    pausedAt?: number;
    eye: THREE.Vector3;
    turret: THREE.Vector3;
    enemyId: string;
    towerId: string;
    towerPosition: GridPos;
  };
  private readonly tutorialUi?: TutorialObjectivesUi;
  private tutorialRotationCompleted = false;
  private tutorialCameraFocus?: { position: GridPos; zoom: boolean };
  private readonly tutorialMarkerWorld = new THREE.Vector3();
  private readonly tutorialRangeGroup = new THREE.Group();
  private tutorialRangeCacheKey: string | null = null;
  private waveLaunch: { prepAtClick: number; animationRemaining: number } | null = null;
  private cellPickEntries: { mesh: THREE.Mesh; gx: number; gz: number }[] =
    [];
  private readonly board: MapBoard;
  private readonly terrainDither?: TerrainDither;
  private readonly terrainMouse = new THREE.Vector2();
  private terrainMouseInCanvas = false;
  private readonly decorationsGroup: THREE.Group;
  private decorationMotion?: DecorationMotion;
  private mapBoardIntroPieces: MapBoardIntroPiece[] = [];
  private mapBoardIntroPieceEaseSec = 1;
  private mapBoardIntroElapsed = 0;
  private mapBoardIntroActive = false;
  private readonly mapBoardIntroScratchA = new THREE.Vector3();
  private readonly mapBoardIntroScratchB = new THREE.Vector3();
  private citadelOpening?: {
    position: THREE.Vector3;
    focus: THREE.Vector3;
    mapZoom: number;
    elapsed: number;
  };
  /** Previous session outcome for one-shot lose SFX in {@link updateUiState}. */
  private lastUiOutcome: GameOutcome | null = null;
  private missionResultReported = false;
  private readonly rangePreviewGroup = new THREE.Group();
  private readonly arcBlockedHopsPreview?: ArcBlockedHopsPreview;
  /** Semi-transparent tile tint while placing (blue = legal + affordable, red = blocked or broke). */
  private readonly placementFootprintGroup = new THREE.Group();
  private readonly placementFootprintMesh: THREE.Mesh;
  /** Last hover validity for placement rings + footprint; avoids re-tinting every pointermove frame. */
  private placementHoverAllowed: boolean | null = null;
  /** Attack radius while hovering an existing tower (tile space, matches {@link attackRangeTiles}). */
  private readonly towerHoverRangeGroup = new THREE.Group();
  private towerHoverRangeCacheKey: string | null = null;
  private readonly selectionRangeGroup = new THREE.Group();
  private selectionRangeCacheKey: string | null = null;
  private selectedDefenseId: string | null = null;
  private defenseDrawerOpen = false;
  private readonly defenseCellUi: DefenseCellUi;
  private readonly spawnWavePreview: SpawnWavePreview | undefined;
  private placementType: DefenseTypeKey | null = null;
  /** Semi-transparent tower at the hover or locked placement cell. */
  private readonly placementGhostGroup = new THREE.Group();
  private placementGhostDefenseType: DefenseTypeKey | null = null;
  /** Live cell under the ray while placing (for dwell / pre-lock preview). */
  private placementHoverCell: { gx: number; gz: number } | null = null;
  /** Cell committed for ghost, rings, footprint, and release; advances only after dwell + cruise cadence. */
  private placementLockedCell: { gx: number; gz: number } | null = null;
  /** When false, camera is cruising or in post-cruise settle; hover does not advance lock. */
  private placementListenForCellChange = true;
  /** Accumulated time on {@link placementPendingCell} toward {@link PLACEMENT_CELL_DWELL_SEC}. */
  private placementCellDwellSec = 0;
  /** Tile candidate for dwell (must match hover while differing from lock). */
  private placementPendingCell: { gx: number; gz: number } | null = null;
  /** Placement pivot cruise progress [0, 1] between {@link placementCruisePivotFrom} and {@link placementCruisePivotTo}. */
  private placementCameraCruiseT = 1;
  private placementPostCameraSettleSec = 0;
  private readonly placementCruisePivotFrom = new THREE.Vector3();
  private readonly placementCruisePivotTo = new THREE.Vector3();
  /** Active pointer for press-hold placement (single-finger). */
  private placementGesturePointerId: number | null = null;
  private placementGestureHoldSec = 0;
  /** True after hold threshold until pointer up; drives zoom + ghost. */
  private placementArmed = false;
  /** Use slower camera easing (set from pointerdown pointerType). */
  private placementGestureSlowCamera = false;
  /** 0 = rest framing, 1 = placement preview zoom (eased). */
  private placementViewBlend = 0;
  /** `camera.zoom` snapshot when {@link placementArmed} becomes true. */
  private orthoZoomAtPlacementStart = 1;
  private placementPointerCaptureId: number | null = null;
  private readonly tmpPlacementOrbitLookAt = new THREE.Vector3();
  private enemyObjects = new Map<
    string,
    EnemyVisualBuild & {
      bar: BarBillboard;
      armorBar?: BarBillboard;
      armorRetreat?: { ratio: number; elapsed: number };
      pathLength: number;
      pathProgress: number;
      scriptedTravel?: number;
      scriptedEel?: ReturnType<typeof createPreviewEel>;
      scriptedSwimTime?: number;
      frozen: boolean;
      iceSlip?: { startedAt: number; timeLeft: number; startAngle: number; angle: number; pathYaw: number };
      iceRecoveryYaw?: number;
      spriteTime: number;
      entrance?: EnemyEntranceVisual;
    }
  >();
  private readonly enemyDeaths: EnemyDeathVisual[] = [];
  private readonly enemyArmorBreakFx = new EnemyArmorBreakFx(this.scene);
  private previousEnemyFrameTime = 0;
  private defenseObjects = new Map<
    string,
    {
      root: THREE.Group;
      tower: DefenseTowerVisual;
      towerLevel: DefenseLevel;
      bar: BarBillboard;
      levelMarker: DefenseLevelMarker;
      inkVeilAura?: THREE.Group;
      inkVeilAuraKey?: string;
      inkVeilSoundPlayed?: boolean;
    }
  >();
  private readonly defenseActionsAnchor = new THREE.Vector3();
  private chainLines: {
    obj: THREE.Mesh;
    t: number;
    duration: number;
    mat: THREE.ShaderMaterial;
  }[] = [];
  private arcSpineHitSparkles: ArcSpineHitSparkleBurst[] = [];
  private readonly tideheartVolleys = new Map<string, {
    firedAt: number;
    audioFiredAt: number;
    beamCount: number;
    fallbackStart: THREE.Vector3;
    beams: { mesh: TideheartLaserBeam; enemyId: string; end: THREE.Vector3 }[];
  }>();
  private readonly tideheartBeamStart = new THREE.Vector3();
  private readonly bubbleFx: BubbleAttackFx;
  private readonly bubbleMuzzleOrigins = new WeakMap<BubbleProjectileState, THREE.Vector3>();
  private readonly cannonFx: CannonAttackFx;
  private readonly renderedCannonShots = new WeakSet<CannonProjectileState>();
  private cannonAftermathSec = 0;
  private readonly sceneGridHelper: THREE.GridHelper;
  private readonly seabed: ReturnType<typeof createSeabedOverlay>;
  private nextDefenseId = 1;
  private readonly mount: HTMLElement;
  private readonly abortController = new AbortController();
  private slotPointerStart: {
    x: number;
    y: number;
    defenseId: string | null;
    touch: boolean;
  } | null = null;
  /**
   * Look-at pivot from defense-focus easing (map center ⟷ tower), before user pan offset.
   * Updated in {@link GameApp.syncDefenseFocusCamera}.
   */
  private readonly cameraCinematicPivot = new THREE.Vector3(0, 0, 0);
  /** User pan accumulation in world space (screen-space drag along camera right/up). */
  private readonly mapPanOffset = new THREE.Vector3(0, 0, 0);
  /** Offset from pivot to camera position (matches initial diagonal framing). */
  private readonly pivotToCameraOffset = new THREE.Vector3(...MAP_CAMERA_OFFSET);
  private readonly mapCameraBaseOffset = this.pivotToCameraOffset.clone();
  private mapYaw = 0;
  private mapTurn?: { from: number; elapsed: number; wasZoomedOut: boolean; completesTutorial: boolean };
  private mapRotateButton?: HTMLButtonElement;
  private mapRotateObserver?: ResizeObserver;
  private readonly levelMarkerView = new THREE.Vector3();
  private readonly tmpCameraPivotWorld = new THREE.Vector3();
  private readonly waveCamera = new WaveCamera();
  private readonly waveCoverageCache: WaveCoverageCache = new WeakMap();
  private waveCameraEnabled = false;
  private waveCameraResumeAt = 0;
  private waveCameraFocusOverride = false;
  private waveCameraToggle?: HTMLButtonElement;
  private citadelDefeatShot?: {
    startPivot: THREE.Vector3;
    focus: THREE.Vector3;
    startZoom: number;
    elapsed: number;
  };
  private readonly mapPanRightScratch = new THREE.Vector3();
  private readonly mapPanUpScratch = new THREE.Vector3();
  private mapPanActive = false;
  private mapPanPointerId: number | null = null;
  private mapPanDragLast: { x: number; y: number } | null = null;
  private mapPanEnabled = true;
  private mapZoomEnabled = true;
  /** Pointers that started on the canvas (for multitouch pinch + reliable pan). */
  private readonly activeCanvasPointers = new Map<
    number,
    { x: number; y: number }
  >();
  /** True if this canvas interaction ever used two pointers (suppresses accidental tap). */
  private canvasGestureHadMultiTouch = false;
  private pinchStartSepPx: number | null = null;
  private pinchStartZoom: number | null = null;
  private mapPanPointerCaptureId: number | null = null;
  /**
   * Maximum zoom (three.js ortho: larger = tighter) that still keeps the full map in frame
   * at the rest pivot. Used as the minimum zoom and zoom-out snap target.
   */
  private mapFullFrameZoom = 1;
  /** Fit the playable board and the stone border, without the surrounding sand bands. */
  private mapBoardFrameZoom = 1;
  private readonly mapBoardFramePivot = new THREE.Vector3();
  private readonly placementBoardFramePivot = new THREE.Vector3();
  private readonly mapBoardFitPoints: readonly THREE.Vector3[];
  private readonly mapFitCornerPool: THREE.Vector3[] = Array.from(
    { length: 8 },
    () => new THREE.Vector3(),
  );
  private readonly mapFitProjectScratch = new THREE.Vector3();
  /** Smooth drift of {@link mapPanOffset} toward origin when the map is off-screen or after full-frame zoom-out. */
  private mapPanRecenterActive = false;
  /** For shell stat row flash when balance changes. */
  private prevShells: number | null = null;
  private prevCastleHp: number | null = null;
  private gameplayTipsTimer: ReturnType<typeof setInterval> | null = null;
  private gameplayTipIndex = 0;
  /** Orbit pivot when not focused on a defense (map center). */
  private readonly orbitRestTarget = new THREE.Vector3(0, 0, 0);
  private readonly tmpDefenseOrbitLookAt = new THREE.Vector3();
  /** 0 = map rest framing, 1 = defense focus (drives eased zoom + orbit pivot). */
  private defenseFocusViewBlend = 0;
  private defenseFocusZoomBlend = 0;
  /** `camera.zoom` when defense focus started (new selection from none); used to lerp zoom in/out. */
  private orthoZoomAtFocusStart = 1;
  private readonly missionEndNav: MissionEndNavigation | null;
  private readonly matchResult = document.querySelector<HTMLDialogElement>("#overlay");
  private readonly supplyCardsUi?: SupplyCardsUi;
  private readonly supplyAreaPreview?: THREE.Mesh;
  private supplyCardFx?: SupplyCardFx;
  private supplyAimCell: GridPos | null = null;
  private supplyAimTouch = false;
  private victory?: ReturnType<NonNullable<MissionEndNavigation["onVictory"]>>;
  private readonly stats: Stats;
  private readonly environmentTarget: THREE.WebGLRenderTarget;
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly armoryOpenStorageKey = "deepSeaArmoryOpen";
  private readonly missionBarOpenStorageKey = "deepSeaMissionBarOpen";
  private armoryExpanded = true;
  private missionBarExpanded = true;
  private armoryGridBuilt = false;
  private readonly armoryThumbnails = new ArmoryThumbnails();
  private armoryNarrowMql: MediaQueryList | null = null;
  /** Cleans up {@link ResizeObserver} for inventory horizontal scroll fades. */
  private defenseInventoryScrollRo: ResizeObserver | null = null;
  /** Cached drawer UI key so we do not rebuild DOM every frame. */
  private defenseDrawerUiCache: string | null = null;
  private tideheartBonusesUiCache: string | null = null;
  private readonly entitySpriteAtlas: EntitySpriteAtlas | null;
  private readonly razoreelTextures: RazoreelSpriteTextures | null;
  private readonly abyssalColossusTextures: AbyssalColossusSpriteTextures | null;

  constructor(
    doc: MapDocument,
    mount?: HTMLElement,
    missionEndNav?: MissionEndNavigation | null,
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
    private readonly captureSize?: {
      width: number;
      height: number;
      gameplayEffects?: boolean;
    },
  ) {
    this.doc = doc;
    this.mapBoardFitPoints = playableBoardFramePoints(doc, MAP_TILE_SURFACE_Y, MAP_STONE_BORDER_WIDTH);
    this.vibrationRipples = new VibrationZoneRipples(this.scene, doc);
    this.hasTerrain = Boolean(doc.terrain?.length);
    // Older promo rails are timed to immediate spawns. Gameplay captures use the authored lead-in.
    this.session = new GameSession(doc, undefined, captureSize && !captureSize.gameplayEffects ? {} : undefined);
    if (this.session.tutorial && !captureSize) {
      this.tutorialUi = new TutorialObjectivesUi(
        this.session.tutorial,
        () => this.selectTutorialTarget(),
      );
      this.tutorialRangeGroup.name = "tutorial-range-highlight";
      this.tutorialRangeGroup.visible = false;
      this.scene.add(this.tutorialRangeGroup);
    }
    this.armoryDefenses = [...(this.session.availableDefenses ?? ARMORY_DEFENSE_ORDER)]
      .sort((a, b) => buildCostL1(a) - buildCostL1(b));
    this.defenseCellUi = new DefenseCellUi(captureSize ? null : document.getElementById("gameHud"), {
      select: (id) => this.selectDefense(id),
      upgrade: () => this.onDefenseUpgrade(),
      cycleTarget: () => this.onDefenseTargeting(),
      details: () => this.openDefenseDrawer(),
    });
    this.mount = mount ?? document.body;
    this.missionEndNav = missionEndNav ?? null;
    this.fixedCombatStep = this.session.tutorial !== undefined || missionEndNav?.fixedCombatStep === true ||
      captureSize?.gameplayEffects === true;
    this.entitySpriteAtlas = entitySpriteAtlas ?? null;
    this.razoreelTextures = razoreelTextures ?? null;
    this.abyssalColossusTextures = abyssalColossusTextures ?? null;
    this.armoryNarrowMql = window.matchMedia("(max-width: 720px)");
    this.armoryExpanded = this.readArmoryExpandedInitial();
    this.missionBarExpanded = this.readMissionBarExpandedInitial();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(captureSize ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(
      captureSize?.width ?? window.innerWidth,
      captureSize?.height ?? window.innerHeight,
      !captureSize,
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.mount.appendChild(this.renderer.domElement);
    if (!captureSize) {
      this.spawnWavePreview = new SpawnWavePreview(this.mount, doc, this.session.waveDirector);
    }

    this.stats = new Stats();
    this.stats.dom.style.position = "fixed";
    this.stats.dom.style.left = "0";
    this.stats.dom.style.top = "0";
    this.stats.dom.style.zIndex = "19";

    const nightmare = doc.difficulty === "nightmare";
    const atmosphere = campaignAtmosphereFor(doc.difficulty);
    const fog = createMapGroundFog(doc);
    this.scene.background = fog.color.clone();
    if (!captureSize) this.clearBoardNearPlane(fog);
    this.mapCameraBaseOffset.copy(this.pivotToCameraOffset);
    this.scene.fog = fog;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0);
    this.scene.environment = this.environmentTarget.texture;
    if (atmosphere) this.scene.environmentIntensity = atmosphere.environmentIntensity;
    else if (captureSize) this.scene.environmentIntensity = 0.45;
    room.dispose();
    pmrem.dispose();

    const ambient = new THREE.AmbientLight(
      atmosphere?.ambientColor ?? (captureSize ? 0xa0c9ff : 0xffffff),
      atmosphere?.ambientIntensity ?? 0.45,
    );
    const keyLight = new THREE.DirectionalLight(
      atmosphere?.keyLightColor ?? (captureSize ? 0xa3edff : 0xffffff),
      atmosphere?.keyLightIntensity ?? (captureSize ? 1.05 : 0.85),
    );
    keyLight.position.set(8, 18, 10);
    this.scene.add(ambient, keyLight);
    if (captureSize && !nightmare) {
      const rim = new THREE.DirectionalLight(0x9f68ff, 0.55);
      rim.position.set(-5, 4, -8);
      this.scene.add(rim);
    }

    this.board = buildMapBoard(doc, {
      tileModels: mapTileModels,
      citadelModels,
      animateTiles: !this.reduceMotion && !captureSize && !this.hasTerrain,
    });
    if (this.hasTerrain && !captureSize) this.terrainDither = new TerrainDither(this.board, doc);
    this.cartoonOutline.apply(this.board.citadel.root);
    this.scene.add(this.board.root);
    this.decorationsGroup = buildDecorationsGroup(doc, mapTileModels);
    this.scene.add(this.decorationsGroup);
    this.actorSeeThrough = new ActorSeeThrough(this.scene, () => this.seeThroughTargets(), this.cartoonOutline);
    this.cellPickEntries = this.board.cells;

    this.rangePreviewGroup.visible = false;
    this.scene.add(this.rangePreviewGroup);
    if (this.hasTerrain && !captureSize) this.arcBlockedHopsPreview = new ArcBlockedHopsPreview(this.scene, doc);

    const fpGeom = new THREE.PlaneGeometry(0.92, 0.92);
    const fpMat = new THREE.MeshBasicMaterial({
      color: COLORS.placementPreviewAllowed,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.placementFootprintMesh = new THREE.Mesh(fpGeom, fpMat);
    this.placementFootprintMesh.rotation.x = -Math.PI / 2;
    this.placementFootprintGroup.add(this.placementFootprintMesh);
    this.placementFootprintGroup.visible = false;
    this.scene.add(this.placementFootprintGroup);

    this.placementGhostGroup.visible = false;
    this.scene.add(this.placementGhostGroup);

    this.towerHoverRangeGroup.visible = false;
    this.scene.add(this.towerHoverRangeGroup);

    this.selectionRangeGroup.name = "defense-selection-range";
    this.selectionRangeGroup.visible = false;
    this.scene.add(this.selectionRangeGroup);

    this.sceneGridHelper = createMapGroundGrid(doc);
    this.sceneGridHelper.visible = !captureSize && !nightmare;
    this.scene.add(this.sceneGridHelper);

    this.seabed = createSeabedOverlay(doc);
    this.scene.add(this.seabed.mesh);

    this.bubbleFx = new BubbleAttackFx(this.scene, doc);
    this.cannonFx = new CannonAttackFx(this.scene, doc);

    const w0 = window.innerWidth;
    const h0 = window.innerHeight;
    this.camera = new THREE.OrthographicCamera(
      -1,
      1,
      1,
      -1,
      ORTHO_CAMERA_NEAR,
      ORTHO_CAMERA_FAR,
    );
    if (missionEndNav?.onTutorialArmorLessonContinue && !captureSize &&
        doc.waves.some((wave) => wave.groups.some((group) => group.armored))) {
      this.tutorialArmorLesson = new TutorialCombatLesson(
        this.camera, this.mount, this.reduceMotion, "armor", missionEndNav.onTutorialArmorLessonContinue,
      );
    }
    const firstObjective = doc.tutorialObjectives?.[0];
    if (missionEndNav?.onTutorialRangeLessonContinue && !captureSize && this.hasTerrain &&
        firstObjective?.action === "build" && firstObjective.defense === "tideheart_laser") {
      this.tutorialRangeTarget = firstObjective.position;
      this.tutorialRangeLesson = new TutorialCombatLesson(
        this.camera, this.mount, this.reduceMotion, "range", missionEndNav.onTutorialRangeLessonContinue,
      );
    }
    const cameraParams = new URLSearchParams(location.search);
    const autoCameraByDefault = !captureSize && cameraParams.get("smartCamera") !== "0";
    const startZoom = this.recomputeMapFraming(w0, h0);
    this.camera.zoom = autoCameraByDefault ? this.mapBoardFrameZoom : startZoom;
    this.cameraCinematicPivot.copy(autoCameraByDefault ? this.mapBoardFramePivot : this.orbitRestTarget);
    this.camera.updateProjectionMatrix();
    this.mapPanOffset.set(0, 0, 0);
    this.applyCameraFromPivot();
    this.syncOrbitWithPlacement();
    if (!captureSize) void prefetchGameSfx();
    if (this.reduceMotion || captureSize || this.hasTerrain) this.finishMapBoardIntro();
    else this.beginMapBoardIntro();

    if (captureSize) {
      if (captureSize.gameplayEffects) this.supplyCardFx = new SupplyCardFx(this.scene, null, this.reduceMotion);
      return;
    }
    const ac = { signal: this.abortController.signal };
    this.bindMapRotateButton(ac);
    this.waveCameraToggle = document.querySelector<HTMLButtonElement>("#waveCameraToggle") ?? undefined;
    if (this.waveCameraToggle) {
      this.waveCameraToggle.hidden = false;
      this.waveCameraToggle.addEventListener("click", () => this.setWaveCameraEnabled(!this.waveCameraEnabled), ac);
    }
    this.setWaveCameraEnabled(autoCameraByDefault);
    // Any input during the initial overview or manual navigation restarts the inactivity window.
    for (const event of ["pointerdown", "pointermove", "pointerup", "wheel", "keydown"] as const) {
      window.addEventListener(event, () => this.extendWaveCameraPause(), { ...ac, passive: true });
    }
    this.renderer.domElement.addEventListener(
      "contextmenu",
      (ev) => ev.preventDefault(),
      ac,
    );
    window.addEventListener("resize", () => this.onResize(), ac);
    window.addEventListener(
      "orientationchange",
      () => window.setTimeout(() => this.onResize(), 150),
      ac,
    );
    window.visualViewport?.addEventListener(
      "resize",
      () => this.onResize(),
      ac,
    );
    this.renderer.domElement.addEventListener(
      "pointerdown",
      (ev) => this.onSlotPointerDown(ev),
      ac,
    );
    this.renderer.domElement.addEventListener(
      "pointermove",
      (ev) => this.onCanvasPointerMove(ev),
      ac,
    );
    this.renderer.domElement.addEventListener(
      "pointerleave",
      (ev) => {
        this.terrainMouseInCanvas = false;
        this.hideTowerHoverTip();
        if (ev.pointerType === "mouse" && this.supplyCardsUi?.areaCard) this.setSupplyAimCell(null);
        if (this.placementType !== null) {
          this.rangePreviewGroup.visible = false;
          this.placementFootprintGroup.visible = false;
          this.placementHoverAllowed = null;
          this.placementHoverCell = null;
          this.syncPlacementGhostFromPreview();
        }
      },
      ac,
    );
    window.addEventListener("pointerup", (ev) => this.onSlotPointerUp(ev), ac);
    window.addEventListener(
      "pointercancel",
      (ev) => {
        this.slotPointerStart = null;
        if (this.activeCanvasPointers.has(ev.pointerId)) {
          const { verifyMapPanRecenter } =
            this.removeCanvasPointerFromTracking(ev);
          if (verifyMapPanRecenter) {
            this.applyCameraFromPivot();
            this.updateMapPanOffscreenRecenter();
          }
        } else {
          const verifyMapPan =
            this.mapPanPointerId === ev.pointerId && this.mapPanActive;
          this.endMapPanPointer(ev.pointerId);
          if (verifyMapPan) {
            this.applyCameraFromPivot();
            this.updateMapPanOffscreenRecenter();
          }
        }
        if (this.activeCanvasPointers.size === 0) {
          this.canvasGestureHadMultiTouch = false;
        }
      },
      ac,
    );
    window.addEventListener(
      "pointermove",
      (ev) => this.onWindowPointerMoveForPan(ev),
      ac,
    );
    this.renderer.domElement.addEventListener(
      "wheel",
      (ev) => this.onCanvasWheelZoom(ev),
      { ...ac, passive: false },
    );
    window.addEventListener("keydown", (ev) => this.onKeyDown(ev), ac);
    document.getElementById("sendWave")?.addEventListener(
      "click",
      () => this.onSendWave(),
      ac,
    );
    document.getElementById("hudSpeed")?.addEventListener(
      "change",
      (ev) => {
        const sel = ev.target as HTMLSelectElement;
        const v = Number(sel.value);
        if (isSimTimeScale(v)) this.setSimTimeScale(v);
        else this.syncHudSpeedControl();
      },
      ac,
    );
    document.getElementById("gameplayTipsPrev")?.addEventListener(
      "click",
      (ev) => {
        ev.preventDefault();
        this.stepGameplayTip(-1);
      },
      ac,
    );
    document.getElementById("gameplayTipsNext")?.addEventListener(
      "click",
      (ev) => {
        ev.preventDefault();
        this.stepGameplayTip(1);
      },
      ac,
    );
    if (missionEndNav) {
      this.matchResult?.addEventListener("cancel", (event) => event.preventDefault(), ac);
      document.getElementById("overlayBtnNext")?.addEventListener(
        "click",
        () => missionEndNav.nextMap(),
        ac,
      );
      document.getElementById("overlayBtnRetry")?.addEventListener(
        "click",
        () => missionEndNav.retry(),
        ac,
      );
      document.getElementById("overlayBtnMenu")?.addEventListener(
        "click",
        () => missionEndNav.menu(),
        ac,
      );
      document.getElementById("overlayBtnShop")?.addEventListener(
        "click",
        () => missionEndNav.openShop?.(),
        ac,
      );
      document.getElementById("overlayBtnMapBuilder")?.addEventListener(
        "click",
        () => {
          if (this.session.getOutcome() === "win" && missionEndNav.submitPlaytestVictory) {
            missionEndNav.submitPlaytestVictory();
          } else missionEndNav.returnToMapBuilder?.();
        },
        ac,
      );
    }

    const supplyHost = document.getElementById("supplyCards");
    if (supplyHost && missionEndNav?.supplyCard) {
      const { id, supplies } = missionEndNav.supplyCard;
      this.supplyCardFx = new SupplyCardFx(this.scene, document.getElementById("damageLayer"), this.reduceMotion);
      if (id !== "citadelRepair") {
        const radius = AREA_SUPPLY_RADIUS_TILES;
        this.supplyAreaPreview = makeRangeRingMesh(radius - 0.08, radius, SUPPLY_FX_COLORS[id], 0.92);
        this.supplyAreaPreview.visible = false;
        this.scene.add(this.supplyAreaPreview);
      }
      this.supplyCardsUi = new SupplyCardsUi(supplyHost, this.session, supplies, id, ac.signal, (active) => {
        if (active) {
          this.clearPlacementMode();
          this.clearSelection();
        } else {
          this.setSupplyAimCell(null);
          this.supplyCardFx?.clearAim();
        }
      });
    }

    this.ensureDefenseInventoryGrid();
    this.bindDefenseInventoryScrollFadeListeners();
    this.applyArmoryExpandedUi();
    this.applyMissionBarExpandedUi();
    document.getElementById("btnMissionBarToggle")?.addEventListener(
      "click",
      () => this.toggleMissionBarExpanded(),
      ac,
    );
    document.getElementById("btnDefensesToggle")?.addEventListener(
      "click",
      () => this.toggleArmoryExpanded(),
      ac,
    );
    document.getElementById("invCancel")?.addEventListener(
      "click",
      () => this.clearPlacementMode(),
      ac,
    );
    document.getElementById("defenseDetailBackdrop")?.addEventListener(
      "click",
      () => this.closeDefenseDrawer(),
      ac,
    );
    document.getElementById("defenseDetailDismiss")?.addEventListener(
      "click",
      () => this.closeDefenseDrawer(),
      ac,
    );
    document.getElementById("defenseDetailTargeting")?.addEventListener(
      "click",
      () => this.onDefenseTargeting(),
      ac,
    );
    document.getElementById("defenseDetailUpgrade")?.addEventListener(
      "click",
      () => this.onDefenseUpgrade(),
      ac,
    );
    document.getElementById("defenseDetailSalvage")?.addEventListener(
      "click",
      () => this.onDefenseDetailSalvage(),
      ac,
    );
    this.syncHudSpeedControl();
    this.refreshInventoryUi();
  }

  /** Prepare the shaders and first frame while the loading cloud still covers the scene. */
  async prepareReveal(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.abortController.signal.aborted) return;
    // Warm buffers and textures while the opaque cloud covers the canvas.
    for (const { root } of this.mapBoardIntroPieces) root.visible = true;
    this.renderer.render(this.scene, this.camera);
    for (const { root } of this.mapBoardIntroPieces) root.visible = false;
  }

  start({ showMissionTip = true, citadelOpening = false }: {
    showMissionTip?: boolean;
    citadelOpening?: boolean;
  } = {}): void {
    if (!this.tutorialUi) document.body.appendChild(this.stats.dom);
    // Let the player see the playable board before automatic framing begins.
    if (this.waveCameraEnabled) {
      this.cameraCinematicPivot.copy(this.mapBoardFramePivot);
      this.mapPanOffset.set(0, 0, 0);
      this.camera.zoom = this.mapBoardFrameZoom;
      this.camera.updateProjectionMatrix();
      this.pauseWaveCamera();
    }
    if (citadelOpening && !this.reduceMotion && !this.captureSize) this.beginCitadelOpening();
    this.clock.start();
    if (showMissionTip && !this.tutorialUi && this.session.availableDefenses && this.doc.description) {
      this.startGameplayTips(this.doc.description);
    } else {
      this.stopGameplayTips();
    }
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resizeCapture(width: number, height: number): void {
    if (!this.captureSize) throw new Error("Capture requires a dedicated GameApp instance.");
    this.renderer.setSize(width, height, false);
  }

  /** Advance an isolated capture session and optionally render its next shot. */
  captureFrame(
    dt: number,
    camera: THREE.Camera,
    positionCamera?: () => void,
    stage?: (scene: THREE.Scene, defenses: ReadonlyMap<string, { root: THREE.Group }>) => void,
  ): HTMLCanvasElement {
    if (!this.captureSize) throw new Error("Capture requires a dedicated GameApp instance.");
    this.clock.elapsedTime += dt;
    this.stepScene(dt, camera, positionCamera);
    this.updateTideheartBeamFx(camera);
    this.updateSceneAtmosphere();
    if (positionCamera) stage?.(this.scene, this.defenseObjects);
    this.supplyCardFx?.update(Math.min(dt, MAX_COMBAT_FRAME_SEC), camera);
    if (positionCamera) this.cartoonOutline.render(this.renderer, this.scene, camera);
    return this.renderer.domElement;
  }

  /**
   * Stop the render loop, release WebGL and Three.js resources, and remove listeners.
   */
  dispose(): void {
    if (this.citadelOpening) this.finishCitadelOpening();
    if (!this.captureSize) {
      this.matchResult?.close();
      this.stopGameplayTips();
    }
    this.tutorialArmorLesson?.dispose();
    this.tutorialRangeLesson?.dispose();
    this.disposeTutorialRangeSight();
    if (this.tutorialUi) {
      this.tutorialUi.dispose();
      document.getElementById("defenseDetailUpgrade")?.classList.remove("tutorial-upgrade-target", "tutorial-upgrade-locked");
      document.getElementById("sendWave")?.classList.remove("tutorial-send-wave-target");
    }
    this.defenseInventoryScrollRo?.disconnect();
    this.defenseInventoryScrollRo = null;
    this.mapRotateObserver?.disconnect();
    this.abortController.abort();
    if (this.waveCameraToggle) this.waveCameraToggle.hidden = true;
    this.renderer.setAnimationLoop(null);
    this.defenseCellUi.dispose();
    this.spawnWavePreview?.dispose();
    if (!this.captureSize) this.syncDefenseDetailDrawerDom(null);
    this.armoryThumbnails.dispose(disposeObject3DTree);
    this.decorationMotion?.dispose();
    this.stats.dom.remove();
    this.scene.remove(this.sceneGridHelper);
    disposeObject3DTree(this.sceneGridHelper);
    for (const c of this.chainLines) {
      this.scene.remove(c.obj);
      c.obj.geometry.dispose();
      c.mat.dispose();
    }
    this.chainLines = [];
    for (const s of this.arcSpineHitSparkles) {
      this.scene.remove(s.obj);
      s.geo.dispose();
      s.mat.dispose();
    }
    this.arcSpineHitSparkles = [];
    for (const id of this.tideheartVolleys.keys()) this.disposeTideheartVolley(id);
    this.bubbleFx.dispose();
    this.cannonFx.dispose();
    this.supplyCardFx?.dispose();
    for (const vis of this.enemyObjects.values()) {
      vis.entrance?.finish();
      vis.scriptedEel?.dispose();
      releaseEnemyModel(vis.model, vis.motion);
    }
    for (const death of this.enemyDeaths) {
      releaseEnemyModel(death.model, death.motion);
      death.root.removeFromParent();
    }
    this.enemyDeaths.length = 0;
    this.enemyArmorBreakFx.dispose();
    this.arcBlockedHopsPreview?.dispose();
    this.terrainDither?.dispose();
    this.board.disposeTileVisuals();
    this.board.citadel.dispose();
    this.vibrationRipples.dispose();
    this.enemyTrails.dispose();
    this.enemyDaze.dispose();
    this.actorSeeThrough.dispose();
    this.mapBoardIntroPieces = [];
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!obj.geometry.userData.sharedArcSpineModel &&
            !obj.geometry.userData.sharedBubbleShotgunModel &&
            !obj.geometry.userData.sharedCurrentCannonModel &&
            !obj.geometry.userData.sharedTideheartLaserModel &&
            !obj.geometry.userData.sharedVibrationZoneModel &&
            !obj.geometry.userData.sharedCitadelModel &&
            !obj.geometry.userData.sharedMapTileModel) {
          obj.geometry.dispose();
        }
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else (mat as THREE.Material | undefined)?.dispose?.();
      } else if (obj instanceof THREE.Line) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.enemyObjects.clear();
    this.defenseObjects.clear();
    this.cartoonOutline.dispose();
    this.environmentTarget.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }

  private startGameplayTips(missionTip?: string): void {
    this.stopGameplayTips();
    const wrap = document.getElementById("gameplayTips");
    if (!wrap) return;
    wrap.toggleAttribute("data-mission-tip", missionTip !== undefined);
    wrap.removeAttribute("hidden");
    if (missionTip !== undefined) {
      const text = document.getElementById("gameplayTipsText");
      if (text) text.textContent = missionTip;
      return;
    }
    this.gameplayTipIndex = Math.floor(Math.random() * GAMEPLAY_TIPS.length);
    this.renderGameplayTip();
    this.restartGameplayTipsAutoAdvance();
  }

  private stopGameplayTips(): void {
    if (this.gameplayTipsTimer !== null) {
      clearInterval(this.gameplayTipsTimer);
      this.gameplayTipsTimer = null;
    }
    document.getElementById("gameplayTips")?.setAttribute("hidden", "");
  }

  private renderGameplayTip(): void {
    const text = document.getElementById("gameplayTipsText");
    const meta = document.getElementById("gameplayTipsMeta");
    const n = GAMEPLAY_TIPS.length;
    const idx =
      ((this.gameplayTipIndex % n) + n) % n;
    if (text) text.textContent = GAMEPLAY_TIPS[idx];
    if (meta)
      meta.textContent = `${idx + 1} / ${n}`;
  }

  private restartGameplayTipsAutoAdvance(): void {
    if (this.gameplayTipsTimer !== null) {
      clearInterval(this.gameplayTipsTimer);
    }
    const TIP_SEC = 13;
    this.gameplayTipsTimer = window.setInterval(() => {
      this.gameplayTipIndex++;
      this.renderGameplayTip();
    }, TIP_SEC * 1000);
  }

  private stepGameplayTip(delta: number): void {
    const wrap = document.getElementById("gameplayTips");
    if (!wrap || wrap.hasAttribute("hidden") || wrap.hasAttribute("data-mission-tip")) return;
    const n = GAMEPLAY_TIPS.length;
    this.gameplayTipIndex = (this.gameplayTipIndex + delta + n) % n;
    this.renderGameplayTip();
    this.restartGameplayTipsAutoAdvance();
  }

  private onResize(): void {
    if (this.captureSize) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    if (this.citadelDefeatShot) {
      this.updateOrthoFrustum(w, h);
      this.applyCitadelDefeatCamera();
      return;
    }
    const lesson = this.activeTutorialLesson;
    if (lesson) {
      const position = this.camera.position.clone();
      const rotation = this.camera.quaternion.clone();
      this.camera.clearViewOffset();
      this.recomputeMapFraming(w, h);
      this.camera.position.copy(position);
      this.camera.quaternion.copy(rotation);
      this.camera.updateMatrixWorld(true);
      lesson.stepCamera(0);
      return;
    }
    const currentZoom = this.camera.zoom;
    const wasFullyZoomedOut = currentZoom <= this.mapFullFrameZoom + 1e-5;
    const wasBoardOverview = Math.abs(currentZoom - this.mapBoardFrameZoom) < 1e-4 &&
      this.tmpCameraPivotWorld.copy(this.cameraCinematicPivot).add(this.mapPanOffset).distanceToSquared(this.mapBoardFramePivot) < 1e-8;
    const startZoom = this.recomputeMapFraming(w, h);
    if (this.citadelOpening) {
      this.citadelOpening.mapZoom = this.waveCameraEnabled ? this.mapBoardFrameZoom : startZoom;
      if (this.waveCameraEnabled) {
        this.cameraCinematicPivot.copy(this.orbitRestTarget);
        this.mapPanOffset.copy(this.mapBoardFramePivot).sub(this.orbitRestTarget);
      }
      this.stepCitadelOpening(0);
      return;
    }
    if (this.waveCameraEnabled && wasBoardOverview) {
      this.camera.zoom = this.mapBoardFrameZoom;
      this.cameraCinematicPivot.copy(this.mapBoardFramePivot);
      this.mapPanOffset.set(0, 0, 0);
      if (this.followingWaveCamera) this.resumeWaveCameraFromView();
      else this.transferWaveCameraToManualView();
    } else this.camera.zoom = this.waveCameraEnabled ? currentZoom : wasFullyZoomedOut ? this.mapFullFrameZoom : startZoom;
    this.camera.updateProjectionMatrix();
    this.applyCameraFromPivot();
  }

  private updateOrthoFrustum(width: number, height: number): void {
    const aspect = width / Math.max(height, 1e-6);
    const halfH = ORTHO_VIEW_HALF_HEIGHT;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  /** Shift along the viewing axis to clear the front edge of the sand at wide zoom. */
  private clearBoardNearPlane(fog: THREE.Fog): void {
    const [gw, gd] = this.doc.gridSize;
    const axis = this.pivotToCameraOffset;
    const distance = axis.length();
    const pad = MAP_BOARD_BORDER_WIDTH + ORTHO_MAP_FIT_GRID_PAD;
    const horizontalReach = Math.hypot((gw - 1) * 0.5 + pad, (gd - 1) * 0.5 + pad);
    const cornerDepth = (Math.hypot(axis.x, axis.z) * horizontalReach +
      axis.y * (ORTHO_MAP_FIT_Z_HI + terrainHeightBounds(this.doc.terrain).max)) / distance;
    const retreat = Math.max(0, cornerDepth + 2 * ORTHO_CAMERA_NEAR - distance);
    axis.setLength(distance + retreat);
    fog.near += retreat;
    fog.far += retreat;
  }

  /** Camera pose for map-fit probe: rest pivot, no user pan. */
  private syncCameraForMapFitProbe(pivot: THREE.Vector3): void {
    this.tmpCameraPivotWorld.copy(pivot);
    this.camera.position
      .copy(this.tmpCameraPivotWorld)
      .add(this.pivotToCameraOffset);
    this.camera.lookAt(this.tmpCameraPivotWorld);
    this.camera.updateMatrixWorld(true);
  }

  private fillMapFitCornerPool(pad: number): void {
    const [gw, gd] = this.doc.gridSize;
    const xMin = -(gw - 1) * 0.5 - pad;
    const xMax = (gw - 1) * 0.5 + pad;
    const zMin = -(gd - 1) * 0.5 - pad;
    const zMax = (gd - 1) * 0.5 + pad;
    const { min, max } = terrainHeightBounds(this.doc.terrain);
    let i = 0;
    for (const x of [xMin, xMax]) {
      for (const y of [ORTHO_MAP_FIT_Z_LO + min, ORTHO_MAP_FIT_Z_HI + max]) {
        for (const z of [zMin, zMax]) {
          this.mapFitCornerPool[i++]!.set(x, y, z);
        }
      }
    }
  }

  /** True if all map corner samples project inside NDC margin for current camera matrices. */
  private mapBoundsFitAtCurrentProjection(ndcMargin: number): boolean {
    const m = ndcMargin;
    for (const p of this.mapFitCornerPool) {
      this.mapFitProjectScratch.copy(p).project(this.camera);
      const r = this.mapFitProjectScratch;
      if (Math.abs(r.x) > m || Math.abs(r.y) > m) return false;
      if (r.z < -1 || r.z > 1) return false;
    }
    return true;
  }

  /**
   * True when some point on the map floor (grid sampled across playable tiles) lies in the viewport.
   * Uses tile coverage instead of bbox corners so zoomed-in views on the interior still count as visible.
   */
  private mapHasVisibleSample(ndcLimit = 1.02): boolean {
    const [gw, gd] = this.doc.gridSize;
    const nx = Math.min(MAP_VIEWPORT_TILE_SAMPLES, Math.max(gw, 1));
    const nz = Math.min(MAP_VIEWPORT_TILE_SAMPLES, Math.max(gd, 1));
    const ox = (gw - 1) * 0.5;
    const oz = (gd - 1) * 0.5;
    const y = 0.12;
    const lim = ndcLimit;
    this.camera.updateMatrixWorld(true);
    for (let ix = 0; ix < nx; ix++) {
      const fx = nx === 1 ? (gw - 1) * 0.5 : (ix / (nx - 1)) * (gw - 1);
      for (let iz = 0; iz < nz; iz++) {
        const fz = nz === 1 ? (gd - 1) * 0.5 : (iz / (nz - 1)) * (gd - 1);
        this.mapFitProjectScratch.set(fx - ox, y, fz - oz).project(this.camera);
        const r = this.mapFitProjectScratch;
        if (
          Math.abs(r.x) <= lim &&
          Math.abs(r.y) <= lim &&
          r.z >= -lim &&
          r.z <= lim
        ) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * If no map tile projects into the viewport, activate smooth pan recenter (any zoom).
   * Called when a map pan gesture ends (pointer up / cancel), not during drag.
   * Zoom-out to full frame sets {@link mapPanRecenterActive} from the wheel handler as well.
   */
  private updateMapPanOffscreenRecenter(): void {
    if (this.mapPanOffset.lengthSq() < 1e-12) {
      this.mapPanRecenterActive = false;
      return;
    }
    this.camera.updateMatrixWorld(true);
    if (!this.mapHasVisibleSample()) {
      this.mapPanRecenterActive = true;
    }
  }

  private stepMapPanRecenter(dt: number): void {
    if (!this.mapPanRecenterActive || this.waveCameraResumeAt !== 0) return;
    if (this.mapPanOffset.lengthSq() < 1e-12) {
      this.mapPanOffset.set(0, 0, 0);
      this.mapPanRecenterActive = false;
      return;
    }
    const step =
      1 - Math.exp(-MAP_PAN_RECENTER_SMOOTH_RATE * Math.min(dt, 0.1));
    this.mapPanOffset.lerp(this.orbitRestTarget, step);
    if (this.mapPanOffset.lengthSq() < 1e-10) {
      this.mapPanOffset.set(0, 0, 0);
      this.mapPanRecenterActive = false;
    }
  }

  private recomputeMapFraming(width: number, height: number): number {
    this.updateOrthoFrustum(width, height);
    this.syncCameraForMapFitProbe(this.orbitRestTarget);
    this.recomputeMapOverviewZooms();
    const borderPad = this.hasTerrain ? ORTHO_TERRAIN_START_BORDER_PAD : ORTHO_MAP_START_BORDER_PAD;
    return this.zoomToFitMap(ORTHO_MAP_FIT_GRID_PAD + MAP_STONE_BORDER_WIDTH + borderPad);
  }

  private recomputeMapOverviewZooms(): void {
    this.mapFullFrameZoom = this.zoomToFitMap(ORTHO_MAP_FIT_GRID_PAD + MAP_BOARD_BORDER_WIDTH);
    this.mapBoardFrameZoom = fitPlayableBoardFrame(this.mapBoardFitPoints, this.camera, this.pivotToCameraOffset,
      { left: -0.94, right: 0.94, bottom: -0.94, top: 0.94 }, this.mapBoardFramePivot, ORTHO_MAX_ZOOM);
  }

  /** Largest orthographic zoom that keeps the padded map bounds in frame. */
  private zoomToFitMap(pad: number): number {
    this.fillMapFitCornerPool(pad);
    let lo = ORTHO_ZOOM_SEARCH_LO;
    let hi = ORTHO_ZOOM_SEARCH_HI;
    for (let s = 0; s < ORTHO_ZOOM_SEARCH_STEPS; s++) {
      const mid = (lo + hi) * 0.5;
      this.camera.zoom = mid;
      this.camera.updateProjectionMatrix();
      if (this.mapBoundsFitAtCurrentProjection(ORTHO_MAP_FIT_NDC_MARGIN)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    let fit = lo * ORTHO_MAP_FIT_ZOOM_SAFETY;
    fit = Math.min(fit, ORTHO_MAX_ZOOM);
    fit = Math.max(fit, ORTHO_MAP_FIT_ABSOLUTE_FLOOR);
    return fit;
  }

  private applyCameraFromPivot(): void {
    this.tmpCameraPivotWorld
      .copy(this.cameraCinematicPivot)
      .add(this.mapPanOffset);
    this.camera.position
      .copy(this.tmpCameraPivotWorld)
      .add(this.pivotToCameraOffset);
    this.camera.lookAt(this.tmpCameraPivotWorld);
  }

  private beginCitadelOpening(): void {
    if (this.mapBoardIntroActive) {
      stepMapBoardIntro(this.mapBoardIntroPieces, Infinity, this.mapBoardIntroPieceEaseSec);
      this.finishMapBoardIntro();
    }

    const { gateCamera, gateFocusHeight } = TUTORIAL_CITADEL_OPENING;
    const citadel = this.board.citadel.root;
    const gate = citadel.getObjectByName("GateApproach100") ?? citadel;
    const focus = gate.getWorldPosition(new THREE.Vector3());
    focus.y += gateFocusHeight;
    this.citadelOpening = {
      position: citadel.localToWorld(new THREE.Vector3(...gateCamera)),
      focus,
      mapZoom: this.camera.zoom,
      elapsed: 0,
    };
    this.mount.inert = true;
    this.mount.setAttribute("data-citadel-opening", "");
    this.stepCitadelOpening(0);
  }

  private stepCitadelOpening(dt: number): void {
    const shot = this.citadelOpening;
    if (!shot) return;
    const { holdSec, riseSec, frameWidth, frameHeight } = TUTORIAL_CITADEL_OPENING;
    shot.elapsed += Math.min(dt, 0.1);
    const blend = THREE.MathUtils.smootherstep(shot.elapsed, holdSec, holdSec + riseSec);
    const gateZoom = Math.min(
      (this.camera.right - this.camera.left) / frameWidth,
      (this.camera.top - this.camera.bottom) / frameHeight,
    );
    const overviewPivot = this.waveCameraEnabled ? this.mapBoardFramePivot : this.orbitRestTarget;
    this.camera.position.copy(overviewPivot).add(this.pivotToCameraOffset).lerp(shot.position, 1 - blend);
    this.tmpCameraPivotWorld.lerpVectors(shot.focus, overviewPivot, blend);
    this.camera.lookAt(this.tmpCameraPivotWorld);
    this.camera.zoom = THREE.MathUtils.lerp(gateZoom, shot.mapZoom, blend);
    this.camera.updateProjectionMatrix();
    if (blend === 1) {
      this.finishCitadelOpening();
      if (this.followingWaveCamera) this.resumeWaveCameraFromView();
      else this.extendWaveCameraPause();
    }
  }

  private finishCitadelOpening(): void {
    this.citadelOpening = undefined;
    this.mount.inert = false;
    this.mount.removeAttribute("data-citadel-opening");
  }

  private bindMapRotateButton(options: AddEventListenerOptions): void {
    const button = document.querySelector<HTMLButtonElement>("#rotateMapCamera");
    if (!button) return;
    this.mapRotateButton = button;
    button.addEventListener("click", () => this.rotateMapCamera(), options);
    const controls = button.parentElement;
    const dock = document.getElementById("placementDock");
    const armory = document.querySelector(".hud-right-rail__panel");
    const hud = document.getElementById("gameHud");
    const observer = new ResizeObserver(() => {
      const { left, right } = button.getBoundingClientRect();
      let clearance = 0;
      for (const panel of [dock, armory]) {
        if (!panel || getComputedStyle(panel).visibility === "hidden") continue;
        const bounds = panel.getBoundingClientRect();
        if (bounds.height > 0 && bounds.left < right + 8 && bounds.right > left - 8) {
          clearance = Math.max(clearance, window.innerHeight - bounds.top + 8);
        }
      }
      controls?.style.setProperty("--rotate-hud-clearance", `${clearance}px`);
    });
    for (const panel of [dock, armory, hud]) if (panel) observer.observe(panel);
    this.mapRotateObserver = observer;
  }

  private canRotateMapCamera(): boolean {
    return !this.mapTurn && !this.mapBoardIntroActive && !this.activeTutorialLesson && !this.defenseDrawerOpen &&
      this.activeCanvasPointers.size === 0 && this.session.getOutcome() === "playing";
  }

  private get tutorialRotationRequired(): boolean {
    if (!this.tutorialUi || this.tutorialRotationCompleted || this.placementType !== "arc_spine" ||
        this.doc.id !== TUTORIAL_TIDEHEART_MISSION_ID) return false;
    const target = this.session.getTutorialBuildTarget();
    return target?.wave === 4 && target.position[0] === 6 && target.position[1] === 5;
  }

  private rotateMapCamera(): void {
    if (!this.canRotateMapCamera()) return;
    this.pauseWaveCamera();
    this.mapTurn = {
      from: this.mapYaw,
      elapsed: 0,
      wasZoomedOut: this.camera.zoom <= this.mapFullFrameZoom + 1e-5,
      completesTutorial: this.tutorialRotationRequired,
    };
    this.terrainDither?.clear();
    this.setPlacementHoverCell(null);
    if (this.reduceMotion) this.stepMapCameraTurn(MAP_CAMERA_TURN_SEC);
  }

  private stepMapCameraTurn(dt: number): void {
    const turn = this.mapTurn;
    if (!turn) return;
    turn.elapsed = Math.min(turn.elapsed + dt, MAP_CAMERA_TURN_SEC);
    const progress = THREE.MathUtils.smoothstep(turn.elapsed, 0, MAP_CAMERA_TURN_SEC);
    this.mapYaw = THREE.MathUtils.euclideanModulo(turn.from + progress * Math.PI / 2, Math.PI * 2);
    this.pivotToCameraOffset.copy(this.mapCameraBaseOffset).applyAxisAngle(MAP_ROTATION_AXIS, this.mapYaw);
    if (turn.elapsed !== MAP_CAMERA_TURN_SEC) return;

    this.mapTurn = undefined;
    this.extendWaveCameraPause();
    if (turn.completesTutorial) this.tutorialRotationCompleted = true;
    const zoom = this.camera.zoom;
    this.syncCameraForMapFitProbe(this.orbitRestTarget);
    this.recomputeMapOverviewZooms();
    this.camera.zoom = this.waveCameraEnabled ? zoom : turn.wasZoomedOut ? this.mapFullFrameZoom : Math.max(zoom, this.mapFullFrameZoom);
    this.camera.updateProjectionMatrix();
    this.applyCameraFromPivot();
    if (this.placementType !== null && this.terrainMouseInCanvas) {
      this.setPlacementHoverCell(this.pickGridCellAtClient(this.terrainMouse.x, this.terrainMouse.y));
    }
  }

  private stepCitadelDefeatCamera(dt: number): void {
    if (this.citadelDefeatShot) {
      if (this.citadelDefeatShot.elapsed === CITADEL_DEFEAT_APPROACH_SEC) return;
      this.citadelDefeatShot.elapsed = Math.min(
        this.citadelDefeatShot.elapsed + Math.min(dt, 0.12),
        CITADEL_DEFEAT_APPROACH_SEC,
      );
    } else {
      const focus = this.board.citadel.getCrystalWorldCenter(new THREE.Vector3());
      focus.y -= 0.10;
      this.citadelDefeatShot = {
        startPivot: this.cameraCinematicPivot.clone().add(this.mapPanOffset),
        focus,
        startZoom: this.camera.zoom,
        elapsed: 0,
      };
      this.mapPanOffset.set(0, 0, 0);
      this.mapPanRecenterActive = false;
      this.updateMapNavigateEnabled();
    }
    this.applyCitadelDefeatCamera();
  }

  private applyCitadelDefeatCamera(): void {
    const shot = this.citadelDefeatShot;
    if (!shot) return;
    const blend = THREE.MathUtils.smoothstep(shot.elapsed, 0, CITADEL_DEFEAT_APPROACH_SEC);
    const zoom = Math.min(
      (this.camera.right - this.camera.left) / CITADEL_DEFEAT_FRAME_WIDTH,
      (this.camera.top - this.camera.bottom) / CITADEL_DEFEAT_FRAME_HEIGHT,
      ORTHO_MAX_ZOOM,
    );
    this.cameraCinematicPivot.lerpVectors(shot.startPivot, shot.focus, blend);
    this.camera.zoom = THREE.MathUtils.lerp(shot.startZoom, zoom, blend);
    this.camera.updateProjectionMatrix();
    this.applyCameraFromPivot();
  }

  private beginMapBoardIntro(): void {
    const intro = buildMapBoardIntro(
      this.doc,
      this.cellPickEntries,
      this.board.root,
      this.decorationsGroup,
      this.camera,
      this.mapBoardIntroScratchA,
      this.mapBoardIntroScratchB,
    );
    this.mapBoardIntroPieces = intro.pieces;
    this.mapBoardIntroPieceEaseSec = intro.pieceEaseSec;
    this.mapBoardIntroElapsed = 0;
    this.mapBoardIntroActive = this.mapBoardIntroPieces.length > 0;
  }

  private finishMapBoardIntro(): void {
    this.board.finishTileIntro();
    this.decorationMotion = createDecorationMotion(this.decorationsGroup);
    this.mapBoardIntroPieces = [];
    this.mapBoardIntroActive = false;
    this.extendWaveCameraPause();
    for (const v of this.defenseObjects.values()) {
      v.root.visible = true;
    }
    for (const v of this.enemyObjects.values()) {
      v.root.visible = true;
    }
  }

  private updateMapNavigateEnabled(): void {
    if (this.citadelDefeatShot || this.activeTutorialLesson) {
      this.mapPanEnabled = false;
      this.mapZoomEnabled = false;
      return;
    }
    const playing = this.session.getOutcome() === "playing";
    const focused = playing && this.defenseDrawerOpen;
    this.mapPanEnabled = playing && !this.placementType && !focused;
    const focusZoomBusy =
      playing &&
      (focused || this.defenseFocusZoomBlend > 0.02);
    this.mapZoomEnabled = !focusZoomBusy;
  }

  private endMapPanPointer(pointerId: number): void {
    if (this.mapPanPointerId === pointerId) {
      this.mapPanActive = false;
      this.mapPanDragLast = null;
      this.mapPanPointerId = null;
    }
  }

  private releaseMapPanPointerCapture(): void {
    const el = this.renderer.domElement;
    const id = this.mapPanPointerCaptureId;
    if (id == null) return;
    this.mapPanPointerCaptureId = null;
    try {
      el.releasePointerCapture(id);
    } catch {
      /* not captured */
    }
  }

  private clearPinchGesture(): void {
    this.pinchStartSepPx = null;
    this.pinchStartZoom = null;
  }

  private releasePlacementPointerCapture(): void {
    const el = this.renderer.domElement;
    const id = this.placementPointerCaptureId;
    if (id == null) return;
    this.placementPointerCaptureId = null;
    try {
      el.releasePointerCapture(id);
    } catch {
      /* not captured */
    }
  }

  private resetPlacementStability(): void {
    this.placementHoverCell = null;
    this.placementLockedCell = null;
    this.placementListenForCellChange = true;
    this.placementCellDwellSec = 0;
    this.placementPendingCell = null;
    this.placementCameraCruiseT = 1;
    this.placementPostCameraSettleSec = 0;
  }

  /** Clears press-hold state; call when multitouch starts or placement mode exits. */
  private resetPlacementPointerGesture(): void {
    this.releasePlacementPointerCapture();
    this.placementGesturePointerId = null;
    this.placementGestureHoldSec = 0;
    this.placementArmed = false;
    this.placementGhostGroup.visible = false;
    this.resetPlacementStability();
  }

  private interruptPlacementGestureForMultitouch(): void {
    this.resetPlacementPointerGesture();
  }

  private disposePlacementGhostChildren(): void {
    for (const c of [...this.placementGhostGroup.children]) {
      this.placementGhostGroup.remove(c);
      disposeObject3DTree(c);
    }
    this.placementGhostDefenseType = null;
  }

  private applyGhostTowerOpacity(tower: DefenseTowerVisual): void {
    tower.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Sprite)) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        material.transparent = true;
        material.opacity = PLACEMENT_GHOST_OPACITY;
        material.depthWrite = false;
      }
    });
  }

  private rebuildPlacementGhost(): void {
    const t = this.placementType;
    this.disposePlacementGhostChildren();
    if (t === null) return;
    const tower = createDefenseTowerMesh(
      PLACEMENT_PREVIEW_DEFENSE_ID,
      t,
      1,
      this.entitySpriteAtlas,
      this.arcSpineModels,
      this.bubbleShotgunModels,
      this.tideheartLaserModels,
      this.vibrationZoneModels,
      this.currentCannonModels,
    );
    tower.userData.defenseId = undefined;
    this.applyGhostTowerOpacity(tower);
    this.placementGhostGroup.add(tower);
    this.placementGhostDefenseType = t;
  }

  private ensurePlacementGhostBuilt(): void {
    if (
      this.placementType !== null &&
      this.placementGhostDefenseType !== this.placementType
    ) {
      this.rebuildPlacementGhost();
    }
  }

  private beginPlacementPointerGesture(e: PointerEvent, el: HTMLElement): void {
    this.resetPlacementPointerGesture();
    if (this.terrainDither && e.pointerType === "mouse") this.placementHoverCell = this.pickGridCell(e);
    this.placementGesturePointerId = e.pointerId;
    this.placementGestureHoldSec = 0;
    this.placementArmed = false;
    this.placementGestureSlowCamera =
      e.pointerType === "touch" || e.pointerType === "pen";
    try {
      el.setPointerCapture(e.pointerId);
      this.placementPointerCaptureId = e.pointerId;
    } catch {
      this.placementPointerCaptureId = null;
    }
  }

  private stepPlacementHold(dt: number): void {
    if (
      this.placementType === null ||
      this.placementGesturePointerId === null ||
      this.placementArmed ||
      this.activeCanvasPointers.size >= 2
    ) {
      return;
    }
    if (!this.activeCanvasPointers.has(this.placementGesturePointerId)) {
      return;
    }
    this.placementGestureHoldSec += dt;
    const need =
      this.placementGestureSlowCamera
        ? PLACEMENT_HOLD_SEC_TOUCH
        : PLACEMENT_HOLD_SEC_MOUSE;
    if (this.placementGestureHoldSec < need) return;
    this.placementArmed = true;
    this.orthoZoomAtPlacementStart = this.camera.zoom;
    this.ensurePlacementGhostBuilt();
    this.syncPlacementGhostFromPreview();

    let primeCell: { gx: number; gz: number } | null = this.placementHoverCell;
    if (primeCell === null) {
      const pt = this.activeCanvasPointers.get(this.placementGesturePointerId);
      if (pt) {
        primeCell = this.pickGridCellAtClient(pt.x, pt.y);
      }
    }
    if (
      primeCell !== null &&
      this.placementCellQualifiesForStableDrag(primeCell.gx, primeCell.gz)
    ) {
      this.startPlacementCameraCruise(null, null, primeCell.gx, primeCell.gz);
    }
  }

  private startPlacementCameraCruise(
    fromGx: number | null,
    fromGz: number | null,
    toGx: number,
    toGz: number,
  ): void {
    if (fromGx != null && fromGz != null) {
      const wf = worldFromGrid(fromGx, fromGz, this.doc, DEFENSE_FOCUS_LOOK_AT_Y);
      placementCinematicPivotForCellWorld(
        wf,
        this.mapPanOffset,
        this.placementCruisePivotFrom,
      );
    } else {
      this.placementCruisePivotFrom.copy(this.orbitRestTarget);
    }
    const wt = worldFromGrid(toGx, toGz, this.doc, DEFENSE_FOCUS_LOOK_AT_Y);
    placementCinematicPivotForCellWorld(
      wt,
      this.mapPanOffset,
      this.placementCruisePivotTo,
    );
    this.placementLockedCell = { gx: toGx, gz: toGz };
    this.placementCameraCruiseT = 0;
    this.placementListenForCellChange = false;
    this.placementPendingCell = null;
    this.placementCellDwellSec = 0;
  }

  private cellsEqual(
    a: { gx: number; gz: number } | null,
    b: { gx: number; gz: number } | null,
  ): boolean {
    if (a === null || b === null) return false;
    return a.gx === b.gx && a.gz === b.gz;
  }

  private stepPlacementCellStability(dt: number): void {
    if (
      this.placementType === null ||
      !this.placementArmed ||
      this.placementGesturePointerId === null ||
      this.activeCanvasPointers.size >= 2
    ) {
      return;
    }
    if (!this.activeCanvasPointers.has(this.placementGesturePointerId)) {
      return;
    }

    if (!this.placementListenForCellChange) {
      if (this.placementCameraCruiseT < 1 - 1e-6) {
        this.placementCameraCruiseT = Math.min(
          1,
          this.placementCameraCruiseT + dt / PLACEMENT_CAMERA_CRUISE_DURATION_SEC,
        );
        return;
      }
      this.placementPostCameraSettleSec += dt;
      if (this.placementPostCameraSettleSec >= PLACEMENT_POST_CAMERA_SETTLE_SEC) {
        this.placementListenForCellChange = true;
        this.placementPostCameraSettleSec = 0;
        this.placementPendingCell = null;
        this.placementCellDwellSec = 0;
      }
      return;
    }

    const h = this.placementHoverCell;
    if (h === null) {
      this.placementPendingCell = null;
      this.placementCellDwellSec = 0;
      return;
    }

    if (!this.placementCellQualifiesForStableDrag(h.gx, h.gz)) {
      this.placementPendingCell = null;
      this.placementCellDwellSec = 0;
      return;
    }

    const L = this.placementLockedCell;
    if (L !== null && h.gx === L.gx && h.gz === L.gz) {
      this.placementPendingCell = null;
      this.placementCellDwellSec = 0;
      return;
    }

    if (!this.cellsEqual(this.placementPendingCell, h)) {
      this.placementPendingCell = { gx: h.gx, gz: h.gz };
      this.placementCellDwellSec = 0;
      return;
    }

    this.placementCellDwellSec += dt;
    if (this.placementCellDwellSec < PLACEMENT_CELL_DWELL_SEC) return;

    if (L === null) {
      this.startPlacementCameraCruise(null, null, h.gx, h.gz);
    } else {
      this.startPlacementCameraCruise(L.gx, L.gz, h.gx, h.gz);
    }
  }

  private applyPlacementPreviewVisuals(
    cell: { gx: number; gz: number } | null,
  ): void {
    if (cell === null || this.placementType === null) {
      this.rangePreviewGroup.visible = false;
      this.placementFootprintGroup.visible = false;
      this.placementHoverAllowed = null;
      return;
    }
    const placing = this.placementType;
    const cost = this.session.getDefenseBuildCost(placing, [cell.gx, cell.gz]);
    const shells = this.session.economy.getShells();
    const placeOk = this.canPlaceTower(cell.gx, cell.gz);
    const afford = shells >= cost;
    const allowed = placeOk && afford;

    const w = worldFromGrid(cell.gx, cell.gz, this.doc, RANGE_PREVIEW_Y);
    this.rangePreviewGroup.position.copy(w);
    this.rangePreviewGroup.visible = !this.hasTerrain || placeOk;
    if (this.hasTerrain && placeOk) {
      const key = `${cell.gx}:${cell.gz}`;
      if (key !== this.placementCoverageKey) {
        this.placementCoverageKey = key;
        this.clearRangePreviewMeshes(this.rangePreviewGroup);
        this.fillAttackRangePreview(this.rangePreviewGroup, placing, 1, false, [cell.gx, cell.gz]);
      }
    }

    const wf = worldFromGrid(
      cell.gx,
      cell.gz,
      this.doc,
      MAP_TILE_SURFACE_Y + 0.001,
    );
    this.placementFootprintGroup.position.set(wf.x, wf.y, wf.z);
    this.placementFootprintGroup.visible = true;

    const fpMat = this.placementFootprintMesh.material as THREE.MeshBasicMaterial;
    if (allowed) {
      fpMat.color.setHex(COLORS.placementPreviewAllowed);
      fpMat.opacity = 0.38;
    } else {
      fpMat.color.setHex(COLORS.placementPreviewBlocked);
      fpMat.opacity = 0.44;
    }

    if (this.placementHoverAllowed !== allowed) {
      this.placementHoverAllowed = allowed;
      if (!this.hasTerrain) this.applyPlacementRangeRingTint(allowed);
    }
  }

  /**
   * Same tile as the range ring / footprint: locked cell after hold-to-preview,
   * otherwise the grid cell under the pointer.
   */
  private placementDisplayCellForPreview(): { gx: number; gz: number } | null {
    if (this.placementType === null || this.tutorialRotationRequired) return null;
    const hover = this.placementHoverCell;
    const locked = this.placementArmed ? this.placementLockedCell : null;
    let cell = locked ?? hover;
    if (locked && hover && this.terrainDither && this.terrainMouseInCanvas && !this.placementGestureSlowCamera &&
        terrainHeightAt(this.doc.terrain, [hover.gx, hover.gz]) !== terrainHeightAt(this.doc.terrain, [locked.gx, locked.gz])) {
      cell = hover;
    }
    if (cell && this.session.tutorial && !this.canPlaceTower(cell.gx, cell.gz)) return null;
    return cell;
  }

  private syncPlacementGhostFromPreview(): void {
    if (this.placementType === null) {
      this.placementGhostGroup.visible = false;
      return;
    }
    const c = this.placementDisplayCellForPreview();
    if (c === null) {
      this.placementGhostGroup.visible = false;
      return;
    }
    this.ensurePlacementGhostBuilt();
    const w = worldFromGrid(c.gx, c.gz, this.doc, DEFENSE_TOWER_ANCHOR_Y);
    this.placementGhostGroup.position.set(w.x, w.y, w.z);
    this.placementGhostGroup.visible = true;
  }

  private beginPinchIfTwoTouches(): void {
    if (this.activeCanvasPointers.size !== 2 || !this.mapZoomEnabled) return;
    const pts = [...this.activeCanvasPointers.values()];
    const d = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
    if (d < PINCH_MIN_START_SEP_PX) return;
    this.pinchStartSepPx = d;
    this.pinchStartZoom = this.camera.zoom;
  }

  private applyPinchZoomFromActivePointers(): void {
    if (
      this.pinchStartSepPx == null ||
      this.pinchStartZoom == null ||
      this.activeCanvasPointers.size !== 2
    ) {
      return;
    }
    const pts = [...this.activeCanvasPointers.values()];
    const d = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
    if (this.pinchStartSepPx < 1e-3) return;
    const ratio = d / this.pinchStartSepPx;
    if (Math.abs(ratio - 1) > 0.01) this.pauseWaveCamera();
    const prev = this.camera.zoom;
    const nextZoom = THREE.MathUtils.clamp(
      this.pinchStartZoom * ratio,
      this.mapFullFrameZoom,
      ORTHO_MAX_ZOOM,
    );
    this.camera.zoom = nextZoom;
    const zoomingOut = nextZoom < prev - 1e-8;
    if (zoomingOut && nextZoom <= this.mapFullFrameZoom + 1e-5) {
      this.mapPanRecenterActive = true;
    }
    if (Math.abs(this.camera.zoom - prev) > 1e-8) {
      this.camera.updateProjectionMatrix();
      this.applyCameraFromPivot();
    }
  }

  /**
   * Shared cleanup when a pointer leaves the canvas gesture (up/cancel).
   * Keeps pinch + pan state consistent for multitouch.
   */
  private removeCanvasPointerFromTracking(e: PointerEvent): {
    verifyMapPanRecenter: boolean;
  } {
    const verifyMapPanRecenter =
      this.mapPanPointerId === e.pointerId && this.mapPanActive;

    this.activeCanvasPointers.delete(e.pointerId);
    if (this.mapPanPointerCaptureId === e.pointerId) {
      this.releaseMapPanPointerCapture();
    }
    if (this.placementGesturePointerId === e.pointerId) {
      this.releasePlacementPointerCapture();
      this.placementGesturePointerId = null;
      this.placementGestureHoldSec = 0;
      this.placementArmed = false;
      this.placementGhostGroup.visible = false;
      this.resetPlacementStability();
    }

    if (this.activeCanvasPointers.size < 2) {
      this.clearPinchGesture();
    }

    this.endMapPanPointer(e.pointerId);

    if (this.activeCanvasPointers.size === 1 && this.mapPanEnabled) {
      const el = this.renderer.domElement;
      const first = this.activeCanvasPointers.entries().next();
      if (!first.done) {
        const [pid, pt] = first.value;
        this.mapPanActive = true;
        this.mapPanPointerId = pid;
        this.mapPanDragLast = { x: pt.x, y: pt.y };
        try {
          el.setPointerCapture(pid);
          this.mapPanPointerCaptureId = pid;
        } catch {
          this.mapPanPointerCaptureId = null;
        }
      }
    }

    return { verifyMapPanRecenter };
  }

  private onWindowPointerMoveForPan(e: PointerEvent): void {
    if (this.activeCanvasPointers.has(e.pointerId)) {
      this.activeCanvasPointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
      });
    }

    if (this.activeCanvasPointers.size === 2 && this.mapZoomEnabled) {
      if (this.pinchStartSepPx == null) {
        this.beginPinchIfTwoTouches();
      }
      if (this.pinchStartSepPx != null) {
        this.applyPinchZoomFromActivePointers();
      }
      return;
    }

    if (!this.mapPanActive || !this.mapPanDragLast) return;
    if (e.pointerId !== this.mapPanPointerId) return;
    if (!this.mapPanEnabled) return;
    if (e.pointerType === "mouse" && (e.buttons & 1) === 0) return;

    const dx = e.clientX - this.mapPanDragLast.x;
    const dy = e.clientY - this.mapPanDragLast.y;
    if (this.slotPointerStart?.touch) {
      if (dx * dx + dy * dy <= TOUCH_MAP_TAP_SLOP_PX ** 2) return;
      this.slotPointerStart = null;
    }
    this.mapPanDragLast = { x: e.clientX, y: e.clientY };
    if (dx === 0 && dy === 0) return;

    this.pauseWaveCamera();
    this.mapPanRecenterActive = false;
    this.camera.updateMatrixWorld();
    const el = this.renderer.domElement;
    const w = Math.max(el.clientWidth, 1);
    const h = Math.max(el.clientHeight, 1);
    const worldPerPixX =
      ((this.camera.right - this.camera.left) / this.camera.zoom / w) *
      MAP_PAN_ZOOM_SENS;
    const worldPerPixY =
      ((this.camera.top - this.camera.bottom) / this.camera.zoom / h) *
      MAP_PAN_ZOOM_SENS;
    const right = this.mapPanRightScratch
      .setFromMatrixColumn(this.camera.matrixWorld, 0)
      .normalize();
    const up = this.mapPanUpScratch
      .setFromMatrixColumn(this.camera.matrixWorld, 1)
      .normalize();
    this.mapPanOffset.addScaledVector(right, -dx * worldPerPixX);
    this.mapPanOffset.addScaledVector(up, dy * worldPerPixY);
    this.applyCameraFromPivot();
  }

  private onCanvasWheelZoom(e: WheelEvent): void {
    if (!this.mapZoomEnabled || this.mapTurn) return;
    e.preventDefault();
    this.pauseWaveCamera();
    const scale = Math.pow(0.95, e.deltaY * 0.05);
    const zoomingOut = scale > 1;
    const prev = this.camera.zoom;
    const nextZoom = THREE.MathUtils.clamp(
      this.camera.zoom / scale,
      this.mapFullFrameZoom,
      ORTHO_MAX_ZOOM,
    );
    this.camera.zoom = nextZoom;
    if (zoomingOut && nextZoom <= this.mapFullFrameZoom + 1e-5) {
      this.mapPanRecenterActive = true;
    }
    if (Math.abs(this.camera.zoom - prev) > 1e-8) {
      this.camera.updateProjectionMatrix();
      this.applyCameraFromPivot();
    }
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (this.activeTutorialLesson || this.mount.closest("[inert]")) return;
    if (this.tabCycleDefenseDrawer(ev)) return;
    if (ev.key === "Escape") {
      if (this.supplyCardsUi?.areaCard) {
        this.supplyCardsUi.cancelAim();
      } else if (this.placementType !== null) {
        this.clearPlacementMode();
      } else if (this.defenseDrawerOpen) {
        this.closeDefenseDrawer();
      } else {
        this.clearSelection();
      }
      return;
    }
    if (ev.repeat) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (this.session.getOutcome() !== "playing") return;

    const idx = hotbarIndexFromKey(ev.key);
    if (idx === null || idx >= this.armoryDefenses.length) return;
    this.onArmoryDefenseClick(this.armoryDefenses[idx]!);
  }

  private onArmoryDefenseClick(type: DefenseTypeKey): void {
    if (this.session.getOutcome() !== "playing") return;
    this.supplyCardsUi?.cancelAim();
    if (this.placementType === type) {
      this.clearPlacementMode();
      return;
    }
    if (this.session.tutorial && (
      this.mapBoardIntroActive || this.session.getTutorialBuildTarget()?.defense !== type
    )) return;
    this.clearSelection();
    if (this.armoryNarrowMql?.matches && this.armoryExpanded) {
      this.armoryExpanded = false;
      this.applyArmoryExpandedUi();
    }
    this.placementType = type;
    if (this.hasTerrain) this.stopGameplayTips();
    this.placementHoverAllowed = null;
    this.disposePlacementGhostChildren();
    this.resetPlacementPointerGesture();
    this.placementViewBlend = 0;
    this.rebuildPlacementRangeRings();
    this.syncOrbitWithPlacement();
    this.refreshInventoryUi();
  }

  private clearPlacementMode(): void {
    this.placementType = null;
    this.placementHoverAllowed = null;
    this.disposePlacementGhostChildren();
    this.resetPlacementPointerGesture();
    this.placementViewBlend = 0;
    this.rangePreviewGroup.visible = false;
    this.placementFootprintGroup.visible = false;
    this.rebuildPlacementRangeRings();
    this.syncOrbitWithPlacement();
    this.refreshInventoryUi();
  }

  /**
   * Mutates ring materials already built for {@link rangePreviewGroup} (primary then optional chain).
   */
  private applyPlacementRangeRingTint(allowed: boolean): void {
    const primary = allowed
      ? COLORS.rangePreviewPrimary
      : COLORS.placementPreviewBlocked;
    const chain = allowed ? COLORS.rangePreviewChain : 0xff8066;
    const primaryOp = allowed ? 0.45 : 0.36;
    const chainOp = allowed ? 0.35 : 0.28;
    let i = 0;
    for (const c of this.rangePreviewGroup.children) {
      if (!(c instanceof THREE.Mesh)) continue;
      const mat = c.material as THREE.MeshBasicMaterial;
      if (this.placementType === "arc_spine" && i === 1) {
        mat.color.setHex(chain);
        mat.opacity = chainOp;
      } else {
        mat.color.setHex(primary);
        mat.opacity = primaryOp;
      }
      i++;
    }
  }

  private readArmoryExpandedInitial(): boolean {
    try {
      const v = localStorage.getItem(this.armoryOpenStorageKey);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch {
      /* ignore */
    }
    return !this.armoryNarrowMql?.matches;
  }

  private persistArmoryExpanded(): void {
    try {
      localStorage.setItem(
        this.armoryOpenStorageKey,
        this.armoryExpanded ? "1" : "0",
      );
    } catch {
      /* ignore */
    }
  }

  private toggleArmoryExpanded(): void {
    this.armoryExpanded = !this.armoryExpanded;
    this.persistArmoryExpanded();
    this.applyArmoryExpandedUi();
  }

  private applyArmoryExpandedUi(): void {
    const rail = document.getElementById("hudRightRail");
    const btn = document.getElementById(
      "btnDefensesToggle",
    ) as HTMLButtonElement | null;
    rail?.classList.toggle("hud-right-rail--armory-collapsed", !this.armoryExpanded);
    if (btn) {
      btn.setAttribute("aria-expanded", this.armoryExpanded ? "true" : "false");
    }
    if (this.armoryExpanded) this.tutorialUi?.revealArmoryTarget();
  }

  private readMissionBarExpandedInitial(): boolean {
    try {
      const v = localStorage.getItem(this.missionBarOpenStorageKey);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch {
      /* ignore */
    }
    return true;
  }

  private persistMissionBarExpanded(): void {
    try {
      localStorage.setItem(
        this.missionBarOpenStorageKey,
        this.missionBarExpanded ? "1" : "0",
      );
    } catch {
      /* ignore */
    }
  }

  private toggleMissionBarExpanded(): void {
    this.missionBarExpanded = !this.missionBarExpanded;
    this.persistMissionBarExpanded();
    this.applyMissionBarExpandedUi();
  }

  private applyMissionBarExpandedUi(): void {
    const rail = document.getElementById("hudMissionRail");
    const btn = document.getElementById(
      "btnMissionBarToggle",
    ) as HTMLButtonElement | null;
    rail?.classList.toggle(
      "hud-mission-rail--bar-collapsed",
      !this.missionBarExpanded,
    );
    if (btn) {
      btn.setAttribute(
        "aria-expanded",
        this.missionBarExpanded ? "true" : "false",
      );
      btn.setAttribute(
        "aria-label",
        this.missionBarExpanded
          ? "Collapse mission controls"
          : "Expand mission controls",
      );
    }
  }

  private ensureDefenseInventoryGrid(): void {
    if (this.armoryGridBuilt) return;
    const grid = document.getElementById("defenseInventoryGrid");
    if (!grid) return;
    grid.replaceChildren();
    const hotkeyHint = document.getElementById("hudHotkeyHint");
    const [firstDefense] = this.armoryDefenses;
    if (hotkeyHint && firstDefense) {
      hotkeyHint.textContent = this.armoryDefenses.length === 1
        ? `Press 1 to select ${ARMORY_DISPLAY_NAME[firstDefense]}`
        : `Keys 1–${this.armoryDefenses.length} select a defense`;
    }
    this.armoryDefenses.forEach((type, index) => {
      const hotkey = String(index + 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "pick defense-inventory__btn defense-card--inventory defense-card--affordable";
      btn.dataset.defenseCard = type;
      btn.dataset.defense = type;
      const key = document.createElement("span");
      key.className = "defense-inventory__key";
      key.textContent = hotkey;
      key.setAttribute("aria-hidden", "true");
      const thumb = document.createElement("span");
      thumb.className = "defense-inventory__thumb";
      thumb.setAttribute("aria-hidden", "true");
      mountDefenseInventoryThumb(thumb, type);
      const tower = createDefenseTowerMesh(
        `armory_${type}`, type, 3, null,
        this.arcSpineModels, this.bubbleShotgunModels,
        this.tideheartLaserModels, this.vibrationZoneModels,
        this.currentCannonModels,
      );
      if (!this.armoryThumbnails.mount(thumb, tower)) disposeObject3DTree(tower);
      const invSvg = thumb.querySelector(".defense-focus-card__icon-svg");
      if (invSvg) {
        invSvg.classList.remove("defense-focus-card__icon-svg");
        invSvg.classList.add("defense-inventory__icon-svg");
      }
      const textWrap = document.createElement("span");
      textWrap.className = "defense-inventory__text";
      const titleEl = document.createElement("span");
      titleEl.className = "defense-inventory__title";
      titleEl.textContent = ARMORY_DISPLAY_NAME[type];
      const perkEl = document.createElement("span");
      perkEl.className = "defense-inventory__perk";
      perkEl.textContent = ARMORY_CARD_PERK[type];
      perkEl.id = `armory-perk-${type}`;

      const stats = document.createElement("span");
      stats.className = "defense-inventory__stats";
      stats.id = `armory-stats-${type}`;
      const range = type === "ink_veil" || type === "vibration_zone"
        ? auraRadiusTiles(type, 1)
        : attackRangeTiles(type, 1);
      let effect: [string, string];
      switch (type) {
        case "ink_veil":
          effect = ["Leak reduction", `${Math.round((1 - INK_CITADEL_DAMAGE_MULT[1]) * 100)}%`];
          break;
        case "vibration_zone":
          effect = ["Slow", `${Math.round(VIBRATION_SLOW[1] * 100)}%`];
          break;
        default:
          effect = ["Base damage", String(primaryDamageFor(type, 1))];
      }
      for (const [label, value] of [effect, ["Range", `${range} tiles`]]) {
        const stat = document.createElement("span");
        stat.className = "defense-inventory__stat";
        const statLabel = document.createElement("span");
        statLabel.className = "defense-inventory__stat-label";
        statLabel.textContent = label;
        const statValue = document.createElement("strong");
        statValue.className = "defense-inventory__stat-value";
        statValue.textContent = value;
        stat.append(statLabel, " ", statValue);
        stats.append(stat, " ");
      }
      btn.setAttribute("aria-describedby", `${perkEl.id} ${stats.id}`);

      const costWrap = document.createElement("span");
      costWrap.className = "defense-inventory__cost";
      const costIcon = document.createElement("span");
      costIcon.className = "defense-inventory__cost-icon";
      costIcon.setAttribute("aria-hidden", "true");
      const costNum = document.createElement("strong");
      costNum.dataset.defenseCost = "";
      const costUnit = document.createElement("span");
      costUnit.className = "defense-inventory__cost-unit";
      costUnit.textContent = "shells";
      costWrap.append(costIcon, costNum, costUnit);
      textWrap.append(titleEl, perkEl, stats, costWrap);
      btn.append(key, thumb, textWrap);
      btn.addEventListener("click", () => this.onArmoryDefenseClick(type));
      grid.append(btn);
    });
    this.armoryGridBuilt = true;
  }

  /** Edge fades on narrow viewports when the armory row scrolls horizontally. */
  private bindDefenseInventoryScrollFadeListeners(): void {
    if (this.defenseInventoryScrollRo !== null) return;
    const grid = document.getElementById("defenseInventoryGrid");
    const wrap = document.getElementById("defenseInventoryScrollWrap");
    if (!grid || !wrap) return;

    const sync = (): void => {
      this.syncDefenseInventoryScrollFade(wrap, grid);
    };

    const sig = this.abortController.signal;
    grid.addEventListener("scroll", sync, { passive: true, signal: sig });
    window.addEventListener("resize", sync, { passive: true, signal: sig });

    const ro = new ResizeObserver(() => {
      queueMicrotask(sync);
    });
    ro.observe(grid);
    ro.observe(wrap);
    this.defenseInventoryScrollRo = ro;
    queueMicrotask(sync);
  }

  private syncDefenseInventoryScrollFade(
    wrap: HTMLElement,
    grid: HTMLElement,
  ): void {
    const maxScroll = Math.max(0, grid.scrollWidth - grid.clientWidth);
    const scrollable = maxScroll > 4;
    const atStart = grid.scrollLeft <= 3;
    const atEnd = grid.scrollLeft >= maxScroll - 3;
    wrap.classList.toggle(
      "defense-inventory-scroll-wrap--scrollable",
      scrollable,
    );
    wrap.classList.toggle("defense-inventory-scroll-wrap--at-start", atStart);
    wrap.classList.toggle("defense-inventory-scroll-wrap--at-end", atEnd);
  }

  private setElementInert(el: HTMLElement | null, inert: boolean): void {
    if (!el) return;
    try {
      el.inert = inert;
    } catch {
      /* No inert: Tab trap still limits focus */
    }
  }

  /** Mission + armory rails inert while defense drawer is open or placement mode hides them (keyboard/AT). */
  private syncHudRailsInertOverlayLock(): void {
    const playing = this.session.getOutcome() === "playing";
    const drawer = document.getElementById("defenseDetailDrawer");
    const drawerOpen = !!(drawer && !drawer.hidden);
    const placementLocksRails = playing && this.placementType !== null;
    const lockRails = drawerOpen || placementLocksRails;
    this.setElementInert(document.getElementById("hudMissionRail"), lockRails);
    this.setElementInert(document.getElementById("hudRightRail"), lockRails);
  }

  /** Keep focus inside the open defense detail drawer (dialog pattern). */
  private tabCycleDefenseDrawer(ev: KeyboardEvent): boolean {
    if (ev.key !== "Tab") return false;
    const drawer = document.getElementById("defenseDetailDrawer");
    if (
      !drawer ||
      drawer.hidden ||
      !drawer.classList.contains("defense-detail-drawer--open")
    ) {
      return false;
    }
    const sel =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const raw = Array.from(drawer.querySelectorAll<HTMLElement>(sel));
    const focusables = raw.filter((el) => {
      if (el.closest("[hidden]")) return false;
      if (el.getAttribute("aria-hidden") === "true") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (focusables.length === 0) return false;
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const active = document.activeElement as HTMLElement | null;
    const inDrawer = !!(active && drawer.contains(active));
    if (ev.shiftKey) {
      if (!inDrawer || active === first) {
        last.focus();
        ev.preventDefault();
        return true;
      }
    } else if (!inDrawer || active === last) {
      first.focus();
      ev.preventDefault();
      return true;
    }
    return false;
  }

  private syncDefenseDetailDrawerDom(snap: DefenseSnapshot | null): void {
    const backdrop = document.getElementById("defenseDetailBackdrop");
    const drawer = document.getElementById("defenseDetailDrawer");
    const title = document.getElementById("defenseDetailTitle");
    const sub = document.getElementById("defenseDetailSubtitle");
    const statsHost = document.getElementById("defenseDetailStats");
    const mechHost = document.getElementById("defenseDetailMechanics");
    const iconHost = document.getElementById("defenseDetailIcon");
    const btnTarget = document.getElementById(
      "defenseDetailTargeting",
    ) as HTMLButtonElement | null;
    const btnUp = document.getElementById(
      "defenseDetailUpgrade",
    ) as HTMLButtonElement | null;
    const btnSal = document.getElementById(
      "defenseDetailSalvage",
    ) as HTMLButtonElement | null;

    const playing = this.session.getOutcome() === "playing";
    const open = playing && snap !== null;
    this.stats.dom.hidden = open;
    if (backdrop) {
      backdrop.hidden = !open;
      backdrop.setAttribute("aria-hidden", open ? "false" : "true");
    }
    if (drawer) {
      drawer.hidden = !open;
      drawer.classList.toggle("defense-detail-drawer--open", open);
      drawer.setAttribute("aria-hidden", open ? "false" : "true");
    }
    this.syncHudRailsInertOverlayLock();

    if (!snap || !statsHost || !mechHost || !title || !sub || !iconHost) return;

    const spec = buildPlacedDefenseTooltipSpec(snap);
    const hasTargetPriority = usesTargetPriority(snap.type);
    title.textContent = spec.title;
    sub.textContent = `Level ${spec.level} · [${snap.position[0]}, ${snap.position[1]}] · ${snap.id}`;
    mountDefenseCardIcon(iconHost, snap.type, 56, 56);

    statsHost.replaceChildren();
    for (const row of spec.core) {
      if (row.label === "Targeting" && !hasTargetPriority) continue;
      const wrap = document.createElement("div");
      wrap.className = "defense-detail-drawer__stat-row";
      const k = document.createElement("span");
      k.className = "defense-detail-drawer__stat-k";
      k.textContent = row.label;
      const v = document.createElement("span");
      v.className = "defense-detail-drawer__stat-v";
      v.textContent = row.value;
      wrap.append(k, v);
      statsHost.append(wrap);
    }

    mechHost.replaceChildren();
    for (const line of spec.mechanics) {
      const li = document.createElement("li");
      li.textContent = line;
      mechHost.append(li);
    }

    const tgt = spec.core.find((r) => r.label === "Targeting");
    if (btnTarget) {
      btnTarget.hidden = !hasTargetPriority;
      btnTarget.textContent = `Targeting: ${tgt?.value ?? snap.targetMode}`;
      btnTarget.disabled = !playing;
    }

    const makeShellIcon = (small?: boolean): HTMLSpanElement => {
      const el = document.createElement("span");
      el.className =
        "defense-detail-drawer__shell-icon" +
        (small ? " defense-detail-drawer__shell-icon--sm" : "");
      el.setAttribute("aria-hidden", "true");
      return el;
    };

    const shells = this.session.economy.getShells();
    const upCost = this.session.getDefenseUpgradeCost(snap);
    const upgradeLocked = upCost !== null && this.session.isTutorialUpgradeLocked(snap);
    const normalUpCost = DefenseController.upgradeShellCost(snap.level, buildCostL1(snap.type));
    const hintEl = document.getElementById("defenseDetailUpgradeHint");
    const compareEl = document.getElementById("defenseDetailUpgradeCompare");
    const maxEl = document.getElementById("defenseDetailUpgradeMax");

    if (btnUp && hintEl && compareEl && maxEl) {
      btnUp.classList.toggle("tutorial-upgrade-locked", upgradeLocked);
      btnUp.replaceChildren();
      if (snap.level >= 3 || upCost === null) {
        btnUp.appendChild(document.createTextNode("Max level"));
        btnUp.disabled = true;
        btnUp.removeAttribute("aria-describedby");
        hintEl.hidden = true;
        hintEl.textContent = "";
        hintEl.classList.remove("defense-detail-drawer__upgrade-hint--short");
        compareEl.hidden = true;
        compareEl.replaceChildren();
        maxEl.hidden = false;
      } else {
        maxEl.hidden = true;
        const nextLv = (snap.level + 1) as DefenseLevel;
        btnUp.disabled = !playing || upgradeLocked || shells < upCost;
        btnUp.setAttribute(
          "aria-describedby",
          "defenseDetailUpgradeHint defenseDetailUpgradeCompare",
        );
        const icon = makeShellIcon();
        const textWrap = document.createElement("span");
        textWrap.className = "defense-detail-drawer__upgrade-btn-text";
        const titleEl = document.createElement("span");
        titleEl.className = "defense-detail-drawer__upgrade-btn-title";
        titleEl.textContent = `Upgrade to L${nextLv}`;
        const costRow = document.createElement("span");
        costRow.className = "defense-detail-drawer__upgrade-btn-cost";
        costRow.append(
          makeShellIcon(true),
          document.createTextNode(`${upCost} shells`),
        );
        textWrap.append(titleEl, costRow);
        btnUp.append(icon, textWrap);

        if (playing) {
          if (upgradeLocked) {
            hintEl.hidden = false;
            hintEl.classList.remove("defense-detail-drawer__upgrade-hint--short");
            hintEl.textContent = "Upgrade locked by tutorial objectives.";
          } else if (shells < upCost) {
            hintEl.hidden = false;
            hintEl.classList.add("defense-detail-drawer__upgrade-hint--short");
            hintEl.textContent = `Need ${upCost - shells} more shells to upgrade.`;
          } else {
            hintEl.hidden = false;
            hintEl.classList.remove(
              "defense-detail-drawer__upgrade-hint--short",
            );
            const credit = (normalUpCost ?? upCost) - upCost;
            hintEl.textContent = credit > 0
              ? `Tutorial covers ${credit} shells for this upgrade.`
              : `You have ${shells} shells.`;
          }
        } else {
          hintEl.hidden = true;
          hintEl.textContent = "";
          hintEl.classList.remove("defense-detail-drawer__upgrade-hint--short");
        }

        const cmp = buildDefenseUpgradeCompare(snap);
        compareEl.replaceChildren();
        if (cmp) {
          compareEl.hidden = false;
          const cap = document.createElement("p");
          cap.className = "defense-detail-drawer__compare-caption";
          cap.textContent = "Current vs next";
          const head = document.createElement("div");
          head.className = "defense-detail-drawer__compare-head";
          const h0 = document.createElement("span");
          h0.textContent = "Stat";
          const h1 = document.createElement("span");
          h1.textContent = `L${snap.level}`;
          const h2 = document.createElement("span");
          h2.textContent = `L${nextLv}`;
          head.append(h0, h1, h2);
          compareEl.append(cap, head);
          for (const r of cmp) {
            const row = document.createElement("div");
            row.className =
              "defense-detail-drawer__compare-row" +
              (r.changed
                ? " defense-detail-drawer__compare-row--changed"
                : "");
            const k = document.createElement("span");
            k.className = "defense-detail-drawer__compare-k";
            k.textContent = r.label;
            const vb = document.createElement("span");
            vb.className = "defense-detail-drawer__compare-v";
            vb.textContent = r.before;
            const va = document.createElement("span");
            va.className =
              "defense-detail-drawer__compare-v defense-detail-drawer__compare-v--after";
            va.textContent = r.after;
            row.append(k, vb, va);
            compareEl.append(row);
          }
        }
      }
    }

    if (btnSal) {
      const sal = this.session.getDefenseSalvageValue(snap);
      btnSal.replaceChildren();
      btnSal.append(
        makeShellIcon(),
        document.createTextNode(`Salvage (+${sal} shells)`),
      );
      btnSal.disabled = !playing;
      btnSal.setAttribute(
        "aria-label",
        `Salvage defense for ${sal} shells refund`,
      );
    }
  }

  private syncTideheartBonusesUi(defenseId: string | null): void {
    const bonuses = defenseId === null ? [] : this.session.getTideheartTargetBonuses(defenseId);
    const key = defenseId === null ? "" : JSON.stringify([defenseId, bonuses]);
    if (key === this.tideheartBonusesUiCache) return;

    const section = document.getElementById("defenseDetailTideheartBonuses");
    const list = document.getElementById("defenseDetailTideheartBonusList");
    if (!section || !list) return;
    this.tideheartBonusesUiCache = key;
    section.hidden = defenseId === null;
    list.replaceChildren();
    if (section.hidden) return;

    if (bonuses.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "Hit an enemy to track its bonus.";
      list.appendChild(empty);
      return;
    }

    for (const { enemyId, enemyType, damageBonus } of bonuses) {
      const row = document.createElement("li");
      row.className = "defense-detail-drawer__stat-row";
      const name = document.createElement("span");
      const variant = this.session.getEnemies().get(enemyId)?.variant ?? "standard";
      name.textContent = `${ENEMY_VARIANTS[enemyType][variant].name} #${enemyId.replace(/^enemy_/, "")}`;
      const value = document.createElement("span");
      value.className = "defense-detail-drawer__stat-v";
      value.textContent = formatTideheartDamageBonus(damageBonus);
      row.append(name, value);
      list.appendChild(row);
    }
  }

  private syncDefenseDrawerUi(): void {
    const legacySel = document.getElementById(
      "section-selected-defense",
    ) as HTMLElement | null;
    if (legacySel) legacySel.hidden = true;

    const playing = this.session.getOutcome() === "playing";
    const id = playing && this.defenseDrawerOpen ? this.selectedDefenseId : null;
    const snap =
      id === null
        ? null
        : (this.session.map.getDefenses().find((d) => d.id === id) ?? null);
    this.syncTideheartBonusesUi(snap?.type === "tideheart_laser" ? snap.id : null);
    const shells = this.session.economy.getShells();
    const key =
      snap === null
        ? `closed:${playing}`
        : `${snap.id}:${snap.level}:${snap.targetMode}:${shells}:${this.session.getDefenseUpgradeCost(snap)}:${this.session.isTutorialUpgradeLocked(snap)}:${snap.position[0]},${snap.position[1]}`;
    if (key === this.defenseDrawerUiCache) return;
    this.defenseDrawerUiCache = key;
    this.syncDefenseDetailDrawerDom(snap);
  }

  private onDefenseTargeting(): void {
    const id = this.selectedDefenseId;
    if (!id || this.session.getOutcome() !== "playing") return;
    this.session.cycleDefenseTargetMode(id);
    this.syncDefenseDrawerUi();
  }

  private onDefenseUpgrade(): void {
    const id = this.selectedDefenseId;
    if (!id || this.session.getOutcome() !== "playing") return;
    const objective = this.session.tutorial?.next;
    if (this.session.tryUpgradeDefense(id)) {
      playDefenseUpgradeSfx();
      if (objective && this.session.tutorial?.isDone(objective)) this.clearSelection();
      this.updateHud();
      this.syncDefenseDrawerUi();
    }
  }

  private onDefenseDetailSalvage(): void {
    const id = this.selectedDefenseId;
    if (!id || this.session.getOutcome() !== "playing") return;
    if (this.session.trySalvageDefense(id)) {
      this.clearSelection();
      this.updateHud();
      this.refreshInventoryUi();
    }
  }

  private clearRangePreviewMeshes(group: THREE.Group): void {
    for (const c of [...group.children]) {
      group.remove(c);
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
    }
  }

  /**
   * Primary engagement ring + Arc Spine chain ring when applicable.
   * Mutates `group`; caller must clear first if replacing.
   */
  private fillAttackRangePreview(
    group: THREE.Group,
    type: DefenseTypeKey,
    level: DefenseLevel,
    emphasized = false,
    position?: GridPos,
  ): void {
    if (this.hasTerrain) {
      if (position) addRouteCoverage(group, this.doc, type, level, position, RANGE_PREVIEW_Y, emphasized);
      return;
    }
    const attackR = defenseEngagementRadius(type, level);
    const primaryOp = emphasized ? 0.62 : 0.45;
    const chainOp = emphasized ? 0.52 : 0.35;
    const primaryRing = makeRangeRingMesh(
      Math.max(0.04, attackR - 0.1),
      attackR + 0.1,
      COLORS.rangePreviewPrimary,
      primaryOp,
    );
    group.add(primaryRing);
    if (type === "arc_spine") {
      const chainR = arcSpineChainSearchRadius(level);
      const chainRing = makeRangeRingMesh(
        Math.max(0.04, chainR - 0.08),
        chainR + 0.08,
        COLORS.rangePreviewChain,
        chainOp,
      );
      group.add(chainRing);
    }
  }

  private rebuildPlacementRangeRings(): void {
    this.placementCoverageKey = null;
    this.clearRangePreviewMeshes(this.rangePreviewGroup);
    const t = this.placementType;
    if (!t) return;
    this.fillAttackRangePreview(this.rangePreviewGroup, t, 1);
  }

  private syncTowerHoverAttackRange(snap: DefenseSnapshot | null): void {
    if (!snap) {
      this.towerHoverRangeGroup.visible = false;
      this.towerHoverRangeCacheKey = null;
      return;
    }
    const key = `${snap.id}:${snap.type}:${snap.level}:${snap.position.join(",")}`;
    if (key !== this.towerHoverRangeCacheKey) {
      this.towerHoverRangeCacheKey = key;
      this.clearRangePreviewMeshes(this.towerHoverRangeGroup);
      this.fillAttackRangePreview(this.towerHoverRangeGroup, snap.type, snap.level, false, snap.position);
    }
    const w = worldFromGrid(...snap.position, this.doc, RANGE_PREVIEW_Y);
    this.towerHoverRangeGroup.position.set(w.x, w.y, w.z);
    this.towerHoverRangeGroup.visible = true;
  }

  private syncArcBlockedHopsPreview(): void {
    const preview = this.arcBlockedHopsPreview;
    if (!preview) return;
    let defense: DefenseSnapshot | undefined;
    if (this.placementType === "arc_spine" && this.rangePreviewGroup.visible) {
      const cell = this.placementDisplayCellForPreview();
      if (cell) {
        defense = { id: "preview", type: "arc_spine", level: 1, targetMode: "first", position: [cell.gx, cell.gz] };
      }
    } else if (this.selectionRangeGroup.visible) {
      const id = this.defenseCellUi.upgradeMarkerPreviewId ?? this.selectedDefenseId;
      defense = this.session.map.getDefenses().find((snap) => snap.id === id);
    }
    preview.update(defense, this.session.getEnemies());
  }

  /** Placement and defense focus: map pan only when idle (tile pick + camera explore). */
  private syncOrbitWithPlacement(): void {
    this.updateMapNavigateEnabled();
  }

  focusDefense(id: string | null): void {
    if (id === null) {
      this.clearSelection();
    } else if (this.session.map.getDefenses().some((defense) => defense.id === id)) {
      this.selectDefense(id);
      this.openDefenseDrawer();
    }
  }

  private selectDefense(id: string): void {
    if (this.placementType !== null) {
      this.placementType = null;
      this.placementHoverAllowed = null;
      this.disposePlacementGhostChildren();
      this.resetPlacementPointerGesture();
      this.placementViewBlend = 0;
      this.rangePreviewGroup.visible = false;
      this.placementFootprintGroup.visible = false;
      this.rebuildPlacementRangeRings();
      this.syncOrbitWithPlacement();
    }
    this.selectedDefenseId = id;
    this.refreshInventoryUi();
  }

  private openDefenseDrawer(): void {
    if (this.selectedDefenseId === null || this.session.getOutcome() !== "playing") return;
    if (!this.defenseDrawerOpen) {
      this.defenseDrawerOpen = true;
      if (!this.tutorialCameraFocus?.zoom) this.orthoZoomAtFocusStart = this.camera.zoom;
      playDefenseDetailOpenSfx();
    }
    this.defenseCellUi.setVisible(false);
    this.syncDefenseDrawerUi();
    document.querySelector<HTMLElement>("[data-drawer-initial-focus]")?.focus();
  }

  private closeDefenseDrawer(): void {
    this.defenseDrawerOpen = false;
    this.syncDefenseDrawerUi();
    this.syncDefenseCellUi();
    this.defenseCellUi.focusDetailsButton();
    playDefenseDetailCloseSfx();
  }

  private clearSelection(): void {
    const hadDrawer = this.defenseDrawerOpen;
    const playing = this.session.getOutcome() === "playing";
    this.defenseDrawerOpen = false;
    this.selectedDefenseId = null;
    this.defenseCellUi.hideActions();
    this.selectionRangeCacheKey = null;
    this.selectionRangeGroup.visible = false;
    this.syncDefenseDrawerUi();
    if (hadDrawer && playing) playDefenseDetailCloseSfx();
  }

  private updateSelectionRangeOverlay(): void {
    const markerId = this.defenseDrawerOpen ? undefined : this.defenseCellUi.upgradeMarkerPreviewId;
    const sid = markerId ?? this.selectedDefenseId;
    if (!sid || this.session.getOutcome() !== "playing" || this.activeTutorialLesson) {
      this.selectionRangeGroup.visible = false;
      this.selectionRangeCacheKey = null;
      return;
    }
    const snap = this.session.map.getDefenses().find((d) => d.id === sid);
    if (!snap) {
      this.clearSelection();
      return;
    }
    const wantsUpgradePreview = this.defenseDrawerOpen
      ? document.getElementById("defenseDetailUpgrade")?.matches(":hover, :focus-visible")
      : markerId !== undefined || this.defenseCellUi.previewingUpgrade;
    const previewUpgrade = wantsUpgradePreview && snap.level < 3;
    const level = previewUpgrade ? (snap.level + 1) as DefenseLevel : snap.level;
    const key = `sel:${snap.id}:${snap.type}:${level}:${snap.position.join(",")}:${previewUpgrade ? "upgrade" : "current"}`;
    if (key !== this.selectionRangeCacheKey) {
      this.selectionRangeCacheKey = key;
      this.clearRangePreviewMeshes(this.selectionRangeGroup);
      if (previewUpgrade) {
        addRouteCoverage(this.selectionRangeGroup, this.doc, snap.type, level, snap.position, RANGE_PREVIEW_Y, true);
      } else {
        this.fillAttackRangePreview(this.selectionRangeGroup, snap.type, level, true, snap.position);
      }
    }
    const w = worldFromGrid(...snap.position, this.doc, RANGE_PREVIEW_Y);
    this.selectionRangeGroup.position.set(w.x, w.y, w.z);
    this.selectionRangeGroup.visible = true;
  }

  private canPlaceTower(gx: number, gz: number): boolean {
    return this.placementType !== null && !this.tutorialRotationRequired &&
      this.session.canPlaceDefense(this.placementType, [gx, gz]);
  }

  /** Successful L1 purchase at `cell` while {@link placementType} is set; SFX + HUD refresh. */
  private tryCommitDefensePurchaseAt(cell: { gx: number; gz: number }): void {
    const placing = this.placementType;
    if (!placing || !this.canPlaceTower(cell.gx, cell.gz)) return;
    const id = `def_${this.nextDefenseId++}`;
    const ok = this.session.tryPurchaseDefenseL1(placing, id, [
      cell.gx,
      cell.gz,
    ]);
    if (ok) {
      playDefenseBuySfx();
      if (this.session.tutorial) this.clearPlacementMode();
      this.refreshInventoryUi();
      this.updateHud();
    }
  }

  /** Legal tower tile + afford current {@link placementType} (matches {@link applyPlacementPreviewVisuals} `allowed`). */
  private placementCellQualifiesForStableDrag(gx: number, gz: number): boolean {
    if (this.placementType === null) return false;
    if (!this.canPlaceTower(gx, gz)) return false;
    const cost = this.session.getDefenseBuildCost(this.placementType, [gx, gz]);
    return this.session.economy.getShells() >= cost;
  }

  private setPointerNDC(e: PointerEvent): void {
    this.setPointerNDCFromClient(e.clientX, e.clientY);
  }

  private setPointerNDCFromClient(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickGridCellAtClient(
    clientX: number,
    clientY: number,
  ): { gx: number; gz: number } | null {
    this.setPointerNDCFromClient(clientX, clientY);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = this.cellPickEntries.map((s) => s.mesh);
    if (this.board.terrainWalls) meshes.push(this.board.terrainWalls);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0 || hits[0]?.object === this.board.terrainWalls) return null;
    const m = hits[0]!.object as THREE.Mesh;
    return { gx: m.userData.gx as number, gz: m.userData.gz as number };
  }

  private pickGridCell(e: PointerEvent): { gx: number; gz: number } | null {
    return this.pickGridCellAtClient(e.clientX, e.clientY);
  }

  private pickDefenseAt(e: PointerEvent): string | null {
    const tower = this.pickDefenseTowerAt(e);
    if (tower !== null) return tower;
    const cell = this.pickGridCell(e);
    return cell ? this.session.map.getDefenseAt([cell.gx, cell.gz])?.id ?? null : null;
  }

  private pickDefenseTowerAt(e: PointerEvent): string | null {
    this.setPointerNDC(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = [...this.defenseObjects.values()].map((v) => v.tower);
    if (meshes.length === 0) return null;
    if (this.board.terrainWalls) meshes.push(this.board.terrainWalls);
    const hits = this.raycaster.intersectObjects(meshes, true);
    for (let obj: THREE.Object3D | null = hits[0]?.object ?? null; obj; obj = obj.parent) {
      const id: unknown = obj.userData.defenseId;
      if (typeof id === "string") return id;
    }
    return null;
  }

  private hideTowerHoverTip(): void {
    this.syncTowerHoverAttackRange(null);
  }

  private setSupplyAimCell(cell: { gx: number; gz: number } | null, touch = false): void {
    this.supplyAimCell = cell ? [cell.gx, cell.gz] : null;
    this.supplyAimTouch = touch;
    const ring = this.supplyAreaPreview;
    if (ring && cell) ring.position.copy(worldFromGrid(cell.gx, cell.gz, this.doc, 0.14));
    else if (ring) ring.visible = false;
  }

  private syncSupplyAim(): void {
    const ui = this.supplyCardsUi;
    const card = ui?.areaCard;
    const ring = this.supplyAreaPreview;
    const fx = this.supplyCardFx;
    if (!ui || !card || !ring || !fx) return;
    const cell = this.supplyAimCell;
    ring.visible = cell !== null;
    const count = this.previewSupplyTargets(card, cell ?? undefined);
    if (!cell) {
      ui.showAimPreview(null, this.supplyAimTouch);
      return;
    }
    (ring.material as THREE.MeshBasicMaterial).color.setHex(count > 0 ? SUPPLY_FX_COLORS[card] : SUPPLY_FX_COLORS.empty);
    ui.showAimPreview(count, this.supplyAimTouch);
  }

  /** Preview the same targets the session will affect when the card is cast. */
  previewSupplyTargets(card: AreaSupplyCardId, cell?: GridPos): number {
    const targets = cell && this.session.getAreaSupplyTargets(card, cell);
    const fx = this.supplyCardFx;
    if (!targets) {
      fx?.clearAim();
      return 0;
    }
    const entries = "defenses" in targets ? targets.defenses : targets.enemies;
    if (card === "freeze") {
      fx?.clearAim();
      return entries.length;
    }
    if (fx) {
      const ids = new Set(entries.map(({ id }) => id));
      const highlighted = new Set<THREE.Object3D>();
      const dimmed = new Set<THREE.Object3D>();
      const anchors: THREE.Object3D[] = [];
      for (const [id, { root, tower }] of this.defenseObjects) {
        if (card === "defenseBoost" && ids.has(id)) {
          highlighted.add(tower);
          anchors.push(root);
        } else dimmed.add(tower);
      }
      for (const [id, { body }] of this.enemyObjects) {
        if (card === "armorBreak" && ids.has(id)) {
          highlighted.add(body);
          anchors.push(body);
        } else dimmed.add(body);
      }
      fx.showAim(highlighted, SUPPLY_FX_COLORS[card], dimmed);
      const heightOffset = card === "defenseBoost" ? MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y : 0;
      fx.showTargetEffects(card, anchors, heightOffset + 0.025);
    }
    return entries.length;
  }

  private onCanvasPointerMove(e: PointerEvent): void {
    const el = this.renderer.domElement;
    const r = el.getBoundingClientRect();
    const insideCanvas =
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom;
    this.terrainMouseInCanvas = insideCanvas && e.pointerType === "mouse";
    if (this.terrainMouseInCanvas) this.terrainMouse.set(e.clientX, e.clientY);

    this.hideTowerHoverTip();
    if (this.mapTurn) return;

    if (this.supplyCardsUi?.areaCard) {
      if (e.pointerType === "mouse") this.setSupplyAimCell(insideCanvas ? this.pickGridCell(e) : null);
      return;
    }

    if (
      this.placementType === null ||
      this.session.getOutcome() !== "playing"
    ) {
      this.setPlacementHoverCell(null);
      return;
    }
    this.setPlacementHoverCell(insideCanvas ? this.pickGridCell(e) : null);
  }

  private setPlacementHoverCell(cell: { gx: number; gz: number } | null): void {
    this.placementHoverCell = cell;
    this.applyPlacementPreviewVisuals(cell ? this.placementDisplayCellForPreview() : null);
    this.syncPlacementGhostFromPreview();
  }

  private onSlotPointerDown(e: PointerEvent): void {
    if (e.pointerType !== "touch" && e.button !== 0) return;
    if (this.session.getOutcome() !== "playing" || this.mapTurn || this.tutorialRotationRequired) return;
    const el = this.renderer.domElement;
    const r = el.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    ) {
      return;
    }
    const firstContact = this.activeCanvasPointers.size === 0;
    this.activeCanvasPointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
    });
    if (firstContact) {
      const touch = e.pointerType === "touch" || e.pointerType === "pen";
      const aiming = Boolean(this.supplyCardsUi?.areaCard);
      this.slotPointerStart = {
        x: e.clientX,
        y: e.clientY,
        defenseId: !aiming && (touch || this.placementType !== null) ? this.pickDefenseAt(e) : null,
        touch,
      };
      if (aiming && !touch) this.setSupplyAimCell(this.pickGridCell(e));
    }
    this.updateMapNavigateEnabled();

    if (this.activeCanvasPointers.size >= 2) {
      this.interruptPlacementGestureForMultitouch();
      this.releaseMapPanPointerCapture();
      this.mapPanActive = false;
      this.mapPanDragLast = null;
      this.mapPanPointerId = null;
      this.canvasGestureHadMultiTouch = true;
      if (this.mapZoomEnabled) {
        this.beginPinchIfTwoTouches();
      }
    } else if (this.placementType !== null) {
      if (this.slotPointerStart?.defenseId === null) {
        this.beginPlacementPointerGesture(e, el);
      }
    } else if (this.mapPanEnabled) {
      this.mapPanActive = true;
      this.mapPanPointerId = e.pointerId;
      this.mapPanDragLast = { x: e.clientX, y: e.clientY };
      try {
        el.setPointerCapture(e.pointerId);
        this.mapPanPointerCaptureId = e.pointerId;
      } catch {
        this.mapPanPointerCaptureId = null;
      }
    }
  }

  private onSlotPointerUp(e: PointerEvent): void {
    if (e.pointerType !== "touch" && e.button !== 0) return;
    const wasTrackedOnCanvas = this.activeCanvasPointers.has(e.pointerId);
    const placementGestureEnded =
      wasTrackedOnCanvas &&
      this.placementType !== null &&
      this.placementGesturePointerId === e.pointerId;
    const placementCommitArmed = placementGestureEnded && this.placementArmed;
    const savedLockedForCommit = placementCommitArmed && this.placementLockedCell
      ? this.placementDisplayCellForPreview()
      : null;

    let verifyMapPanAfterRelease = false;
    if (wasTrackedOnCanvas) {
      const r = this.removeCanvasPointerFromTracking(e);
      verifyMapPanAfterRelease = r.verifyMapPanRecenter;
    } else {
      verifyMapPanAfterRelease =
        this.mapPanPointerId === e.pointerId && this.mapPanActive;
      this.endMapPanPointer(e.pointerId);
    }
    if (verifyMapPanAfterRelease) {
      this.applyCameraFromPivot();
      this.updateMapPanOffscreenRecenter();
    }

    const suppressTapFromMultiTouch = this.canvasGestureHadMultiTouch;
    if (this.activeCanvasPointers.size === 0) {
      this.canvasGestureHadMultiTouch = false;
    }

    const start = this.slotPointerStart;
    this.slotPointerStart = null;
    if (!start || this.session.getOutcome() !== "playing") return;
    if (wasTrackedOnCanvas && suppressTapFromMultiTouch) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const tapSlop = start.touch ? TOUCH_MAP_TAP_SLOP_PX : MAP_TAP_SLOP_PX;
    const isTap = dx * dx + dy * dy <= tapSlop ** 2;

    if (placementGestureEnded && this.placementType !== null) {
      const elRect = this.renderer.domElement.getBoundingClientRect();
      const insideCanvas =
        e.clientX >= elRect.left &&
        e.clientX <= elRect.right &&
        e.clientY >= elRect.top &&
        e.clientY <= elRect.bottom;

      if (placementCommitArmed) {
        if (insideCanvas) {
          const cell0 =
            savedLockedForCommit ?? this.pickGridCell(e);
          if (cell0 && this.canPlaceTower(cell0.gx, cell0.gz)) {
            this.tryCommitDefensePurchaseAt(cell0);
          }
        }
      } else if (isTap && insideCanvas) {
        const cell1 = this.pickGridCell(e);
        if (cell1 && this.canPlaceTower(cell1.gx, cell1.gz)) {
          this.tryCommitDefensePurchaseAt(cell1);
        }
      }
      return;
    }

    if (!isTap) return;

    const el = this.renderer.domElement;
    const r = el.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    ) {
      return;
    }

    if (this.supplyCardsUi?.areaCard) {
      const cell = this.pickGridCell(e);
      const previous = this.supplyAimCell;
      const confirm = !start.touch || (previous?.[0] === cell?.gx && previous?.[1] === cell?.gz);
      this.setSupplyAimCell(cell, start.touch);
      if (cell && confirm) void this.supplyCardsUi.cast([cell.gx, cell.gz]);
      return;
    }

    const clickedTower = start.defenseId ?? this.pickDefenseAt(e);
    if (clickedTower) {
      this.selectDefense(clickedTower);
      return;
    }

    if (this.placementType !== null) {
      return;
    }

    this.clearSelection();
  }

  private onSendWave(): void {
    const director = this.session.waveDirector;
    if (this.waveLaunch || this.session.getOutcome() !== "playing" || director.getPhase() !== "prep") return;
    this.waveLaunch = {
      prepAtClick: director.getPrepRemaining(),
      animationRemaining: SEND_WAVE_SWEEP_SEC,
    };
  }

  private stepWaveLaunch(dt: number): boolean {
    const launch = this.waveLaunch;
    if (!launch) return false;
    if (launch.animationRemaining > 0) {
      // Render the end of the sweep before starting the wave on the next frame.
      launch.animationRemaining = Math.max(0, launch.animationRemaining - Math.min(dt, 0.1));
    } else {
      this.waveLaunch = null;
      this.combatRemainder = 0;
      this.session.startWaveEarly();
      playWaveReleaseSfx();
    }
    return true;
  }

  private setSimTimeScale(scale: SimTimeScale): void {
    if (this.session.getOutcome() !== "playing") return;
    this.simTimeScale = scale;
    this.syncHudSpeedControl();
  }

  private syncHudSpeedControl(): void {
    const sel = document.getElementById("hudSpeed") as HTMLSelectElement | null;
    if (!sel) return;
    const value = String(this.getEffectiveSimTimeScale());
    if (sel.value !== value) sel.value = value;
  }

  private tutorialSlowActive(): boolean {
    return this.session.getOutcome() === "playing" &&
      this.session.waveDirector.getPhase() === "active" && this.session.getDueTutorialObjective() !== undefined;
  }

  private get activeTutorialLesson(): TutorialCombatLesson | undefined {
    if (this.tutorialRangeLesson?.active) return this.tutorialRangeLesson;
    if (this.tutorialArmorLesson?.active) return this.tutorialArmorLesson;
  }

  private getEffectiveSimTimeScale(): SimTimeScale {
    const lessonPhase = this.activeTutorialLesson?.phase;
    if (lessonPhase) return lessonPhase === "paused" ? 0 : TUTORIAL_SLOW_SCALE;
    return this.tutorialSlowActive() && this.simTimeScale > TUTORIAL_SLOW_SCALE
      ? TUTORIAL_SLOW_SCALE
      : this.simTimeScale;
  }

  private tutorialUpgradeTarget(objective: TutorialObjective | undefined): DefenseSnapshot | undefined {
    if (objective?.action !== "upgrade") return;
    const tower = this.session.map.getDefenseAt(objective.position);
    return tower?.type === objective.defense ? tower : undefined;
  }

  private selectTutorialTarget(): void {
    if (this.session.getOutcome() !== "playing") return;
    const objective = this.session.getDueTutorialObjective();
    if (!objective) return;
    const tower = this.tutorialUpgradeTarget(objective);
    if (tower) {
      this.selectDefense(tower.id);
    } else if (this.placementType === objective.defense) {
      const [gx, gz] = objective.position;
      this.tryCommitDefensePurchaseAt({ gx, gz });
    }
  }

  private syncTutorialGuide(): void {
    if (!this.tutorialUi) return;
    const playing = this.session.getOutcome() === "playing";
    const visible = playing && !this.mapBoardIntroActive && !this.citadelOpening;
    const objective = this.session.tutorial?.next;
    const due = visible ? this.session.getDueTutorialObjective() : undefined;
    const tower = this.tutorialUpgradeTarget(due);
    const buildTarget = visible ? this.session.getTutorialBuildTarget() : undefined;
    const placing = buildTarget !== undefined && buildTarget.defense === this.placementType;
    const rotationRequired = this.tutorialRotationRequired;
    this.tutorialUi.highlightArmory(!placing ? buildTarget?.defense : undefined);
    this.tutorialUi.setRotateHint(visible && rotationRequired);
    if (due && (tower || placing)) {
      const zoom = tower !== undefined;
      if (zoom && !this.tutorialCameraFocus?.zoom && !this.defenseDrawerOpen) {
        this.orthoZoomAtFocusStart = this.camera.zoom;
      }
      this.tutorialCameraFocus = { position: due.position, zoom };
    } else {
      this.tutorialCameraFocus = undefined;
    }

    const selected = tower !== undefined && tower.id === this.selectedDefenseId;
    const cost = objective ? buildCostL1(objective.defense) : 0;
    const actionCost = tower ? DefenseController.upgradeShellCost(tower.level, cost) ?? 0 : cost;
    const payable = tower
      ? this.session.getDefenseUpgradeCost(tower) ?? 0
      : due ? this.session.getDefenseBuildCost(due.defense, due.position) : cost;
    this.tutorialUi.sync(objective, objective ? {
      due: due !== undefined,
      slow: this.tutorialSlowActive(),
      hasTower: tower !== undefined,
      placing,
      rotationRequired,
      placingOther: this.placementType !== null && !placing,
      armoryExpanded: this.armoryExpanded,
      selected,
      coveredShells: actionCost - payable,
    } : undefined, visible);
    this.defenseCellUi.setTutorialUpgradeHighlighted(selected);
    document.getElementById("defenseDetailUpgrade")?.classList.toggle("tutorial-upgrade-target", selected);
  }

  private syncTutorialMarker(): void {
    if (!this.tutorialUi) return;
    const due = this.session.getDueTutorialObjective();
    const focus = this.tutorialCameraFocus;
    const tower = this.tutorialUpgradeTarget(due);
    const active = focus && this.session.getOutcome() === "playing" &&
      !this.activeTutorialLesson && !this.defenseDrawerOpen;
    const showMarker = active && (!tower || tower.id !== this.selectedDefenseId);
    const position = showMarker
      ? this.tutorialMarkerWorld.copy(worldFromGrid(
        focus.position[0], focus.position[1], this.doc, tower ? DEFENSE_FOCUS_LOOK_AT_Y : MAP_TILE_SURFACE_Y,
      ))
      : undefined;
    this.tutorialUi.positionTarget(position, this.camera);
    this.syncTutorialRangeHighlight(active ? due : undefined, tower);
  }

  private syncTutorialRangeHighlight(due: TutorialObjective | undefined, tower: DefenseSnapshot | undefined): void {
    const guide = this.tutorialRangeGroup;
    guide.visible = false;
    if (!due || (this.selectedDefenseId !== null && this.selectedDefenseId !== tower?.id)) {
      this.tutorialUi?.setRangeHint("");
      return;
    }

    const regular = tower ? this.selectionRangeGroup : this.rangePreviewGroup;
    const hasRouteCoverage = this.hasTerrain || regular.getObjectByName("route-coverage-covered") !== undefined;
    const coverage = hasRouteCoverage && regular.visible ? regular : guide;
    if (coverage === guide) {
      const level = tower?.level ?? 1;
      const key = `${due.defense}:${level}:${due.position.join(",")}`;
      if (this.tutorialRangeCacheKey !== key) {
        this.tutorialRangeCacheKey = key;
        this.clearRangePreviewMeshes(guide);
        addRouteCoverage(guide, this.doc, due.defense, level, due.position, RANGE_PREVIEW_Y, true, false);
        guide.position.copy(worldFromGrid(...due.position, this.doc, RANGE_PREVIEW_Y));
      }
      guide.visible = true;
    }

    const hints: string[] = [];
    if (coverage.getObjectByName("route-coverage-covered")) hints.push("Cyan marks the route in range.");
    if (coverage.getObjectByName("route-coverage-blocked")) hints.push("Amber marks blind spots.");
    if (hints.length && due.defense === "arc_spine") hints.push("Lightning can jump to nearby enemies.");
    this.tutorialUi?.setRangeHint(hints.join(" "));
  }

  private refreshInventoryUi(): void {
    const playing = this.session.getOutcome() === "playing";
    const shells = this.session.economy.getShells();
    const selectedType = this.placementType;
    const buildTarget = this.session.getTutorialBuildTarget();
    let selectedTutorialCredit = 0;

    for (const type of this.armoryDefenses) {
      const cost = buildCostL1(type);
      const guidedCost = buildTarget?.defense === type
        ? this.session.getDefenseBuildCost(type, buildTarget.position)
        : cost;
      const credit = cost - guidedCost;
      const canAfford = shells >= guidedCost;
      const tutorialLocked = this.session.tutorial !== undefined && buildTarget?.defense !== type;
      const selected = selectedType === type;
      if (selected) selectedTutorialCredit = credit;
      const btn = document.querySelector(
        `[data-defense="${type}"].pick`,
      ) as HTMLButtonElement | null;
      const card = document.querySelector(`[data-defense-card="${type}"]`);
      const statusEl = card?.querySelector("[data-defense-status]");
      const costLabel = card?.querySelector("[data-defense-cost]");

      let statusText: string;
      if (!playing) {
        statusText = "Match ended";
      } else if (tutorialLocked) {
        statusText = "Unavailable for this tutorial objective";
      } else if (credit > 0) {
        statusText = `Tutorial covers ${credit} shells on the marked tile`;
      } else if (selected) {
        statusText = this.session.tutorial ? "Build on the marked tile" : `Click map to place (${cost} shells)`;
      } else if (canAfford) {
        statusText = `Available · ${cost} shells`;
      } else {
        statusText = `Need ${cost - shells} more shells`;
      }

      const prettyName = ARMORY_DISPLAY_NAME[type];
      const roleHint = ARMORY_ROLE_TAGS[type].join(", ");

      if (btn) {
        btn.disabled = !playing || tutorialLocked;
        if (
          !btn.classList.contains("defense-hotbar__btn") &&
          !btn.classList.contains("defense-inventory__btn")
        ) {
          btn.textContent = "";
        }
        btn.setAttribute("title", statusText);
        btn.setAttribute("aria-pressed", selected ? "true" : "false");
        btn.setAttribute(
          "aria-label",
          `${prettyName}. ${roleHint}. ${statusText}`,
        );
      }
      if (costLabel) {
        costLabel.textContent = String(cost);
      }
      if (card) {
        card.classList.toggle("selected", selected);
        card.classList.toggle(
          "defense-card--affordable",
          playing && canAfford && !tutorialLocked && !selected,
        );
        card.classList.toggle(
          "defense-card--blocked",
          playing && (tutorialLocked || !canAfford) && !selected,
        );
      }

      if (statusEl) statusEl.textContent = statusText;
    }

    this.syncDefenseDrawerUi();

    const dock = document.getElementById("placementDock");
    const hintBlock = document.getElementById("placementHintBlock");
    const shellPanel = document.getElementById("placementShellPanel");
    const shellSummary = document.getElementById(
      "placementShellSummary",
    ) as HTMLParagraphElement | null;
    const hint = document.getElementById("placementHint");
    const invCancel = document.getElementById(
      "invCancel",
    ) as HTMLButtonElement | null;
    const placing = selectedType !== null;
    if (dock) dock.hidden = !placing;
    if (invCancel) invCancel.hidden = !placing;
    if (hintBlock) {
      hintBlock.classList.toggle("visible", placing);
    }
    if (placing && selectedType !== null) {
      const cost = buildCostL1(selectedType);
      const shellWhole = Math.max(0, Math.floor(shells));
      const short = Math.max(0, cost - shellWhole);
      const cannotAfford = shellWhole < cost - selectedTutorialCredit;
      if (shellPanel) {
        shellPanel.hidden = false;
      }
      if (shellSummary) {
        if (selectedTutorialCredit > 0) {
          shellSummary.textContent = `Tutorial covers ${selectedTutorialCredit} shells on the marked tile.`;
        } else if (cannotAfford) {
          const haveWord = shellWhole === 1 ? "shell" : "shells";
          const needWord = short === 1 ? "shell" : "shells";
          shellSummary.textContent = `You have ${shellWhole} ${haveWord}.\nThis tower costs ${cost}.\nYou need ${short} more ${needWord} to build.`;
        } else {
          shellSummary.textContent = "You have enough shells to build.";
        }
      }
      this.syncPlacementShellTrack(shellWhole, cost - selectedTutorialCredit, cannotAfford);
      if (hint) {
        if (this.tutorialRotationRequired) {
          hint.textContent = "Rotate 90° to place Arc Spine.";
        } else if (this.hasTerrain && !this.session.tutorial) {
          hint.textContent = selectedType === "arc_spine"
            ? "Hold to preview. Cyan marks first-target reach. Amber marks blocked shots and jumps."
            : selectedType === "current_cannon"
              ? "Hold to preview. Cyan marks clear arcs. Amber marks arcs that hit terrain."
              : selectedType === "vibration_zone" || usesTerrainLineOfSight(selectedType)
                ? "Hold a tile to preview. Cyan is in reach. Amber is blocked by terrain."
                : "Hold a tile to preview. Cyan marks the route in reach.";
        } else {
          hint.textContent = this.session.tutorial ? "Build on the marked tile. Esc stops."
            : cannotAfford
            ? "Hold a tile to peek. Tap tries when you can afford it. Esc stops."
            : "Tap a tile to build. Hold to peek first. Esc stops.";
        }
      }
    } else {
      if (shellPanel) {
        shellPanel.hidden = true;
      }
      if (shellSummary) {
        shellSummary.textContent = "";
      }
      this.syncPlacementShellTrack(0, 0, false);
      if (hint) {
        hint.textContent = "";
      }
    }

    const gameHud = document.getElementById("gameHud");
    gameHud?.classList.toggle("hud--placement-minimal", placing);
    this.syncHudRailsInertOverlayLock();
  }

  private stepScene(dt: number, camera: THREE.Camera, positionCamera?: () => void): void {
    this.supplyCardFx?.suspendAim();
    if (this.mapBoardIntroActive) {
      this.mapBoardIntroElapsed += Math.min(dt, 0.1);
      if (
        stepMapBoardIntro(
          this.mapBoardIntroPieces,
          this.mapBoardIntroElapsed,
          this.mapBoardIntroPieceEaseSec,
          {
            onPieceLanded: (piece) => {
              if (piece.root.userData?.kind === "grid_cell") {
                this.board.settleTileIntro(piece.root);
                playTileLandSubtle();
              }
            },
          },
        )
      ) {
        this.finishMapBoardIntro();
      }
    }
    let tutorialCue: TutorialCombatCue | undefined;
    let simDt = 0;
    if (this.session.getOutcome() === "playing" && !this.mapBoardIntroActive && !this.citadelOpening && !this.stepWaveLaunch(dt)) {
      const frameDt = this.fixedCombatStep ? Math.min(dt, MAX_COMBAT_FRAME_SEC) : dt;
      const baseDt = this.defenseDrawerOpen && !this.activeTutorialLesson
        ? frameDt * DEFENSE_FOCUS_TICK_SCALE : frameDt;
      simDt = baseDt * this.getEffectiveSimTimeScale();
      if (simDt > 0) {
        if (this.fixedCombatStep) tutorialCue = this.stepFixedSimulation(simDt);
        else this.session.tick(simDt);
      }
    }
    if (this.session.getOutcome() !== "playing") this.activeTutorialLesson?.dispose();
    positionCamera?.();
    const castleHp = this.session.castle.getCurrentHp();
    const holdFinalCollapse = castleHp === 0 &&
      (this.citadelDefeatShot?.elapsed ?? 0) < CITADEL_DEFEAT_APPROACH_SEC;
    this.board.citadel.setHealth(castleHp, this.session.castle.maxHp);
    if (castleHp === 0 && !this.mapBoardIntroActive && !this.captureSize) this.stepCitadelDefeatCamera(dt);
    this.board.citadel.update(dt, holdFinalCollapse);
    const lessonPhase = this.activeTutorialLesson?.phase;
    const combatVisualDt = lessonPhase || tutorialCue
      ? Math.min(dt, MAX_COMBAT_FRAME_SEC) * (lessonPhase === "paused" ? 0 : TUTORIAL_SLOW_SCALE)
      : dt;
    const supplyImpacts = this.supplyCardFx ? this.session.consumeSupplyCardImpacts() : [];
    if (this.supplyCardFx && this.session.getOutcome() !== "playing") {
      this.supplyCardFx.dispose();
      this.supplyCardFx = undefined;
      this.enemyArmorBreakFx.clearCardFragments();
    }
    const cardArmorImpact = this.supplyCardFx && supplyImpacts.find((impact) => impact.card === "armorBreak");
    const cardArmorIds = cardArmorImpact?.card === "armorBreak" ? new Set(cardArmorImpact.targetIds) : undefined;
    this.applySupplyImpacts(supplyImpacts);
    if (this.supplyCardFx) {
      const ice = this.session.getFrozenGround();
      const world = ice && worldFromGrid(ice.center[0], ice.center[1], this.doc, MAP_TILE_SURFACE_Y + 0.02);
      this.supplyCardFx.syncFrozenGround(world, ice?.remainingSec);
    }
    this.syncDefenses(combatVisualDt, camera);
    this.updateSelectionRangeOverlay();
    const kills = this.session.consumeKillShellPops();
    this.syncEnemies(combatVisualDt, Math.min(simDt, MAX_COMBAT_FRAME_SEC), kills, camera, Boolean(tutorialCue), cardArmorIds);
    if (tutorialCue) this.startTutorialCombatLesson(tutorialCue);
    if (this.mapBoardIntroActive) {
      for (const v of this.defenseObjects.values()) {
        v.root.visible = false;
      }
      for (const v of this.enemyObjects.values()) {
        v.root.visible = false;
      }
    }
    this.syncBubbleAttackFx();
    const armor = this.session.consumeArmorFeedback();
    if (armor) {
      if (armor.breaks) this.playBattleSfx("armor-break");
      if (armor.breaks > 1) this.playBattleSfx("armor-break", 0.035);
      if (armor.hits) this.playBattleSfx("armor-hit");
    }
    this.applyCombatVfx();
    if (!this.captureSize) this.applyKillShellFloats(kills);
    this.syncCannonAttackFx(combatVisualDt);
    this.updateChainFx(combatVisualDt);
    updateArcSpineHitSparkles(this.arcSpineHitSparkles, combatVisualDt, this.scene);
  }

  private stepFixedSimulation(simDt: number): TutorialCombatCue | undefined {
    const director = this.session.waveDirector;
    if (director.getPhase() === "prep" && (this.session.tutorial || !this.missionEndNav?.returnToDescent)) {
      this.session.tick(Math.min(simDt, director.getPrepRemaining() || Number.EPSILON));
      return;
    }

    this.combatRemainder += simDt;
    if (director.getPhase() === "prep") {
      // Advance the countdown on the combat clock so the first wave step is frame-rate independent.
      while (this.combatRemainder >= COMBAT_STEP_SEC && director.getPhase() === "prep") {
        this.session.tick(COMBAT_STEP_SEC);
        this.combatRemainder -= COMBAT_STEP_SEC;
      }
      // Let the next frame choose the wave speed after prep ends.
      if (director.getPhase() !== "prep") this.combatRemainder = 0;
      return;
    }

    // The same tower placement should cover the wave at any HUD speed or frame rate.
    while (this.combatRemainder >= COMBAT_STEP_SEC &&
        director.getPhase() === "active" && this.session.getOutcome() === "playing") {
      this.session.tick(COMBAT_STEP_SEC);
      this.combatRemainder -= COMBAT_STEP_SEC;
      const cue = this.nextTutorialCombatCue();
      if (cue) {
        // Keep the triggering combat position even at fast-forward speeds.
        this.combatRemainder %= COMBAT_STEP_SEC;
        return cue;
      }
    }
    if (director.getPhase() !== "active" || this.session.getOutcome() !== "playing") {
      this.combatRemainder = 0;
    }
  }

  private nextTutorialCombatCue(): TutorialCombatCue | undefined {
    if (this.activeTutorialLesson || this.session.getOutcome() !== "playing") return;
    const watchArmor = this.tutorialArmorLesson?.ready;
    const tower = this.tutorialRangeLesson?.ready && this.tutorialRangeTarget
      ? this.session.map.getDefenseAt(this.tutorialRangeTarget)
      : undefined;
    if (!watchArmor && !tower) return;

    const reach = tower ? defenseEngagementRadius(tower.type, tower.level) : 0;
    for (const enemy of this.session.getEnemies().values()) {
      if (!enemy.isAlive()) continue;
      if (watchArmor && enemy.isEnraged()) return { kind: "armor", enemyId: enemy.id };
      if (tower?.type !== "tideheart_laser") continue;
      const enemyPosition = enemy.getGridPosition();
      if (defenseCoverageAt(tower.type, tower.position, enemyPosition, reach, this.doc.terrain) === "blocked") {
        return { kind: "range", enemyId: enemy.id, tower, enemyPosition };
      }
    }
  }

  private applySupplyImpacts(impacts: readonly SupplyCardImpact[]): void {
    const fx = this.supplyCardFx;
    if (!fx) return;
    for (const impact of impacts) {
      if (impact.card === "citadelRepair") {
        const citadel = this.board.citadel;
        const origin = citadel.root.getWorldPosition(new THREE.Vector3());
        origin.y += 0.04;
        const label = citadel.getCrystalWorldCenter(new THREE.Vector3());
        label.y += 0.26;
        fx.heal(citadel.root, origin, label, impact.before, impact.after);
      } else if (impact.card === "defenseBoost") {
        for (const id of impact.targetIds) {
          const visual = this.defenseObjects.get(id);
          if (!visual) continue;
          const origin = visual.root.position.clone();
          const label = origin.clone();
          label.y += visual.bar.group.position.y + 0.14;
          fx.upgrade(id, origin, label);
        }
      } else {
        const [x, z] = impact.center;
        fx.groundPulse(worldFromGrid(x, z, this.doc, MAP_TILE_SURFACE_Y + 0.035), impact.card);
      }
    }
  }

  private frame(): void {
    this.stats.begin();
    const dt = this.clock.getDelta();
    this.stepCitadelOpening(dt);
    this.stepScene(dt, this.camera);
    if (!this.activeTutorialLesson) this.syncTutorialGuide();
    this.updateHud();
    this.syncWaveProgress();
    this.refreshInventoryUi();
    this.updateUiState();
    if (this.session.getOutcome() !== "playing") {
      this.hideTowerHoverTip();
    }
    this.stepPlacementHold(dt);
    this.stepPlacementCellStability(dt);
    if (this.placementType !== null && this.session.getOutcome() === "playing") {
      this.ensurePlacementGhostBuilt();
      this.syncPlacementGhostFromPreview();
      const ghost = this.placementGhostGroup.children[0];
      if (this.placementGhostGroup.visible) {
        if (ghost instanceof TideheartLaserTower) {
          ghost.updateMotion(this.clock.elapsedTime, dt, 1);
        } else if (ghost instanceof VibrationZoneTower) {
          ghost.updateMotion(this.clock.elapsedTime);
        }
      }
    }
    const lesson = this.activeTutorialLesson;
    const lessonPhase = lesson?.phase;
    if (lesson?.stepCamera(Math.min(dt, MAX_COMBAT_FRAME_SEC))) {
      if (lesson.phase !== lessonPhase) this.syncHudSpeedControl();
      if (!lesson.active && this.followingWaveCamera) this.resumeWaveCameraFromView();
      this.updateTideheartBeamFx();
    } else if (!this.citadelDefeatShot && !this.citadelOpening) {
      this.syncDefenseFocusCamera(dt);
      this.stepMapCameraTurn(dt);
      this.applyCameraFromPivot();
      this.stepMapPanRecenter(dt);
      this.applyCameraFromPivot();
      this.updateTideheartBeamFx();
    }
    this.syncTutorialRangeSight();
    this.syncLevelMarkerView();
    this.syncDefenseCellUi();
    this.syncArcBlockedHopsPreview();
    this.syncSupplyAim();
    this.supplyCardFx?.update(Math.min(dt, MAX_COMBAT_FRAME_SEC), this.camera);
    this.syncTutorialMarker();
    this.syncSpawnWavePreview();
    this.updateSceneAtmosphere();
    this.syncTerrainDither(dt);
    if (!this.mapBoardIntroActive && this.armoryExpanded && this.placementType === null && !this.defenseDrawerOpen &&
        this.session.getOutcome() === "playing") {
      this.armoryThumbnails.render(this.clock.elapsedTime);
    }
    this.cartoonOutline.render(this.renderer, this.scene, this.camera);
    this.stats.end();
  }

  private syncTerrainDither(dt: number): void {
    const dither = this.terrainDither;
    if (!dither) return;
    if (this.mapPanActive || this.mapTurn || this.activeTutorialLesson || this.defenseDrawerOpen ||
        this.supplyCardsUi?.areaCard || this.session.getOutcome() !== "playing") {
      dither.clear();
      return;
    }
    const mouse = this.terrainMouseInCanvas ? this.terrainMouse : null;
    dither.beginFrame(this.renderer, this.camera, mouse);
    if (mouse && this.placementType !== null) {
      const cell = this.placementDisplayCellForPreview();
      if (cell && this.placementHoverCell && this.placementGhostGroup.visible) {
        dither.consider(this.camera, this.placementGhostGroup.position, [this.placementGhostGroup], true);
      }
    } else if (mouse) {
      for (const visual of this.defenseObjects.values()) {
        dither.consider(this.camera, visual.root.position, [visual.tower, visual.levelMarker, visual.bar.group]);
      }
      for (const visual of this.enemyObjects.values()) {
        if (visual.entrance) continue;
        dither.consider(this.camera, visual.root.position, [visual.body, visual.bar.group]);
      }
    }
    dither.endFrame(dt);
  }

  private syncSpawnWavePreview(): void {
    if (!this.spawnWavePreview) return;
    const director = this.session.waveDirector;
    const previewWave = !this.mapBoardIntroActive && !this.citadelOpening && this.session.getOutcome() === "playing" &&
      director.getPhase() !== "completed"
      ? this.session.map.getWaves()[director.getWaveIndex()]
      : undefined;
    const launch = this.waveLaunch;
    const prepRemaining = launch
      ? launch.prepAtClick * (launch.animationRemaining / SEND_WAVE_SWEEP_SEC)
      : director.getPrepRemaining();
    this.spawnWavePreview.sync(previewWave, prepRemaining, this.camera);
  }

  private updateSceneAtmosphere(): void {
    const elapsed = this.clock.elapsedTime;
    if (!this.reduceMotion || !campaignAtmosphereFor(this.doc.difficulty)) {
      this.seabed.material.uniforms.uTime.value = elapsed;
    }
    this.decorationMotion?.update(elapsed);
  }

  private get followingWaveCamera(): boolean {
    return this.waveCameraEnabled && this.waveCameraResumeAt === 0;
  }

  private setWaveCameraEnabled(enabled: boolean): void {
    if (enabled === this.waveCameraEnabled) {
      this.syncWaveCameraToggle();
      return;
    }
    this.waveCameraEnabled = enabled;
    this.waveCameraResumeAt = 0;
    this.mapPanRecenterActive = false;
    if (enabled) this.resumeWaveCameraFromView();
    else this.transferWaveCameraToManualView();
    this.syncWaveCameraToggle();
  }

  private pauseWaveCamera(): void {
    if (!this.waveCameraEnabled) return;
    if (this.waveCameraResumeAt === 0) this.transferWaveCameraToManualView();
    this.waveCameraResumeAt = performance.now() + WAVE_CAMERA_IDLE_RESUME_MS;
    this.syncWaveCameraToggle();
  }

  private transferWaveCameraToManualView(): void {
    // Preserve the effective look-at and zoom when manual navigation takes control.
    this.mapPanOffset.add(this.cameraCinematicPivot).sub(this.orbitRestTarget);
    this.cameraCinematicPivot.copy(this.orbitRestTarget);
    this.mapPanRecenterActive = false;
    this.applyCameraFromPivot();
  }

  private extendWaveCameraPause(): void {
    if (this.waveCameraResumeAt !== 0) {
      this.waveCameraResumeAt = performance.now() + WAVE_CAMERA_IDLE_RESUME_MS;
    }
  }

  private resumeWaveCameraIfIdle(): void {
    if (this.waveCameraResumeAt === 0 || performance.now() < this.waveCameraResumeAt ||
        this.mapBoardIntroActive || this.citadelOpening || this.mapTurn || this.mapPanActive || this.activeCanvasPointers.size !== 0 ||
        this.placementType !== null || this.defenseDrawerOpen || this.supplyCardsUi?.areaCard || this.tutorialCameraFocus ||
        this.defenseFocusViewBlend > 1e-4 || this.defenseFocusZoomBlend > 1e-4 || this.placementViewBlend > 1e-4) return;
    this.resumeWaveCameraFromView();
    this.syncWaveCameraToggle();
  }

  private resumeWaveCameraFromView(): void {
    this.waveCameraResumeAt = 0;
    this.waveCamera.reset(this.cameraCinematicPivot.clone().add(this.mapPanOffset), this.camera.zoom);
    this.cameraCinematicPivot.copy(this.waveCamera.pivot);
    this.mapPanOffset.set(0, 0, 0);
    this.mapPanRecenterActive = false;
    this.waveCameraFocusOverride = false;
  }

  private syncWaveCameraToggle(): void {
    if (!this.waveCameraToggle) return;
    this.waveCameraToggle.setAttribute("aria-pressed", String(this.waveCameraEnabled));
    this.waveCameraToggle.textContent = !this.waveCameraEnabled ? "Auto camera: off"
      : this.followingWaveCamera ? "Auto camera: on" : "Auto camera: paused";
  }

  private waveCameraArea(): WaveCameraArea {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width > 720) {
      const half = Math.max(0.32, 1 - 2 * (Math.min(300, width * 0.42) + 12) / width);
      return { left: -half, right: half, bottom: -0.84, top: 0.84 };
    }
    const mission = document.querySelector(".hud-mission-rail__panel")?.getBoundingClientRect();
    const armory = document.querySelector(".hud-right-rail__panel--armory")?.getBoundingClientRect();
    const top = THREE.MathUtils.clamp(1 - 2 * ((mission?.bottom ?? 0) + 12) / height, -0.66, 0.84);
    const armoryTop = armory?.height ? armory.top : height;
    const bottom = Math.max(-0.84, 1 - 2 * (armoryTop - 12) / height);
    return { left: -0.88, right: 0.88, top, bottom: Math.min(bottom, top - 0.18) };
  }

  private placementBoardArea(): WaveCameraArea {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dock = document.getElementById("placementDock")?.getBoundingClientRect();
    const area: WaveCameraArea = { left: -0.94, right: 0.94, bottom: -0.94, top: 0.94 };
    if (!dock?.height) return area;
    if (dock.left < width * 0.1 && dock.width < width * 0.4) {
      // Short landscape layouts place the construction dock against the left edge.
      area.left = Math.max(area.left, 2 * (dock.right + 12) / width - 1);
    } else {
      area.bottom = THREE.MathUtils.clamp(1 - 2 * (dock.top - 12) / height, area.bottom, area.top - 0.2);
    }
    return area;
  }

  private stepWaveCamera(dt: number, trackWave: boolean): void {
    const points: THREE.Vector3[] = [];
    if (trackWave) {
      const director = this.session.waveDirector;
      const pendingGroups = director.getPendingWaveGroups();
      for (const spawnId of director.getPendingSpawnIds()) {
        const spawn = this.session.map.getSpawnPoint(spawnId);
        if (spawn) points.push(worldFromGrid(spawn.position[0], spawn.position[1], this.doc, MAP_TILE_SURFACE_Y + 0.65));
      }
      const rearProgress = new Map<string, number>(pendingGroups.map((group) => [group.pathId, 0]));
      for (const [id, enemy] of this.session.getEnemies()) {
        if (!enemy.isAlive()) continue;
        rearProgress.set(enemy.pathId, Math.min(rearProgress.get(enemy.pathId) ?? 1, enemy.getPathProgress()));
        const visual = this.enemyObjects.get(id);
        if (visual) {
          points.push(visual.root.position.clone());
          points.push(visual.root.position.clone().add(new THREE.Vector3(0, visual.hpBarY * visual.root.scale.y, 0)));
        } else points.push(worldFromGrid(...enemy.getGridPosition(), this.doc, MAP_TILE_SURFACE_Y));
      }
      for (const [id, entrance] of director.getEnemyEntrances()) {
        rearProgress.set(entrance.enemy.pathId, 0);
        const visual = this.enemyObjects.get(id);
        if (visual) {
          points.push(visual.root.position.clone());
          points.push(visual.root.position.clone().add(new THREE.Vector3(0, visual.hpBarY * visual.root.scale.y, 0)));
        } else points.push(worldFromGrid(...entrance.position, this.doc, MAP_TILE_SURFACE_Y));
      }
      // Pending groups also describe the routes that will be active during the next tide's preparation.
      const remainingPaths: RemainingWavePath[] = [];
      for (const [pathId, progress] of rearProgress) {
        const waypoints = this.session.map.getPathWaypoints(pathId);
        if (waypoints) remainingPaths.push({ waypoints, progress });
      }
      for (const defense of waveReachableDefenses(this.session.map.getDefenses(), remainingPaths, this.doc.terrain, this.waveCoverageCache)) {
        const visual = this.defenseObjects.get(defense.id);
        if (visual) {
          points.push(visual.root.position.clone());
          points.push(visual.root.position.clone().add(new THREE.Vector3(0, visual.bar.group.position.y, 0)));
        } else points.push(worldFromGrid(...defense.position, this.doc, DEFENSE_FOCUS_LOOK_AT_Y));
      }
    }
    const overviewPivot = this.placementType !== null ? this.placementBoardFramePivot : this.mapBoardFramePivot;
    const overviewZoom = this.placementType !== null
      ? fitPlayableBoardFrame(this.mapBoardFitPoints, this.camera, this.pivotToCameraOffset,
        this.placementBoardArea(), overviewPivot, ORTHO_MAX_ZOOM)
      : this.mapBoardFrameZoom;
    this.waveCamera.step(dt, this.camera, this.pivotToCameraOffset, points, this.waveCameraArea(), overviewPivot, overviewZoom);
  }

  /**
   * Ease look pivot (screen center) toward the selected defense and ortho zoom in/out with smoothstep.
   * Pan is disabled while focused so the look-at stays on the tower; D-pad moves the tower, pivot follows.
   */
  /**
   * Cinematic ortho framing: placed-defense focus (highest priority), then press-hold placement preview,
   * then map rest.
   */
  private syncDefenseFocusCamera(dt: number): void {
    this.resumeWaveCameraIfIdle();
    this.updateMapNavigateEnabled();

    const playing = this.session.getOutcome() === "playing";
    const id = this.defenseDrawerOpen ? this.selectedDefenseId : null;
    const snap =
      playing && id
        ? this.session.map.getDefenses().find((d) => d.id === id)
        : undefined;

    const focusPosition = snap?.position ?? this.tutorialCameraFocus?.position;
    const wantDefenseBlend = focusPosition ? 1 : 0;
    const stepDef = 1 - Math.exp(
      -DEFENSE_FOCUS_CAMERA_SMOOTH_RATE * Math.min(dt, 0.1),
    );
    this.defenseFocusViewBlend = THREE.MathUtils.lerp(
      this.defenseFocusViewBlend,
      wantDefenseBlend,
      stepDef,
    );
    this.defenseFocusZoomBlend = THREE.MathUtils.lerp(
      this.defenseFocusZoomBlend,
      snap || this.tutorialCameraFocus?.zoom ? 1 : 0,
      stepDef,
    );

    const placementWant =
      !focusPosition &&
      this.placementType !== null &&
      this.placementArmed &&
      this.placementGesturePointerId !== null
        ? 1
        : 0;
    const placementRate = this.placementGestureSlowCamera
      ? PLACEMENT_CAMERA_SMOOTH_RATE_TOUCH
      : PLACEMENT_CAMERA_SMOOTH_RATE_MOUSE;
    const stepPl = 1 - Math.exp(-placementRate * Math.min(dt, 0.1));
    this.placementViewBlend = THREE.MathUtils.lerp(
      this.placementViewBlend,
      placementWant,
      stepPl,
    );

    const wDef = this.defenseFocusViewBlend;
    const easeDef = wDef * wDef * (3 - 2 * wDef);
    const wPl = this.placementViewBlend;
    const easePlFull = wPl * wPl * (3 - 2 * wPl);
    const easePlPivot = easePlFull * (1 - easeDef);

    if (focusPosition) {
      const p = worldFromGrid(
        focusPosition[0],
        focusPosition[1],
        this.doc,
        DEFENSE_FOCUS_LOOK_AT_Y,
      );
      placementCinematicPivotForCellWorld(
        p,
        this.mapPanOffset,
        this.tmpDefenseOrbitLookAt,
      );
    }

    if (
      this.placementArmed &&
      this.placementType !== null &&
      (this.placementGesturePointerId !== null || this.placementViewBlend > 1e-4)
    ) {
      if (this.placementCameraCruiseT < 1 - 1e-6) {
        const u = this.placementCameraCruiseT;
        const smooth = u * u * (3 - 2 * u);
        this.tmpPlacementOrbitLookAt.lerpVectors(
          this.placementCruisePivotFrom,
          this.placementCruisePivotTo,
          smooth,
        );
      } else if (this.placementLockedCell !== null) {
        const L = this.placementLockedCell;
        const p = worldFromGrid(L.gx, L.gz, this.doc, DEFENSE_FOCUS_LOOK_AT_Y);
        placementCinematicPivotForCellWorld(
          p,
          this.mapPanOffset,
          this.tmpPlacementOrbitLookAt,
        );
      } else {
        this.tmpPlacementOrbitLookAt.copy(this.orbitRestTarget);
      }
    } else {
      this.tmpPlacementOrbitLookAt.copy(this.orbitRestTarget);
    }

    if (this.followingWaveCamera) {
      const focusBusy = Boolean(focusPosition) || this.placementArmed ||
        this.defenseFocusViewBlend > 1e-4 || this.defenseFocusZoomBlend > 1e-4 || this.placementViewBlend > 1e-4;
      if (focusBusy) this.waveCameraFocusOverride = true;
      else {
        // The focus camera owns the actual pose until its easing is complete.
        if (this.waveCameraFocusOverride) this.resumeWaveCameraFromView();
        if (!this.mapBoardIntroActive) {
          this.stepWaveCamera(dt, playing && this.placementType === null && !this.supplyCardsUi?.areaCard);
        }
      }
      this.cameraCinematicPivot.copy(this.waveCamera.pivot);
    } else this.cameraCinematicPivot.copy(this.orbitRestTarget);
    this.cameraCinematicPivot.lerp(this.tmpDefenseOrbitLookAt, easeDef);
    this.cameraCinematicPivot.lerp(this.tmpPlacementOrbitLookAt, easePlPivot);

    const wZoom = this.defenseFocusZoomBlend;
    const shouldDriveDefenseZoom = snap || this.tutorialCameraFocus?.zoom || wZoom > 1e-4;
    const shouldDrivePlacementZoom =
      !snap && (placementWant > 0 || wPl > 1e-4);

    if (shouldDriveDefenseZoom) {
      const z0 = this.orthoZoomAtFocusStart;
      const z1 = z0 / DEFENSE_FOCUS_FOV_SCALE;
      const easeZoom = wZoom * wZoom * (3 - 2 * wZoom);
      const nextZoom = THREE.MathUtils.lerp(z0, z1, easeZoom);
      const clamped = THREE.MathUtils.clamp(
        nextZoom,
        this.mapFullFrameZoom,
        ORTHO_MAX_ZOOM,
      );
      if (Math.abs(clamped - this.camera.zoom) > 1e-6) {
        this.camera.zoom = clamped;
        this.camera.updateProjectionMatrix();
      }
    } else if (shouldDrivePlacementZoom) {
      const zp0 = this.orthoZoomAtPlacementStart;
      const zTarget = this.placementGestureSlowCamera
        ? PLACEMENT_PREVIEW_ORTHO_ZOOM_TOUCH
        : PLACEMENT_PREVIEW_ORTHO_ZOOM;
      const nextZoom = THREE.MathUtils.lerp(zp0, zTarget, easePlFull);
      const clamped = THREE.MathUtils.clamp(
        nextZoom,
        this.mapFullFrameZoom,
        ORTHO_MAX_ZOOM,
      );
      if (Math.abs(clamped - this.camera.zoom) > 1e-6) {
        this.camera.zoom = clamped;
        this.camera.updateProjectionMatrix();
      }
    } else if (this.followingWaveCamera) {
      this.camera.zoom = this.waveCamera.zoom;
      this.camera.updateProjectionMatrix();
    }
  }

  private buildEnemyVisual(type: EnemyTypeKey, armored: boolean, variant?: EnemyVariantKey): EnemyVisualBuild {
    const visual = createEnemyVisual(
      type,
      this.entitySpriteAtlas,
      this.razoreelTextures,
      this.abyssalColossusTextures,
      this.enemyModels,
      armored,
      variant,
    );
    prioritizeActorOverLevelMarkers(visual.root);
    this.cartoonOutline.apply(visual.root);
    return visual;
  }

  private *seeThroughTargets(): Iterable<SeeThroughTarget> {
    if (this.mapBoardIntroActive || this.citadelOpening || this.session.getOutcome() !== "playing" ||
      (this.captureSize && !this.captureSize.gameplayEffects)) return;
    const { citadel } = this.board;
    if (citadel.root.visible && citadel.model) yield { root: citadel.model };
    for (const visual of this.defenseObjects.values()) {
      if (visual.root.visible) yield { root: visual.tower };
    }
    for (const visual of this.enemyObjects.values()) {
      // The spawn shaft intentionally hides the rising character until it reaches the path.
      if (visual.root.visible && !visual.entrance) yield { root: visual.body };
    }
  }

  private clearEnemySupplyTint(visual: EnemyVisualBuild): void {
    this.supplyCardFx?.clearTint(visual.body);
    this.supplyCardFx?.clearTint(visual.model ?? visual.spriteBillboard ?? visual.root);
  }

  private startEnemyDeath(kill: EnemyKill, armorBrokenByCard = false): void {
    const visualId = this.enemyObjects.has(kill.enemyId) ? kill.enemyId : kill.entranceId;
    const live = visualId ? this.enemyObjects.get(visualId) : undefined;
    if (live) {
      live.entrance?.finish();
      live.entrance = undefined;
      this.clearEnemySupplyTint(live);
    }
    if (!live && !this.enemyModels?.[kill.enemyType]?.clips?.death) return;
    const { root, body, model, motion, armor } =
      live ?? this.buildEnemyVisual(kill.enemyType, kill.armored === true, kill.variant);
    if (!model) return;

    const ground = worldFromGrid(kill.gx, kill.gz, this.doc, MAP_TILE_SURFACE_Y);
    const liftY = live ? Math.max(0, root.position.y - ground.y) : 0;
    const liftRotation = root.quaternion.clone();
    root.position.copy(ground).y += liftY;
    const slope = terrainSlopeAt(this.doc.terrain, [kill.gx, kill.gz]);
    const groundRotation = slope ? setEnemyGroundRotation(new THREE.Quaternion(), slope) : NEUTRAL_ENEMY_ROTATION;
    if (!live) body.quaternion.copy(groundRotation);
    if (!live || !motion?.colossus) faceEnemyModel(model, kill.direction);
    if (armor?.visible) {
      this.enemyArmorBreakFx.shatter(root, armor, kill.enemyType, ground.y, armorBrokenByCard);
    }
    const action = motion && startEnemyModelDeath(motion);
    if (!motion || !action) return;
    model.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) obj.frustumCulled = false;
    });
    if (live) {
      live.bar.group.removeFromParent();
      disposeObject3DTree(live.bar.group);
    } else {
      this.scene.add(root);
    }
    if (visualId) this.enemyObjects.delete(visualId);
    this.enemyDeaths.push({
      root, body, model, motion, action, elapsed: 0, liftY, liftRotation,
      floatPosition: body.position.clone(),
      floatRotation: body.quaternion.clone(), groundY: ground.y, groundRotation,
    });
  }

  private stepEnemyDeaths(dt: number): void {
    for (let i = this.enemyDeaths.length - 1; i >= 0; i--) {
      const death = this.enemyDeaths[i]!;
      death.elapsed += Math.min(dt, .1);
      const settle = Math.min(1, death.elapsed / DEATH_SETTLE_SECONDS);
      const remainingLift = 1 - settle * settle;
      death.root.position.y = death.groundY + death.liftY * remainingLift;
      death.root.quaternion.slerpQuaternions(
        death.liftRotation,
        NEUTRAL_ENEMY_ROTATION,
        settle,
      );
      death.body.position.copy(death.floatPosition).multiplyScalar(remainingLift);
      death.body.quaternion.slerpQuaternions(death.floatRotation, death.groundRotation, settle);
      if (stepEnemyModelDeath(death.motion, death.action, death.elapsed)) {
        releaseEnemyModel(death.model, death.motion);
        death.root.removeFromParent();
        this.enemyDeaths.splice(i, 1);
      }
    }
  }

  private syncEnemies(
    dt: number,
    simDt: number,
    kills: readonly EnemyKill[],
    camera: THREE.Camera,
    snapToCombatPosition: boolean,
    cardArmorIds?: ReadonlySet<string>,
  ): void {
    this.stepEnemyDeaths(dt);
    this.enemyArmorBreakFx.update(Math.min(dt, 0.1));
    const elapsed = this.clock.elapsedTime;
    const spriteDt = elapsed - this.previousEnemyFrameTime;
    this.previousEnemyFrameTime = elapsed;
    const interpolate = this.fixedCombatStep && !snapToCombatPosition && !this.activeTutorialLesson &&
      this.session.waveDirector.getPhase() === "active";
    const movementAlpha = interpolate ? this.combatRemainder / COMBAT_STEP_SEC : 1;
    const areaCard = this.supplyCardsUi?.areaCard;
    const aimingAtEnemies = areaCard === "armorBreak" || areaCard === "freeze";
    const playing = this.session.getOutcome() === "playing";
    const frozenGround = this.session.getFrozenGround();
    const entrances = this.session.waveDirector.getEnemyEntrances();
    const enemies = this.session.getEnemies();
    for (const id of [...entrances.keys(), ...enemies.keys()]) {
      const entrance = entrances.get(id);
      const e = entrance?.enemy ?? enemies.get(id)!;
      const vibrationArmorChips = e.consumeVibrationArmorChips();
      const scriptedTravel = e.getScriptedTravel();
      const onIce = frozenGround !== undefined && isInSupplyArea(frozenGround.center, e.getGridPosition());
      const cannonElapsed = e.getCannonLiftElapsedSec();
      const stunElapsed = playing ? e.getStunElapsedSec() : undefined;
      const enraged = e.isEnraged();
      const animation = enemyAnimationState({
        spawning: entrance !== undefined,
        dying: !e.isAlive(),
        frost: playing && e.isFrozen(),
        air: cannonElapsed !== undefined,
        slip: onIce,
        stunned: stunElapsed !== undefined,
        enraged,
      });
      if (animation === "dying") continue;
      const frozen = animation === "frost";
      const cannonDaze = animation === "air" ? cannonElapsed : undefined;
      const combatProgress = frozen || stunElapsed !== undefined || aimingAtEnemies
        ? e.getPathProgress() : e.getInterpolatedPathProgress(movementAlpha);
      let vis = this.enemyObjects.get(id);
      if (!vis && e.entranceId) {
        vis = this.enemyObjects.get(e.entranceId);
        if (vis) {
          this.enemyObjects.delete(e.entranceId);
          this.enemyObjects.set(id, vis);
        }
      }
      const pathLength = vis?.pathLength ?? e.totalPathLength();
      const emerging = entrance !== undefined || e.entranceId !== undefined;
      const stoneclawEntrance = emerging && e.enemyType === "stoneclaw";
      const colossusEntrance = emerging && e.enemyType === "abyssal_colossus" && this.enemyModels?.abyssal_colossus?.clips?.spawn;
      const exitDistance = stoneclawEntrance ? STONECLAW_RIM_EXIT : colossusEntrance ? COLOSSUS_RIM_EXIT : 0;
      const rimProgress = pathLength > 0 ? Math.min(1, exitDistance / pathLength) : 0;
      const rimBlend = 1 - THREE.MathUtils.smoothstep(combatProgress * pathLength, 0, RIM_ROUTE_JOIN_DISTANCE);
      // Continue from the lip while the combat position catches up along the first tiles.
      const progress = Math.min(1, combatProgress + rimProgress * rimBlend);
      const pos = e.getGridPosition(progress);
      if (!vis) {
        const visual = this.buildEnemyVisual(e.enemyType, e.maxArmorHp > 0, e.variant);
        const bar = makeBarBillboard(
          ENEMY_BAR_WIDTH,
          ENEMY_BAR_HEIGHT,
          COLORS.enemyHpBarBg,
          COLORS.enemyHpBarFill,
        );
        bar.group.scale.setScalar(1 / visual.root.scale.x);
        bar.group.visible = !this.captureSize;
        let armorBar: BarBillboard | undefined;
        if (e.maxArmorHp > 0) {
          armorBar = makeBarBillboard(
            ENEMY_BAR_WIDTH,
            ENEMY_BAR_HEIGHT,
            COLORS.enemyHpBarBg,
            COLORS.enemyArmorBarFill,
          );
          armorBar.group.position.y = ENEMY_ARMOR_BAR_OFFSET;
          bar.group.add(armorBar.group);
        }
        visual.root.add(bar.group);
        this.scene.add(visual.root);
        vis = {
          ...visual,
          bar,
          armorBar,
          pathLength,
          pathProgress: progress,
          frozen: false,
          spriteTime: elapsed - spriteDt,
        };
        this.enemyObjects.set(id, vis);
      }
      const heading = e.getPathTangentGrid(entrance ? 0 : progress);
      if (entrance) {
        const renderLead = this.fixedCombatStep ? movementAlpha * COMBAT_STEP_SEC : 0;
        const fraction = Math.min(1, (entrance.elapsedSec + renderLead) / entrance.durationSec);
        const join = THREE.MathUtils.smoothstep(fraction, 0.85, 1);
        const [gx, gz] = entrance.position;
        if (!vis.entrance) {
          const mouth = worldFromGrid(gx, gz, this.doc, MAP_TILE_SURFACE_Y);
          vis.entrance = startEnemyEntranceVisual(vis, new THREE.Vector4(mouth.x, mouth.y, mouth.z, SPAWN_SHAFT_RADIUS));
        }
        vis.root.position.copy(worldFromGrid(
          THREE.MathUtils.lerp(gx, pos[0], join),
          THREE.MathUtils.lerp(gz, pos[1], join),
          this.doc,
          MAP_TILE_SURFACE_Y,
        ));
        if (exitDistance > 0) {
          const wall = (1 - join) * (stoneclawEntrance ? THREE.MathUtils.lerp(
            STONECLAW_WALL_OFFSET, STONECLAW_RIM_EXIT, THREE.MathUtils.smoothstep(fraction, 0.48, 0.88),
          ) : exitDistance);
          vis.root.position.x += heading.dx * wall;
          vis.root.position.z += heading.dz * wall;
        }
        if (vis.model) faceEnemyModel(vis.model, heading);
        vis.entrance.pose(fraction);
        vis.bar.group.visible = false;
        continue;
      }
      if (vis.entrance) {
        this.supplyCardFx?.clearTint(vis.body);
        vis.entrance.finish();
        vis.entrance = undefined;
        vis.bar.group.visible = !this.captureSize;
      }
      const isRazoreel = e.enemyType === "razoreel";
      const pathYaw = Math.atan2(heading.dx, heading.dz);
      const hadIceSlip = vis.iceSlip !== undefined || vis.iceRecoveryYaw !== undefined;
      let slipDt = 0;
      if (frozen || animation === "air") {
        vis.iceSlip = undefined;
        vis.iceRecoveryYaw = undefined;
      } else if (animation === "slip" && frozenGround) {
        const timeLeft = frozenGround.remainingSec;
        const slip = vis.iceSlip ??= {
          startedAt: timeLeft, timeLeft, angle: 0, pathYaw,
          startAngle: THREE.MathUtils.euclideanModulo((vis.iceRecoveryYaw ?? pathYaw) - pathYaw, 2 * Math.PI),
        };
        slipDt = Math.max(0, slip.timeLeft - timeLeft);
        if (!isRazoreel) slip.angle = iceSlipAngle(slip.startedAt - timeLeft, slip.startAngle);
        slip.timeLeft = timeLeft;
        slip.pathYaw = pathYaw;
        vis.iceRecoveryYaw = undefined;
      } else if (hadIceSlip) {
        const slip = vis.iceSlip;
        vis.iceSlip = undefined;
        if (!isRazoreel) {
          const yaw = slip ? slip.pathYaw + slip.angle : (vis.iceRecoveryYaw ?? pathYaw);
          // Use the last rendered yaw on the exit frame, even if the path turned.
          const nextYaw = realignIceSlipYaw(yaw, pathYaw, slip ? 0 : simDt);
          vis.iceRecoveryYaw = nextYaw === pathYaw ? undefined : nextYaw;
        }
      }
      const slip = vis.iceSlip;
      const slipAngle = slip?.angle ?? ((vis.iceRecoveryYaw ?? pathYaw) - pathYaw);
      const slipElapsed = slip && slip.startedAt - slip.timeLeft;
      const w = worldFromGrid(
        pos[0],
        pos[1],
        this.doc,
        MAP_TILE_SURFACE_Y,
      );
      const slope = !frozen && animation !== "air" ? terrainSlopeAt(this.doc.terrain, pos) : undefined;
      const slowed = e.isVibrationSlowed();
      const showEnrage = animation === "run";
      if (!this.mapBoardIntroActive && !frozen && animation !== "air" && (slowed || showEnrage)) {
        const effect = slowed && showEnrage ? "both" : (showEnrage ? "enrage" : "slow");
        this.enemyTrails.record(id, w, heading, e.enemyType, scriptedTravel ?? progress * vis.pathLength, effect, slope);
      }
      if (vis.frozen && !frozen) {
        this.clearEnemySupplyTint(vis);
        const ground = w;
        this.supplyCardFx?.iceCrack(ground);
      }
      if (!frozen || !vis.frozen) {
        vis.root.position.set(w.x, w.y + e.getCannonLiftYOffset(), w.z);
      }
      if (!frozen) {
        if (isRazoreel || vis.motion?.colossus) {
          vis.root.rotation.set(0, 0, 0);
        } else {
          const twist = e.getCannonLiftTwistEuler();
          vis.root.rotation.set(twist.x, twist.y, twist.z);
        }
        vis.body.position.set(0, 0, 0);
        vis.body.rotation.set(0, 0, 0);
        if (vis.spriteBillboard) vis.spriteBillboard.material.rotation = 0;
      }
      const groundedDaze = animation === "slip" ? slipElapsed : animation === "stun" ? stunElapsed : undefined;
      const dazeElapsed = cannonDaze ?? groundedDaze;
      const floatElapsed = isRazoreel ? dazeElapsed : undefined;
      let dazeWeight = 0;
      if (cannonDaze !== undefined) {
        if (!isRazoreel) poseEnemyCannonDaze(vis, cannonDaze, e.getCannonLiftWeight());
        dazeWeight = 1;
      } else if (playing && !frozen) {
        dazeWeight = poseEnemyIceStun(vis, groundedDaze, pathYaw + slipAngle, simDt, !isRazoreel);
      }
      if (slope) poseEnemyOnSlope(vis, slope, heading, camera);
      if (frozen || cannonDaze !== undefined || !playing) vis.iceStun = undefined;
      const hpRatio = e.maxHp > 0 ? e.hp / e.maxHp : 0;
      vis.bar.setFillRatio(hpRatio);
      vis.bar.group.position.copy(vis.body.position).y += vis.hpBarY;
      vis.bar.group.quaternion.copy(camera.quaternion);
      if (vis.armorBar) {
        if (cardArmorIds?.has(id)) {
          vis.armorRetreat = { elapsed: 0, ratio: vis.armorBar.fill.scale.x };
        } else if (!this.supplyCardFx) vis.armorRetreat = undefined;
        let ratio = e.armorHp / e.maxArmorHp;
        if (vis.armorRetreat) {
          const retract = vis.armorRetreat;
          const t = Math.min(1, retract.elapsed / ARMOR_BAR_RETRACT_SEC);
          ratio = retract.ratio * (1 - t) ** 2;
          if (t === 1) vis.armorRetreat = undefined;
          else retract.elapsed += Math.min(dt, MAX_COMBAT_FRAME_SEC);
        }
        vis.armorBar.group.visible = ratio > 0;
        vis.armorBar.setFillRatio(ratio);
      }
      if (vis.model) {
        if (animation !== "frost" && animation !== "spawning") {
          faceEnemyModel(vis.model, heading);
          vis.model.rotation.y += slipAngle;
          if (vis.motion) {
            const distance = scriptedTravel === undefined
              ? Math.max(0, progress - vis.pathProgress) * vis.pathLength
              : scriptedTravel - (vis.scriptedTravel ?? scriptedTravel);
            const grade = slope && vis.motion.colossus
              ? slope[0] * Math.sin(vis.model.rotation.y) + slope[1] * Math.cos(vis.model.rotation.y)
              : 0;
            stepEnemyModelMotion(
              vis.motion, distance / vis.root.scale.x, slip ? slipDt : dt, animation, floatElapsed,
              grade, cannonDaze === undefined ? undefined : e.getCannonLiftWeight(),
            );
          }
        }
        const floating = (vis.motion?.float?.blend ?? 0) > 0;
        if (scriptedTravel !== undefined && isRazoreel) {
          const eel = vis.scriptedEel ??= createPreviewEel(vis.model, vis.root.position, vis.armor);
          eel?.setSkeletalPose(floating);
          if (eel && (!frozen || vis.scriptedSwimTime === undefined)) {
            vis.scriptedSwimTime = (vis.scriptedSwimTime ?? 0) + dt;
            eel.track(vis.root.position);
            if (!enraged) eel.setArmored(e.armorHp > 0);
            if (!floating) eel.pose(vis.scriptedSwimTime);
          }
        }
        const armor = floating ? vis.armor : vis.scriptedEel?.armorMesh ?? vis.armor;
        if (armor) {
          if (scriptedTravel !== undefined && e.armorHp > 0) armor.visible = true;
          for (let hit = 0; hit < vibrationArmorChips; hit++) {
            this.enemyArmorBreakFx.chip(vis.root, armor, e.enemyType, w.y, vis.armor?.geometry);
          }
          if (enraged && armor.visible) {
            this.clearEnemySupplyTint(vis);
            this.enemyArmorBreakFx.shatter(
              vis.root, armor, e.enemyType, w.y, cardArmorIds?.has(id), vis.armor?.geometry,
            );
          }
        }
      } else if (!frozen) {
        if (slip) vis.spriteTime -= slipDt;
        else if (animation === "walk" || animation === "run") vis.spriteTime += spriteDt;
        const c = Math.cos(slipAngle);
        const s = Math.sin(slipAngle);
        const facing = { dx: heading.dx * c + heading.dz * s, dz: heading.dz * c - heading.dx * s };
        if (isRazoreel) updateRazoreelWalkSprite(vis.spriteBillboard, facing, camera, vis.spriteTime);
        else if (e.enemyType === "abyssal_colossus") updateAbyssalColossusWalkSprite(vis.spriteBillboard, facing, camera, vis.spriteTime);
        if (!vis.spriteBillboard && (slip || hadIceSlip)) {
          for (const part of vis.body.children) part.rotation.y = slipAngle;
        }
      }
      if (playing && dazeElapsed !== undefined && !this.mapBoardIntroActive) {
        this.enemyDaze.record(vis, e.enemyType, dazeElapsed, dazeWeight);
      }
      if (frozen) {
        // Warm palette textures can hide the blue tint. Give those models an unmasked frost glow.
        const frostGlow = this.captureSize?.gameplayEffects || FROST_GLOW_ENEMIES.has(e.enemyType) ? MODEL_FROST_GLOW : 0;
        this.supplyCardFx?.tintFrozen(vis.model ?? vis.spriteBillboard ?? vis.root, frostGlow);
      }
      vis.frozen = frozen;
      vis.pathProgress = progress;
      vis.scriptedTravel = scriptedTravel;
    }
    this.enemyTrails.update(elapsed);
    this.enemyDaze.commit();
    for (const kill of kills) this.startEnemyDeath(kill, cardArmorIds?.has(kill.enemyId));
    for (const [id, vis] of [...this.enemyObjects]) {
      if (!entrances.has(id) && !enemies.get(id)?.isAlive()) {
        vis.entrance?.finish();
        vis.scriptedEel?.dispose();
        this.clearEnemySupplyTint(vis);
        this.scene.remove(vis.root);
        releaseEnemyModel(vis.model, vis.motion);
        disposeObject3DTree(vis.root);
        this.enemyObjects.delete(id);
      }
    }
  }

  private startTutorialCombatLesson(cue: TutorialCombatCue): void {
    if (cue.kind === "armor") {
      const enemy = this.enemyObjects.get(cue.enemyId);
      if (!enemy || !this.tutorialArmorLesson) return;
      const height = enemy.hpBarY * enemy.root.scale.y;
      const cameraOffset = this.pivotToCameraOffset.clone();
      cameraOffset.y += height * TUTORIAL_ARMOR_LESSON.centerHeightRatio;
      const frameSize = Math.max(TUTORIAL_ARMOR_LESSON.minFrameSize, height * TUTORIAL_ARMOR_LESSON.framePadding);
      this.tutorialArmorLesson.start(enemy.root.position, frameSize, cameraOffset);
    } else {
      if (!this.tutorialRangeLesson) return;
      const eye = worldFromGrid(...cue.enemyPosition, this.doc, SIGHT_HEIGHT);
      const turret = worldFromGrid(...cue.tower.position, this.doc, SIGHT_HEIGHT);
      const { type, level, position, id } = cue.tower;
      const beam = new TutorialBlockedBeam(this.scene, level);
      const coverage = new THREE.Group();
      coverage.name = "tutorial-blind-spot-coverage";
      coverage.position.copy(worldFromGrid(...position, this.doc, RANGE_PREVIEW_Y));
      coverage.visible = false;
      addRouteCoverage(coverage, this.doc, type, level, position, RANGE_PREVIEW_Y, true, false);

      const blocked = coverage.getObjectByName("route-coverage-blocked");
      const blindSpotMaterial = blocked instanceof THREE.Mesh && blocked.material instanceof THREE.MeshBasicMaterial
        ? blocked.material : undefined;
      blindSpotMaterial?.color.setHex(TUTORIAL_RANGE_LESSON.blindSpotColor);

      this.scene.add(coverage);
      this.tutorialRangeSight = { beam, coverage, blindSpotMaterial, eye, turret, enemyId: cue.enemyId, towerId: id, towerPosition: position };
      this.tutorialRangeLesson.start(eye, TUTORIAL_RANGE_LESSON.frameSize);
      this.selectionRangeGroup.visible = false;
    }
    this.releaseMapPanPointerCapture();
    if (this.mapPanPointerId !== null) this.endMapPanPointer(this.mapPanPointerId);
    this.activeCanvasPointers.clear();
    this.clearPinchGesture();
    this.slotPointerStart = null;
    this.resetPlacementPointerGesture();
    this.hideTowerHoverTip();
    this.updateMapNavigateEnabled();
  }

  private disposeTutorialRangeSight(): void {
    const sight = this.tutorialRangeSight;
    if (!sight) return;
    sight.beam.dispose();
    sight.coverage.removeFromParent();
    this.clearRangePreviewMeshes(sight.coverage);
    this.tutorialRangeSight = undefined;
  }

  private syncTutorialRangeSight(): void {
    const sight = this.tutorialRangeSight;
    if (!sight) return;
    if (!this.tutorialRangeLesson?.active) {
      this.disposeTutorialRangeSight();
      return;
    }

    sight.coverage.visible = this.tutorialRangeLesson.phase === "paused";
    if (sight.coverage.visible && sight.blindSpotMaterial && !this.reduceMotion) {
      // Use the render clock so the highlight keeps blinking during the combat pause.
      sight.pausedAt ??= this.clock.elapsedTime;
      const cycle = (this.clock.elapsedTime - sight.pausedAt) / TUTORIAL_RANGE_LESSON.blinkPeriodSec;
      const pulse = (1 + Math.cos(cycle * Math.PI * 2)) / 2;
      sight.blindSpotMaterial.opacity = THREE.MathUtils.lerp(0.18, 0.96, pulse);
    }

    const terrain = this.doc.terrain;
    const enemy = this.session.getEnemies().get(sight.enemyId);
    if (!enemy?.isAlive() || !terrain) {
      sight.beam.hide();
      return;
    }
    const position = enemy.getGridPosition();
    sight.eye.copy(worldFromGrid(...position, this.doc, SIGHT_HEIGHT));
    const hit = terrainImpactFraction(terrain, sight.towerPosition, sight.turret.y, position, sight.eye.y);
    if (hit === undefined) {
      sight.beam.hide();
      return;
    }
    const impact = sight.turret.clone().lerp(sight.eye, hit);
    const start = this.tideheartBeamStart.copy(sight.turret);
    const tower = this.defenseObjects.get(sight.towerId)?.tower;
    if (tower instanceof TideheartLaserTower) {
      tower.aimAt(sight.eye, true);
      tower.writeEmitterPosition(0, start);
    }
    sight.beam.update(start, impact, this.camera, this.clock.elapsedTime);
  }

  private syncDefenses(dt: number, camera: THREE.Camera): void {
    const wanted = new Set<string>();
    const vibrationTime = this.session.getVibrationElapsedSec();
    this.vibrationRipples.beginEmitters();
    for (const d of this.session.map.getDefenses()) {
      wanted.add(d.id);
      const w = worldFromGrid(
        d.position[0],
        d.position[1],
        this.doc,
        DEFENSE_TOWER_ANCHOR_Y,
      );
      const usesTierModel = d.type === "arc_spine" || d.type === "bubble_shotgun" ||
        d.type === "tideheart_laser" || d.type === "vibration_zone" || d.type === "current_cannon";
      const towerLevel = usesTierModel ? d.level : 1;
      let vis = this.defenseObjects.get(d.id);
      if (!vis || (vis.towerLevel !== towerLevel && !this.supplyCardFx?.isUpgradeRevealing(d.id))) {
        const tower = createDefenseTowerMesh(
          d.id,
          d.type,
          towerLevel,
          this.entitySpriteAtlas,
          this.arcSpineModels,
          this.bubbleShotgunModels,
          this.tideheartLaserModels,
          this.vibrationZoneModels,
          this.currentCannonModels,
        );
        if (this.captureSize && d.type === "current_cannon" && tower instanceof THREE.Mesh) {
          const material = tower.material as THREE.MeshStandardMaterial;
          material.color.setHex(0x586d75);
          material.emissive.setHex(0x1c566b);
          material.metalness = 0.55;
        }
        this.cartoonOutline.apply(tower);
        if (vis) {
          this.disposeTideheartVolley(d.id);
          this.supplyCardFx?.clearTint(vis.tower);
          vis.tower.removeFromParent();
          disposeObject3DTree(vis.tower);
          vis.tower = tower;
          vis.towerLevel = towerLevel;
          vis.levelMarker.setTower(tower);
          vis.root.add(tower);
        } else {
          const root = new THREE.Group();
          const levelMarker = new DefenseLevelMarker(d.level, tower);
          const bar = makeBarBillboard(
            0.44,
            0.062,
            COLORS.cooldownBarBg,
            COLORS.cooldownBarFill,
          );
          bar.group.visible = !this.captureSize;
          root.add(tower, bar.group, levelMarker);
          this.scene.add(root);
          vis = { root, tower, bar, levelMarker, towerLevel };
          this.defenseObjects.set(d.id, vis);
        }
        vis.bar.group.position.y = tower.userData.cooldownBarLocalY ?? 0.44;
      }
      if (d.type === "tideheart_laser" && !vis.root.position.equals(w)) this.disposeTideheartVolley(d.id);
      vis.root.position.copy(w);
      vis.levelMarker.setLevel(d.level);
      const interval = fireIntervalFor(d.type, d.level);
      const remaining = this.session.getDefenseCooldownRemaining(d.id);
      const cdRatio = interval > 0 ? remaining / interval : 0;
      vis.bar.setFillRatio(cdRatio);
      vis.bar.group.quaternion.copy(camera.quaternion);
      const ready = THREE.MathUtils.clamp(1 - cdRatio, 0, 1);
      const selected = this.selectedDefenseId === d.id;
      if (vis.tower instanceof ArcSpineTower) {
        vis.tower.updateMotion(this.clock.elapsedTime, ready, selected);
      } else if (vis.tower instanceof BubbleShotgunTower) {
        const aim = this.session.getBubbleShotgunAim(d.id);
        if (aim) vis.tower.aimAt(d.position, aim, dt);
        vis.tower.updateMotion(this.clock.elapsedTime, ready);
      } else if (vis.tower instanceof CurrentCannonTower) {
        const aim = this.session.getCannonAim(d.id);
        if (aim) vis.tower.aimAt(d.position, aim, dt);
      } else if (vis.tower instanceof TideheartLaserTower) {
        vis.tower.updateMotion(this.clock.elapsedTime, dt, ready, selected);
      } else if (vis.tower instanceof VibrationZoneTower) {
        vis.tower.updateMotion(vibrationTime);
        vis.bar.group.position.y = vis.tower.position.y + vis.tower.getCurrentTopY() + 0.08;
      } else if (vis.tower instanceof THREE.Sprite) {
        const glow = 0.8 + 0.2 * ready;
        const g = selected ? Math.min(1, glow + 0.14) : glow;
        vis.tower.material.color.setRGB(g, g, g);
      } else if (vis.tower instanceof THREE.Mesh) {
        const mat = vis.tower.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.08 + 0.28 * ready + (selected ? 0.32 : 0);
      }

      if (d.type === "vibration_zone") {
        this.vibrationRipples.addEmitter(w.x, w.z, auraRadiusTiles(d.type, d.level));
      }
      syncInkVeilAuraForDefense(
        vis,
        d,
        this.doc,
        disposeObject3DTree,
        this.clock.elapsedTime,
      );
      if (vis.inkVeilAura && !vis.inkVeilSoundPlayed && !this.mapBoardIntroActive &&
        this.session.getOutcome() === "playing") {
        vis.inkVeilSoundPlayed = this.playBattleSfx("ink-veil-release");
      }
    }
    this.vibrationRipples.commitEmitters();
    const gongStrike = this.vibrationRipples.update(
      vibrationTime, !this.mapBoardIntroActive && this.session.getOutcome() === "playing", this.reduceMotion ? undefined : this.board,
    );
    if (gongStrike && this.session.getOutcome() === "playing") {
      this.playBattleSfx("vibration-zone-pulse", 0, gongStrike === "echo" ? 1.25 : 1);
    }
    for (const [id, vis] of [...this.defenseObjects]) {
      if (!wanted.has(id)) {
        this.disposeTideheartVolley(id);
        this.supplyCardFx?.clearTint(vis.tower);
        this.scene.remove(vis.root);
        disposeObject3DTree(vis.root);
        this.defenseObjects.delete(id);
        this.defenseCellUi.removeUpgradeMarker(id);
      }
    }
  }

  private syncDefenseCellUi(): void {
    const visible = !this.mapBoardIntroActive && !this.defenseDrawerOpen &&
      this.session.getOutcome() === "playing";
    this.defenseCellUi.setVisible(visible);
    if (!visible) return;

    this.camera.updateMatrixWorld();
    const shells = this.session.economy.getShells();
    let selectedFound = false;
    for (const snap of this.session.map.getDefenses()) {
      const visual = this.defenseObjects.get(snap.id);
      if (!visual) continue;
      const cost = this.session.getDefenseUpgradeCost(snap);
      const locked = cost !== null && this.session.isTutorialUpgradeLocked(snap);
      const position = visual.root.position;
      const topY = position.y + visual.bar.group.position.y;
      this.defenseCellUi.syncUpgradeMarker(snap, !locked && cost !== null && shells >= cost, position, topY, this.camera);
      if (snap.id === this.selectedDefenseId) {
        selectedFound = true;
        const anchor = visual.levelMarker.getBottomPosition(this.defenseActionsAnchor);
        this.defenseCellUi.syncActions(snap, cost, shells, anchor, this.camera, locked);
      }
    }
    if (!selectedFound) this.defenseCellUi.hideActions();
  }

  private syncLevelMarkerView(): void {
    this.camera.getWorldDirection(this.levelMarkerView);
    const yaw = Math.atan2(-this.levelMarkerView.x, -this.levelMarkerView.z) - Math.atan2(MAP_CAMERA_OFFSET[0], MAP_CAMERA_OFFSET[2]);
    for (const visual of this.defenseObjects.values()) visual.levelMarker.setViewYaw(yaw);
  }

  private playBattleSfx(id: CombatSfxId, delaySeconds = 0, gainMultiplier = 1): boolean {
    return !this.captureSize && playCombatSfx(id, delaySeconds, gainMultiplier);
  }

  private syncBubbleAttackFx(): void {
    const now = this.clock.elapsedTime;
    const events = this.session.consumeBubbleColumnFxEvents();
    let shots: Map<number, { center: THREE.Vector3; spread: THREE.Vector3[]; index: number }> | undefined;
    for (const event of events) {
      if (!event.defenseId || !event.to) continue;
      if (event.preset === "bubble_shotgun_muzzle") this.playBattleSfx("bubble-shotgun-fire");
      const tower = this.defenseObjects.get(event.defenseId)?.tower;
      if (tower instanceof BubbleShotgunTower) {
        const muzzle = tower.attack(now, event.from, event.to);
        (shots ??= new Map()).set(event.seed, { ...muzzle, index: 0 });
      }
    }
    const projs = this.session.getBubbleProjectiles();
    if (shots) {
      for (const projectile of projs) {
        if (projectile.volleyId === undefined) continue;
        const shot = shots.get(projectile.volleyId);
        if (shot) {
          this.bubbleMuzzleOrigins.set(projectile, shot.spread[shot.index++] ?? shot.center);
        }
      }
    }
    this.bubbleFx.syncProjectiles(projs, now, this.bubbleMuzzleOrigins);
    const pops = this.session.consumeBubblePopFx();
    if (pops.length) this.playBattleSfx("bubble-shotgun-impact");
    this.bubbleFx.spawnPops(pops, now);
    this.bubbleFx.spawnColumns(events, now, shots ? event => shots.get(event.seed)?.center : undefined);
    this.bubbleFx.update(now);
  }

  private syncCannonAttackFx(dt: number): void {
    const projs = this.session.getCannonProjectiles();
    for (const projectile of projs) {
      if (this.renderedCannonShots.has(projectile)) continue;
      this.renderedCannonShots.add(projectile);
      if (projectile.flightLengthProgress < 1) this.playBattleSfx("current-cannon-fire");
      const tower = this.defenseObjects.get(projectile.defenseId)?.tower;
      if (tower instanceof CurrentCannonTower && projectile.flightLengthProgress < 1) {
        tower.aimAt(projectile.origin, projectile.landing);
      }
    }
    if (this.session.getOutcome() !== "playing") this.cannonAftermathSec += dt;
    this.cannonFx.sync(projs, this.session.getCannonFields(), this.cannonAftermathSec);
  }

  private applyCombatVfx(): void {
    for (const evt of this.session.consumeCombatEvents()) {
      if (evt.cannonBlast) this.playBattleSfx("current-cannon-impact");
      const snap = this.session.map
        .getDefenses()
        .find((d) => d.id === evt.defenseId);
      if (!snap) continue;
      const start = worldFromGrid(
        snap.position[0],
        snap.position[1],
        this.doc,
        0.6,
      );
      if (evt.chainLightningVfx === true && evt.hits.length > 0) {
        if (this.playBattleSfx("arc-spine-fire")) {
          const hops = Math.min(2, evt.hits.length - 1);
          for (let hop = 1; hop <= hops; hop++) this.playBattleSfx("arc-spine-chain", hop * 0.035);
        }
        const tower = this.defenseObjects.get(snap.id)?.tower;
        if (tower instanceof ArcSpineTower) {
          tower.attack(this.clock.elapsedTime, start);
        }
      }
      const pts: THREE.Vector3[] = [start];
      evt.hits.forEach((h, hi) => {
        pts.push(
          worldFromGrid(h.position[0], h.position[1], this.doc, 0.6),
        );
        this.spawnDamagePopup(h, snap.type);
        if (evt.chainLightningVfx === true) {
          spawnArcSpineHitSparkles(
            h.position[0],
            h.position[1],
            this.doc,
            this.scene,
            this.arcSpineHitSparkles,
            hi,
          );
        }
      });
      if (evt.chainLightningVfx === true && pts.length >= 2) {
        this.addChain(pts, snap.level);
      }
      if (evt.tideheartBeamHits?.length) {
        this.fireTideheartVolley(snap, evt.tideheartBeamHits, start);
      }
    }
  }

  private addChain(points: THREE.Vector3[], level: DefenseLevel): void {
    const { chainSec, chainHalfWidth } = ARC_SPINE_TIER_FX[level].attack;
    const line = createArcSpineLightningLine(
      points,
      COLORS.chainLightningPrimary,
      COLORS.chainLightningBounce,
      chainHalfWidth,
    );
    const mat = line.material;
    mat.uniforms.uFade.value = 1;
    this.scene.add(line);
    this.chainLines.push({ obj: line, t: chainSec, duration: chainSec, mat });
  }

  private updateChainFx(dt: number): void {
    this.chainLines = this.chainLines.filter((c) => {
      c.t -= dt;
      c.mat.uniforms.uTime.value = this.clock.elapsedTime;
      c.mat.uniforms.uFade.value = Math.max(0, c.t / c.duration);
      if (c.t <= 0) {
        this.scene.remove(c.obj);
        c.obj.geometry.dispose();
        c.mat.dispose();
        return false;
      }
      return true;
    });
  }

  private fireTideheartVolley(
    snap: DefenseSnapshot,
    hits: readonly TowerHitRecord[],
    start: THREE.Vector3,
  ): void {
    const now = this.clock.elapsedTime;
    let volley = this.tideheartVolleys.get(snap.id);
    if (!volley) {
      volley = { firedAt: now, audioFiredAt: -Infinity, beamCount: 0, fallbackStart: start, beams: [] };
      this.tideheartVolleys.set(snap.id, volley);
    }
    if (now - volley.audioFiredAt >= 0.24 && this.playBattleSfx("tideheart-laser-fire")) volley.audioFiredAt = now;
    volley.firedAt = now;
    volley.beamCount = hits.length;
    for (const [index, hit] of hits.entries()) {
      const end = worldFromGrid(hit.position[0], hit.position[1], this.doc, 0.6);
      const beam = volley.beams[index];
      if (beam) {
        beam.enemyId = hit.enemyId;
        beam.end.copy(end);
      } else {
        const mesh = new TideheartLaserBeam(snap.level);
        this.scene.add(mesh);
        volley.beams.push({ mesh, enemyId: hit.enemyId, end });
      }
    }
    const tower = this.defenseObjects.get(snap.id)?.tower;
    if (tower instanceof TideheartLaserTower) tower.attack(now, volley.beams[0]!.end);
  }

  private disposeTideheartVolley(id: string): void {
    const volley = this.tideheartVolleys.get(id);
    if (!volley) return;
    for (const beam of volley.beams) beam.mesh.dispose();
    this.tideheartVolleys.delete(id);
  }

  private updateTideheartBeamFx(camera: THREE.Camera = this.camera): void {
    const now = this.clock.elapsedTime;
    for (const [id, volley] of this.tideheartVolleys) {
      if (volley.beamCount === 0) continue;
      const progress = (now - volley.firedAt) / TIDEHEART_BEAM_FX_DURATION;
      if (progress >= 1) volley.beamCount = 0;
      const fade = 1 - THREE.MathUtils.smoothstep(progress, 0.52, 1);
      const tower = this.defenseObjects.get(id)?.tower;
      const defense = this.hasTerrain ? this.session.map.getDefenses().find((d) => d.id === id) : undefined;
      for (const [index, beam] of volley.beams.entries()) {
        const target = defense && this.session.getEnemies().get(beam.enemyId);
        if (index >= volley.beamCount || (defense && target && defenseCoverageAt(
          defense.type, defense.position, target.getGridPosition(), defenseEngagementRadius(defense.type, defense.level),
          this.doc.terrain,
        ) !== "covered")) {
          beam.mesh.visible = false;
          continue;
        }
        const enemy = this.enemyObjects.get(beam.enemyId);
        if (enemy) {
          enemy.body.localToWorld(beam.end.set(0, enemy.hpBarY * 0.52, 0));
        }
        const start = this.tideheartBeamStart.copy(volley.fallbackStart);
        if (tower instanceof TideheartLaserTower) {
          if (index === 0) tower.aimAt(beam.end);
          tower.writeEmitterPosition(index, start);
        }
        beam.mesh.update(start, beam.end, camera, now, fade);
      }
    }
  }

  private spawnDamagePopup(hit: TowerHitRecord, defenseType: DefenseTypeKey): void {
    if (this.captureSize) return;
    const layer = document.getElementById("damageLayer");
    if (!layer) return;
    const { damage, position: [gx, gz] } = hit;
    const w = worldFromGrid(gx, gz, this.doc, 0.8);
    const v = w.clone().project(this.camera);
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement("div");
    el.className = "damage-pop" + (damage <= 1 ? " armor" : "");
    el.textContent = defenseType === "tideheart_laser" ? damage.toFixed(1) : String(damage);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    window.setTimeout(() => el.remove(), DAMAGE_POP_DURATION_SEC * 1000);
  }

  private applyKillShellFloats(kills: readonly KillShellPop[]): void {
    for (const pop of kills) {
      playMobDieSfx();
      if (pop.shells > 0) this.spawnShellEarnPopup(pop);
    }
  }

  private spawnShellEarnPopup(pop: KillShellPop): void {
    const layer = document.getElementById("damageLayer");
    if (!layer) return;
    const w = worldFromGrid(pop.gx, pop.gz, this.doc, 1.12);
    const v = w.clone().project(this.camera);
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement("div");
    el.className = "shell-earn-pop";
    el.setAttribute("aria-label", `Earned ${pop.shells} shells`);
    const icon = document.createElement("img");
    icon.className = "shell-earn-pop__icon";
    icon.src = `${import.meta.env.BASE_URL}icons/shell.svg`;
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "shell-earn-pop__value";
    label.textContent = `+${pop.shells}`;
    el.append(icon, label);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    window.setTimeout(
      () => el.remove(),
      SHELL_EARN_POP_DURATION_SEC * 1000,
    );
  }

  /**
   * Discrete wave bar: filled segments = current tide (1-based) up to total;
   * release bar shows spawn progress; last segment pulses only while releasing.
   */
  private syncWaveProgress(): void {
    const host = document.getElementById("waveProgressHost");
    const track = document.getElementById("waveProgressTrack");
    const fraction = document.getElementById("waveProgressFraction");
    if (!host || !track || !fraction) return;

    const total = this.session.map.getWaves().length;
    if (total === 0) {
      host.hidden = true;
      return;
    }
    host.hidden = false;

    const phase = this.session.waveDirector.getPhase();
    const out = this.session.getOutcome();
    const display = this.session.getTideDisplayNumber();
    let filled: number;
    if (out === "win" || phase === "completed") {
      filled = total;
    } else {
      filled = Math.min(Math.max(0, display), total);
    }

    fraction.textContent = `${filled} / ${total}`;
    track.setAttribute("aria-valuemax", String(total));
    track.setAttribute("aria-valuenow", String(filled));

    while (track.children.length < total) {
      const seg = document.createElement("span");
      seg.className = "wave-seg";
      track.appendChild(seg);
    }
    while (track.children.length > total) {
      track.lastElementChild?.remove();
    }

    const feedback: WaveFeedbackUiState =
      out === "playing"
        ? this.session.getWaveFeedbackState()
        : "all_complete";

    host.dataset.waveState = feedback;
    host.classList.toggle("wave--prep-pulse", feedback === "preparation");

    const statusEl = document.getElementById("waveProgressStatus");
    const releaseHost = document.getElementById("waveReleaseHost");
    const releaseFill = document.getElementById("waveReleaseFill");
    const releasePct = document.getElementById("waveReleasePct");
    const releaseBar = document.getElementById("waveReleaseBar");

    const statusCopy: Record<WaveFeedbackUiState, string> = {
      all_complete: "All waves complete.",
      not_started: "Not started — place defenses, then send the tide.",
      preparation: "In preparation — next tide forms after the countdown.",
      started: "Tide releasing — enemies entering the trench.",
      passed: "Spawn complete — clear remaining threats.",
    };
    if (statusEl) statusEl.textContent = statusCopy[feedback];

    const releaseFrac = this.session.waveDirector.getWaveSpawnReleaseFraction();
    const pctRounded = Math.round(releaseFrac * 100);
    const showRelease =
      out === "playing" &&
      (feedback === "started" || feedback === "passed");

    if (releaseHost) releaseHost.hidden = !showRelease;
    if (releaseFill) {
      releaseFill.style.width = showRelease ? `${pctRounded}%` : "0%";
    }
    if (releasePct) {
      releasePct.textContent = showRelease ? `${pctRounded}%` : "";
    }
    if (releaseBar) {
      releaseBar.setAttribute("aria-valuenow", String(showRelease ? pctRounded : 0));
    }

    const pulsing =
      out === "playing" && feedback === "started" && filled > 0;

    for (let i = 0; i < total; i++) {
      const seg = track.children[i] as HTMLElement;
      const isFilled = i < filled;
      seg.classList.toggle("wave-seg--filled", isFilled);
      seg.classList.toggle(
        "wave-seg--active",
        pulsing && isFilled && i === filled - 1,
      );
      seg.classList.toggle(
        "wave-seg--spawn-complete",
        out === "playing" &&
          feedback === "passed" &&
          isFilled &&
          i === filled - 1,
      );
    }
  }

  private updateHud(): void {
    const statShells = document.getElementById("statShells");
    const statShellsRow = document.getElementById("statShellsRow");
    const castle = document.getElementById("statCastle");
    const shells = this.session.economy.getShells();
    if (statShells) {
      if (
        this.prevShells !== null &&
        this.prevShells !== shells &&
        statShellsRow
      ) {
        statShellsRow.classList.remove("stat--tick");
        void statShellsRow.offsetWidth;
        statShellsRow.classList.add("stat--tick");
        window.setTimeout(() => {
          statShellsRow.classList.remove("stat--tick");
        }, 520);
      }
      this.prevShells = shells;
      statShells.textContent = String(shells);
    }
    if (castle) {
      const c = this.session.castle;
      const hp = c.getCurrentHp();
      const maxHp = c.maxHp;
      castle.textContent = `${hp} / ${maxHp}`;
      this.syncCitadelHpSegments(hp, maxHp);

      if (this.prevCastleHp !== null && hp < this.prevCastleHp) {
        const pulseCitadelHit = (el: HTMLElement | null) => {
          if (!el) return;
          el.classList.remove("citadel-hud--hit");
          void el.offsetWidth;
          el.classList.add("citadel-hud--hit");
          window.setTimeout(() => {
            el.classList.remove("citadel-hud--hit");
          }, 580);
        };
        pulseCitadelHit(document.getElementById("citadelHudHost"));
        pulseCitadelHit(document.getElementById("btnMissionBarToggle"));
      }
      this.prevCastleHp = hp;
    }
    const missionSummary = document.getElementById("missionBarCollapsedSummary");
    if (missionSummary) {
      missionSummary.textContent = castle?.textContent ?? "";
    }
    const hotkeyHint = document.getElementById("hudHotkeyHint");
    if (hotkeyHint) {
      const showHint = this.armoryDefenses.length > 0 && this.session.getOutcome() === "playing";
      hotkeyHint.classList.toggle("hud-hotkey-hint--visible", showHint);
    }
  }

  private syncCitadelHpSegments(currentHp: number, maxHp: number): void {
    const track = document.getElementById("citadelHpTrack");
    if (!track || maxHp <= 0) return;

    while (track.children.length < maxHp) {
      const seg = document.createElement("span");
      seg.className = "citadel-seg";
      track.appendChild(seg);
    }
    while (track.children.length > maxHp) {
      track.lastElementChild?.remove();
    }

    const hp = Math.max(0, Math.min(currentHp, maxHp));
    for (let i = 0; i < maxHp; i++) {
      const seg = track.children[i] as HTMLElement;
      seg.classList.toggle("citadel-seg--filled", i < hp);
    }
  }

  /** One segment per shell toward L1 build cost; same block pattern as citadel HP. */
  private syncPlacementShellTrack(
    shells: number,
    cost: number,
    shortOnShells: boolean,
  ): void {
    const track = document.getElementById("placementShellTrack");
    if (!track) return;
    if (cost <= 0) {
      track.replaceChildren();
      track.classList.remove("placement-shell-track--short");
      return;
    }

    track.classList.toggle("placement-shell-track--short", shortOnShells);

    while (track.children.length < cost) {
      const seg = document.createElement("span");
      seg.className = "placement-shell-seg";
      track.appendChild(seg);
    }
    while (track.children.length > cost) {
      track.lastElementChild?.remove();
    }

    const filled = Math.max(
      0,
      Math.min(Math.floor(shells), cost),
    );
    for (let i = 0; i < cost; i++) {
      const seg = track.children[i] as HTMLElement;
      seg.classList.toggle("placement-shell-seg--filled", i < filled);
    }
  }

  private updateUiState(): void {
    const out = this.session.getOutcome();
    if (this.mapRotateButton) this.mapRotateButton.disabled = !this.canRotateMapCamera();
    if (out !== "playing" && !this.missionResultReported && this.missionEndNav?.onResult) {
      this.missionResultReported = true;
      this.missionEndNav.onResult(out, this.session.getDefenseActions());
    }
    if (out === "win" && !this.victory && this.missionEndNav?.onVictory) {
      this.victory = this.missionEndNav.onVictory(this.session.economy.getShells());
    }
    this.supplyCardsUi?.sync();
    const tutorialFailed = this.session.hasFailedTutorial();
    const awaitingShatter = out === "lose" && !tutorialFailed && this.board.citadel.stage !== 0;
    if (!tutorialFailed && !awaitingShatter && shouldPlayCitadelDestroyedSfx(this.lastUiOutcome, out)) {
      playCitadelDestroyedSfx();
    }
    const send = document.getElementById("sendWave") as HTMLButtonElement | null;
    const hudSpeed = document.getElementById("hudSpeed") as HTMLSelectElement | null;
    const sendSub = document.getElementById("sendWaveSub");
    const phase = this.session.waveDirector.getPhase();
    if (send) {
      const prep = phase === "prep";
      send.disabled = !prep || out !== "playing" || this.waveLaunch !== null;
      const waveActive =
        out === "playing" && phase !== "prep" && phase !== "completed";
      send.classList.toggle("wave-active", waveActive);
      send.classList.toggle(
        "tutorial-send-wave-target",
        this.tutorialUi !== undefined && !this.mapBoardIntroActive && !send.disabled &&
          this.session.getDueTutorialObjective() === undefined,
      );
    }
    if (hudSpeed) {
      hudSpeed.disabled = out !== "playing" || this.activeTutorialLesson !== undefined;
      if (this.tutorialUi || this.activeTutorialLesson) this.syncHudSpeedControl();
    }
    if (out !== "playing") {
      this.simTimeScale = 1;
      this.syncHudSpeedControl();
    }
    if (sendSub) {
      if (out !== "playing") {
        sendSub.textContent = "Match ended";
      } else if (phase === "completed") {
        sendSub.textContent = "All waves complete.";
      } else if (phase !== "prep") {
        sendSub.textContent = "Wave in progress — available during next prep.";
      } else if (this.waveLaunch) {
        sendSub.textContent = "Releasing wave…";
      } else {
        sendSub.textContent = "";
      }
    }
    if (out === "playing") {
      this.lastUiOutcome = out;
      return;
    }
    if (this.matchResult?.open) return;
    this.clearPlacementMode();
    this.clearSelection();
    if (out === "win" && this.enemyDeaths.length > 0) return;
    if (out === "lose" && this.board.citadel.isFinalCollapsePlaying()) {
      if (!awaitingShatter) this.lastUiOutcome = out;
      return;
    }
    const nav = this.missionEndNav;
    if (out === "win" && nav?.autoReturnOnVictory) {
      queueMicrotask(() => {
        if (!this.abortController.signal.aborted) nav.menu();
      });
      return;
    }
    this.showMatchResult(out, tutorialFailed);
    this.lastUiOutcome = out;
  }

  private showMatchResult(out: "win" | "lose", tutorialFailed: boolean): void {
    const dialog = this.matchResult;
    const nav = this.missionEndNav;
    if (!dialog || !nav) return;

    const won = out === "win";
    const tutorialComplete = won && this.victory?.tutorialComplete === true;
    const heading = tutorialComplete ? "Tutorial complete" : won ? "Victory" :
      tutorialFailed ? "Objectives incomplete" : "Defeat";
    const subtitle = tutorialComplete ? "All campaign missions are unlocked." : tutorialFailed ?
      "Complete the remaining tutorial objectives on your next attempt." :
      won && nav.submitPlaytestVictory ? "Submit this victory to unlock saving and exporting in the Map Builder." : "";
    dialog.dataset.outcome = out;
    dialog.querySelector("#overlayTitle")!.textContent = heading;
    dialog.querySelector("#overlayMission")!.textContent = this.doc.name;
    const description = dialog.querySelector<HTMLElement>("#overlaySub")!;
    description.hidden = !subtitle;
    description.textContent = subtitle;

    const session = this.session;
    const waves = session.map.getWaves().length;
    const wavesCleared = session.waveDirector.getPhase() === "completed" ?
      waves : session.waveDirector.getWaveIndex();
    dialog.querySelector("#overlayWaves")!.textContent = `${wavesCleared} / ${waves}`;
    dialog.querySelector("#overlayCitadel")!.textContent =
      `${session.castle.getCurrentHp()} / ${session.castle.maxHp}`;
    dialog.querySelector("#overlayShellsLeft")!.textContent = MATCH_STAT_FORMAT.format(session.economy.getShells());
    const savings = dialog.querySelector<HTMLElement>("#overlaySavings")!;
    const reward = this.victory?.reward;
    savings.hidden = !reward;
    if (reward) {
      savings.textContent = "Saving shells…";
      void reward.then((result) => {
        if (this.abortController.signal.aborted) return;
        if (!result) {
          savings.textContent = "Shells could not be saved.";
          return;
        }
        const balance = MATCH_STAT_FORMAT.format(result.balance);
        const record = MATCH_STAT_FORMAT.format(result.best);
        const banked = MATCH_STAT_FORMAT.format(result.banked);
        savings.textContent = result.banked > 0 ? `+${banked} shells saved · Shop balance ${balance}` :
          `Map record ${record} shells · Shop balance ${balance}`;
      });
    }
    const stats = session.getMatchStats();
    for (const [key, value] of Object.entries(stats) as [keyof MatchStats, number][]) {
      const cell = dialog.querySelector(`[data-match-stat="${key}"]`);
      if (cell) cell.textContent = MATCH_STAT_FORMAT.format(value);
    }

    const campaign = dialog.querySelector<HTMLAnchorElement>("#overlayLinkCampaign")!;
    const next = dialog.querySelector<HTMLButtonElement>("#overlayBtnNext")!;
    const retry = dialog.querySelector<HTMLButtonElement>("#overlayBtnRetry")!;
    const menu = dialog.querySelector<HTMLButtonElement>("#overlayBtnMenu")!;
    const shop = dialog.querySelector<HTMLButtonElement>("#overlayBtnShop")!;
    const builder = dialog.querySelector<HTMLButtonElement>("#overlayBtnMapBuilder")!;
    campaign.hidden = !tutorialComplete;
    next.hidden = !won || !nav.hasNextMap || !!nav.returnToDescent;
    menu.hidden = tutorialComplete;
    shop.hidden = !won || !nav.openShop;
    builder.hidden = !nav.returnToMapBuilder;
    builder.textContent = won && nav.submitPlaytestVictory ? "Submit victory" : "Back to Map Builder";
    retry.textContent = won ? "Replay mission" : "Retry mission";
    menu.textContent = nav.returnToDescent ? "Return to the descent" : "Main menu";
    const primary = tutorialComplete ? campaign : !next.hidden ? next :
      won ? (builder.hidden ? menu : builder) : retry;
    for (const action of [campaign, next, retry, menu, builder]) {
      action.classList.toggle("overlay-btn--primary", action === primary);
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    primary.focus({ preventScroll: true });
  }
}
