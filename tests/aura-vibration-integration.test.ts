import { describe, expect, it } from "vitest";
import { applyAurasFromDefenses } from "../src/game/aura-system.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument } from "../src/game/map-types.js";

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
    for (let i = 0; i < 40; i++) {
      withVib.tick(0.1);
      noVib.tick(0.1);
    }
    const ev = [...withVib.getEnemies().values()].find((e) => e.isAlive());
    const bv = [...noVib.getEnemies().values()].find((e) => e.isAlive());
    expect(ev && bv).toBeTruthy();
    expect(ev!.getPathProgress()).toBeLessThan(bv!.getPathProgress());
  });
});
