import type { EnemyVariantKey } from "./enemy-variants.js";

/** Grid cell on the ocean floor (see docs/map-schema.md). */
export type GridPos = readonly [x: number, z: number];

export type DefenseTypeKey =
  | "tideheart_laser"
  | "bubble_shotgun"
  | "vibration_zone"
  | "current_cannon"
  | "ink_veil"
  | "arc_spine";

export type TargetMode =
  | "first"
  | "last"
  | "strongest"
  | "weakest"
  | "closest";

export const ENEMY_TYPE_KEYS = [
  "stoneclaw",
  "razoreel",
  "abyssal_colossus",
  "skeleton_corsair",
  "abyssal_captain",
] as const;

export type EnemyTypeKey = (typeof ENEMY_TYPE_KEYS)[number];

export type DefenseLevel = 1 | 2 | 3;

export interface DefenseSnapshot {
  id: string;
  type: DefenseTypeKey;
  position: GridPos;
  /** Logical terrain floor index. Flat maps default to zero. */
  elevation?: number;
  level: DefenseLevel;
  targetMode: TargetMode;
}

export interface EnemyInstanceInput {
  id: string;
  entranceId?: string;
  enemyType: EnemyTypeKey;
  variant?: EnemyVariantKey;
  pathId: string;
  waypoints: readonly GridPos[];
  pathProgress: number;
  /** Logical terrain floor index, excluding temporary airborne effects. */
  elevation?: number;
  hp: number;
  maxHp: number;
  maxArmorHp?: number;
  speedMultiplier: number;
}

/** Matches `saveState.shells` / `saveState.totalShellsEarned` in docs/map-schema.md. */
export interface EconomySnapshot {
  shells: number;
  totalShellsEarned: number;
}
