import { ENEMY_ARMOR_HP_FRACTION, ENEMY_BASE_MAX_HP, ENEMY_GLOBAL_STRENGTH_MULT } from "./enemy-stats.js";
import type { WaveGroupDefinition } from "./map-types.js";
import type { EnemyTypeKey } from "./types.js";

export const ENEMY_VARIANT_KEYS = ["standard", "swift", "guard", "heavy"] as const;
export type EnemyVariantKey = (typeof ENEMY_VARIANT_KEYS)[number];

type EnemyVariantProfile = {
  name: string;
  hp: number;
  shield: number;
  speed: number;
  color?: string;
  visualScale?: number;
};

export const ENEMY_VARIANTS: Record<EnemyTypeKey, Record<EnemyVariantKey, EnemyVariantProfile>> = {
  stoneclaw: {
    standard: { name: "Stoneclaw", hp: 1, shield: 0, speed: 1 },
    swift: { name: "Skitterclaw", hp: 0.78, shield: 0.18, speed: 1.24, color: "#44e5c4", visualScale: 0.93 },
    guard: { name: "Bastion Claw", hp: 1, shield: 0.82, speed: 0.84, color: "#efc45b", visualScale: 1.03 },
    heavy: { name: "Crag Crusher", hp: 1.28, shield: 0.4, speed: 0.91, color: "#d17ef3", visualScale: 1.09 },
  },
  razoreel: {
    standard: { name: "Razoreel", hp: 1, shield: 0, speed: 1 },
    swift: { name: "Needlefin", hp: 0.76, shield: 0.12, speed: 1.22, color: "#32dfff", visualScale: 0.93 },
    guard: { name: "Gilded Warden", hp: 0.95, shield: 0.68, speed: 0.86, color: "#f6c85d", visualScale: 1.03 },
    heavy: { name: "Riptide Eel", hp: 1.23, shield: 0.34, speed: 1.04, color: "#fc819d", visualScale: 1.09 },
  },
  abyssal_colossus: {
    standard: { name: "Abyssal Colossus", hp: 1, shield: 0, speed: 1 },
    swift: { name: "Rift Strider", hp: 0.8, shield: 0.2, speed: 1.2, color: "#65e4a2", visualScale: 0.93 },
    guard: { name: "Obsidian Bulwark", hp: 0.97, shield: 0.84, speed: 0.84, color: "#eaaa56", visualScale: 1.03 },
    heavy: { name: "Murk Leviathan", hp: 1.25, shield: 0.43, speed: 0.92, color: "#b195ff", visualScale: 1.09 },
  },
};

export function enemyShieldRatio(group: {
  enemyType: EnemyTypeKey;
  variant?: EnemyVariantKey;
  armored?: boolean;
}): number {
  if (group.armored !== undefined) return group.armored ? ENEMY_ARMOR_HP_FRACTION : 0;
  return ENEMY_VARIANTS[group.enemyType][group.variant ?? "standard"].shield;
}

/** Actual spawn values after applying both wave and variant modifiers. */
export function enemySpawnStats(group: WaveGroupDefinition) {
  const baseHp = ENEMY_BASE_MAX_HP[group.enemyType];
  const variant = ENEMY_VARIANTS[group.enemyType][group.variant ?? "standard"];
  const maxHp = Math.max(
    1,
    Math.floor(baseHp * ENEMY_GLOBAL_STRENGTH_MULT * group.hpMultiplier * variant.hp),
  );
  return {
    maxHp,
    maxArmorHp: Math.ceil(maxHp * enemyShieldRatio(group)),
    speedMultiplier: group.speedMultiplier * variant.speed,
  };
}
