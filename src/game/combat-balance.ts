/**
 * Combat numbers from docs/combat.md (single source for balance tables).
 */
import type { DefenseLevel, DefenseTypeKey } from "./types.js";

/** L3 Vibration DoT per pulse (`EnemyController.tickDamageOverTime`). */
export const VIBRATION_DOT_DAMAGE_PER_TICK = 2;
export const VIBRATION_DOT_TICK = 0.5;
export const VIBRATION_DOT_LINGER_SEC = 1;

/** One gong strike sends two expanding waves, followed by a long recovery. */
export const VIBRATION_PULSE = {
  cycleSec: 5,
  stompSec: 36 / 30,
  travelSec: 0.96,
  echoDelaySec: 0.72,
  startRadius: 0.53,
  contactMargin: 0.32,
  verticalReach: 1,
} as const;

/** Breakable armor HP removed by each wave contact. */
export const VIBRATION_ARMOR_DAMAGE: Readonly<Record<DefenseLevel, number>> = { 1: 4, 2: 6, 3: 8 };

export const TIDEHEART_HITS_PER_DAMAGE_STACK = 5;
export const TIDEHEART_DAMAGE_BONUS_PER_STACK = 0.005;

export function tideheartDamageBonusForHits(hits: number): number {
  return Math.floor(hits / TIDEHEART_HITS_PER_DAMAGE_STACK) * TIDEHEART_DAMAGE_BONUS_PER_STACK;
}

/** Direct hit / beam tick damage before armor (0 = utility-only tick). */
export const DIRECT_DAMAGE: Record<DefenseTypeKey, Record<DefenseLevel, number>> =
  {
    tideheart_laser: { 1: 2, 2: 3, 3: 3 },
    bubble_shotgun: { 1: 25, 2: 30, 3: 35 },
    vibration_zone: { 1: 0, 2: 0, 3: VIBRATION_DOT_DAMAGE_PER_TICK },
    /** Full damage in the impact tile. Neighboring tiles take splash damage. */
    current_cannon: { 1: 12, 2: 19, 3: 28 },
    ink_veil: { 1: 0, 2: 0, 3: 0 },
    /** L1 tuned vs scaled Stoneclaw HP (12×ENEMY_GLOBAL_STRENGTH_MULT): ~3.5 primary hits to kill. */
    arc_spine: { 1: 12, 2: 15, 3: 18 },
  };

/** Ten-shot experimental burst: same unmitigated direct damage per cycle as the spread volley. */
export const BUBBLE_BURST_DIRECT_DAMAGE: Readonly<Record<DefenseLevel, number>> = {
  1: 7.5,
  2: 15,
  3: 24.5,
};

/** Bubble L3 extra splash damage (docs/combat.md §4). */
export const BUBBLE_SPLASH_L3 = 15;

const BUBBLE_SHOTGUN_COOLDOWN_SEC = { 1: 1.875, 2: 1.375, 3: 0.9375 };
const CANNON_COOLDOWN_MULTIPLIER = 2;

/** Cooldown between “shots” or aura pulses (docs/combat.md §2). */
export const FIRE_COOLDOWN_SEC: Record<DefenseTypeKey, Record<DefenseLevel, number>> =
  {
    tideheart_laser: { 1: 0.1, 2: 0.1, 3: 0.08 },
    bubble_shotgun: BUBBLE_SHOTGUN_COOLDOWN_SEC,
    vibration_zone: { 1: VIBRATION_PULSE.cycleSec, 2: VIBRATION_PULSE.cycleSec, 3: VIBRATION_PULSE.cycleSec },
    current_cannon: {
      1: BUBBLE_SHOTGUN_COOLDOWN_SEC[1] * CANNON_COOLDOWN_MULTIPLIER,
      2: BUBBLE_SHOTGUN_COOLDOWN_SEC[2] * CANNON_COOLDOWN_MULTIPLIER,
      3: BUBBLE_SHOTGUN_COOLDOWN_SEC[3] * CANNON_COOLDOWN_MULTIPLIER,
    },
    ink_veil: { 1: 3.0, 2: 3.0, 3: 3.0 },
    /** −15% vs docs/combat.md table (faster fire rate). */
    arc_spine: { 1: 1.275, 2: 1.02, 3: 0.85 },
  };

