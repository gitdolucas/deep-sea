import type { EnemyTypeKey } from "../game/types.js";
import { ENEMY_VARIANTS, type EnemyVariantKey } from "../game/enemy-variants.js";

export function enemyPortraitSrc(
  type: EnemyTypeKey,
  armored: boolean,
  variant: EnemyVariantKey = "standard",
): string {
  const slug = type.replaceAll("_", "-");
  const armor = armored ? "-armored" : "";
  return !ENEMY_VARIANTS[type][variant].skin
    ? `/assets/enemies/${slug}${armor}.png`
    : `/assets/enemies/${slug}-${variant}${armor}.webp`;
}

export function setEnemyPortrait(
  image: HTMLImageElement,
  type: EnemyTypeKey,
  armored: boolean,
  variant: EnemyVariantKey = "standard",
): string {
  image.src = enemyPortraitSrc(type, armored, variant);
  return ENEMY_VARIANTS[type][variant].name;
}
