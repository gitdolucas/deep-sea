import { describe, expect, it } from "vitest";
import { EnemyController } from "../src/game/enemy-controller.js";
import { applyCurrentCannonImpact } from "../src/game/damage-resolver.js";
import { EconomyController } from "../src/game/economy-controller.js";
import { damageAfterArmorEffective } from "../src/game/combat-damage.js";
import type { EnemyTypeKey, GridPos } from "../src/game/types.js";

function enemyAt(id: string, [x, z]: GridPos, enemyType: EnemyTypeKey = "stoneclaw") {
  return new EnemyController({
    id,
    enemyType,
    pathId: id,
    waypoints: [[x, z], [x + 4, z]],
    pathProgress: 0,
    hp: 80,
    maxHp: 80,
    speedMultiplier: 1,
  });
}

describe("Current Cannon splash", () => {
  it.each([
    { level: 1, centerDamage: 12 },
    { level: 2, centerDamage: 19 },
    { level: 3, centerDamage: 28 },
  ] as const)("damages and lifts enemies inside the circular blast at L$level", ({ level, centerDamage }) => {
    const radius = [0, 1.50, 2.00, 2.50][level]!;
    const primary = enemyAt("primary", [5.15, 4.91]);
    const sameTile = enemyAt("same-tile", [4.7, 5.3]);
    const neighbors = [
      enemyAt("edge", [5.15 + radius - 0.001, 4.91]),
      enemyAt("nw", [4.25, 4.1]),
      enemyAt("s", [5, 6]),
    ];
    const colossus = enemyAt("colossus", [5.95, 5.7], "abyssal_colossus");
    const outside = enemyAt("outside", [5.15 + radius + 0.001, 4.91]);
    const enemies = new Map(
      [sameTile, ...neighbors, colossus, outside, primary].map((enemy) => [enemy.id, enemy]),
    );

    const result = applyCurrentCannonImpact(
      { enemies, economy: new EconomyController({ shells: 0 }), targeting: { castlePosition: [10, 5] } },
      { id: "cannon", type: "current_cannon", position: [2, 5], level, targetMode: "first" },
      primary.id,
    );

    const splashDamage = Math.floor(centerDamage / 2);
    expect(result?.cannonBlast).toEqual({ gx: 5.15, gz: 4.91, level });
    expect(result?.chainLightningVfx).toBe(false);
    expect(result?.hits[0]?.enemyId).toBe(primary.id);
    expect(result?.hits).toHaveLength(6);
    for (const enemy of [primary, sameTile, ...neighbors, colossus]) {
      const raw = enemy === primary || enemy === sameTile ? centerDamage : splashDamage;
      expect(enemy.hp).toBe(80 - damageAfterArmorEffective(enemy, raw));
      enemy.tickMovement(0.05);
      expect(enemy.getPathProgress()).toBe(0);
      expect(enemy.getCannonLiftYOffset()).toBeGreaterThan(0);
    }
    expect(outside.hp).toBe(80);
    outside.tickMovement(0.05);
    expect(outside.getPathProgress()).toBeGreaterThan(0);
    expect(outside.getCannonLiftYOffset()).toBe(0);
  });
});
