import type { EnemyController } from "./enemy-controller.js";

export function damageAfterArmorEffective(
  enemy: EnemyController,
  rawDamage: number,
  precision: "floor" | "exact" = "floor",
): number {
  const armor = enemy.effectiveArmorValue();
  return Math.max(1, (precision === "exact" ? rawDamage : Math.floor(rawDamage)) - armor);
}
