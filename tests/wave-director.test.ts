import { describe, expect, it } from "vitest";
import { MapController } from "../src/game/map-controller.js";
import { WaveDirector } from "../src/game/wave-director.js";
import { ENEMY_ENTRANCE_SECONDS } from "../src/game/enemy-stats.js";
import type { MapDocument } from "../src/game/map-types.js";
import type { EnemyController } from "../src/game/enemy-controller.js";

function sessionMap(): MapDocument {
  return {
    id: "t",
    name: "t",
    difficulty: "normal",
    gridSize: [6, 6],
    castle: { position: [3, 5], hp: 20, size: [1, 1] },
    spawnPoints: [{ id: "s1", position: [0, 0], pathIds: ["p1"] }],
    paths: [
      { id: "p1", waypoints: [
        [0, 0],
        [3, 5],
      ] },
    ],
    defenses: [],
    waves: [
      {
        wave: 1,
        prepTime: 2,
        isBoss: false,
        groups: [
          {
            enemyType: "stoneclaw",
            count: 2,
            spawnId: "s1",
            pathId: "p1",
            interval: 1,
            delay: 0.5,
            hpMultiplier: 1,
            speedMultiplier: 1,
          },
        ],
      },
      {
        wave: 2,
        prepTime: 1,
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
}

describe("WaveDirector", () => {
  it("runs prep then spawns with delay and interval", () => {
    const map = new MapController(sessionMap());
    const spawned: EnemyController[] = [];
    let id = 0;
    const wd = new WaveDirector(map, {
      spawnEnemy: (e) => spawned.push(e),
      assignEnemyId: () => `e_${++id}`,
    }, {});

    expect(wd.getPhase()).toBe("prep");
    expect(wd.getPrepRemaining()).toBe(2);
    expect([...wd.getPendingSpawnIds()]).toEqual(["s1"]);

    wd.tick(2);
    expect(wd.getPhase()).toBe("active");
    expect(spawned).toHaveLength(0);

    wd.tick(0.5);
    expect(spawned).toHaveLength(1);

    wd.tick(0.5);
    expect(spawned).toHaveLength(1);

    wd.tick(0.6);
    expect(spawned).toHaveLength(2);
    expect(wd.isWaveSpawnComplete()).toBe(true);
    expect(wd.getWaveSpawnReleaseFraction()).toBe(1);
    expect([...wd.getPendingSpawnIds()]).toEqual([]);
  });

  it("reports spawn release fraction during active wave", () => {
    const map = new MapController(sessionMap());
    const spawned: EnemyController[] = [];
    let id = 0;
    const wd = new WaveDirector(map, {
      spawnEnemy: (e) => spawned.push(e),
      assignEnemyId: () => `e_${++id}`,
    }, {});
    wd.tick(2);
    expect(wd.getWaveSpawnReleaseFraction()).toBe(0);
    wd.tick(0.5);
    expect(wd.getWaveSpawnReleaseFraction()).toBeCloseTo(0.5);
    wd.tick(1.1);
    expect(wd.getWaveSpawnReleaseFraction()).toBe(1);
  });

  it("tracks the earliest group at each spawn until its first enemy enters play", () => {
    const doc = sessionMap();
    const wave = doc.waves[0]!;
    const nextWave = doc.waves[1]!;
    const group = wave.groups[0]!;
    doc.spawnPoints = [...doc.spawnPoints, { id: "s2", position: [1, 0], pathIds: ["p2"] }];
    doc.paths = [...doc.paths, { id: "p2", waypoints: [[1, 0], [3, 5]] }];
    doc.waves = [{
      ...wave,
      groups: [
        group,
        { ...group, count: 1, delay: 0.25 },
        { ...group, spawnId: "s2", pathId: "p2", count: 1, delay: 1 },
      ],
    }, nextWave];
    const spawned: EnemyController[] = [];
    const wd = new WaveDirector(new MapController(doc), {
      spawnEnemy: (e) => spawned.push(e),
      assignEnemyId: () => String(spawned.length),
    }, {});

    expect([...wd.getPendingSpawnIds()]).toEqual(["s1", "s2"]);
    expect(wd.getPendingWaveGroups().map((group) => group.pathId)).toEqual(["p1", "p1", "p2"]);
    wd.skipPrep();
    wd.tick(0.125);
    expect(wd.getFirstSpawnDelayRemaining("s1")).toBe(0.125);
    expect(wd.getFirstSpawnDelayRemaining("s2")).toBe(0.875);

    wd.tick(0.125);
    expect(spawned).toHaveLength(1);
    expect(wd.getFirstSpawnDelayRemaining("s1")).toBeUndefined();
    expect(wd.getFirstSpawnDelayRemaining("s2")).toBe(0.75);

    wd.tick(0.75);
    expect(spawned).toHaveLength(3);
    expect(wd.getFirstSpawnDelayRemaining("s2")).toBeUndefined();
    expect([...wd.getPendingSpawnIds()]).toEqual(["s1"]);
    expect(wd.getPendingWaveGroups().map((group) => group.pathId)).toEqual(["p1"]);

    wd.tick(1);
    wd.tryAdvanceWaveIfCleared(0);
    wd.tick(1);
    expect(wd.getFirstSpawnDelayRemaining("s1")).toBe(0);
  });

  it("keeps mixed clip lengths on the same authored arrival clock", () => {
    const doc = sessionMap();
    const wave = doc.waves[0]!;
    const crab = { ...wave.groups[0]!, delay: 0 };
    const bossDelay = 0.5;
    doc.waves[0] = {
      ...wave, groups: [crab, { ...crab, enemyType: "abyssal_colossus", delay: bossDelay, count: 1 }],
    };
    const spawned: EnemyController[] = [];
    const wd = new WaveDirector(new MapController(doc), {
      spawnEnemy: (enemy) => spawned.push(enemy),
      assignEnemyId: () => String(spawned.length),
    });
    wd.skipPrep();
    wd.tick(1e-9);
    expect([...wd.getEnemyEntrances().values()].map(({ enemy }) => enemy.enemyType)).toEqual(["abyssal_colossus"]);
    wd.tick(ENEMY_ENTRANCE_SECONDS.abyssal_colossus - bossDelay - 0.01);
    expect(spawned).toHaveLength(0);
    wd.tick(0.01);
    expect(spawned.map(({ enemyType }) => enemyType)).toEqual(["stoneclaw"]);
    wd.tick(0.5);
    expect(spawned.map(({ enemyType }) => enemyType)).toEqual(["stoneclaw", "abyssal_colossus"]);
    wd.tick(0.5);
    expect(spawned.map(({ enemyType }) => enemyType)).toEqual(["stoneclaw", "abyssal_colossus", "stoneclaw"]);
    expect(wd.isWaveSpawnComplete()).toBe(true);
  });

  it("advances to next prep when wave is clear", () => {
    const map = new MapController(sessionMap());
    const wd = new WaveDirector(map, {
      spawnEnemy: () => {},
      assignEnemyId: () => "x",
    });

    wd.tick(2);
    wd.tick(10);
    expect(wd.isWaveSpawnComplete()).toBe(true);
    wd.tryAdvanceWaveIfCleared(0);
    expect(wd.getWaveIndex()).toBe(1);
    expect(wd.getPhase()).toBe("prep");
  });

  it("marks completed after final wave clear", () => {
    const map = new MapController(sessionMap());
    const wd = new WaveDirector(map, {
      spawnEnemy: () => {},
      assignEnemyId: () => "x",
    });

    wd.tick(2);
    wd.tick(10);
    wd.tryAdvanceWaveIfCleared(0);
    wd.tick(1);
    wd.tick(10);
    wd.tryAdvanceWaveIfCleared(0);
    expect(wd.getPhase()).toBe("completed");
  });
});
