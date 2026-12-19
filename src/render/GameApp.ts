import { localizeDefenseCopy } from "../i18n/defense-tooltip.js";
import { locale, tr } from "../i18n/runtime.js";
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
import { bubbleAttackModeFromQuery } from "../game/bubble-burst.js";
import { GameSession, type DefenseAction, type GameOutcome, type MatchStats } from "../game/game-session.js";
import { AREA_SUPPLY_RADIUS_TILES, isInSupplyArea, type AreaSupplyCardId, type SupplyCardImpact } from "../game/supply-cards.js";
import type { MissionShellReward } from "./campaign-supplies.js";
import { SupplyCardsUi, TUTORIAL_SPELL_USED_DELAY_MS } from "./supply-cards-ui.js";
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
} from "../i18n/armory.js";
import {
  buildDefenseUpgradeCompare,
  buildPlacedDefenseTooltipSpec,
  formatTideheartDamageBonus,
} from "../game/placed-defense-tooltip.js";
import { hotbarIndexFromKey } from "../game/hotbar-key.js";
import { COMBAT_STEP_SEC } from "../game/wave-types.js";
import { PrepDefenseHint } from "./prep-defense-hint.js";
import type {
  DefenseLevel,
  DefenseSnapshot,
  DefenseTypeKey,
  EnemyTypeKey,
  GridPos,
} from "../game/types.js";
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
import { TutorialSpellTarget } from "./tutorial-spell-target.js";
import { TUTORIAL_SPELLS } from "../game/tutorial-spells.js";
import { TUTORIAL_TIDEHEART_MISSION_ID } from "./tutorial-levels.js";
import { WaveCamera, waveReachableDefenses, type RemainingWavePath, type WaveCameraArea, type WaveCoverageCache } from "./wave-camera.js";
import { claimTutorialHint } from "./tutorial-seen-hints.js";
import { TutorialObjectivesUi } from "./tutorial-objectives-ui.js";
import { TutorialLevelHint } from "./tutorial-level-hint.js";
import { TutorialCitadelHint } from "./tutorial-citadel-hint.js";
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
import { PLACEMENT_BLOCK_TEXT, PlacementHud, type PlacementFeedback } from "./placement-hud.js";
import { DefenseCellUi, TARGET_PRIORITY_OPTIONS, usesTargetPriority } from "./defense-cell-ui.js";
import { DefenseLevelMarker, prioritizeActorOverLevelMarkers } from "./defense-level-marker.js";
import { SpawnWavePreview } from "./spawn-wave-preview.js";
import { hudRectsOverlap, hudSafeBounds } from "./hud-layout.js";
import type { ForecastRect } from "./spawn-wave-layout.js";
import { CombatFeedback } from "./combat-feedback.js";
import { getHudPreferences, initializeHudPreferences } from "./hud-preferences.js";
import { HudSettings } from "./hud-settings.js";
import {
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
const MATCH_STAT_FORMAT = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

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
  spellsEnabled?: boolean;
  returnToDescent?: boolean;
  autoReturnOnVictory?: boolean;
  /** Use the same combat timestep as the campaign balance simulations. */
  fixedCombatStep?: boolean;
  /** When supplied, teach the first armor break and record the player's acknowledgment. */
  onTutorialArmorLessonContinue?: () => void;
  onTutorialRangeLessonContinue?: () => void;
  onTutorialStunLessonContinue?: () => void;
};

type TutorialCombatCue =
  | { kind: "armor"; enemyId: string }
  | { kind: "stun"; enemyId: string }
  | { kind: "spell"; position: GridPos }
  | { kind: "range"; enemyId: string; tower: DefenseSnapshot; enemyPosition: GridPos };

const TUTORIAL_SPELL_TARGET_OFFSETS: GridPos[] = [];
for (let dz = -AREA_SUPPLY_RADIUS_TILES; dz <= AREA_SUPPLY_RADIUS_TILES; dz++) {
  for (let dx = -AREA_SUPPLY_RADIUS_TILES; dx <= AREA_SUPPLY_RADIUS_TILES; dx++) TUTORIAL_SPELL_TARGET_OFFSETS.push([dx, dz]);
}
TUTORIAL_SPELL_TARGET_OFFSETS.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);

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

function makePlacementRangeOutline(radius: number, color: number, opacity: number): THREE.Line {
  const steps = 64;
  const points = Array.from({ length: steps + 1 }, (_, index) => {
    const angle = index * 2 * Math.PI / steps;
    return new THREE.Vector3(radius * Math.cos(angle), 0, radius * Math.sin(angle));
  });
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineDashedMaterial({
    color, opacity, transparent: true, dashSize: 0.18, gapSize: 0.11, depthWrite: false, depthTest: false,
  });
  const line = new THREE.Line(geometry, material);
  line.computeLineDistances();
  line.renderOrder = 9;
  return line;
}

