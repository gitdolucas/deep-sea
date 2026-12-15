import type { WaveGroupDefinition } from "./map-types.js";
import type { EnemyTypeKey } from "./types.js";
import { ENEMY_BASE_SPEED_TILES_PER_SEC } from "./enemy-stats.js";
import { enemySpawnStats, type EnemyVariantKey } from "./enemy-variants.js";

export type EnemyStatRange = readonly [min: number, max: number];

export interface EnemyVariantCount {
  type: EnemyTypeKey;
  armored: boolean;
  variant?: EnemyVariantKey;
  count: number;
  hp: EnemyStatRange;
  shield: EnemyStatRange;
  speed: EnemyStatRange;
}

function includeValue([min, max]: EnemyStatRange, value: number): EnemyStatRange {
  return [Math.min(min, value), Math.max(max, value)];
}

/** Counts enemies and summarizes their spawn stats in order of first appearance. */
export function countEnemyVariants(groups: Iterable<WaveGroupDefinition>): EnemyVariantCount[] {
  const variants = new Map<string, EnemyVariantCount>();
  for (const group of groups) {
    const { maxHp, maxArmorHp, speedMultiplier } = enemySpawnStats(group);
    const speed = ENEMY_BASE_SPEED_TILES_PER_SEC[group.enemyType] * speedMultiplier;
    const armored = maxArmorHp > 0;
    const skin = group.variant ?? "standard";
    const key = `${group.enemyType}:${skin}:${armored}`;
    const variant = variants.get(key);
    if (variant) {
      variant.count += group.count;
      variant.hp = includeValue(variant.hp, maxHp);
      variant.shield = includeValue(variant.shield, maxArmorHp);
      variant.speed = includeValue(variant.speed, speed);
    } else {
      variants.set(key, {
        type: group.enemyType,
        armored,
        count: group.count,
        hp: [maxHp, maxHp],
        shield: [maxArmorHp, maxArmorHp],
        speed: [speed, speed],
        ...(skin !== "standard" && { variant: skin }),
      });
    }
  }
  return [...variants.values()];
}