/** Vibration slow fraction (0–1) by level. */
export const VIBRATION_SLOW: Record<DefenseLevel, number> = {
  1: 0.3,
  2: 0.4,
  3: 0.5,
};

/** Ink blind: citadel damage multiplier (1 - reduction from doc). L1 30% reduction → 0.7 */
export const INK_CITADEL_DAMAGE_MULT: Record<DefenseLevel, number> = {
  1: 0.7,
  2: 0.5,
  3: 0.3,
};

export const INK_ARMOR_SHRED_L3 = 5;

/** Arc Spine L3 burn: damage per tick and total duration (refreshes on hit). */
export const ARC_BURN_DAMAGE_PER_TICK = 2;
export const ARC_BURN_TICK_INTERVAL = 0.5;
export const ARC_BURN_DURATION = 3;

/** Circular impact and suspension timing from the Pressure Nautilus VFX sketchbook. */
export const CANNON_FIELD = {
  1: { radiusTiles: 1.50, durationSec: 1.30, vortices: 5, vortexWidthScale: 1, vortexHeightScale: 1, orbitTurnsPerSec: 0.36, particles: 40 },
  2: { radiusTiles: 2.00, durationSec: 1.65, vortices: 2, vortexWidthScale: 1.55, vortexHeightScale: 1.5, orbitTurnsPerSec: 0.42, particles: 58 },
  3: { radiusTiles: 2.50, durationSec: 1.95, vortices: 3, vortexWidthScale: 2, vortexHeightScale: 2, orbitTurnsPerSec: 0.48, particles: 74 },
} as const;
export const CANNON_FIELD_FADE_SEC = 0.18;
export const CANNON_LIFT_RISE_SEC = 0.23;
export const CANNON_LIFT_FALL_SEC = 0.42;

/** Splash uses this fraction of the tower’s direct hit raw damage (before armor). */
export const CANNON_SPLASH_DAMAGE_FRAC = 0.5;

/** Bubble projectile speed (tiles / sec). */
export const BUBBLE_PROJECTILE_SPEED = 6;

/** Launch angle and muzzle marker offsets from the Pressure Nautilus GLBs. */
export const CANNON_LAUNCH_ANGLE_RAD = 42 * Math.PI / 180;
export const CANNON_ARC_GRAVITY = 18;
export const CANNON_MUZZLE: Record<DefenseLevel, { forward: number; height: number }> = {
  1: { forward: 0.56, height: 0.74 },
  2: { forward: 0.58, height: 0.82 },
  3: { forward: 0.60, height: 0.91 },
};

export const INK_BLIND_LINGER_SEC = 0.5;

const BASE_ATTACK_RANGE: Record<Exclude<DefenseTypeKey, "arc_spine">, number> = {
  tideheart_laser: 5,
  bubble_shotgun: 4,
  vibration_zone: 2,
  current_cannon: 3,
  ink_veil: 4,
};

/** Engagement radius in tiles (Arc Spine +25% vs doc baseline L1=3/L2+=4; others provisional). */
export function attackRangeTiles(
  type: DefenseTypeKey,
  level: DefenseLevel,
): number {
  if (type === "arc_spine") return level === 1 ? 3.75 : 5;
  return BASE_ATTACK_RANGE[type] + (level - 1);
}

/** Ink Veil extends slightly past the nominal radius to cover nearby path cells. */
export const AURA_RADIUS_MARGIN_TILES = 0.5;

export function auraRadiusTiles(
  type: "vibration_zone" | "ink_veil",
  level: DefenseLevel,
): number {
  const radius = attackRangeTiles(type, level);
  return type === "ink_veil" ? radius + AURA_RADIUS_MARGIN_TILES : radius;
}
