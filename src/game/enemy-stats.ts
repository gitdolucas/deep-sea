import type { EnemyTypeKey } from "./types.js";

/**
 * Scales spawn HP and citadel leak damage for all enemy types.
 * Flat damage reduction stays at baseline so per-hit damage stays comparable to design docs.
 */
export const ENEMY_GLOBAL_STRENGTH_MULT = 3;

/** Armor HP for an armored wave group, as a fraction of each enemy's scaled max HP. */
export const ENEMY_ARMOR_HP_FRACTION = 1;

/** Movement bonus after breakable armor is destroyed. */
export const ENRAGED_ENEMY_SPEED_MULT = 1.005;

/** Razoreels coast to a stop when dazed and gradually swim back to full speed. */
export const RAZOREEL_STUN_MOTION = { brakeSec: 0.28, recoverySec: 0.34 } as const;

/** Citadel damage bonus for enemies spawned with armor, even after it breaks. */
export const ARMORED_ENEMY_LEAK_DAMAGE_MULT = 1.5;

const COLOSSUS_BASE_MAX_HP = 600;
const PIRATE_BASE_MAX_HP = COLOSSUS_BASE_MAX_HP / 2;

/** Baseline tuning until per-enemy doc stats are wired. */
export const ENEMY_BASE_MAX_HP: Record<EnemyTypeKey, number> = {
  stoneclaw: 12,
  razoreel: 28,
  abyssal_colossus: COLOSSUS_BASE_MAX_HP,
  skeleton_corsair: PIRATE_BASE_MAX_HP,
  abyssal_captain: PIRATE_BASE_MAX_HP,
};

export const ENEMY_BASE_SPEED_TILES_PER_SEC: Record<EnemyTypeKey, number> = {
  stoneclaw: 1.5,
  razoreel: 2.2,
  abyssal_colossus: 0.35,
  skeleton_corsair: 0.72,
  abyssal_captain: 0.5,
};

/** Seconds of emergence before a wave enemy joins the path and combat. */
export const ENEMY_ENTRANCE_SECONDS: Readonly<Record<EnemyTypeKey, number>> = {
  stoneclaw: 1.25,
  razoreel: 3.25,
  abyssal_colossus: 5,
  skeleton_corsair: 2,
  abyssal_captain: 2.5,
};

export const ENEMY_LEAK_DAMAGE: Record<EnemyTypeKey, number> = {
  stoneclaw: 1,
  razoreel: 2,
  abyssal_colossus: 5,
  skeleton_corsair: 3,
  abyssal_captain: 3,
};

/** Armor subtracted before damage floor (docs/prd-mvp.md Stoneclaw = 2). */
export const ENEMY_ARMOR: Record<EnemyTypeKey, number> = {
  stoneclaw: 2,
  razoreel: 0,
  abyssal_colossus: 0,
  skeleton_corsair: 0,
  abyssal_captain: 0,
};
