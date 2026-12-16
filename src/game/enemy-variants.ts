import { ENEMY_ARMOR_HP_FRACTION, ENEMY_BASE_MAX_HP, ENEMY_GLOBAL_STRENGTH_MULT } from "./enemy-stats.js";
import type { WaveGroupDefinition } from "./map-types.js";
import type { EnemyTypeKey } from "./types.js";

export const ENEMY_VARIANT_KEYS = ["standard", "swift", "guard", "heavy"] as const;
export type EnemyVariantKey = (typeof ENEMY_VARIANT_KEYS)[number];
export type EnemyVariantSkin = { color: string; accent: string; glow: string };

type EnemyVariantProfile = {
  name: string;
  hp: number;
  shield: number;
  speed: number;
  skin?: EnemyVariantSkin;
  visualScale?: number;
};

const COLOSSUS_VARIANTS: Record<EnemyVariantKey, EnemyVariantProfile> = {
  standard: { name: "Abyssal Colossus", hp: 1, shield: 0, speed: 1 },
  swift: { name: "Rift Strider", hp: 0.8, shield: 0.2, speed: 1.2, skin: { color: "#15e4cb", accent: "#fc735f", glow: "#a7fff1" }, visualScale: 0.93 },
  guard: { name: "Obsidian Bulwark", hp: 0.97, shield: 0.84, speed: 0.84, skin: { color: "#454952", accent: "#e8ae43", glow: "#ffb342" }, visualScale: 1.03 },
  heavy: { name: "Murk Leviathan", hp: 1.25, shield: 0.43, speed: 0.92, skin: { color: "#ff222d", accent: "#f5d5a5", glow: "#ffac70" }, visualScale: 1.09 },
};

function pirateVariants(name: string): Record<EnemyVariantKey, EnemyVariantProfile> {
  const profile = (variant: EnemyVariantKey, label: string): EnemyVariantProfile => {
    const { hp, shield, speed, visualScale } = COLOSSUS_VARIANTS[variant];
    return { name: label, hp, shield, speed, visualScale };
  };
  return {
    standard: profile("standard", name),
    swift: profile("swift", `Swift ${name}`),
    guard: profile("guard", `${name} Guardian`),
    heavy: profile("heavy", `Heavy ${name}`),
  };
}

export const ENEMY_VARIANTS: Record<EnemyTypeKey, Record<EnemyVariantKey, EnemyVariantProfile>> = {
  stoneclaw: {
    standard: { name: "Stoneclaw", hp: 1, shield: 0, speed: 1 },
    swift: { name: "Skitterclaw", hp: 0.78, shield: 0.18, speed: 1.24, skin: { color: "#69ee24", accent: "#8246c4", glow: "#c5ff83" }, visualScale: 0.93 },
    guard: { name: "Bastion Claw", hp: 1, shield: 0.82, speed: 0.84, skin: { color: "#ffe31d", accent: "#314775", glow: "#fff3a3" }, visualScale: 1.03 },
    heavy: { name: "Crag Crusher", hp: 1.28, shield: 0.4, speed: 0.91, skin: { color: "#3070ff", accent: "#ff9d49", glow: "#94d5ff" }, visualScale: 1.09 },
  },
  razoreel: {
    standard: { name: "Razoreel", hp: 1, shield: 0, speed: 1 },
    swift: { name: "Needlefin", hp: 0.76, shield: 0.12, speed: 1.22, skin: { color: "#fffcf2", accent: "#1d6dbe", glow: "#e6faff" }, visualScale: 0.93 },
    guard: { name: "Gilded Warden", hp: 0.95, shield: 0.68, speed: 0.86, skin: { color: "#ff8617", accent: "#1d8786", glow: "#ffd08a" }, visualScale: 1.03 },
    heavy: { name: "Riptide Eel", hp: 1.23, shield: 0.34, speed: 1.04, skin: { color: "#f6339c", accent: "#56e4be", glow: "#ffb2dc" }, visualScale: 1.09 },
  },
  abyssal_colossus: COLOSSUS_VARIANTS,
  skeleton_corsair: pirateVariants("Skeleton Corsair"),
  abyssal_captain: pirateVariants("Abyssal Captain"),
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
export function enemySpawnStats(group: Pick<WaveGroupDefinition,
  "enemyType" | "variant" | "armored" | "hpMultiplier" | "speedMultiplier"
>) {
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
