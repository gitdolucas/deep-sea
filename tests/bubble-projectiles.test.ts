import { describe, expect, it } from "vitest";
import type { BubbleColumnFxEvent } from "../src/game/bubble-column-fx-events.js";
import {
  spawnBubbleVolley,
  spawnBubbleShot,
  tickBubbleProjectiles,
  type BubblePopFx,
} from "../src/game/bubble-projectiles.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { EconomyController } from "../src/game/economy-controller.js";
import type { TerrainRegion } from "../src/game/map-types.js";
import type { GridPos } from "../src/game/types.js";

function stationaryStoneclaw(id: string, position: GridPos): EnemyController {
  return new EnemyController({
    id, enemyType: "stoneclaw", pathId: "p", waypoints: [position],
    pathProgress: 0, hp: 40, maxHp: 40, speedMultiplier: 1,
  });
}

describe("bubble projectiles", () => {
  it.each([[1, 7.5], [2, 15], [3, 24.5]] as const)("balances sequential L%i damage to %d", (level, damage) => {
    const shot = spawnBubbleShot([0, 0], [1, 0], level, 0, new WeakSet());
    expect(shot.directDamage).toBe(damage);
    expect(shot.directDamagePrecision).toBe("exact");
    expect(shot.splash).toBe(level === 3 ? 15 : 0);
    if (level < 3) {
      const target = stationaryStoneclaw("target", [2, 0]);
      tickBubbleProjectiles([shot], 1, new Map([[target.id, target]]), new EconomyController({ shells: 0 }));
      expect(target.hp).toBe(40 - (damage - 2));
    }
  });

  it("fires up toward a high target using the explicit pitch rather than the unit aim tile", () => {
    const terrain: TerrainRegion[] = [{ position: [3, 0], size: [1, 1], height: 1 }];
    const target = stationaryStoneclaw("high", [3, 0]);
    const shot = spawnBubbleShot([0, 0], [1, 0], 1, 0, new WeakSet(), terrain, Math.atan2(1, 3));
    expect(shot.flight?.risePerTile).toBeCloseTo(1 / 3);
    tickBubbleProjectiles([shot], 1, new Map([[target.id, target]]), new EconomyController({ shells: 0 }));
    expect(target.hp).toBe(34.5);
  });

  it("does not allow sequential level-three splash to cross a cliff", () => {
    const terrain: TerrainRegion[] = [{ position: [1, 0], size: [1, 1], height: 1 }];
    const exposed = stationaryStoneclaw("before-wall", [0.05, 0.7]);
    const sheltered = stationaryStoneclaw("behind-wall", [1.502, 0]);
    const shot = spawnBubbleShot([0, 0], [1, 0], 3, 0, new WeakSet(), terrain, 0);
    const pops: BubblePopFx[] = [];
    tickBubbleProjectiles([shot], 1, new Map([[exposed.id, exposed], [sheltered.id, sheltered]]),
      new EconomyController({ shells: 0 }), pops);
    expect(pops[0]).toMatchObject({ gx: 0.5, height: 0.6, splash: true });
    expect(exposed.hp).toBeLessThan(40);
    expect(sheltered.hp).toBe(40);
  });

  it("stops a sequential shot at a ramp surface", () => {
    const terrain: TerrainRegion[] = [{ position: [1, 0], size: [1, 1], height: 0, slope: { axis: "x", endHeight: 1 } }];
    const shot = spawnBubbleShot([0, 0], [1, 0], 1, 0, new WeakSet(), terrain, 0);
    const pops: BubblePopFx[] = [];
    tickBubbleProjectiles([shot], 1, new Map(), new EconomyController({ shells: 0 }), pops);
    expect(pops[0]?.gx).toBeCloseTo(1.1);
    expect(pops[0]?.height).toBeCloseTo(0.6);
  });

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

  it("keeps flat-ground hits in the same order when terrain is out of the way", () => {
    const first = stationaryStoneclaw("first", [1.9, 0]);
    const second = stationaryStoneclaw("second", [1.5, 0]);
    const enemies = new Map([[first.id, first], [second.id, second]]);
    const terrain: TerrainRegion[] = [{ position: [1, 2], size: [2, 1], height: 2 }];
    const center = spawnBubbleVolley([0, 0], [3, 0], 1, 0, terrain)[1]!;

    tickBubbleProjectiles([center], 0.3, enemies, new EconomyController({ shells: 0 }));
    expect(first.hp).toBe(17);
    expect(second.hp).toBe(40);
  });

  it("resolves the nearest contact beside a solid rock", () => {
    const first = stationaryStoneclaw("first", [1.9, 0]);
    const nearer = stationaryStoneclaw("nearer", [1.5, 0]);
    const enemies = new Map([[first.id, first], [nearer.id, nearer]]);
    const terrain: TerrainRegion[] = [{ position: [1, 1], size: [1, 1], height: 2, rock: true }];
    const center = spawnBubbleVolley([0, 0], [3, 0], 1, 0, terrain)[1]!;

    tickBubbleProjectiles([center], 0.3, enemies, new EconomyController({ shells: 0 }));
    expect(first.hp).toBe(40);
    expect(nearer.hp).toBe(17);
  });

  it("bursts a spread pellet on the cliff while a clear pellet reaches the target", () => {
    const terrain: TerrainRegion[] = [{ position: [2, 1], size: [1, 1], height: 1 }];
    const stoneclaw = stationaryStoneclaw("on-route", [3, 0]);
    const enemies = new Map([[stoneclaw.id, stoneclaw]]);
    const shells = new EconomyController({ shells: 0 });
    const bubbles = spawnBubbleVolley([0, 0], [3, 0], 1, 0, terrain);
    const pops: BubblePopFx[] = [];
    const columns: BubbleColumnFxEvent[] = [];

    tickBubbleProjectiles(bubbles, 1, enemies, shells, pops, columns);
    const cliffPop = pops.find((pop) => pop.height !== undefined)!;
    expect(cliffPop.gx).toBeCloseTo(1.5);
    expect(cliffPop.gz).toBeGreaterThan(0.5);
    expect(cliffPop.height).toBeCloseTo(0.6);
    expect(columns.find((column) => column.height === cliffPop.height)?.to?.[0]).toBeLessThan(cliffPop.gx);
    expect(stoneclaw.hp).toBe(17);
    expect(bubbles).toHaveLength(0);
  });

  it("bursts at the intersection with a ramp surface", () => {
    const terrain: TerrainRegion[] = [
      { position: [1, 0], size: [1, 1], height: 0, slope: { axis: "x", endHeight: 1 } },
    ];
    const [center] = spawnBubbleVolley([0, 0], [3, 0], 1, 0, terrain).slice(1, 2);
    const pops: BubblePopFx[] = [];
    tickBubbleProjectiles([center!], 1, new Map(), new EconomyController({ shells: 0 }), pops);
    expect(pops).toHaveLength(1);
    expect(pops[0]?.gx).toBeCloseTo(1.1);
    expect(pops[0]?.height).toBeCloseTo(0.6);
  });

  it("keeps a level-three cliff burst on the exposed side of the wall", () => {
    const terrain: TerrainRegion[] = [{ position: [1, 0], size: [1, 1], height: 1 }];
    const exposed = stationaryStoneclaw("before-wall", [0.05, 0.7]);
    const sheltered = stationaryStoneclaw("behind-wall", [1.502, 0]);
    const enemies = new Map([[exposed.id, exposed], [sheltered.id, sheltered]]);
    const center = spawnBubbleVolley([0, 0], [3, 0], 3, 0, terrain)[3]!;
    const pops: BubblePopFx[] = [];
    tickBubbleProjectiles([center], 1, enemies, new EconomyController({ shells: 0 }), pops);
    expect(pops[0]).toMatchObject({ gx: 0.5, height: 0.6, splash: true });
    expect(exposed.hp).toBeLessThan(40);
    expect(sheltered.hp).toBe(40);
  });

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
