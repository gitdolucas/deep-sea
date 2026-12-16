import { describe, expect, it } from "vitest";
import { MapController } from "../src/game/map-controller.js";
import { spawnEnemyFromWaveGroup } from "../src/game/enemy-spawner.js";
import { ENEMY_VARIANT_KEYS } from "../src/game/enemy-variants.js";
import type { MapDocument } from "../src/game/map-types.js";

function tinyMap(): MapDocument {
  return {
    id: "t",
    name: "t",
    difficulty: "normal",
    gridSize: [6, 6],
    castle: { position: [3, 5], hp: 20, size: [1, 1] },
    spawnPoints: [{ id: "s1", position: [0, 0], pathIds: ["p1"] }],
    paths: [
      {
        id: "p1",
        waypoints: [
          [0, 0],
          [3, 5],
        ],
      },
    ],
    defenses: [],
    waves: [],
    decorations: [],
  };
}

describe("spawnEnemyFromWaveGroup", () => {
  it("returns null when path or spawn is invalid", () => {
    const map = new MapController(tinyMap());
    const bad = spawnEnemyFromWaveGroup(
      {
        enemyType: "stoneclaw",
        count: 1,
        spawnId: "missing",
        pathId: "p1",
        interval: 0,
        delay: 0,
        hpMultiplier: 1,
        speedMultiplier: 1,
      },
      map,
      "e1",
    );
    expect(bad).toBeNull();
  });

  it("creates enemy at path start with scaled HP", () => {
    const map = new MapController(tinyMap());
    const e = spawnEnemyFromWaveGroup(
      {
        enemyType: "stoneclaw",
        count: 1,
        spawnId: "s1",
        pathId: "p1",
        interval: 0,
        delay: 0,
        hpMultiplier: 2,
        speedMultiplier: 1,
      },
      map,
      "e1",
    );
    expect(e).not.toBeNull();
    expect(e!.maxHp).toBe(72);
    expect(e!.maxArmorHp).toBe(0);
    expect(e!.getPathProgress()).toBe(0);
  });

  it.each(ENEMY_VARIANT_KEYS)("spawns both pirates at half the matching Colossus HP (%s)", (variant) => {
    const map = new MapController(tinyMap());
    const group = {
      spawnId: "s1", pathId: "p1", count: 1, delay: 0, interval: 1, hpMultiplier: 1,
      speedMultiplier: 1, variant,
    };
    const colossus = spawnEnemyFromWaveGroup({ ...group, enemyType: "abyssal_colossus" }, map, "boss")!;
    for (const enemyType of ["skeleton_corsair", "abyssal_captain"] as const) {
      const pirate = spawnEnemyFromWaveGroup({ ...group, enemyType }, map, enemyType)!;
      expect(pirate.hp).toBe(Math.floor(colossus.maxHp / 2));
      expect(pirate.maxHp).toBe(pirate.hp);
      if (variant === "standard") expect(pirate.maxHp).toBe(900);
    }
  });

  it.each([
    ["stoneclaw", 42],
    ["razoreel", 98],
    ["abyssal_colossus", 2106],
  ] as const)(
    "spawns armored %s with %i HP in each pool at 1.17× wave strength",
    (enemyType, expectedHp) => {
      const enemy = spawnEnemyFromWaveGroup(
        {
          enemyType,
          armored: true,
          count: 1,
          spawnId: "s1",
          pathId: "p1",
          interval: 0,
          delay: 0,
          hpMultiplier: 1.17,
          speedMultiplier: 1,
        },
        new MapController(tinyMap()),
        "e1",
      )!;
      expect(enemy.maxHp).toBe(expectedHp);
      expect(enemy.maxArmorHp).toBe(expectedHp);
      expect(enemy.armorHp).toBe(enemy.maxArmorHp);
    },
  );

  it.each([
    ["stoneclaw", "swift", 56, 11, 1.86],
    ["razoreel", "guard", 159, 109, 1.29],
    ["abyssal_colossus", "heavy", 4500, 1935, 1.38],
  ] as const)("scales %s %s independently for life, shield and speed", (
    enemyType, variant, hp, shield, speed,
  ) => {
    const enemy = spawnEnemyFromWaveGroup({
      enemyType,
      variant,
      count: 1,
      spawnId: "s1",
      pathId: "p1",
      interval: 0,
      delay: 0,
      hpMultiplier: 2,
      speedMultiplier: 1.5,
    }, new MapController(tinyMap()), "e1")!;

    expect(enemy.variant).toBe(variant);
    expect(enemy.maxHp).toBe(hp);
    expect(enemy.maxArmorHp).toBe(shield);
    expect(enemy.speedMultiplier).toBeCloseTo(speed);
  });
});
