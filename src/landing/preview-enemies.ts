import type { EnemyTypeKey } from "../game/types.js";

export const previewEnemyTypes = ["stoneclaw", "razoreel", "abyssal_colossus"] as const satisfies readonly EnemyTypeKey[];

export type PreviewEnemyType = (typeof previewEnemyTypes)[number];
