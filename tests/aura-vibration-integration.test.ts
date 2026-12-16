import { describe, expect, it } from "vitest";
import { applyAurasFromDefenses } from "../src/game/aura-system.js";
import { defenseCoverageAt } from "../src/game/defense-coverage.js";
import { terrainGroundBarrier } from "../src/game/map-terrain.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument, TerrainRegion } from "../src/game/map-types.js";
import type { GridPos } from "../src/game/types.js";

describe("vibration zone aura vs map placements", () => {
  it.each([
    [1, 2, 0.7],
    [2, 3, 0.6],
    [3, 4, 0.5],
  ] as const)("L%i aura reaches %i tiles and leaves a speed multiplier of %f", (level, radius, speedMultiplier) => {
    const makeEnemy = (id: string, distance: number) => new EnemyController({
      id,
      enemyType: "stoneclaw",
      pathId: "p",
      waypoints: [
        [distance, 0],
        [distance, 3],
      ],
      pathProgress: 0,
      hp: 50,
      maxHp: 50,
      speedMultiplier: 1,
    });
    const atEdge = makeEnemy("edge", radius);
    const outside = makeEnemy("outside", radius + 0.1);
    const baseline = makeEnemy("baseline", radius);

    applyAurasFromDefenses(
      new Map([[atEdge.id, atEdge], [outside.id, outside]]),
      [{
        id: "vz",
        type: "vibration_zone",
        position: [0, 0],
        level,
        targetMode: "first",
      }],
      0.016,
    );
    expect(atEdge.isVibrationSlowed()).toBe(true);
    expect(outside.isVibrationSlowed()).toBe(false);

    const applyDamage = (enemy: EnemyController, amount: number) => enemy.applyDamage(amount);
    atEdge.tickDamageOverTime(0.375, applyDamage);
    expect(atEdge.hp).toBe(50);
    atEdge.tickDamageOverTime(0.125, applyDamage);
    expect(atEdge.hp).toBe(level === 3 ? 48 : 50);

    atEdge.tickMovement(0.5);
    outside.tickMovement(0.5);
    baseline.tickMovement(0.5);
    expect(atEdge.getPathProgress()).toBeCloseTo(baseline.getPathProgress() * speedMultiplier);
    expect(outside.getPathProgress()).toBe(baseline.getPathProgress());
    applyAurasFromDefenses(new Map([[atEdge.id, atEdge]]), [], 0.016);
    expect(atEdge.isVibrationSlowed()).toBe(false);
  });

  it("slows and damages through a continuous ramp and leaves enemies behind the trench wall untouched", () => {
    const terrain: TerrainRegion[] = [
      { position: [1, 0], size: [1, 1], height: 0, slope: { axis: "x", endHeight: -1 } },
      { position: [2, 0], size: [2, 2], height: -1 },
    ];
    const makeEnemy = (id: string, position: GridPos) => new EnemyController({
      id,
      enemyType: "stoneclaw",
      pathId: "p",
      waypoints: [position, [3, position[1]]],
      pathProgress: 0,
      hp: 50,
      maxHp: 50,
      speedMultiplier: 1,
    });
    const throughRamp = makeEnemy("ramp", [2, 0]);
    const behindWall = makeEnemy("wall", [2, 1]);
    const enemies = new Map([[throughRamp.id, throughRamp], [behindWall.id, behindWall]]);

    applyAurasFromDefenses(enemies, [{
      id: "vz", type: "vibration_zone", position: [0, 0], level: 3, targetMode: "first",
    }], 0.016, terrain);
    for (const enemy of enemies.values()) {
      enemy.tickDamageOverTime(0.5, (target, damage) => target.applyDamage(damage));
    }

    expect(throughRamp.isVibrationSlowed()).toBe(true);
    expect(throughRamp.hp).toBe(48);
    expect(behindWall.isVibrationSlowed()).toBe(false);
    expect(behindWall.hp).toBe(50);
    expect(defenseCoverageAt("vibration_zone", [0, 0], [2, 0], 4, terrain)).toBe("covered");
    expect(defenseCoverageAt("vibration_zone", [2, 0], [0, 0], 4, terrain)).toBe("covered");
    expect(defenseCoverageAt("vibration_zone", [0, 0], [2, 1], 4, terrain)).toBe("blocked");
    expect(defenseCoverageAt("vibration_zone", [2, 1], [0, 0], 4, terrain)).toBe("blocked");
  });

  it("stops at the first wall even when the target and tower share an elevation", () => {
    const rock: TerrainRegion = { position: [1, 0], size: [1, 1], height: 1, rock: true };
    const terrain = [rock];
    expect(terrainGroundBarrier(terrain, [0, 0], [2, 0])).toMatchObject({
      fraction: 0.25, position: [0.5, 0], lowHeight: 0, highHeight: 1, outward: [-1, 0],
    });
    expect(defenseCoverageAt("vibration_zone", [1, 0], [0, 0], 2, terrain)).toBe("blocked");
    expect(defenseCoverageAt("vibration_zone", [0, 0], [2, 0], 2, terrain)).toBe("blocked");
    expect(defenseCoverageAt("ink_veil", [0, 0], [2, 0], 2, terrain)).toBe("covered");
  });

  it("GameSession.tick applies vibration slow end-to-end (tight corridor map)", () => {
    const doc: MapDocument = {
      id: "vib_test",
      name: "vib_test",
      difficulty: "normal",
      gridSize: [8, 8],
      castle: { position: [4, 7], hp: 20, size: [1, 1] },
      spawnPoints: [{ id: "s1", position: [0, 0], pathIds: ["p1"] }],
      paths: [
        {
          id: "p1",
          waypoints: [
            [0, 0],
            [4, 0],
            [4, 7],
          ],
        },
      ],
      defenses: [
        {
          id: "vz",
          type: "vibration_zone",
          position: [3, 2],
          level: 1,
          targetMode: "first",
        },
      ],
      waves: [
        {
          wave: 1,
          prepTime: 0,
          isBoss: false,
          groups: [
            {
              enemyType: "stoneclaw",
              count: 1,
              spawnId: "s1",
              pathId: "p1",
              interval: 0,
              delay: 0,
              hpMultiplier: 1,
              speedMultiplier: 1,
            },
          ],
        },
      ],
      decorations: [],
    };

    const noVibDoc: MapDocument = {
      ...doc,
      defenses: [],
    };

    const withVib = new GameSession(doc);
    const noVib = new GameSession(noVibDoc);
    withVib.tick(0.01);
    noVib.tick(0.01);
    for (let i = 0; i < 55; i++) {
      withVib.tick(0.1);
      noVib.tick(0.1);
    }
    const ev = [...withVib.getEnemies().values()].find((e) => e.isAlive());
    const bv = [...noVib.getEnemies().values()].find((e) => e.isAlive());
    expect(ev && bv).toBeTruthy();
    expect(ev!.getPathProgress()).toBeLessThan(bv!.getPathProgress());
  });
});
