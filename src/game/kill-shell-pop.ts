import type { EnemyTypeKey } from "./types.js";
import type { EnemyVariantKey } from "./enemy-variants.js";

/** Grid position + shells credited when an enemy dies (for HUD float above corpse). */
export type KillShellPop = {
  gx: number;
  gz: number;
  shells: number;
};

/** Render event for a fatal hit, including kills before an enemy's first draw. */
export type EnemyKill = KillShellPop & {
  enemyId: string;
  entranceId?: string;
  enemyType: EnemyTypeKey;
  variant?: EnemyVariantKey;
  armored?: boolean;
  direction: { dx: number; dz: number };
};
