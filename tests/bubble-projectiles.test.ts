import { describe, expect, it } from "vitest";
import type { BubbleColumnFxEvent } from "../src/game/bubble-column-fx-events.js";
import {
  spawnBubbleVolley,
  spawnBubbleShot,
  tickBubbleProjectiles,
} from "../src/game/bubble-projectiles.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { EconomyController } from "../src/game/economy-controller.js";

describe("bubble projectiles", () => {
  it("spawns 3 / 5 / 7 bubbles per docs tier spread", () => {
    expect(spawnBubbleVolley([0, 0], [1, 0], 1).length).toBe(3);
    expect(spawnBubbleVolley([0, 0], [1, 0], 2).length).toBe(5);
    expect(spawnBubbleVolley([0, 0], [1, 0], 3).length).toBe(7);
  });

  it.each([[1, 7.5, 25], [2, 15, 30], [3, 24.5, 35]] as const)(
    "balances L%i burst to %f per bubble while preserving %i for spread",
    (level, burstDamage, spreadDamage) => {
      const shot = spawnBubbleShot([0, 0], [1, 0], level, 1, new WeakSet());
      const volley = spawnBubbleVolley([0, 0], [1, 0], level);
      expect(shot.directDamage).toBe(burstDamage);
      expect(shot.directDamage * 10).toBe(spreadDamage * volley.length);
      expect(volley.every(p => p.directDamage === spreadDamage)).toBe(true);
      expect(shot.splash).toBe(level === 3 ? 15 : 0);

      const target = new EnemyController({
        id: "target", enemyType: "stoneclaw", pathId: "p",
        waypoints: [[1, 0], [10, 0]], pathProgress: 0,
        hp: 100, maxHp: 100, speedMultiplier: 1,
      });
      tickBubbleProjectiles([shot], 1, new Map([[target.id, target]]), new EconomyController({ shells: 0 }));
      expect(target.hp).toBe(100 - (burstDamage - target.effectiveArmorValue()));
    },
  );

  it.each([[1, 4], [2, 5], [3, 6]] as const)(
    "moves level %i bubbles at 6 tiles/sec up to %i tiles",
    (level, range) => {
      const volley = spawnBubbleVolley([2, 3], [9, 8], level);
      const active = [...volley];
      const enemies = new Map<string, EnemyController>();
      const economy = new EconomyController({ shells: 0 });

      tickBubbleProjectiles(active, 0.5, enemies, economy);
      expect(active).toHaveLength(volley.length);
      for (const bubble of active) {
        expect(Math.hypot(bubble.gx - 2, bubble.gz - 3)).toBeCloseTo(3);
      }

      tickBubbleProjectiles(active, 1, enemies, economy);
      expect(active).toHaveLength(0);
      for (const bubble of volley) {
        expect(Math.hypot(bubble.gx - 2, bubble.gz - 3)).toBeCloseTo(range);
      }
    },
  );

  it("emits pop FX when a bubble connects", () => {
    const stoneclaw = new EnemyController({
      id: "claw1",
      enemyType: "stoneclaw",
      pathId: "p",
      waypoints: [
        [0, 0],
        [10, 0],
      ],
      pathProgress: 0.1,
      hp: 40,
      maxHp: 40,
      speedMultiplier: 1,
    });
    const enemies = new Map([[stoneclaw.id, stoneclaw]]);
    const economy = new EconomyController({ shells: 0 });
    const pops: { gx: number; gz: number; splash: boolean }[] = [];
    const projs = spawnBubbleVolley([0, 0], [8, 0], 1);
    const columns: BubbleColumnFxEvent[] = [];
    tickBubbleProjectiles(projs, 0.45, enemies, economy, pops, columns);
    expect(pops.length).toBeGreaterThanOrEqual(1);
    expect(pops[0]).toMatchObject({ splash: false });
    expect(columns.length).toBeGreaterThanOrEqual(1);
    expect(columns[0]).toMatchObject({
      preset: "bubble_shotgun_impact",
      axis: "segment",
      splash: false,
    });
    expect(columns[0]!.to).toBeDefined();
  });

  it.each([[3, 17], [4, 17], [4.1, 40]])(
    "clips the last flight segment with a Stoneclaw at %d tiles",
    (x, expectedHp) => {
      const stoneclaw = new EnemyController({
        id: "claw1",
        enemyType: "stoneclaw",
        pathId: "p",
        waypoints: [
          [x, 0],
          [10, 0],
        ],
        pathProgress: 0,
        hp: 40,
        maxHp: 40,
        speedMultiplier: 1,
      });

      const enemies = new Map([[stoneclaw.id, stoneclaw]]);
      const economy = new EconomyController({ shells: 0 });
      const projs = spawnBubbleVolley([0, 0], [8, 0], 1);
      tickBubbleProjectiles(projs, 1, enemies, economy);
      expect(stoneclaw.hp).toBe(expectedHp);
      expect(projs).toHaveLength(0);
    },
  );
});