export class GameApp {
  readonly session: GameSession;
  private readonly doc: MapDocument;
  private readonly hasTerrain: boolean;
  private placementCoverageKey: string | null = null;
  private readonly armoryDefenses: readonly DefenseTypeKey[];
  private readonly prepDefenseHint?: PrepDefenseHint;
  private readonly armoryCards: readonly DefenseTypeKey[];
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
  private lastRunningTimeScale: Exclude<SimTimeScale, 0> = 1;
  private tutorialSpellDemoUntil = 0;
  private readonly fixedCombatStep: boolean;
  private combatRemainder = 0;
  private readonly tutorialArmorLesson?: TutorialCombatLesson;
  private readonly tutorialStunLesson?: TutorialCombatLesson;
  private readonly tutorialSpellLesson?: TutorialCombatLesson;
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
  private readonly tutorialLevelHint?: TutorialLevelHint;
  private readonly tutorialCitadelHint?: TutorialCitadelHint;
  private tutorialCitadelHintPending = false;
  private tutorialCitadelHitSeen = false;
  private tutorialLevelHintDefenseId?: string;
  private readonly tutorialLevelHintWorld = new THREE.Vector3();
  private tutorialRotationCompleted = false;
  private tutorialCameraFocus?: { position: GridPos; zoom: boolean };
  private hintCameraFocusActive = false;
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
  private readonly placementFootprintMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly placementFootprintBorder: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  private readonly placementHud: PlacementHud | undefined;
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
  private placementAiming = false;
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
  private mapTurn?: { from: number; elapsed: number; wasZoomedOut: boolean; wasDefault: boolean; completesTutorial: boolean };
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
  /** Direct contacts anywhere in the HUD or canvas must suppress a single-contact commit. */
  private readonly activeDirectContacts = new Set<number>();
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
  private mapDefaultZoom = 1;
  private mapHudCenterOffsetY = 0;
  private readonly mapHudUpScratch = new THREE.Vector3();
  private readonly mapHudAxisScratch = new THREE.Vector3();
  private boardKeyboardCell: GridPos | null = null;
  private boardKeyboardActive = false;
  private keyboardPanStart: THREE.Vector3 | null = null;
  private readonly keyboardCursor = document.getElementById("boardKeyboardCursor");
  private readonly keyboardStatus = document.getElementById("boardKeyboardStatus");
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
  private prevShells: number | null = null;
  private prevCastleHp: number | null = null;
  private shellFeedbackUntil = 0;
  private citadelHitUntil = 0;
  private readonly combatFeedback?: CombatFeedback;
  private readonly hudSettings?: HudSettings;
  private readonly enemyBarProjection = new THREE.Vector3();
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
  private readonly defenseSellDialog = document.querySelector<HTMLDialogElement>("#defenseSellDialog");
  private readonly supplyCardsUi?: SupplyCardsUi;
  private readonly tutorialSpellTarget?: TutorialSpellTarget;
  private readonly supplyAreaPreview?: THREE.Mesh;
  private supplyCardFx?: SupplyCardFx;
  private supplyAimCell: GridPos | null = null;
  private supplyAimTouch = false;
  private victory?: ReturnType<NonNullable<MissionEndNavigation["onVictory"]>>;
  private readonly stats: Stats;
  private readonly environmentTarget: THREE.WebGLRenderTarget;
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly armoryOpenStorageKey = "deepSeaArmoryOpen";
  private armoryExpanded = true;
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
      bubbleAttackMode?: import("../game/bubble-burst.js").BubbleAttackMode;
    },
  ) {
    this.doc = doc;
    if (!captureSize) initializeHudPreferences();
    const damageLayer = captureSize ? null : document.getElementById("damageLayer");
    if (damageLayer) this.combatFeedback = new CombatFeedback(damageLayer, doc);
    this.mapBoardFitPoints = playableBoardFramePoints(doc, MAP_TILE_SURFACE_Y, MAP_STONE_BORDER_WIDTH);
    this.vibrationRipples = new VibrationZoneRipples(this.scene, doc);
    this.hasTerrain = Boolean(doc.terrain?.length);
    // Older promo rails are timed to immediate spawns. Gameplay captures use the authored lead-in.
    const bubbleAttackMode = captureSize?.bubbleAttackMode ??
      bubbleAttackModeFromQuery(new URLSearchParams(window.location.search).get("bubbleMode"));
    this.session = new GameSession(doc, undefined, captureSize && !captureSize.gameplayEffects ? {} : undefined, bubbleAttackMode);
    if (this.session.tutorial && !captureSize) {
      this.tutorialUi = new TutorialObjectivesUi(
        this.session.tutorial,
        () => this.selectTutorialTarget(),
      );
      const hud = document.getElementById("gameHud");
      if (hud) this.tutorialLevelHint = new TutorialLevelHint(hud, () => {
        this.tutorialLevelHintDefenseId = undefined;
        this.syncHudSpeedControl();
      });
      const citadelHud = document.getElementById("citadelHudHost");
      if (hud && citadelHud && doc.id === "tutorial_01_first_spark") {
        this.tutorialCitadelHint = new TutorialCitadelHint(hud, citadelHud, () => this.syncHudSpeedControl());
      }
      this.tutorialRangeGroup.name = "tutorial-range-highlight";
      this.tutorialRangeGroup.visible = false;
      this.scene.add(this.tutorialRangeGroup);
    }
    const prepHint = document.getElementById("prepDefenseHint");
    if (prepHint && !captureSize) this.prepDefenseHint = new PrepDefenseHint(prepHint, this.scene, this.session, doc);
    this.armoryDefenses = [...(this.session.availableDefenses ?? ARMORY_DEFENSE_ORDER)]
      .sort((a, b) => buildCostL1(a) - buildCostL1(b));
    // Surface the sixth defense in the standard armory without adding a build option.
    this.armoryCards = this.session.availableDefenses
      ? this.armoryDefenses
      : [...this.armoryDefenses, "ink_veil"];
    this.defenseCellUi = new DefenseCellUi(captureSize ? null : document.getElementById("gameHud"), doc, {
      select: (id) => this.selectDefense(id),
      upgrade: () => this.onDefenseUpgrade(),
      cycleTarget: () => this.onDefenseTargeting(),
      sell: () => this.openDefenseSellDialog(),
      details: () => this.openDefenseDrawer(),
    });
    this.mount = mount ?? document.body;
    const placementDock = document.getElementById("placementDock");
    const placementMarker = document.getElementById("placementMarker");
    if (!captureSize && placementDock && placementMarker) {
      this.placementHud = new PlacementHud(placementDock, placementMarker);
    }
    this.missionEndNav = missionEndNav ?? null;
    this.fixedCombatStep = this.session.tutorial !== undefined || missionEndNav?.fixedCombatStep === true ||
      captureSize?.gameplayEffects === true;
    this.entitySpriteAtlas = entitySpriteAtlas ?? null;
    this.razoreelTextures = razoreelTextures ?? null;
    this.abyssalColossusTextures = abyssalColossusTextures ?? null;
    this.armoryNarrowMql = window.matchMedia("(max-width: 720px), (orientation: landscape) and (max-height: 480px)");
    this.armoryExpanded = this.readArmoryExpandedInitial();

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
      this.renderer.domElement.tabIndex = 0;
      this.renderer.domElement.setAttribute("role", "application");
      this.renderer.domElement.setAttribute("aria-label", tr("Tactical board", "Tabuleiro tático"));
      this.renderer.domElement.setAttribute("aria-describedby", "boardKeyboardHelp");
      this.spawnWavePreview = new SpawnWavePreview(this.mount, doc, this.session.waveDirector);
    }

    this.stats = new Stats();
    this.stats.dom.style.position = "relative";
    this.stats.dom.style.justifySelf = "end";
    this.stats.dom.style.pointerEvents = "auto";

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
      opacity: 0.23,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.placementFootprintMesh = new THREE.Mesh(fpGeom, fpMat);
    this.placementFootprintMesh.renderOrder = 9;
    this.placementFootprintBorder = new THREE.LineSegments(
      new THREE.EdgesGeometry(fpGeom),
      new THREE.LineBasicMaterial({ color: COLORS.placementPreviewAllowed, depthWrite: false }),
    );
    this.placementFootprintBorder.renderOrder = 10;
    this.placementFootprintGroup.rotation.x = -Math.PI / 2;
    this.placementFootprintGroup.add(this.placementFootprintMesh, this.placementFootprintBorder);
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
    if (missionEndNav?.onTutorialStunLessonContinue && !captureSize &&
        doc.tutorialObjectives?.some((objective) => objective.defense === "vibration_zone")) {
      this.tutorialStunLesson = new TutorialCombatLesson(
        this.camera, this.mount, this.reduceMotion, "stun", missionEndNav.onTutorialStunLessonContinue,
      );
    }
    const spellTraining = this.session.tutorial && TUTORIAL_SPELLS[doc.id];
    if (spellTraining && !captureSize) {
      this.tutorialSpellLesson = new TutorialCombatLesson(
        this.camera, this.mount, this.reduceMotion, "spell", () => this.supplyCardsUi?.startTutorialSpellGuide(), tr(spellTraining.description, ({
          tutorial_01_first_spark: "Congelamento detém inimigos e deixa gelo que reduz a velocidade. Continue para selecionar seu uso gratuito.",
          tutorial_03_bubble_narrows: "Quebra de Armadura remove a armadura dos inimigos em uma área. Continue para selecionar seu uso gratuito.",
          tutorial_05_tideheart_reach: "Reforço de Defesa melhora defesas em uma área. Continue para selecionar seu uso gratuito.",
          tutorial_06_citadel_crossroads: "A Cidadela foi atingida. Reparo da Cidadela restaura sua vida. Continue para usar seu reparo gratuito.",
        } as Record<string, string>)[doc.id] ?? spellTraining.description),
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
    if (autoCameraByDefault) this.cameraCinematicPivot.sub(this.manualHudCenterShift());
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
    this.hudSettings = new HudSettings(ac.signal, this.session.tutorial !== undefined);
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
    window.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "touch" && ev.pointerType !== "pen") return;
      this.activeDirectContacts.add(ev.pointerId);
      // A moving projected control or the HUD can receive the second contact.
      if (this.activeDirectContacts.size > 1 && this.activeCanvasPointers.size > 0) {
        this.cancelCanvasTapForMultitouch();
      }
    }, { ...ac, capture: true });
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
        this.setPlacementHoverCell(null);
      },
      ac,
    );
    const releaseDirectContact = (ev: PointerEvent) => this.activeDirectContacts.delete(ev.pointerId);
    window.addEventListener("pointerup", releaseDirectContact, { ...ac, capture: true });
    window.addEventListener("pointercancel", releaseDirectContact, { ...ac, capture: true });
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
    this.renderer.domElement.addEventListener("focus", () => {
      if (this.renderer.domElement.matches(":focus-visible") && !this.boardKeyboardActive) this.focusKeyboardBoard();
    }, ac);
    this.renderer.domElement.addEventListener("blur", () => this.stopKeyboardBoard(), ac);
    document.getElementById("sendWave")?.addEventListener(
      "click",
      () => this.onSendWave(),
      ac,
    );
    document.getElementById("hudPause")?.addEventListener(
      "click",
      () => {
        if (this.activeTutorialLesson) return;
        this.setSimTimeScale(this.simTimeScale === 0 ? this.lastRunningTimeScale : 0);
      },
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

    const supplyHost = captureSize ? null : document.getElementById("supplyCards");
    if (supplyHost && missionEndNav?.spellsEnabled) {
      this.supplyCardFx = new SupplyCardFx(this.scene, document.getElementById("damageLayer"), this.reduceMotion);
      const radius = AREA_SUPPLY_RADIUS_TILES;
      this.supplyAreaPreview = makeRangeRingMesh(radius - 0.08, radius, SUPPLY_FX_COLORS.empty, 0.92);
      this.supplyAreaPreview.visible = false;
      this.scene.add(this.supplyAreaPreview);
      if (this.session.getTutorialSpell()) {
        this.tutorialSpellTarget = new TutorialSpellTarget(document.getElementById("gameHud")!, this.doc);
      }
      this.supplyCardsUi = new SupplyCardsUi(supplyHost, this.session, ac.signal, (active, keyboard) => {
        document.getElementById("gameHud")?.classList.toggle("hud--aiming-spell", active);
        if (active) {
          if (this.session.getTutorialSpell()) this.pauseWaveCamera();
          this.clearPlacementMode();
          this.clearSelection();
          if (keyboard) this.focusKeyboardBoard();
        } else {
          this.setSupplyAimCell(null);
          this.supplyCardFx?.clearAim();
        }
      }, () => this.startTutorialSpellDemonstration());
    }

    this.ensureDefenseInventoryGrid();
    this.bindDefenseInventoryScrollFadeListeners();
    this.applyArmoryExpandedUi();
    document.getElementById("btnDefensesToggle")?.addEventListener(
      "click",
      () => this.toggleArmoryExpanded(),
      ac,
    );
    document.getElementById("invCancel")?.addEventListener(
      "click",
      () => this.cancelPlacement(),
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
      () => this.openDefenseSellDialog(),
      ac,
    );
    this.defenseSellDialog?.addEventListener("submit", (event) => {
      if ((event.submitter as HTMLButtonElement | null)?.value !== "sell") return;
      event.preventDefault();
      this.confirmDefenseSale();
    }, ac);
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
    if (!this.tutorialUi && new URLSearchParams(window.location.search).get("stats") === "1") {
      document.getElementById("hudMissionRail")?.append(this.stats.dom);
    }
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
      this.defenseSellDialog?.close();
      this.stopGameplayTips();
      document.getElementById("statShellsRow")?.removeAttribute("data-shell-change");
      document.getElementById("citadelHudHost")?.classList.remove("citadel-hud--hit", "citadel-hud--critical");
    }
    this.combatFeedback?.dispose();
    this.tutorialArmorLesson?.dispose();
    this.tutorialStunLesson?.dispose();
    this.tutorialSpellLesson?.dispose();
    this.tutorialRangeLesson?.dispose();
    this.disposeTutorialRangeSight();
    this.tutorialLevelHint?.dispose();
    this.tutorialCitadelHint?.dispose();
    if (this.tutorialUi) {
      this.tutorialUi.dispose();
      document.getElementById("defenseDetailUpgrade")?.classList.remove("tutorial-upgrade-target", "tutorial-upgrade-locked");
      document.getElementById("sendWave")?.classList.remove("tutorial-send-wave-target", "tutorial-send-wave-seen");
    }
    this.defenseInventoryScrollRo?.disconnect();
    this.defenseInventoryScrollRo = null;
    this.mapRotateObserver?.disconnect();
    this.abortController.abort();
    if (this.waveCameraToggle) this.waveCameraToggle.hidden = true;
    this.renderer.setAnimationLoop(null);
    this.defenseCellUi.dispose();
    this.spawnWavePreview?.dispose();
    this.prepDefenseHint?.dispose();
    this.placementHud?.hide();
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
    this.tutorialSpellTarget?.dispose();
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
    const oldDefault = this.mapDefaultZoom;
    const wasDefault = Math.abs(currentZoom - oldDefault) < 1e-5;
    const wasFullyZoomedOut = currentZoom <= this.mapFullFrameZoom + 1e-5;
    const wasBoardOverview = Math.abs(currentZoom - this.mapBoardFrameZoom) < 1e-4 &&
      this.tmpCameraPivotWorld.copy(this.cameraCinematicPivot).add(this.mapPanOffset).distanceToSquared(this.mapBoardFramePivot) < 1e-8;
    const startZoom = this.recomputeMapFraming(w, h);
    const resizeRatio = startZoom / oldDefault;
    this.orthoZoomAtFocusStart *= resizeRatio;
    this.orthoZoomAtPlacementStart *= resizeRatio;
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
    } else if (this.waveCameraEnabled) {
      this.camera.zoom = currentZoom;
    } else {
      this.camera.zoom = wasDefault ? startZoom : wasFullyZoomedOut ? this.mapFullFrameZoom :
        THREE.MathUtils.clamp(currentZoom * resizeRatio, this.mapFullFrameZoom, ORTHO_MAX_ZOOM);
    }
    this.camera.updateProjectionMatrix();
    this.applyCameraFromPivot();
    if (this.boardKeyboardActive && !this.defenseDrawerOpen) this.updateKeyboardTarget();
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
  private mapBoundsFitAtCurrentProjection(marginX: number, marginY: number): boolean {
    for (const p of this.mapFitCornerPool) {
      this.mapFitProjectScratch.copy(p).project(this.camera);
      const r = this.mapFitProjectScratch;
      if (Math.abs(r.x) > marginX || Math.abs(r.y) > marginY) return false;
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
    const step = this.reduceMotion ? 1 :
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
    const startZoom = this.zoomToFitMap(ORTHO_MAP_FIT_GRID_PAD + MAP_STONE_BORDER_WIDTH + borderPad);
    const frame = this.readHudFraming();
    this.mapHudCenterOffsetY = frame?.centerOffsetY ?? 0;
    if (frame) {
      const safeZoom = this.zoomToFitMap(0.5 + MAP_STONE_BORDER_WIDTH, frame.xMargin, frame.yMargin);
      this.mapDefaultZoom = Math.max(this.mapFullFrameZoom, Math.min(startZoom, safeZoom));
    } else {
      this.mapDefaultZoom = startZoom;
    }
    return this.mapDefaultZoom;
  }

  private readHudFraming(): { xMargin: number; yMargin: number; centerOffsetY: number } | undefined {
    const view = this.renderer.domElement.getBoundingClientRect();
    const vitals = document.querySelector(".hud-vitals")?.getBoundingClientRect();
    const armory = document.getElementById("hudRightRail")?.getBoundingClientRect();
    if (this.captureSize || !view.width || !view.height || !vitals?.height || !armory?.height) return;
    const safe = hudSafeBounds(view);
    const top = Math.max(safe.top, vitals.bottom - view.top) + 6;
    const bottom = Math.min(safe.top + safe.height, armory.top - view.top) - 6;
    const xMargin = Math.max(0.1, 1 - 2 * Math.max(safe.left, view.width - safe.left - safe.width) / view.width);
    const shortLandscape = this.armoryExpanded && view.width > view.height && view.height <= 480;
    const centerOffsetY = shortLandscape && bottom > top ? (top + bottom) / (2 * view.height) - 0.5 : 0;
    const yMargin = Math.max(0.1, shortLandscape ? (bottom - top) / view.height :
      Math.min(1 - 2 * top / view.height, 2 * bottom / view.height - 1));
    return { xMargin, yMargin, centerOffsetY };
  }

  private recomputeMapOverviewZooms(): void {
    this.mapFullFrameZoom = this.zoomToFitMap(ORTHO_MAP_FIT_GRID_PAD + MAP_BOARD_BORDER_WIDTH);
    this.recomputeMapBoardFrame();
  }

  private recomputeMapBoardFrame(): void {
    this.mapBoardFrameZoom = fitPlayableBoardFrame(this.mapBoardFitPoints, this.camera, this.pivotToCameraOffset,
      this.waveCameraArea(), this.mapBoardFramePivot, ORTHO_MAX_ZOOM);
  }

  /** Largest orthographic zoom that keeps the padded map bounds in frame. */
  private zoomToFitMap(pad: number, marginX = ORTHO_MAP_FIT_NDC_MARGIN, marginY = ORTHO_MAP_FIT_NDC_MARGIN): number {
    this.fillMapFitCornerPool(pad);
    let lo = ORTHO_ZOOM_SEARCH_LO;
    let hi = ORTHO_ZOOM_SEARCH_HI;
    for (let s = 0; s < ORTHO_ZOOM_SEARCH_STEPS; s++) {
      const mid = (lo + hi) * 0.5;
      this.camera.zoom = mid;
      this.camera.updateProjectionMatrix();
      if (this.mapBoundsFitAtCurrentProjection(marginX, marginY)) {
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

  private manualHudCenterShift(): THREE.Vector3 {
    const shift = this.mapHudUpScratch.set(0, 0, 0);
    if (this.mapHudCenterOffsetY && !this.defenseDrawerOpen && !this.tutorialCameraFocus && !this.placementArmed) {
      const axis = this.mapHudAxisScratch.copy(this.pivotToCameraOffset).normalize();
      const height = (this.camera.top - this.camera.bottom) / this.camera.zoom;
      shift.set(0, 1, 0).addScaledVector(axis, -axis.y).normalize().multiplyScalar(this.mapHudCenterOffsetY * height);
    }
    return shift;
  }

  private applyCameraFromPivot(): void {
    this.tmpCameraPivotWorld
      .copy(this.cameraCinematicPivot)
      .add(this.mapPanOffset);
    if (!this.waveCameraEnabled) this.tmpCameraPivotWorld.add(this.manualHudCenterShift());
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
    const controls = button.closest<HTMLElement>("#hudUtilities");
    const dock = document.getElementById("placementDock");
    const armory = document.getElementById("hudRightRail");
    const hud = document.getElementById("gameHud");
    const screen = document.getElementById("gameScreen");
    const vitals = document.querySelector<HTMLElement>(".hud-vitals");
    const safe = document.getElementById("hudSafeArea");
    const observer = new ResizeObserver(() => {
      const { left, right, height } = (controls ?? button).getBoundingClientRect();
      screen?.style.setProperty("--hud-utilities-reserve", `${Math.ceil(right - left + 12)}px`);
      screen?.style.setProperty("--hud-utility-height", `${height}px`);
      const armoryBounds = armory?.getBoundingClientRect();
      const armoryClearance = armoryBounds?.height ? window.innerHeight - armoryBounds.top : 0;
      screen?.style.setProperty("--hud-bottom-stack-h", `${armoryClearance}px`);
      screen?.style.setProperty("--hud-vitals-bottom", `${(vitals?.getBoundingClientRect().bottom ?? 0) + 8}px`);
      let clearance = 0;
      for (const panel of [dock, armory]) {
        if (!panel || getComputedStyle(panel).visibility === "hidden") continue;
        const bounds = panel.getBoundingClientRect();
        if (bounds.height > 0 && bounds.left < right + 8 && bounds.right > left - 8) {
          clearance = Math.max(clearance, window.innerHeight - bounds.top + 8);
        }
      }
      controls?.style.setProperty("--utility-hud-clearance", `${clearance}px`);
      const utilitiesTop = controls?.getBoundingClientRect().top ?? window.innerHeight;
      screen?.style.setProperty("--hud-settings-bottom", `${Math.max(armoryClearance, window.innerHeight - utilitiesTop)}px`);
      this.mapHudCenterOffsetY = this.readHudFraming()?.centerOffsetY ?? 0;
      const wasBoardOverview = this.waveCameraEnabled && Math.abs(this.camera.zoom - this.mapBoardFrameZoom) < 1e-4 &&
        this.tmpCameraPivotWorld.copy(this.cameraCinematicPivot).add(this.mapPanOffset).distanceToSquared(this.mapBoardFramePivot) < 1e-8;
      this.recomputeMapBoardFrame();
      // Refit only the overview. A user zoom or cinematic focus stays in control.
      const canRefit = this.session.getOutcome() === "playing" && !this.mapBoardIntroActive && !this.citadelOpening && !this.mapTurn &&
        !this.defenseDrawerOpen && !this.activeTutorialLesson && !this.tutorialCameraFocus && this.placementGesturePointerId === null;
      if (canRefit && wasBoardOverview) {
        this.camera.zoom = this.mapBoardFrameZoom;
        this.cameraCinematicPivot.copy(this.mapBoardFramePivot);
        this.mapPanOffset.set(0, 0, 0);
        if (this.followingWaveCamera) this.resumeWaveCameraFromView();
        else this.transferWaveCameraToManualView();
        this.camera.updateProjectionMatrix();
        this.applyCameraFromPivot();
      } else if (canRefit && !this.waveCameraEnabled && this.mapPanOffset.lengthSq() < 1e-10 &&
                 Math.abs(this.camera.zoom - this.mapDefaultZoom) < 1e-5) {
        this.camera.zoom = this.recomputeMapFraming(window.innerWidth, window.innerHeight);
        this.camera.updateProjectionMatrix();
        this.applyCameraFromPivot();
      }
    });
    for (const panel of [controls, dock, armory, hud, vitals, safe]) if (panel) observer.observe(panel);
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
      wasDefault: Math.abs(this.camera.zoom - this.mapDefaultZoom) < 1e-5,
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
    const startZoom = this.recomputeMapFraming(window.innerWidth, window.innerHeight);
    this.camera.zoom = this.waveCameraEnabled ? zoom :
      turn.wasDefault ? startZoom : turn.wasZoomedOut ? this.mapFullFrameZoom : Math.max(zoom, this.mapFullFrameZoom);
    this.camera.updateProjectionMatrix();
    this.applyCameraFromPivot();
    if (this.boardKeyboardActive) this.updateKeyboardTarget();
    else if (this.placementType !== null && this.terrainMouseInCanvas) {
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
    this.setPlacementHoverCell(null);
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
    this.placementViewBlend = 0;
  }

  private cancelCanvasTapForMultitouch(): void {
    this.slotPointerStart = null;
    this.canvasGestureHadMultiTouch = true;
    this.interruptPlacementGestureForMultitouch();
    this.releaseMapPanPointerCapture();
    this.mapPanActive = false;
    this.mapPanDragLast = null;
    this.mapPanPointerId = null;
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
    this.setPlacementHoverCell(this.pickGridCell(e), true);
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

  private syncPlacementPreview(): void {
    const type = this.placementType;
    if (!type || this.session.getOutcome() !== "playing") {
      this.hidePlacementPreview();
      this.placementHud?.hide();
      return;
    }

    const rotating = this.tutorialRotationRequired;
    const cell = this.placementDisplayCellForPreview();
    const pos: GridPos | undefined = cell ? [cell.gx, cell.gz] : undefined;
    const guidedTarget = this.session.getTutorialBuildTarget();
    const priceTarget = pos ?? (guidedTarget?.defense === type ? guidedTarget.position : undefined);
    const baseCost = buildCostL1(type);
    const cost = priceTarget ? this.session.getDefenseBuildCost(type, priceTarget) : baseCost;
    const shortfall = Math.max(0, cost - this.session.economy.getShells());
    const reserve = this.session.getTutorialShellReserve();
    const creditReserve = baseCost > cost ? reserve : undefined;

    if (!pos) {
      this.hidePlacementPreview();
      const feedback: PlacementFeedback = rotating
        ? { state: "blocked", text: tr("Rotate 90° to place Arc Spine.", "Gire 90° para posicionar Arc Spine.") }
        : this.placementAiming
          ? { state: "blocked", text: tr("No build tile under the pointer", "Nenhuma casa de construção sob o cursor") }
          : shortfall > 0
            ? { state: "blocked", text: tr(`Need ${shortfall} more shells`, `Faltam ${shortfall} conchas`) }
            : { state: "ready", text: tr("Hover or hold a tile to preview.", "Passe o cursor ou pressione uma casa para visualizar.") };
      this.placementHud?.sync(type, cost, baseCost - cost, feedback, null, this.camera, creditReserve);
      return;
    }

    const block = this.session.getDefensePlacementBlockReason(type, pos);
    const budgetLocked = !block && this.session.isTutorialBuildBudgetLocked(type, pos);
    const allowed = !rotating && block === null && shortfall === 0 && !budgetLocked;
    const feedback: PlacementFeedback = rotating ? { state: "blocked", text: tr("Rotate 90° to place Arc Spine.", "Gire 90° para posicionar Arc Spine.") } : allowed
      ? { state: "valid", text: tr("Valid placement", "Posicionamento válido") }
      : { state: "blocked", text: block ? PLACEMENT_BLOCK_TEXT[block] : budgetLocked && reserve
        ? tr(`${reserve.shells} shells reserved for wave ${reserve.wave}.`, `${reserve.shells} conchas reservadas para a onda ${reserve.wave}.`) : tr(`Need ${shortfall} more shells`, `Faltam ${shortfall} conchas`) };

    this.applyPlacementPreviewVisuals(type, pos, block === null, block === null || block === "route", allowed);
    this.placementHud?.sync(type, cost, baseCost - cost, feedback,
      worldFromGrid(...pos, this.doc, MAP_TILE_SURFACE_Y + 0.45), this.camera, creditReserve);
  }

  private hidePlacementPreview(): void {
    this.rangePreviewGroup.visible = false;
    this.placementFootprintGroup.visible = false;
    this.placementGhostGroup.visible = false;
    this.placementHoverAllowed = null;
  }

  private applyPlacementPreviewVisuals(
    type: DefenseTypeKey, pos: GridPos, legal: boolean, showGhost: boolean, allowed: boolean,
  ): void {
    this.rangePreviewGroup.position.copy(worldFromGrid(...pos, this.doc, RANGE_PREVIEW_Y));
    this.rangePreviewGroup.visible = legal;
    if (this.hasTerrain && legal) {
      const key = pos.join(":");
      if (key !== this.placementCoverageKey) {
        this.placementCoverageKey = key;
        this.clearRangePreviewMeshes(this.rangePreviewGroup);
        this.fillAttackRangePreview(this.rangePreviewGroup, type, 1, false, pos);
      }
    }
    this.placementFootprintGroup.position.copy(worldFromGrid(...pos, this.doc, MAP_TILE_SURFACE_Y + 0.016));
    this.placementFootprintGroup.visible = true;
    if (this.placementHoverAllowed !== allowed) {
      this.placementHoverAllowed = allowed;
      const color = allowed ? COLORS.placementPreviewAllowed : COLORS.placementPreviewBlocked;
      this.placementFootprintMesh.material.color.setHex(color);
      this.placementFootprintBorder.material.color.setHex(color);
      if (!this.hasTerrain) this.applyPlacementRangeRingTint(allowed);
    }

    this.placementGhostGroup.visible = showGhost;
    if (showGhost) {
      this.ensurePlacementGhostBuilt();
      this.placementGhostGroup.position.copy(worldFromGrid(...pos, this.doc, DEFENSE_TOWER_ANCHOR_Y));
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
    return cell;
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
    this.zoomBoard(1 / scale);
  }

  private zoomBoard(multiplier: number): void {
    if (!this.mapZoomEnabled || this.mapTurn) return;
    const prev = this.camera.zoom;
    const nextZoom = THREE.MathUtils.clamp(
      prev * multiplier,
      this.mapFullFrameZoom,
      ORTHO_MAX_ZOOM,
    );
    this.camera.zoom = nextZoom;
    if (multiplier < 1 && nextZoom <= this.mapFullFrameZoom + 1e-5) {
      this.mapPanRecenterActive = true;
    }
    if (Math.abs(this.camera.zoom - prev) > 1e-8) {
      this.camera.updateProjectionMatrix();
      this.applyCameraFromPivot();
    }
  }

  private focusKeyboardBoard(preferred?: GridPos): void {
    if (this.mapBoardIntroActive || this.session.getOutcome() !== "playing") return;
    const [width, depth] = this.doc.gridSize;
    this.boardKeyboardCell = preferred ?? this.boardKeyboardCell ?? [Math.floor(width / 2), Math.floor(depth / 2)];
    if (!this.boardKeyboardActive) {
      this.pauseWaveCamera();
      this.keyboardPanStart = this.mapPanOffset.clone();
    }
    this.boardKeyboardActive = true;
    this.terrainMouseInCanvas = false;
    this.renderer.domElement.focus({ preventScroll: true });
    this.updateKeyboardTarget();
  }

  private stopKeyboardBoard(restorePan = true): void {
    if (!this.boardKeyboardActive) return;
    this.boardKeyboardActive = false;
    if (this.keyboardCursor) this.keyboardCursor.hidden = true;
    if (this.keyboardStatus) this.keyboardStatus.textContent = "";
    if (restorePan && this.selectedDefenseId === null && this.keyboardPanStart) {
      this.mapPanOffset.copy(this.keyboardPanStart);
      this.mapPanRecenterActive = false;
      if (this.mapPanOffset.lengthSq() < 1e-10 && Math.abs(this.camera.zoom - this.mapDefaultZoom) < 1e-5 &&
          !this.mapTurn && !this.activeTutorialLesson && !this.defenseDrawerOpen) {
        this.camera.zoom = this.recomputeMapFraming(window.innerWidth, window.innerHeight);
        this.camera.updateProjectionMatrix();
      }
      this.applyCameraFromPivot();
    }
    this.keyboardPanStart = null;
  }

  private updateKeyboardTarget(): void {
    const tile = this.boardKeyboardCell;
    if (!tile) return;
    const cell = { gx: tile[0], gz: tile[1] };
    const tower = this.session.map.getDefenseAt(tile);
    if (this.supplyCardsUi?.areaCard) this.setSupplyAimCell(cell);
    else if (this.placementType !== null) this.setPlacementHoverCell(cell, true);
    const status = tr(`Tile ${cell.gx + 1}, ${cell.gz + 1}${tower ? ` · ${ARMORY_DISPLAY_NAME[tower.type]}, level ${tower.level}` : ""}`, `Casa ${cell.gx + 1}, ${cell.gz + 1}${tower ? ` · ${ARMORY_DISPLAY_NAME[tower.type]}, nível ${tower.level}` : ""}`);
    if (this.keyboardStatus && this.keyboardStatus.textContent !== status) this.keyboardStatus.textContent = status;

    const view = this.renderer.domElement.getBoundingClientRect();
    const safe = hudSafeBounds(view);
    const top = Math.max(safe.top, (document.querySelector(".hud-vitals")?.getBoundingClientRect().bottom ?? view.top) - view.top) + 16;
    const bottom = Math.min(safe.top + safe.height, (document.getElementById("hudRightRail")?.getBoundingClientRect().top ?? view.bottom) - view.top) - 16;
    this.camera.updateMatrixWorld();
    const p = worldFromGrid(...tile, this.doc, MAP_TILE_SURFACE_Y + 0.12).project(this.camera);
    const x = (p.x + 1) * view.width / 2;
    const y = (1 - p.y) * view.height / 2;
    const dx = x - THREE.MathUtils.clamp(x, safe.left + 16, safe.left + safe.width - 16);
    const dy = top < bottom ? y - THREE.MathUtils.clamp(y, top, bottom) : 0;
    if (dx || dy) {
      const scale = (this.camera.top - this.camera.bottom) / this.camera.zoom / view.height;
      this.mapPanRecenterActive = false;
      this.mapPanOffset.addScaledVector(this.mapPanRightScratch.setFromMatrixColumn(this.camera.matrixWorld, 0), dx * scale);
      this.mapPanOffset.addScaledVector(this.mapPanUpScratch.setFromMatrixColumn(this.camera.matrixWorld, 1), -dy * scale);
      this.applyCameraFromPivot();
    }
  }

  private syncKeyboardCursor(): void {
    const marker = this.keyboardCursor;
    const tile = this.boardKeyboardCell;
    if (!marker) return;
    marker.hidden = !tile || !this.boardKeyboardActive || this.defenseDrawerOpen || this.session.getOutcome() !== "playing";
    if (marker.hidden || !tile) return;
    const view = this.renderer.domElement.getBoundingClientRect();
    const p = worldFromGrid(...tile, this.doc, MAP_TILE_SURFACE_Y + 0.12).project(this.camera);
    marker.style.left = `${(p.x + 1) * view.width / 2}px`;
    marker.style.top = `${(1 - p.y) * view.height / 2}px`;
  }

  private handleKeyboardBoard(ev: KeyboardEvent): boolean {
    if (document.activeElement !== this.renderer.domElement || this.mapBoardIntroActive || this.mapTurn) return false;
    const directions: Record<string, GridPos> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[ev.key];
    if (!direction && !["Enter", " ", "+", "=", "-", "r", "R"].includes(ev.key)) return false;
    ev.preventDefault();
    if (!this.boardKeyboardActive) this.focusKeyboardBoard();
    const tile = this.boardKeyboardCell;
    if (!tile) return true;
    if (direction) {
      const offset = new THREE.Vector3(direction[0], 0, direction[1]).applyAxisAngle(MAP_ROTATION_AXIS, this.mapYaw);
      const [width, depth] = this.doc.gridSize;
      this.boardKeyboardCell = [THREE.MathUtils.clamp(tile[0] + Math.round(offset.x), 0, width - 1),
        THREE.MathUtils.clamp(tile[1] + Math.round(offset.z), 0, depth - 1)];
      this.updateKeyboardTarget();
    } else if (ev.key === "r" || ev.key === "R") {
      if (!ev.repeat) {
        this.keyboardPanStart = null;
        this.rotateMapCamera();
      }
    } else if (ev.key === "+" || ev.key === "=" || ev.key === "-") {
      this.keyboardPanStart = null;
      this.zoomBoard(ev.key === "-" ? 0.85 : 1 / 0.85);
      this.updateKeyboardTarget();
    } else if (!ev.repeat) {
      const tower = this.session.map.getDefenseAt(tile);
      if (this.supplyCardsUi?.areaCard) void this.supplyCardsUi.cast(tile);
      else if (tower) {
        this.selectDefense(tower.id);
        this.syncDefenseCellUi();
        this.defenseCellUi.focusDetailsButton();
      } else if (this.placementType !== null) {
        this.tryCommitDefensePurchaseAt({ gx: tile[0], gz: tile[1] });
      } else this.clearSelection();
      if (this.boardKeyboardActive) this.updateKeyboardTarget();
    }
    return true;
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (this.activeTutorialLesson || document.querySelector("dialog[open]") || document.getElementById("quitDialog")?.classList.contains("visible") || (this.mount.closest("[inert]") && !this.defenseDrawerOpen)) return;
    if (ev.key === "Escape" && this.hudSettings?.close(true)) {
      ev.preventDefault();
      return;
    }
    if (this.hudSettings?.contains(ev.target)) return;
    if (this.tabCycleDefenseDrawer(ev)) return;
    if (ev.key === "Escape") {
      if (this.defenseDrawerOpen) {
        this.closeDefenseDrawer();
        return;
      }
      if (this.spawnWavePreview?.handleEscape()) return;
      if (this.supplyCardsUi?.areaCard) {
        this.supplyCardsUi.handleEscape();
      } else if (this.placementType !== null) {
        this.cancelPlacement();
      } else if (!this.supplyCardsUi?.handleEscape()) {
        const focusedAction = document.activeElement?.closest(".defense-cell-actions");
        this.clearSelection();
        if (focusedAction) this.focusKeyboardBoard();
      }
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (this.session.getOutcome() !== "playing" || this.defenseDrawerOpen) return;
    if (this.handleKeyboardBoard(ev)) return;
    if (ev.repeat || (ev.target instanceof HTMLElement && ev.target.matches("input, textarea, select, [contenteditable='true']"))) return;

    const idx = hotbarIndexFromKey(ev.key);
    if (idx === null || idx >= this.armoryDefenses.length) return;
    ev.preventDefault();
    this.onArmoryDefenseClick(this.armoryDefenses[idx]!, true);
  }

  private onArmoryDefenseClick(type: DefenseTypeKey, keyboard = false): void {
    if (this.session.getOutcome() !== "playing" || !this.armoryDefenses.includes(type)) return;
    this.supplyCardsUi?.dismiss(false, true);
    if (this.placementType === type) {
      this.clearPlacementMode();
      return;
    }
    if (this.session.tutorial && (this.mapBoardIntroActive ||
      (this.session.getDueTutorialObjective() && this.session.getTutorialBuildTarget()?.defense !== type))) return;
    this.clearSelection();
    if (this.armoryNarrowMql?.matches && this.armoryExpanded) {
      this.armoryExpanded = false;
      this.applyArmoryExpandedUi();
    }
    this.placementType = type;
    this.slotPointerStart = null;
    if (this.hasTerrain) this.stopGameplayTips();
    this.placementHoverAllowed = null;
    this.disposePlacementGhostChildren();
    this.resetPlacementPointerGesture();
    if (this.terrainMouseInCanvas) {
      this.setPlacementHoverCell(this.pickGridCellAtClient(this.terrainMouse.x, this.terrainMouse.y), true);
    }
    this.placementViewBlend = 0;
    this.rebuildPlacementRangeRings();
    this.syncOrbitWithPlacement();
    this.refreshInventoryUi();
    if (keyboard) this.focusKeyboardBoard(this.session.getTutorialBuildTarget()?.position);
  }

  private cancelPlacement(): void {
    const type = this.placementType;
    if (type === null) return;
    this.clearPlacementMode();
    const target = this.armoryExpanded ? `[data-defense-card="${type}"]` : "#btnDefensesToggle";
    document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }

  private clearPlacementMode(): void {
    this.placementType = null;
    this.slotPointerStart = null;
    this.placementHud?.hide();
    this.placementHoverAllowed = null;
    this.disposePlacementGhostChildren();
    this.resetPlacementPointerGesture();
    this.placementViewBlend = 0;
    this.hidePlacementPreview();
    this.rebuildPlacementRangeRings();
    this.syncOrbitWithPlacement();
    this.refreshInventoryUi();
  }

  private applyPlacementRangeRingTint(allowed: boolean): void {
    for (const shape of this.rangePreviewGroup.children) {
      if (!(shape instanceof THREE.Mesh || shape instanceof THREE.Line)) continue;
      const material = shape.material as THREE.MeshBasicMaterial | THREE.LineDashedMaterial;
      const color = shape.name === "chain"
        ? (allowed ? COLORS.rangePreviewChain : COLORS.placementPreviewBlocked)
        : (allowed ? COLORS.rangePreviewPrimary : COLORS.placementPreviewBlocked);
      material.color.setHex(color);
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
    rail?.classList.toggle("hud-armory-dock--collapsed", !this.armoryExpanded);
    if (btn) {
      btn.setAttribute("aria-expanded", this.armoryExpanded ? "true" : "false");
    }
    if (this.armoryExpanded) this.tutorialUi?.revealArmoryTarget();
  }

  private ensureDefenseInventoryGrid(): void {
    if (this.armoryGridBuilt) return;
    const grid = document.getElementById("defenseInventoryGrid");
    if (!grid) return;
    grid.replaceChildren();
    this.armoryCards.forEach((type) => {
      const shortcut = this.armoryDefenses.indexOf(type) + 1;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pick defense-inventory__btn";
      btn.dataset.defenseCard = type;
      btn.dataset.defense = type;
      if (shortcut) {
        btn.setAttribute("aria-keyshortcuts", String(shortcut));
        const key = document.createElement("span");
        key.className = "defense-inventory__key";
        key.textContent = String(shortcut);
        key.setAttribute("aria-hidden", "true");
        btn.append(key);
      }
      const thumb = document.createElement("span");
      thumb.className = "defense-inventory__thumb";
      thumb.setAttribute("aria-hidden", "true");
      mountDefenseInventoryThumb(thumb, type);
      const tower = createDefenseTowerMesh(
        `armory_${type}`, type, 1, null,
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
      perkEl.className = "sr-only";
      perkEl.textContent = ARMORY_CARD_PERK[type];
      perkEl.id = `armory-perk-${type}`;

      const stats = document.createElement("span");
      stats.className = "sr-only";
      stats.id = `armory-stats-${type}`;
      const range = type === "ink_veil" || type === "vibration_zone"
        ? auraRadiusTiles(type, 1)
        : attackRangeTiles(type, 1);
      let effect: [string, string];
      switch (type) {
        case "ink_veil":
          effect = [tr("Leak reduction", "Redução de dano à Cidadela"), `${Math.round((1 - INK_CITADEL_DAMAGE_MULT[1]) * 100)}%`];
          break;
        case "vibration_zone":
          effect = [tr("Slow", "Lentidão"), `${Math.round(VIBRATION_SLOW[1] * 100)}%`];
          break;
        default:
          effect = [tr("Base damage", "Dano base"), String(primaryDamageFor(type, 1, this.session.bubbleAttackMode))];
      }
      for (const [label, value] of [effect, [tr("Range", "Alcance"), tr(`${range} tiles`, `${range} casas`)]]) {
        stats.append(`${label}: ${value}. `);
      }
      const costWrap = document.createElement("span");
      costWrap.className = "defense-inventory__cost";
      costWrap.id = `armory-cost-${type}`;
      btn.setAttribute("aria-describedby", `${costWrap.id} ${perkEl.id} ${stats.id}`);
      const costIcon = document.createElement("span");
      costIcon.className = "hud-shell-icon";
      costIcon.setAttribute("aria-hidden", "true");
      const costNum = document.createElement("strong");
      costNum.dataset.defenseCost = "";
      const shortfall = document.createElement("span");
      shortfall.className = "defense-inventory__shortfall";
      shortfall.dataset.defenseShortfall = "";
      shortfall.setAttribute("aria-hidden", "true");
      shortfall.hidden = true;
      const costUnit = document.createElement("span");
      costUnit.className = "sr-only";
      costUnit.textContent = tr(" shells", " conchas");
      costWrap.append(costIcon, costNum, costUnit, shortfall);
      textWrap.append(titleEl, perkEl, stats, costWrap);
      btn.append(thumb, textWrap);
      btn.addEventListener("click", (ev) => this.onArmoryDefenseClick(type, ev.detail === 0));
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

  private syncHudInert(): void {
    const drawer = document.getElementById("defenseDetailDrawer");
    const drawerOpen = drawer !== null && !drawer.hidden;
    this.setElementInert(document.getElementById("hudMissionRail"), drawerOpen);
    this.setElementInert(document.getElementById("hudRightRail"), drawerOpen);
    this.setElementInert(document.getElementById("hudUtilities"), drawerOpen);
    this.setElementInert(this.mount, drawerOpen);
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
    document.getElementById("gameHud")?.classList.toggle("hud--inspecting", open);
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
    this.syncHudInert();

    if (!snap || !statsHost || !mechHost || !title || !sub || !iconHost) return;

    const spec = buildPlacedDefenseTooltipSpec(snap, this.session.bubbleAttackMode);
    const hasTargetPriority = usesTargetPriority(snap.type);
    title.textContent = ARMORY_DISPLAY_NAME[snap.type];
    const variant = this.defenseObjects.get(snap.id)?.tower.userData.defenseVariant;
    sub.textContent = typeof variant === "string" ? tr(`Level ${spec.level} · ${variant}`, `Nível ${spec.level} · ${variant}`) : tr(`Level ${spec.level}`, `Nível ${spec.level}`);
    const pace = document.getElementById("defenseDetailPace");
    if (pace) pace.textContent = tr(`Simulation runs at ${Math.round(DEFENSE_FOCUS_TICK_SCALE * 100)}% of the selected speed while open.`, `A simulação roda a ${Math.round(DEFENSE_FOCUS_TICK_SCALE * 100)}% da velocidade escolhida enquanto esta tela estiver aberta.`);
    mountDefenseInventoryThumb(iconHost, snap.type, 56);

    statsHost.replaceChildren();
    for (const row of spec.core) {
      if (row.label === "Targeting" && !hasTargetPriority) continue;
      const wrap = document.createElement("div");
      wrap.className = "defense-detail-drawer__stat-row";
      const k = document.createElement("span");
      k.className = "defense-detail-drawer__stat-k";
      k.textContent = localizeDefenseCopy(row.label);
      const v = document.createElement("span");
      v.className = "defense-detail-drawer__stat-v";
      v.textContent = localizeDefenseCopy(row.value);
      wrap.append(k, v);
      statsHost.append(wrap);
    }

    mechHost.replaceChildren();
    for (const line of spec.mechanics) {
      const li = document.createElement("li");
      li.textContent = localizeDefenseCopy(line);
      mechHost.append(li);
    }

    const tgt = spec.core.find((r) => r.label === "Targeting");
    if (btnTarget) {
      btnTarget.hidden = !hasTargetPriority;
      btnTarget.textContent = tr(`Targeting: ${tgt?.value ?? snap.targetMode}`, `Alvo: ${localizeDefenseCopy(tgt?.value ?? snap.targetMode)}`);
      btnTarget.disabled = !playing;
    }
    const targetingOptions = document.getElementById("defenseDetailTargetingOptions");
    if (targetingOptions) {
      targetingOptions.hidden = !hasTargetPriority;
      targetingOptions.textContent = tr(`Cycle: ${TARGET_PRIORITY_OPTIONS}`, `Alternar: ${TARGET_PRIORITY_OPTIONS}`);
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
    const upgradeBudgetLocked = upCost !== null && this.session.isTutorialUpgradeBudgetLocked(snap);
    const reserve = this.session.getTutorialShellReserve();
    const normalUpCost = DefenseController.upgradeShellCost(snap.level, buildCostL1(snap.type));
    const hintEl = document.getElementById("defenseDetailUpgradeHint");
    const compareEl = document.getElementById("defenseDetailUpgradeCompare");
    const maxEl = document.getElementById("defenseDetailUpgradeMax");

    if (btnUp && hintEl && compareEl && maxEl) {
      btnUp.classList.toggle("tutorial-upgrade-locked", upgradeLocked);
      btnUp.replaceChildren();
      if (upCost === null) {
        btnUp.appendChild(document.createTextNode(tr("Max level", "Nível máximo")));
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
        btnUp.disabled = !playing || upgradeLocked || upgradeBudgetLocked || shells < upCost;
        btnUp.setAttribute(
          "aria-describedby",
          "defenseDetailUpgradeHint defenseDetailUpgradeCompare",
        );
        const icon = makeShellIcon();
        const textWrap = document.createElement("span");
        textWrap.className = "defense-detail-drawer__upgrade-btn-text";
        const titleEl = document.createElement("span");
        titleEl.className = "defense-detail-drawer__upgrade-btn-title";
        titleEl.textContent = tr(`Upgrade to L${nextLv}`, `Melhorar para N${nextLv}`);
        const costRow = document.createElement("span");
        costRow.className = "defense-detail-drawer__upgrade-btn-cost";
        costRow.append(
          makeShellIcon(true),
          document.createTextNode(tr(`${upCost} shells`, `${upCost} conchas`)),
        );
        textWrap.append(titleEl, costRow);
        btnUp.append(icon, textWrap);

        if (playing) {
          if (upgradeLocked) {
            hintEl.hidden = false;
            hintEl.classList.remove("defense-detail-drawer__upgrade-hint--short");
            hintEl.textContent = tr("Upgrade locked by tutorial objectives.", "Melhoria bloqueada pelos objetivos do tutorial.");
          } else if (upgradeBudgetLocked && reserve) {
            hintEl.hidden = false;
            hintEl.classList.remove("defense-detail-drawer__upgrade-hint--short");
            hintEl.textContent = tr(`${reserve.shells} shells reserved for tutorial wave ${reserve.wave}.`, `${reserve.shells} conchas reservadas para a onda ${reserve.wave} do tutorial.`);
          } else if (shells < upCost) {
            hintEl.hidden = false;
            hintEl.classList.add("defense-detail-drawer__upgrade-hint--short");
            hintEl.textContent = tr(`Need ${upCost - shells} more shells to upgrade.`, `Faltam ${upCost - shells} conchas para melhorar.`);
          } else {
            hintEl.hidden = false;
            hintEl.classList.remove(
              "defense-detail-drawer__upgrade-hint--short",
            );
            const credit = (normalUpCost ?? upCost) - upCost;
            hintEl.textContent = credit > 0
              ? tr(`Tutorial covers ${credit} shells for this upgrade.${reserve?.shells ? ` ${reserve.shells} reserved for wave ${reserve.wave}.` : ""}`, `O tutorial cobre ${credit} conchas desta melhoria.${reserve?.shells ? ` ${reserve.shells} reservadas para a onda ${reserve.wave}.` : ""}`)
              : tr(`You have ${shells} shells.`, `Você tem ${shells} conchas.`);
          }
        } else {
          hintEl.hidden = true;
          hintEl.textContent = "";
          hintEl.classList.remove("defense-detail-drawer__upgrade-hint--short");
        }

        const cmp = buildDefenseUpgradeCompare(snap, this.session.bubbleAttackMode);
        compareEl.replaceChildren();
        if (cmp) {
          compareEl.hidden = false;
          const table = document.createElement("table");
          table.className = "defense-detail-drawer__compare-table";
          table.createCaption().textContent = tr("Current and next level", "Nível atual e próximo nível");
          const head = table.createTHead().insertRow();
          for (const label of [tr("Stat", "Atributo"), `L${snap.level}`, `L${nextLv}`]) {
            const cell = document.createElement("th");
            cell.scope = "col";
            cell.textContent = label;
            head.append(cell);
          }
          const body = table.createTBody();
          for (const change of cmp) {
            const row = body.insertRow();
            row.classList.toggle("defense-detail-drawer__compare-row--changed", change.changed);
            const label = document.createElement("th");
            label.scope = "row";
            label.textContent = localizeDefenseCopy(change.label);
            row.append(label);
            row.insertCell().textContent = localizeDefenseCopy(change.before);
            row.insertCell().textContent = localizeDefenseCopy(change.after);
          }
          compareEl.append(table);
        }
      }
    }

    if (btnSal) {
      const sal = this.session.getDefenseSalvageValue(snap);
      btnSal.replaceChildren();
      btnSal.append(
        makeShellIcon(),
        document.createTextNode(tr(`Selling (+${sal} shells)`, `Venda (+${sal} conchas)`)),
      );
      btnSal.disabled = !playing;
      btnSal.setAttribute(
        "aria-label",
        tr(`Selling · +${sal} shells refund`, `Venda · reembolso de +${sal} conchas`),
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
      empty.textContent = tr("Hit an enemy to track its bonus.", "Acerte um inimigo para acompanhar seu bônus.");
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
    const variant = snap ? this.defenseObjects.get(snap.id)?.tower.userData.defenseVariant : undefined;
    const reserve = this.session.getTutorialShellReserve();
    const key =
      snap === null
        ? `closed:${playing}`
        : `${snap.id}:${snap.level}:${snap.targetMode}:${shells}:${this.session.getDefenseUpgradeCost(snap)}:${this.session.isTutorialUpgradeLocked(snap)}:${this.session.isTutorialUpgradeBudgetLocked(snap)}:${reserve?.wave}:${reserve?.shells}:${this.session.getDefenseSalvageValue(snap)}:${variant ?? ""}`;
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
      this.queueTutorialLevelHint(id);
      if (objective && this.session.tutorial?.isDone(objective)) this.clearSelection();
      this.updateHud();
      this.syncDefenseDrawerUi();
    }
  }

  private openDefenseSellDialog(): void {
    const dialog = this.defenseSellDialog;
    const snap = this.session.map.getDefenses().find(({ id }) => id === this.selectedDefenseId);
    if (!dialog || dialog.open || !snap || this.session.getOutcome() !== "playing") return;
    dialog.dataset.defenseId = snap.id;
    this.showDefenseSaleRefund(dialog, snap);
    dialog.showModal();
  }

  private showDefenseSaleRefund(dialog: HTMLDialogElement, snap: DefenseSnapshot): void {
    const refund = this.session.getDefenseSalvageValue(snap);
    dialog.dataset.refund = String(refund);
    dialog.querySelector("#defenseSellTitle")!.textContent = tr(`Sell ${ARMORY_DISPLAY_NAME[snap.type]} · L${snap.level}?`, `Vender ${ARMORY_DISPLAY_NAME[snap.type]} · N${snap.level}?`);
    dialog.querySelector("#defenseSellConsequence")!.textContent =
      tr(`Removes this defense from the board and refunds ${refund} shells.`, `Remove esta defesa do tabuleiro e devolve ${refund} conchas.`);
  }

  private confirmDefenseSale(): void {
    const dialog = this.defenseSellDialog;
    const snap = this.session.map.getDefenses().find(({ id }) => id === dialog?.dataset.defenseId);
    if (!dialog?.open || !snap || this.session.getOutcome() !== "playing") {
      dialog?.close();
      return;
    }
    if (dialog.dataset.refund !== String(this.session.getDefenseSalvageValue(snap))) {
      this.showDefenseSaleRefund(dialog, snap);
      return;
    }
    dialog.close();
    if (!this.session.trySalvageDefense(snap.id)) return;
    this.clearSelection();
    this.updateHud();
    this.refreshInventoryUi();
    this.mount.closest<HTMLElement>("#gameScreen")?.focus({ preventScroll: true });
  }

  private clearRangePreviewMeshes(group: THREE.Group): void {
    for (const c of [...group.children]) {
      group.remove(c);
      if (c instanceof THREE.Mesh || c instanceof THREE.Line) {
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
    const primaryOp = emphasized ? 0.9 : 0.45;
    const chainOp = emphasized ? 0.75 : 0.35;
    const primaryRing = makeRangeRingMesh(
      Math.max(0.04, attackR - (emphasized ? 0.15 : 0.1)),
      attackR + (emphasized ? 0.15 : 0.1),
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
    const type = this.placementType;
    if (!type || this.hasTerrain) return;
    const radius = defenseEngagementRadius(type, 1);
    const fill = makeRangeRingMesh(0, radius, COLORS.rangePreviewPrimary, 0.09);
    const primary = makePlacementRangeOutline(radius, COLORS.rangePreviewPrimary, 0.9);
    this.rangePreviewGroup.add(fill, primary);
    if (type === "arc_spine") {
      const chain = makePlacementRangeOutline(arcSpineChainSearchRadius(1), COLORS.rangePreviewChain, 0.6);
      chain.name = "chain";
      this.rangePreviewGroup.add(chain);
    }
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
      this.clearPlacementMode();
    }
    this.selectedDefenseId = id;
    this.refreshInventoryUi();
  }

  private openDefenseDrawer(): void {
    if (this.selectedDefenseId === null || this.session.getOutcome() !== "playing") return;
    this.hudSettings?.close();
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
  private tryCommitDefensePurchaseAt(cell: { gx: number; gz: number }): boolean {
    const placing = this.placementType;
    if (!placing || !this.canPlaceTower(cell.gx, cell.gz)) return false;
    const id = `def_${this.nextDefenseId++}`;
    if (!this.session.tryPurchaseDefenseL1(placing, id, [cell.gx, cell.gz])) return false;
    playDefenseBuySfx();
    if (this.session.tutorial) this.clearPlacementMode();
    this.refreshInventoryUi();
    this.updateHud();
    return true;
  }

  /** Legal tower tile + afford current {@link placementType} (matches {@link applyPlacementPreviewVisuals} `allowed`). */
  private placementCellQualifiesForStableDrag(gx: number, gz: number): boolean {
    if (this.placementType === null) return false;
    if (!this.canPlaceTower(gx, gz)) return false;
    const cost = this.session.getDefenseBuildCost(this.placementType, [gx, gz]);
    return this.session.economy.getShells() >= cost &&
      !this.session.isTutorialBuildBudgetLocked(this.placementType, [gx, gz]);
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
      ui.showAimPreview(null, this.supplyAimTouch, this.boardKeyboardActive);
      return;
    }
    (ring.material as THREE.MeshBasicMaterial).color.setHex(count > 0 ? SUPPLY_FX_COLORS[card] : SUPPLY_FX_COLORS.empty);
    ui.showAimPreview(count, this.supplyAimTouch, this.boardKeyboardActive);
  }

  private syncTutorialSpellTarget(): void {
    const guide = this.tutorialSpellTarget;
    if (!guide) return;
    const card = this.supplyCardsUi?.tutorialAreaCard;
    if (!card || this.activeTutorialLesson || this.session.getOutcome() !== "playing") {
      guide.update(undefined, undefined, this.camera);
      return;
    }
    const candidates = card === "defenseBoost"
      ? this.session.map.getDefenses().map(({ position }) => position)
      : [...this.session.getEnemies().values()].filter((enemy) => enemy.isAlive() &&
          (card !== "armorBreak" || enemy.armorHp > 0)).map((enemy) => enemy.getGridPosition());
    const [width, depth] = this.session.map.gridSize;
    const pointer = this.pointer.clone();
    const ray = this.raycaster.ray.clone();
    const checked = new Set<string>();
    let tile: GridPos | undefined;
    for (const [x, z] of candidates) {
      for (const [dx, dz] of TUTORIAL_SPELL_TARGET_OFFSETS) {
        const position: GridPos = [Math.round(x) + dx, Math.round(z) + dz];
        if (position[0] < 0 || position[0] >= width || position[1] < 0 || position[1] >= depth) continue;
        const key = `${position[0]},${position[1]}`;
        if (checked.has(key)) continue;
        checked.add(key);
        const screen = guide.screenPosition(position, this.camera);
        if (!screen || document.elementFromPoint(...screen) !== this.renderer.domElement ||
            !this.session.canUseAreaSupplyCard(card, position)) continue;
        const picked = this.pickGridCellAtClient(...screen);
        if (picked?.gx === position[0] && picked.gz === position[1]) { tile = position; break; }
      }
      if (tile) break;
    }
    this.pointer.copy(pointer);
    this.raycaster.ray.copy(ray);
    guide.update(tile, card, this.camera, this.boardKeyboardActive);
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
    this.stopKeyboardBoard(false);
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
    this.setPlacementHoverCell(insideCanvas ? this.pickGridCell(e) : null, insideCanvas);
  }

  private setPlacementHoverCell(cell: { gx: number; gz: number } | null, aiming = cell !== null): void {
    this.placementHoverCell = cell;
    this.placementAiming = aiming;
  }

  private onSlotPointerDown(e: PointerEvent): void {
    this.stopKeyboardBoard(false);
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

    if (this.activeCanvasPointers.size >= 2 || this.activeDirectContacts.size >= 2) {
      this.cancelCanvasTapForMultitouch();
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
    if (!wasTrackedOnCanvas) return;

    const suppressTapFromMultiTouch = this.canvasGestureHadMultiTouch;
    if (this.activeCanvasPointers.size === 0) {
      this.canvasGestureHadMultiTouch = false;
    }

    const start = this.slotPointerStart;
    this.slotPointerStart = null;
    if (!start || this.session.getOutcome() !== "playing") return;
    // A captured canvas gesture can end over a HUD control.
    if (document.elementFromPoint(e.clientX, e.clientY) !== this.renderer.domElement) return;
    if (suppressTapFromMultiTouch) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const tapSlop = start.touch ? TOUCH_MAP_TAP_SLOP_PX : MAP_TAP_SLOP_PX;
    const isTap = dx * dx + dy * dy <= tapSlop ** 2;

    if (placementGestureEnded && this.placementType !== null) {
      const hover = this.pickGridCell(e);
      const commitCell = placementCommitArmed ? savedLockedForCommit ?? hover : isTap ? hover : null;
      const purchased = commitCell !== null && this.tryCommitDefensePurchaseAt(commitCell);
      if (this.placementType !== null && (!start.touch || !purchased)) {
        this.setPlacementHoverCell(start.touch ? commitCell ?? hover : hover, true);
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
    if (scale !== 0) this.lastRunningTimeScale = scale;
    this.simTimeScale = scale;
    this.syncHudSpeedControl();
  }

  private syncHudSpeedControl(): void {
    const scale = this.getEffectiveSimTimeScale();
    const disabled = this.session.getOutcome() !== "playing" || this.activeTutorialLesson !== undefined || this.tutorialLevelHasPriority || this.tutorialCitadelHasPriority;
    const select = document.querySelector<HTMLSelectElement>("#hudSpeed");
    if (select) {
      const value = String(scale);
      if (select.value !== value) select.value = value;
      select.disabled = disabled;
    }
    const pause = document.querySelector<HTMLButtonElement>("#hudPause");
    if (pause) {
      const paused = scale === 0;
      pause.disabled = disabled;
      const pressed = String(paused);
      if (pause.getAttribute("aria-pressed") !== pressed) {
        pause.setAttribute("aria-pressed", pressed);
        pause.title = paused ? tr("Resume", "Continuar") : tr("Pause", "Pausar");
      }
    }
  }

  private get tutorialSpellDemoActive(): boolean {
    return performance.now() < this.tutorialSpellDemoUntil;
  }

  private startTutorialSpellDemonstration(): void {
    this.tutorialSpellDemoUntil = performance.now() + TUTORIAL_SPELL_USED_DELAY_MS;
    if (this.simTimeScale === 0) this.setSimTimeScale(this.lastRunningTimeScale);
  }

  private tutorialSlowActive(): boolean {
    return !this.tutorialSpellDemoActive && this.session.getOutcome() === "playing" &&
      this.session.waveDirector.getPhase() === "active" && this.session.getDueTutorialObjective() !== undefined;
  }

  private get activeTutorialLesson(): TutorialCombatLesson | undefined {
    if (this.tutorialSpellLesson?.active) return this.tutorialSpellLesson;
    if (this.tutorialStunLesson?.active) return this.tutorialStunLesson;
    if (this.tutorialRangeLesson?.active) return this.tutorialRangeLesson;
    if (this.tutorialArmorLesson?.active) return this.tutorialArmorLesson;
  }

  private getEffectiveSimTimeScale(): SimTimeScale {
    const lessonPhase = this.activeTutorialLesson?.phase;
    if (lessonPhase) return lessonPhase === "paused" ? 0 : TUTORIAL_SLOW_SCALE;
    if (this.tutorialLevelHasPriority || this.tutorialCitadelHasPriority) return 0;
    if (this.tutorialSpellDemoActive && this.simTimeScale > 0 && this.simTimeScale < 1) return 1;
    if (this.supplyCardsUi?.isTutorialSpellGuidanceVisible && this.simTimeScale > TUTORIAL_SLOW_SCALE) return TUTORIAL_SLOW_SCALE;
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

  private get tutorialSpellHasPriority(): boolean {
    return !!this.tutorialSpellLesson?.active || !!this.supplyCardsUi?.hasTutorialSpellPriority;
  }

  private get tutorialCitadelHasPriority(): boolean {
    return !!this.tutorialCitadelHint?.active && !this.tutorialSpellHasPriority && !this.activeTutorialLesson;
  }

  private get tutorialLevelHasPriority(): boolean {
    return !!this.tutorialLevelHint?.active && !this.tutorialSpellHasPriority && !this.tutorialCitadelHasPriority;
  }

  private syncTutorialCitadelHint(): void {
    const hint = this.tutorialCitadelHint;
    if (!hint || !this.tutorialCitadelHintPending || hint.active || this.tutorialSpellHasPriority ||
        this.activeTutorialLesson || this.tutorialSpellDemoActive || this.tutorialLevelHint?.active ||
        this.session.getOutcome() !== "playing") return;
    this.tutorialCitadelHintPending = false;
    hint.show();
    this.syncHudSpeedControl();
  }

  private queueTutorialLevelHint(id: string): void {
    if (!this.tutorialLevelHint || this.tutorialLevelHintDefenseId) return;
    const defense = this.session.map.getDefenses().find((item) => item.id === id);
    if (defense?.level === 2) this.tutorialLevelHintDefenseId = id;
  }

  private syncTutorialLevelHint(): void {
    const id = this.tutorialLevelHintDefenseId;
    const hint = this.tutorialLevelHint;
    if (!id || !hint || hint.active || this.tutorialSpellHasPriority || this.activeTutorialLesson || this.tutorialSpellDemoActive || this.tutorialCitadelHint?.active || this.tutorialCitadelHintPending) return;
    const defense = this.session.map.getDefenses().find((item) => item.id === id);
    if (!defense || defense.level !== 2 || this.session.getOutcome() !== "playing") {
      this.tutorialLevelHintDefenseId = undefined;
      return;
    }
    if (!this.defenseObjects.has(id) || this.supplyCardFx?.isUpgradeRevealing(id)) return;
    if (!claimTutorialHint("level-marker")) {
      this.tutorialLevelHintDefenseId = undefined;
      return;
    }
    this.clearSelection();
    hint.show();
    this.syncHudSpeedControl();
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
    const guideBlocked = this.tutorialSpellHasPriority || this.tutorialLevelHasPriority || this.tutorialCitadelHasPriority;
    this.tutorialUi.highlightArmory(!guideBlocked && !placing ? buildTarget?.defense : undefined);
    this.tutorialUi.setRotateHint(visible && !guideBlocked && rotationRequired);
    const levelDefense = this.tutorialLevelHasPriority
      ? this.session.map.getDefenses().find((item) => item.id === this.tutorialLevelHintDefenseId)
      : undefined;
    if (levelDefense) {
      if (!this.tutorialCameraFocus?.zoom && !this.defenseDrawerOpen) this.orthoZoomAtFocusStart = this.camera.zoom;
      this.tutorialCameraFocus = { position: levelDefense.position, zoom: true };
    } else if (!guideBlocked && due && (tower || placing)) {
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
      upgradeMarker: tower && !selected ? this.defenseCellUi.getTutorialUpgradeMarker(tower.id) : null,
      coveredShells: actionCost - payable,
      reserve: actionCost > payable ? this.session.getTutorialShellReserve() : undefined,
    } : undefined, visible);
    this.defenseCellUi.setTutorialUpgradeMarker(!guideBlocked && tower && !selected ? tower.id : undefined);
    this.defenseCellUi.setTutorialUpgradeHighlighted(selected && !guideBlocked);
    document.getElementById("defenseDetailUpgrade")?.classList.toggle("tutorial-upgrade-target", selected && !guideBlocked);
  }

  private syncTutorialMarker(): void {
    if (!this.tutorialUi) return;
    const due = this.session.getDueTutorialObjective();
    const focus = this.tutorialCameraFocus;
    const tower = this.tutorialUpgradeTarget(due);
    const active = focus && this.session.getOutcome() === "playing" &&
      !this.activeTutorialLesson && !this.tutorialSpellHasPriority && !this.tutorialLevelHasPriority && !this.tutorialCitadelHasPriority && !this.defenseDrawerOpen;
    const greenMarker = tower && this.defenseCellUi.getTutorialUpgradeMarker(tower.id);
    const showMarker = active && (!tower || (tower.id !== this.selectedDefenseId && !greenMarker));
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
    if (coverage.getObjectByName("route-coverage-covered")) hints.push(tr("Cyan marks the route in range.", "Ciano marca a rota ao alcance."));
    if (coverage.getObjectByName("route-coverage-blocked")) hints.push(tr("Amber marks blind spots.", "Âmbar marca pontos cegos."));
    if (hints.length && due.defense === "arc_spine") hints.push(tr("Lightning can jump to nearby enemies.", "Raios podem saltar para inimigos próximos."));
    this.tutorialUi?.setRangeHint(hints.join(" "));
  }

  private refreshInventoryUi(): void {
    const playing = this.session.getOutcome() === "playing";
    const shells = this.session.economy.getShells();
    const selectedType = this.placementType;
    const buildTarget = this.session.getTutorialBuildTarget();
    const reserve = this.session.getTutorialShellReserve();

    for (const type of this.armoryCards) {
      const cost = buildCostL1(type);
      const guidedCost = buildTarget?.defense === type
        ? this.session.getDefenseBuildCost(type, buildTarget.position)
        : cost;
      const credit = cost - guidedCost;
      const canAfford = shells >= guidedCost;
      const tutorialLocked = this.session.getDueTutorialObjective() !== undefined && buildTarget?.defense !== type;
      const missionLocked = !this.armoryDefenses.includes(type);
      const optionalBudgetLocked = !buildTarget && this.session.isTutorialBuildBudgetLocked(type, [-1, -1]);
      const plannedBuildAvailable = optionalBudgetLocked && this.session.tutorial?.objectives.some((objective) =>
        objective.action === "build" && objective.defense === type && !this.session.tutorial!.isDone(objective) &&
        this.session.canPlaceDefense(type, objective.position) && !this.session.isTutorialBuildBudgetLocked(type, objective.position));
      const budgetLocked = optionalBudgetLocked && !plannedBuildAvailable;
      const locked = tutorialLocked || missionLocked || budgetLocked;
      const selected = selectedType === type;
      const card = document.querySelector<HTMLButtonElement>(`[data-defense-card="${type}"]`);
      if (!card) continue;
      const costLabel = card.querySelector("[data-defense-cost]");
      const shortfall = card.querySelector<HTMLElement>("[data-defense-shortfall]");

      let statusText: string;
      if (!playing) {
        statusText = tr("Match ended", "Partida encerrada");
      } else if (missionLocked) {
        statusText = tr("Unavailable in this mission's armory", "Indisponível no arsenal desta missão");
      } else if (tutorialLocked) {
        statusText = tr("Unavailable for this tutorial objective", "Indisponível para este objetivo do tutorial");
      } else if (budgetLocked && reserve) {
        statusText = tr(`${reserve.shells} shells reserved for tutorial wave ${reserve.wave}`, `${reserve.shells} conchas reservadas para a onda ${reserve.wave} do tutorial`);
      } else if (optionalBudgetLocked && plannedBuildAvailable && reserve) {
        statusText = tr(`Place a planned defense; ${reserve.shells} shells reserved for wave ${reserve.wave}`, `Construa uma defesa planejada; ${reserve.shells} conchas reservadas para a onda ${reserve.wave}`);
      } else if (credit > 0) {
        statusText = tr(`Tutorial covers ${credit} shells on the marked tile${reserve?.shells ? `; ${reserve.shells} reserved for wave ${reserve.wave}` : ""}`, `Tutorial cobre ${credit} conchas na casa marcada${reserve?.shells ? `; ${reserve.shells} reservadas para a onda ${reserve.wave}` : ""}`);
      } else if (!canAfford) {
        statusText = tr(`Need ${guidedCost - shells} more shells`, `Faltam ${guidedCost - shells} conchas`);
      } else if (selected) {
        statusText = buildTarget ? tr("Build on the marked tile", "Construa na casa marcada") : tr(`Click map to place (${cost} shells)`, `Clique no mapa para construir (${cost} conchas)`);
      } else {
        statusText = tr(`Available · ${cost} shells`, `Disponível · ${cost} conchas`);
      }

      const prettyName = ARMORY_DISPLAY_NAME[type];
      const roleHint = ARMORY_ROLE_TAGS[type].join(", ");

      const label = `${prettyName}. ${roleHint}. ${statusText}`;
      card.disabled = !playing || locked;
      if (card.getAttribute("aria-label") !== label) {
        card.setAttribute("aria-label", label);
        const perk = card.querySelector(`#armory-perk-${type}`)?.textContent;
        const stats = card.querySelector(`#armory-stats-${type}`)?.textContent;
        card.title = [prettyName, perk, stats, statusText].filter(Boolean).join("\n");
      }
      const pressed = String(selected);
      if (card.getAttribute("aria-pressed") !== pressed) card.setAttribute("aria-pressed", pressed);
      card.classList.toggle("selected", selected);
      card.classList.toggle("defense-card--blocked", playing && !locked && !canAfford);

      const costText = String(guidedCost);
      if (costLabel && costLabel.textContent !== costText) costLabel.textContent = costText;
      if (shortfall) {
        const note = !playing ? "" : budgetLocked && reserve ? tr(`Reserved for wave ${reserve.wave}`, `Reservadas para a onda ${reserve.wave}`) : locked ? tr("Locked", "Bloqueado") : !canAfford ? tr(`+${guidedCost - shells} needed`, `Faltam ${guidedCost - shells}`) : "";
        if (shortfall.textContent !== note) shortfall.textContent = note;
        shortfall.hidden = !note;
      }
    }

    this.syncDefenseDrawerUi();

    document.getElementById("gameHud")?.classList.toggle("hud--placing", selectedType !== null);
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
      return this.nextTutorialCombatCue();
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
      // Stop at the first Citadel hit, even while fast-forwarding several combat steps.
      if (this.tutorialCitadelHint && !this.tutorialCitadelHitSeen && this.prevCastleHp !== null &&
          this.session.castle.getCurrentHp() < this.prevCastleHp && !this.tutorialSpellHasPriority &&
          !this.tutorialSpellDemoActive && !this.tutorialLevelHint?.active) {
        this.combatRemainder %= COMBAT_STEP_SEC;
        return;
      }
    }
    if (director.getPhase() !== "active" || this.session.getOutcome() !== "playing") {
      this.combatRemainder = 0;
    }
  }

  private nextTutorialCombatCue(): TutorialCombatCue | undefined {
    if (this.activeTutorialLesson || this.tutorialLevelHint?.active || this.tutorialCitadelHint?.active || this.tutorialSpellDemoActive || this.session.getOutcome() !== "playing") return;
    const watchArmor = this.tutorialArmorLesson?.ready;
    const watchStun = this.tutorialStunLesson?.ready;
    const tower = this.tutorialRangeLesson?.ready && this.tutorialRangeTarget
      ? this.session.map.getDefenseAt(this.tutorialRangeTarget)
      : undefined;
    if (!watchArmor && !watchStun && !tower && !this.tutorialSpellLesson?.ready) return;

    const reach = tower ? defenseEngagementRadius(tower.type, tower.level) : 0;
    for (const enemy of this.session.getEnemies().values()) {
      if (!enemy.isAlive()) continue;
      if (watchArmor && enemy.isEnraged()) return { kind: "armor", enemyId: enemy.id };
      if (watchStun && enemy.isVibrationStunned()) return { kind: "stun", enemyId: enemy.id };
      if (tower?.type !== "tideheart_laser") continue;
      const enemyPosition = enemy.getGridPosition();
      if (defenseCoverageAt(tower.type, tower.position, enemyPosition, reach, this.doc.terrain) === "blocked") {
        return { kind: "range", enemyId: enemy.id, tower, enemyPosition };
      }
    }
    if (this.tutorialSpellLesson?.ready && this.session.unlockTutorialSpellIfReady()) {
      const spell = this.session.getTutorialSpell();
      const enemy = [...this.session.getEnemies().values()].find((e) => e.isAlive() &&
        (spell !== "armorBreak" || e.armorHp > 0));
      const position = spell === "citadelRepair" ? this.doc.castle.position
        : spell === "defenseBoost" ? this.session.getDueTutorialObjective()?.position ??
          this.session.map.getDefenses().find((defense) => defense.level < 3)?.position
        : enemy?.getGridPosition();
      return { kind: "spell", position: position ?? this.doc.castle.position };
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
          this.queueTutorialLevelHint(id);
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
    this.updateHud();
    this.syncTutorialCitadelHint();
    this.syncTutorialLevelHint();
    const guideBlocked = this.tutorialSpellHasPriority || this.tutorialLevelHasPriority || this.tutorialCitadelHasPriority;
    this.tutorialUi?.setGuideSuppressed(guideBlocked);
    if (guideBlocked) {
      this.tutorialUi?.setRotateHint(false);
      this.tutorialUi?.highlightArmory(undefined);
      this.defenseCellUi.setTutorialUpgradeMarker(undefined);
      this.defenseCellUi.setTutorialUpgradeHighlighted(false);
      document.getElementById("defenseDetailUpgrade")?.classList.remove("tutorial-upgrade-target");
    }
    if (!this.activeTutorialLesson) this.syncTutorialGuide();
    this.tutorialCitadelHint?.update(this.tutorialCitadelHasPriority);
    this.syncWaveProgress();
    this.refreshInventoryUi();
    this.updateUiState();
    if (this.session.getOutcome() !== "playing") {
      this.hideTowerHoverTip();
    }
    this.stepPlacementHold(dt);
    this.stepPlacementCellStability(dt);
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
    this.syncPlacementPreview();
    if (this.placementGhostGroup.visible) {
      const ghost = this.placementGhostGroup.children[0];
      if (ghost instanceof TideheartLaserTower) {
        ghost.updateMotion(this.clock.elapsedTime, dt, 1);
      } else if (ghost instanceof VibrationZoneTower) {
        ghost.updateMotion(this.clock.elapsedTime);
      }
    }
    this.syncTutorialRangeSight();
    this.syncLevelMarkerView();
    const levelVisual = this.tutorialLevelHintDefenseId ? this.defenseObjects.get(this.tutorialLevelHintDefenseId) : undefined;
    this.camera.updateMatrixWorld();
    this.tutorialLevelHint?.update(levelVisual?.levelMarker.getCenterPosition(this.tutorialLevelHintWorld), this.camera, this.tutorialLevelHasPriority);
    this.syncDefenseCellUi();
    this.syncKeyboardCursor();
    this.syncArcBlockedHopsPreview();
    this.syncSupplyAim();
    this.syncTutorialSpellTarget();
    this.supplyCardFx?.update(Math.min(dt, MAX_COMBAT_FRAME_SEC), this.camera);
    this.syncTutorialMarker();
    this.syncSpawnWavePreview();
    this.prepDefenseHint?.sync(!this.session.tutorial && !this.mapBoardIntroActive && !this.waveLaunch);
    this.syncEnemyVitalVisibility();
    this.combatFeedback?.update(this.camera, this.clock.elapsedTime,
      this.placementType !== null || this.defenseDrawerOpen || Boolean(this.supplyCardsUi?.areaCard));
    this.updateSceneAtmosphere();
    this.syncTerrainDither(dt);
    if (!this.mapBoardIntroActive && this.armoryExpanded && !this.defenseDrawerOpen &&
        this.session.getOutcome() === "playing") {
      const browsing = this.session.waveDirector.getPhase() === "prep" && !this.waveLaunch &&
        this.placementType === null && !this.supplyCardsUi?.areaCard;
      this.armoryThumbnails.render(this.clock.elapsedTime, browsing);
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
    const previewWave = !this.mapBoardIntroActive && !this.citadelOpening && !this.defenseDrawerOpen && !this.activeTutorialLesson &&
      this.session.getOutcome() === "playing" && director.getPhase() !== "completed"
      ? this.session.map.getWaves()[director.getWaveIndex()]
      : undefined;
    const launch = this.waveLaunch;
    const prepRemaining = launch
      ? launch.prepAtClick * (launch.animationRemaining / SEND_WAVE_SWEEP_SEC)
      : director.getPrepRemaining();
    const targeting = this.placementType !== null || Boolean(this.supplyCardsUi?.areaCard);
    this.spawnWavePreview.sync(previewWave, prepRemaining, this.camera, targeting);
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
    this.mapPanOffset.addScaledVector(this.manualHudCenterShift(), enabled ? 1 : -1);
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
        this.boardKeyboardActive || this.placementType !== null || this.defenseDrawerOpen || this.supplyCardsUi?.areaCard || this.tutorialCameraFocus || this.prepDefenseHint?.focusPosition ||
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
    const state = !this.waveCameraEnabled ? "off" : this.followingWaveCamera ? "on" : "paused";
    const label = tr(`Auto camera: ${state}`, `Câmera automática: ${state === "off" ? "desligada" : state === "on" ? "ligada" : "pausada"}`);
    this.waveCameraToggle.setAttribute("aria-pressed", String(this.waveCameraEnabled));
    this.waveCameraToggle.setAttribute("aria-label", label);
    this.waveCameraToggle.title = label;
    this.waveCameraToggle.dataset.cameraState = state;
    this.waveCameraToggle.querySelector("span")!.textContent = label;
  }

  private waveCameraArea(): WaveCameraArea {
    const view = this.renderer.domElement.getBoundingClientRect();
    const fullFrame: WaveCameraArea = { left: -0.94, right: 0.94, bottom: -0.94, top: 0.94 };
    if (this.captureSize || !view.width || !view.height) return fullFrame;
    const safe = hudSafeBounds(view);
    const vitals = document.querySelector(".hud-vitals")?.getBoundingClientRect();
    const bottomPanels = ["#hudRightRail", "#hudUtilities"].map((selector) =>
      document.querySelector(selector)?.getBoundingClientRect()).filter((rect): rect is DOMRect => !!rect?.height);
    const topPx = Math.max(safe.top, vitals?.height ? vitals.bottom - view.top : safe.top) + 6;
    const bottomPx = Math.min(safe.top + safe.height, ...bottomPanels.map((rect) => rect.top - view.top)) - 6;
    const top = THREE.MathUtils.clamp(1 - 2 * topPx / view.height, -0.66, fullFrame.top);
    const bottom = Math.min(top - 0.18, Math.max(fullFrame.bottom, 1 - 2 * bottomPx / view.height));
    const left = Math.max(fullFrame.left, 2 * (safe.left + 6) / view.width - 1);
    const right = Math.min(fullFrame.right, 2 * (safe.left + safe.width - 6) / view.width - 1);
    return { left, right, top, bottom };
  }

  private placementBoardArea(): WaveCameraArea {
    const area = this.waveCameraArea();
    const view = this.renderer.domElement.getBoundingClientRect();
    const dock = document.getElementById("placementDock")?.getBoundingClientRect();
    if (!dock?.height || !view.width || !view.height) return area;
    if (dock.left < view.left + view.width * 0.1 && dock.width < view.width * 0.4) {
      area.left = Math.min(area.right - 0.2, Math.max(area.left, 2 * (dock.right - view.left + 6) / view.width - 1));
    } else if (dock.right > view.right - view.width * 0.1 && dock.width < view.width * 0.4) {
      area.right = Math.max(area.left + 0.2, Math.min(area.right, 2 * (dock.left - view.left - 6) / view.width - 1));
    } else {
      area.bottom = THREE.MathUtils.clamp(1 - 2 * (dock.top - view.top - 6) / view.height, area.bottom, area.top - 0.2);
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

    const hintFocus = !snap ? this.prepDefenseHint?.focusPosition : undefined;
    if (hintFocus && !this.hintCameraFocusActive && this.defenseFocusZoomBlend < 1e-4) {
      this.orthoZoomAtFocusStart = this.camera.zoom;
    }
    this.hintCameraFocusActive = !!hintFocus;
    const focusPosition = snap?.position ?? this.tutorialCameraFocus?.position ?? hintFocus;
    const wantDefenseBlend = focusPosition ? 1 : 0;
    const stepDef = this.reduceMotion ? 1 : 1 - Math.exp(
      -DEFENSE_FOCUS_CAMERA_SMOOTH_RATE * Math.min(dt, 0.1),
    );
    const wasDefenseZooming = this.defenseFocusZoomBlend > 1e-4;
    this.defenseFocusViewBlend = THREE.MathUtils.lerp(
      this.defenseFocusViewBlend,
      wantDefenseBlend,
      stepDef,
    );
    this.defenseFocusZoomBlend = THREE.MathUtils.lerp(
      this.defenseFocusZoomBlend,
      snap || this.tutorialCameraFocus?.zoom || hintFocus ? 1 : 0,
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
    const shouldDriveDefenseZoom = snap || this.tutorialCameraFocus?.zoom || hintFocus || wZoom > 1e-4 || wasDefenseZooming;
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
      if (visual.root.visible) yield { root: visual.tower, protectedParts: [visual.levelMarker.getSeeThroughMask()] };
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
      const spinsOnIce = !isRazoreel && e.enemyType !== "abyssal_colossus";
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
        if (spinsOnIce) slip.angle = iceSlipAngle(slip.startedAt - timeLeft, slip.startAngle);
        slip.timeLeft = timeLeft;
        slip.pathYaw = pathYaw;
        vis.iceRecoveryYaw = undefined;
      } else if (hadIceSlip) {
        const slip = vis.iceSlip;
        vis.iceSlip = undefined;
        if (spinsOnIce) {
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

  private syncEnemyVitalVisibility(): void {
    if (!this.enemyObjects.size) return;
    const enemies = this.session.getEnemies();
    const candidates: { bar: BarBillboard; rect: ForecastRect; boss: boolean; progress: number }[] = [];
    const view = this.renderer.domElement.getBoundingClientRect();
    const scale = view.width * this.camera.zoom / (this.camera.right - this.camera.left);
    const occupied: ForecastRect[] = [];
    const tutorial = this.session.tutorial !== undefined || Boolean(this.activeTutorialLesson);
    const noise = getHudPreferences().noise;
    this.camera.updateMatrixWorld();
    for (const [id, visual] of this.enemyObjects) {
      const enemy = enemies.get(id);
      const bar = visual.bar;
      const boss = enemy?.enemyType === "abyssal_colossus";
      const relevant = enemy && enemy.isAlive() && !visual.entrance && !this.mapBoardIntroActive &&
        (tutorial || boss || noise === "detailed" || enemy.maxArmorHp > 0 ||
          (noise === "minimal" ? enemy.hp <= enemy.maxHp / 2 : enemy.hp < enemy.maxHp));
      bar.group.visible = Boolean(relevant);
      if (!relevant) continue;
      bar.group.quaternion.copy(this.camera.quaternion);
      if (tutorial) continue;
      const p = bar.group.getWorldPosition(this.enemyBarProjection).project(this.camera);
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) {
        bar.group.visible = false;
        continue;
      }
      const x = (p.x + 1) * view.width / 2;
      const y = (1 - p.y) * view.height / 2;
      const width = (ENEMY_BAR_WIDTH + 0.02) * scale + 4;
      const height = (ENEMY_BAR_HEIGHT + 0.02) * scale + 4;
      const armorHeight = visual.armorBar?.group.visible ? ENEMY_ARMOR_BAR_OFFSET * scale : 0;
      candidates.push({ bar, boss, progress: visual.pathProgress,
        rect: { left: x - width / 2, top: y - height / 2 - armorHeight, width, height: height + armorHeight } });
    }
    // Keep the boss and enemies closest to the Citadel readable when bars would overlap.
    candidates.sort((a, b) => Number(b.boss) - Number(a.boss) || b.progress - a.progress);
    for (const { bar, rect } of candidates) {
      const overlaps = occupied.some((other) => hudRectsOverlap(rect, other));
      bar.group.visible = !overlaps;
      if (!overlaps) occupied.push(rect);
    }
  }

  private startTutorialCombatLesson(cue: TutorialCombatCue): void {
    if (cue.kind === "spell") {
      if (!this.tutorialSpellLesson) return;
      this.tutorialSpellLesson.start(worldFromGrid(...cue.position, this.doc, MAP_TILE_SURFACE_Y), TUTORIAL_RANGE_LESSON.frameSize);
    } else if (cue.kind === "armor" || cue.kind === "stun") {
      const enemy = this.enemyObjects.get(cue.enemyId);
      const lesson = cue.kind === "armor" ? this.tutorialArmorLesson : this.tutorialStunLesson;
      if (!enemy || !lesson) return;
      const height = enemy.hpBarY * enemy.root.scale.y;
      const cameraOffset = this.pivotToCameraOffset.clone();
      cameraOffset.y += height * TUTORIAL_ARMOR_LESSON.centerHeightRatio;
      const frameSize = Math.max(TUTORIAL_ARMOR_LESSON.minFrameSize, height * TUTORIAL_ARMOR_LESSON.framePadding);
      lesson.start(enemy.root.position, frameSize, cameraOffset);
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
    const noise = this.tutorialUi ? "balanced" : getHudPreferences().noise;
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
          const levelMarker = new DefenseLevelMarker(d.level, tower, this.cartoonOutline);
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
      this.cartoonOutline.setSelected(vis.tower, selected);
      vis.bar.group.visible = !this.captureSize && (selected || noise === "detailed" ||
        (noise === "balanced" && remaining > 0 && this.session.waveDirector.getPhase() !== "prep"));
      if (vis.tower instanceof ArcSpineTower) {
        vis.tower.updateMotion(this.clock.elapsedTime, ready, selected);
      } else if (vis.tower instanceof BubbleShotgunTower) {
        const aim = this.session.getBubbleShotgunAim(d.id);
        if (aim) vis.tower.aimAt(d.position, aim, this.session.isBubbleBurstActive(d.id) ? Infinity : dt, this.session.getBubbleShotgunPitch(d.id));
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
    const showUpgradeMarkers = this.placementType === null && !this.supplyCardsUi?.areaCard && !this.tutorialSpellHasPriority && !this.tutorialLevelHasPriority && !this.tutorialCitadelHasPriority;
    for (const snap of this.session.map.getDefenses()) {
      const visual = this.defenseObjects.get(snap.id);
      if (!visual) continue;
      const cost = this.session.getDefenseUpgradeCost(snap);
      const locked = cost !== null && this.session.isTutorialUpgradeLocked(snap);
      const budgetLocked = cost !== null && this.session.isTutorialUpgradeBudgetLocked(snap);
      const reserve = budgetLocked ? this.session.getTutorialShellReserve() : undefined;
      const position = visual.root.position;
      const topY = position.y + visual.bar.group.position.y;
      this.defenseCellUi.syncUpgradeMarker(snap, showUpgradeMarkers && !locked && !budgetLocked && cost !== null && shells >= cost, position, topY, this.camera);
      if (snap.id === this.selectedDefenseId) {
        selectedFound = true;
        const anchor = this.defenseActionsAnchor.copy(position);
        anchor.y = worldFromGrid(...snap.position, this.doc, MAP_TILE_SURFACE_Y).y;
        this.defenseCellUi.syncActions(snap, {
          upgradeCost: cost,
          upgradeLocked: locked,
          upgradeBudgetReserve: reserve,
          shells,
          refund: this.session.getDefenseSalvageValue(snap),
        }, anchor, this.camera);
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
        const muzzle = tower.attack(now, event.from, event.to, event.pitchRad);
        (shots ??= new Map()).set(event.seed, { ...muzzle, spread: event.singleProjectile ? [] : muzzle.spread, index: 0 });
      }
    }
    // Launch events capture the historical nozzle pose; restore the current simulation pose.
    if (shots && this.session.bubbleAttackMode === "sweep") {
      for (const d of this.session.map.getDefenses()) {
        if (!this.session.isBubbleBurstActive(d.id)) continue;
        const tower = this.defenseObjects.get(d.id)?.tower;
        const aim = this.session.getBubbleShotgunAim(d.id);
        if (tower instanceof BubbleShotgunTower && aim) {
          tower.aimAt(d.position, aim, Infinity, this.session.getBubbleShotgunPitch(d.id));
        }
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
        this.combatFeedback?.damage(h, this.clock.elapsedTime);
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

  private applyKillShellFloats(kills: readonly KillShellPop[]): void {
    for (const pop of kills) {
      playMobDieSfx();
      this.combatFeedback?.reward(pop, this.clock.elapsedTime);
    }
  }

  private syncWaveProgress(): void {
    const host = document.getElementById("waveProgressHost");
    const track = document.getElementById("waveProgressTrack");
    const fraction = document.getElementById("waveProgressFraction");
    if (!host || !track || !fraction) return;

    const total = this.session.map.getWaves().length;
    host.hidden = total === 0;
    if (host.hidden) return;

    const director = this.session.waveDirector;
    const phase = director.getPhase();
    const outcome = this.session.getOutcome();
    const filled = Math.min(this.session.getTideDisplayNumber(), total);
    const count = `${filled} / ${total}`;
    if (fraction.textContent !== count) {
      fraction.textContent = count;
      track.setAttribute("aria-valuemax", String(total));
      track.setAttribute("aria-valuenow", String(filled));
    }

    const feedback = outcome === "lose" ? "defeat"
      : outcome === "win" ? "victory"
      : this.session.getWaveFeedbackState();
    const statusCopy = {
      all_complete: tr("Complete", "Concluída"),
      not_started: tr("Preparation", "Preparação"),
      preparation: tr("Preparation", "Preparação"),
      started: tr("Spawning", "Surgindo"),
      passed: tr("Clearing", "Limpando"),
      victory: tr("Victory", "Vitória"),
      defeat: tr("Defeat", "Derrota"),
    };
    host.dataset.waveState = feedback;
    const status = document.getElementById("waveProgressStatus");
    const label = this.waveLaunch && outcome === "playing" ? tr("Releasing", "Liberando") : statusCopy[feedback];
    if (status && status.textContent !== label) status.textContent = label;

    const timer = document.getElementById("wavePrepTimer");
    if (timer) {
      timer.hidden = outcome !== "playing" || phase !== "prep" || this.waveLaunch !== null;
      if (!timer.hidden) {
        const seconds = Math.ceil(director.getPrepRemaining());
        const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
        const time = `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
        if (timer.textContent !== time) {
          timer.textContent = time;
          timer.setAttribute("aria-label", tr(`${seconds} seconds of preparation remaining`, `${seconds} segundos de preparação restantes`));
        }
      }
    }

    const releaseHost = document.getElementById("waveReleaseHost");
    const releaseFill = document.getElementById("waveReleaseFill");
    const releasePct = document.getElementById("waveReleasePct");
    const releaseBar = document.getElementById("waveReleaseBar");
    const showRelease = outcome === "playing" && phase === "active";
    if (releaseHost) releaseHost.hidden = !showRelease;
    if (showRelease && releasePct) {
      const pct = String(Math.round(director.getWaveSpawnReleaseFraction() * 100));
      const percent = `${pct}%`;
      if (releasePct.textContent !== percent) {
        releasePct.textContent = percent;
        if (releaseFill) releaseFill.style.width = percent;
        releaseBar?.setAttribute("aria-valuenow", pct);
      }
    }

    while (track.children.length < total) {
      const segment = document.createElement("span");
      segment.className = "wave-seg";
      track.appendChild(segment);
    }
    while (track.children.length > total) track.lastElementChild?.remove();
    Array.from(track.children).forEach((segment, index) => {
      segment.classList.toggle("wave-seg--filled", index < filled);
    });
  }

  private updateHud(): void {
    const statShells = document.getElementById("statShells");
    const statShellsRow = document.getElementById("statShellsRow");
    const castle = document.getElementById("statCastle");
    const citadelHost = document.getElementById("citadelHudHost");
    const now = this.clock.elapsedTime;
    const shells = this.session.economy.getShells();
    if (statShells && this.prevShells !== shells) {
      if (this.prevShells !== null && statShellsRow) {
        statShellsRow.dataset.shellChange = shells > this.prevShells ? "gain" : "spend";
        this.shellFeedbackUntil = now + 0.45;
      }
      this.prevShells = shells;
      statShells.textContent = String(shells);
    }
    if (now >= this.shellFeedbackUntil) statShellsRow?.removeAttribute("data-shell-change");
    if (castle) {
      const c = this.session.castle;
      const hp = c.getCurrentHp();
      const maxHp = c.maxHp;
      if (hp !== this.prevCastleHp) {
        castle.textContent = `${hp} / ${maxHp}`;
        this.syncCitadelHpSegments(hp, maxHp);
        citadelHost?.classList.toggle("citadel-hud--critical", hp <= maxHp / 4);
        if (this.prevCastleHp !== null && hp < this.prevCastleHp) {
          this.citadelHitUntil = now + 0.65;
          if (this.tutorialCitadelHint && !this.tutorialCitadelHitSeen && this.session.getOutcome() === "playing") {
            this.tutorialCitadelHitSeen = true;
            this.tutorialCitadelHintPending = true;
          }
        }
        this.prevCastleHp = hp;
      }
      citadelHost?.classList.toggle("citadel-hud--hit", now < this.citadelHitUntil);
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

  private updateUiState(): void {
    const out = this.session.getOutcome();
    if (out !== "playing" || this.activeTutorialLesson) this.hudSettings?.close();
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
    const sendSub = document.getElementById("sendWaveSub");
    const phase = this.session.waveDirector.getPhase();
    if (send) {
      const prep = phase === "prep";
      send.disabled = !prep || out !== "playing" || this.waveLaunch !== null;
      const waveActive =
        out === "playing" && phase !== "prep" && phase !== "completed";
      send.classList.toggle("wave-active", waveActive);
      const wasGuided = send.classList.contains("tutorial-send-wave-target");
      const guided = this.tutorialUi !== undefined && !this.mapBoardIntroActive && !this.citadelOpening &&
        !this.activeTutorialLesson && !this.tutorialSpellHasPriority && !this.tutorialLevelHasPriority && !this.tutorialCitadelHasPriority && send.getClientRects().length > 0 && !send.disabled &&
        this.session.getDueTutorialObjective() === undefined;
      if (guided && !wasGuided) send.classList.toggle("tutorial-send-wave-seen", !claimTutorialHint("send-wave"));
      send.classList.toggle("tutorial-send-wave-target", guided);
    }
    if (out !== "playing") this.simTimeScale = 1;
    this.syncHudSpeedControl();
    if (sendSub) {
      const reason = out !== "playing" ? tr("Match ended.", "Partida encerrada.")
        : phase === "completed" ? tr("All waves complete.", "Todas as ondas concluídas.")
        : phase !== "prep" ? tr("Wave in progress. Available during next preparation.", "Onda em andamento. Disponível na próxima preparação.")
        : this.waveLaunch ? tr("Releasing wave.", "Liberando onda.")
        : send?.classList.contains("tutorial-send-wave-target") ? tr("Start the next wave when your defenses are ready.", "Inicie a próxima onda quando suas defesas estiverem prontas.")
        : "";
      if (sendSub.textContent !== reason) sendSub.textContent = reason;
      if (send && send.title !== reason) send.title = reason;
    }
    if (out === "playing") {
      this.lastUiOutcome = out;
      return;
    }
    if (this.matchResult?.open) return;
    if (this.defenseSellDialog?.open) this.defenseSellDialog.close();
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

    const session = this.session;
    const waves = session.map.getWaves().length;
    presentMatchResult(dialog, nav, this.abortController.signal, {
      out, tutorialFailed, victory: this.victory, name: this.doc.name, waves,
      wavesCleared: session.waveDirector.getPhase() === "completed" ? waves : session.waveDirector.getWaveIndex(),
      hp: session.castle.getCurrentHp(), maxHp: session.castle.maxHp,
      shells: session.economy.getShells(), stats: session.getMatchStats(),
    });
  }
}

export function presentMatchResult(
  dialog: HTMLDialogElement,
  nav: MissionEndNavigation,
  signal: AbortSignal,
  result: {
    out: "win" | "lose";
    tutorialFailed?: boolean;
    victory?: ReturnType<NonNullable<MissionEndNavigation["onVictory"]>>;
    name: string;
    waves: number;
    wavesCleared: number;
    hp: number;
    maxHp: number;
    shells: number;
    stats: MatchStats;
  },
): void {
  const { out, tutorialFailed, victory, name, waves, wavesCleared, hp, maxHp, shells, stats } = result;
  const won = out === "win";
  const tutorialComplete = won && victory?.tutorialComplete === true;
  const heading = tutorialComplete ? tr("Tutorial complete", "Tutorial concluído") : won ? tr("Victory", "Vitória") :
    tutorialFailed ? tr("Objectives incomplete", "Objetivos incompletos") : tr("Defeat", "Derrota");
  const subtitle = tutorialComplete ? tr("All campaign missions are unlocked.", "Todas as missões da campanha foram desbloqueadas.") : tutorialFailed ?
    tr("Complete the remaining tutorial objectives on your next attempt.", "Conclua os objetivos restantes do tutorial na próxima tentativa.") :
    won && nav.submitPlaytestVictory ? tr("Submit this victory to unlock saving and exporting in the Map Builder.", "Envie esta vitória para desbloquear salvamento e exportação no editor de mapas.") : "";
  dialog.dataset.outcome = out;
  dialog.querySelector("#overlayTitle")!.textContent = heading;
  dialog.querySelector("#overlayMission")!.textContent = name;
  const description = dialog.querySelector<HTMLElement>("#overlaySub")!;
  description.hidden = !subtitle;
  description.textContent = subtitle;

  dialog.querySelector("#overlayWaves")!.textContent = `${wavesCleared} / ${waves}`;
  dialog.querySelector("#overlayCitadel")!.textContent =
    `${hp} / ${maxHp}`;
  dialog.querySelector("#overlayShellsLeft")!.textContent = MATCH_STAT_FORMAT.format(shells);
  const savings = dialog.querySelector<HTMLElement>("#overlaySavings")!;
  const reward = victory?.reward;
  savings.hidden = !reward;
  if (reward) {
    savings.textContent = tr("Saving shells…", "Guardando conchas…");
    void reward.then((result) => {
      if (signal.aborted) return;
      if (!result) {
        savings.textContent = tr("Shells could not be saved.", "Não foi possível guardar as conchas.");
        return;
      }
      const balance = MATCH_STAT_FORMAT.format(result.balance);
      const record = MATCH_STAT_FORMAT.format(result.best);
      const banked = MATCH_STAT_FORMAT.format(result.banked);
      savings.textContent = result.banked > 0 ? tr(`+${banked} shells saved · Total saved ${balance}`, `+${banked} conchas guardadas · Total ${balance}`) :
        tr(`Map record ${record} shells · Total saved ${balance}`, `Recorde do mapa ${record} conchas · Total ${balance}`);
    });
  }
  for (const [key, value] of Object.entries(stats) as [keyof MatchStats, number][]) {
    const cell = dialog.querySelector(`[data-match-stat="${key}"]`);
    if (cell) cell.textContent = MATCH_STAT_FORMAT.format(value);
  }

  const campaign = dialog.querySelector<HTMLAnchorElement>("#overlayLinkCampaign")!;
  const next = dialog.querySelector<HTMLButtonElement>("#overlayBtnNext")!;
  const retry = dialog.querySelector<HTMLButtonElement>("#overlayBtnRetry")!;
  const menu = dialog.querySelector<HTMLButtonElement>("#overlayBtnMenu")!;
  const builder = dialog.querySelector<HTMLButtonElement>("#overlayBtnMapBuilder")!;
  campaign.hidden = !tutorialComplete;
  next.hidden = !won || !nav.hasNextMap || !!nav.returnToDescent;
  menu.hidden = tutorialComplete;
  builder.hidden = !nav.returnToMapBuilder;
  builder.querySelector(".overlay-btn__label")!.textContent =
    won && nav.submitPlaytestVictory ? tr("Submit victory", "Enviar vitória") : tr("Back to Map Builder", "Voltar ao editor de mapas");
  retry.querySelector(".overlay-btn__label")!.textContent = won ? tr("Replay mission", "Jogar missão novamente") : tr("Retry mission", "Repetir missão");
  menu.querySelector(".overlay-btn__label")!.textContent = nav.returnToDescent ? tr("Return to the descent", "Voltar à descida") : tr("Main menu", "Menu principal");
  const primary = tutorialComplete ? campaign : !next.hidden ? next :
    won ? (builder.hidden ? menu : builder) : retry;
  const actions = [campaign, next, retry, menu, builder];
  for (const action of actions) {
    action.classList.toggle("overlay-btn--primary", action === primary);
  }
  const group = dialog.querySelector<HTMLElement>(".match-result__action-group")!;
  group.dataset.count = String(actions.filter((action) => !action.hidden).length);
  group.append(...actions.filter((action) => action !== primary), primary);
  dialog.showModal();
  dialog.scrollTop = 0;
  primary.focus({ preventScroll: true });
}
