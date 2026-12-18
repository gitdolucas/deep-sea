import { describe, expect, it } from "vitest";
import { ARMOR_TRIAL_MAP } from "../src/game/armor-trial-map.js";
import { ENEMY_ENTRANCE_SECONDS } from "../src/game/enemy-stats.js";
import { enemySpawnStats } from "../src/game/enemy-variants.js";
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument } from "../src/game/map-types.js";
import { SUPPLY_CARDS } from "../src/game/supply-cards.js";
import type { GridPos } from "../src/game/types.js";

function combatMap(): MapDocument {
  return {
    id: "t",
    name: "t",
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
        id: "d1",
        type: "tideheart_laser",
        position: [2, 2],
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
            speedMultiplier: 0.05,
          },
        ],
      },
    ],
    decorations: [],
  };
}

/** Keep focused combat assertions on the authored combat clock. */
function combatSession(doc: MapDocument): GameSession {
  return new GameSession(doc, undefined, {});
}

describe("GameSession", () => {
  it("does not allow placing the retired Ink Veil defense", () => {
    const session = combatSession({ ...combatMap(), defenses: [] });
    expect(session.getDefensePlacementBlockReason("ink_veil", [2, 2])).toBe("unavailable");
    expect(session.tryPurchaseDefenseL1("ink_veil", "retired", [2, 2])).toBe(false);
  });
  it("reports intact armor hits and a single break before removing a defeated enemy", () => {
    const doc = combatMap();
    doc.waves[0]!.groups[0]!.armored = true;
    const session = combatSession({ ...doc, defenses: [] });
    session.startWaveEarly();
    session.tick(0.01);
    const [enemy] = session.getEnemies().values();

    enemy!.applyDamage(1);
    expect(session.consumeArmorFeedback()).toEqual({ hits: 1, breaks: 0 });
    enemy!.applyDamage(enemy!.armorHp + enemy!.hp);
    session.tick(0.01);
    expect(session.getEnemies().size).toBe(0);
    expect(session.consumeArmorFeedback()).toEqual({ hits: 0, breaks: 1 });
    expect(session.consumeArmorFeedback()).toBeUndefined();
    expect(session.getMatchStats().armorBroken).toBe(1);
  });

  it.each(Object.entries(ENEMY_ENTRANCE_SECONDS) as [keyof typeof ENEMY_ENTRANCE_SECONDS, number][])(
    "keeps %s out of combat for the full entrance",
    (enemyType, duration) => {
      const doc = combatMap();
      const group = doc.waves[0]!.groups[0]!;
      group.enemyType = enemyType;
      group.armored = true;
      doc.defenses[0]!.type = "bubble_shotgun";
      const session = new GameSession(doc);
      session.startWaveEarly();
      session.tick(duration - 0.01);

      const [entrance] = session.waveDirector.getEnemyEntrances().values();
      expect(entrance!.elapsedSec).toBeLessThan(duration);
      expect(entrance!.enemy.getPathProgress()).toBe(0);
      expect(session.getLivingEnemyCount()).toBe(0);
      expect(session.getBubbleProjectiles()).toHaveLength(0);
      expect(session.canUseAreaSupplyCard("armorBreak", [0, 0])).toBe(false);
      expect(session.waveDirector.getWaveSpawnReleaseFraction()).toBe(0);
      expect(session.waveDirector.isWaveSpawnComplete()).toBe(false);

      session.tick(0.1);
      const [enemy] = session.getEnemies().values();
      expect(enemy!.entranceId).toBe(entrance!.enemy.id);
      expect(enemy!.getPathProgress()).toBeGreaterThan(0);
      expect(session.getBubbleProjectiles().length).toBeGreaterThan(0);
      expect(session.canUseAreaSupplyCard("armorBreak", [0, 0])).toBe(true);
      expect(session.waveDirector.getEnemyEntrances().size).toBe(0);
      expect(session.waveDirector.getWaveSpawnReleaseFraction()).toBe(1);
    },
  );

  it("breaks armor and freezes enemies at the edge of the two-tile radius", () => {
    const doc = combatMap();
    const positions: GridPos[] = [[0, 0], [0, 2], [1, 2], [0, 1]];
    doc.defenses = [];
    doc.spawnPoints = positions.map((position, i) => ({ id: `s${i}`, position, pathIds: [`p${i}`] }));
    doc.paths = positions.map((position, i) => ({ id: `p${i}`, waypoints: [position, [4, position[1]], [4, 7]] }));
    const wave = doc.waves[0]!;
    doc.waves = [{ ...wave, groups: positions.map((_, i) => ({
      ...wave.groups[0]!, spawnId: `s${i}`, pathId: `p${i}`, armored: true, delay: i === 3 ? 0.2 : 0,
    })) }];
    const session = combatSession(doc);
    expect(session.canUseAreaSupplyCard("armorBreak", [0, 0])).toBe(false);
    session.startWaveEarly();
    const enemies = [...session.getEnemies().values()];
    expect(enemies).toHaveLength(3);
    expect(session.useAreaSupplyCard("armorBreak", [0, 0])).toBe(2);
    expect(enemies.map((enemy) => enemy.armorHp === 0)).toEqual([true, true, false]);
    expect(enemies.every((enemy) => enemy.hp === enemy.maxHp)).toBe(true);
    expect(session.getMatchStats().armorBroken).toBe(2);
    expect(session.consumeSupplyCardImpacts()).toEqual([
      { card: "armorBreak", center: [0, 0], targetIds: enemies.slice(0, 2).map(({ id }) => id) },
    ]);
    expect(session.useAreaSupplyCard("armorBreak", [0, 0])).toBe(0);
    expect(session.consumeSupplyCardImpacts()).toHaveLength(0);

    expect(session.useAreaSupplyCard("freeze", [0, 0])).toBe(2);
    const duration = SUPPLY_CARDS.freeze.seconds;
    session.tick(0);
    expect(session.getFrozenGround()).toEqual({ center: [0, 0], remainingSec: duration });
    expect(enemies.map((enemy) => enemy.isFrozen())).toEqual([true, true, false]);
    session.tick(0.25);
    const lateEnemy = [...session.getEnemies().values()].find((enemy) => enemy.pathId === "p3")!;
    expect(lateEnemy.isFrozen()).toBe(false);
    expect(lateEnemy.getPathProgress()).toBeGreaterThan(0);
    enemies[0]!.applyDamage(1);
    expect(enemies[0]!.hp).toBe(enemies[0]!.maxHp - 1);
    session.tick(duration - 0.3);
    expect(enemies.map((enemy) => enemy.getPathProgress() === 0)).toEqual([true, true, false]);
    session.tick(0.1);
    expect(session.getFrozenGround()).toBeUndefined();
    expect(enemies[0]!.isFrozen()).toBe(false);
    expect(enemies[0]!.getPathProgress()).toBeGreaterThan(0);
  });

  it("boosts each eligible defense by one level and keeps card credit out of shell refunds", () => {
    const doc = combatMap();
    doc.defenses = [
      { id: "at-center", type: "arc_spine", position: [2, 2], level: 1, targetMode: "first" },
      { id: "at-edge", type: "arc_spine", position: [2, 4], level: 2, targetMode: "first" },
      { id: "outside", type: "arc_spine", position: [4, 4], level: 1, targetMode: "first" },
      { id: "maxed", type: "arc_spine", position: [1, 2], level: 3, targetMode: "first" },
    ];
    const session = combatSession(doc);
    expect(session.canUseAreaSupplyCard("defenseBoost", [0, 1])).toBe(false);
    expect(session.useAreaSupplyCard("defenseBoost", [0, 1])).toBe(0);
    expect(session.consumeSupplyCardImpacts()).toHaveLength(0);
    const initial = session.economy.getShells();
    const originalSalvage = session.getDefenseSalvageValue(session.map.getDefenses()[1]!);
    expect(session.useAreaSupplyCard("defenseBoost", [2, 2])).toBe(2);
    expect(session.map.getDefenses().map(({ level }) => level)).toEqual([2, 3, 1, 3]);
    expect(session.consumeSupplyCardImpacts()).toEqual([
      { card: "defenseBoost", center: [2, 2], targetIds: ["at-center", "at-edge"] },
    ]);
    expect(session.canUseAreaSupplyCard("defenseBoost", [0, 2])).toBe(true);
    expect(session.tryDowngradeDefense("at-center")).toBe(true);
    expect(session.economy.getShells()).toBe(initial);
    expect(session.trySalvageDefense("at-edge")).toBe(true);
    expect(session.economy.getShells()).toBe(initial + originalSalvage);
    expect(session.getMatchStats().upgrades).toBe(2);
  });

  it("reports the actual repaired HP and leaves a full Citadel ineligible", () => {
    const session = combatSession(combatMap());
    expect(session.canUseRepairSupplyCard()).toBe(false);
    expect(session.useRepairSupplyCard()).toBe(0);
    expect(session.consumeSupplyCardImpacts()).toHaveLength(0);
    session.castle.applyDamage(2);
    expect(session.useRepairSupplyCard()).toBe(2);
    expect(session.consumeSupplyCardImpacts()).toEqual([{ card: "citadelRepair", before: 18, after: 20 }]);
    expect(session.canUseRepairSupplyCard()).toBe(false);
  });

  it("charges 65 shells for Freeze on a valid cast and consumes the shared spell slot", () => {
    const doc = combatMap();
    doc.startingShells = 64;
    const session = combatSession(doc);
    session.startWaveEarly();
    expect(session.tryCastSpell("freeze", [0, 0])).toBe(0);
    expect(session.economy.getShells()).toBe(64);
    session.economy.earn(100);
    expect(session.tryCastSpell("freeze", [7, 7])).toBe(0);
    expect(session.economy.getShells()).toBe(164);
    expect(session.hasCastSpell()).toBe(false);

    expect(session.tryCastSpell("freeze", [0, 0])).toBe(1);
    expect(session.economy.getShells()).toBe(99);
    expect(session.getMatchStats().shellsSpent).toBe(65);
    expect(session.hasCastSpell()).toBe(true);
    session.castle.applyDamage(2);
    expect(session.tryCastSpell("citadelRepair")).toBe(0);
    expect(session.castle.getCurrentHp()).toBe(18);
    expect(session.economy.getShells()).toBe(99);
    expect(combatSession(doc).hasCastSpell()).toBe(false);
  });

  it("compares the two armor variants under matching fire in Armor Trial", () => {
    const session = combatSession(ARMOR_TRIAL_MAP);
    const hitsByEnemy = new Map<string, { count: number; towers: Set<string> }>();
    const killsByVariant = new Map<string, number>();

    for (let frame = 0; frame < 1800 && session.getOutcome() === "playing"; frame++) {
      session.startWaveEarly();
      session.tick(1 / 30);
      for (const attack of session.consumeCombatEvents()) {
        for (const hit of attack.hits) {
          const tally = hitsByEnemy.get(hit.enemyId) ?? { count: 0, towers: new Set<string>() };
          tally.count++;
          tally.towers.add(attack.defenseId);
          hitsByEnemy.set(hit.enemyId, tally);
        }
      }
      for (const kill of session.consumeKillShellPops()) {
        const tally = hitsByEnemy.get(kill.enemyId)!;
        expect([...tally.towers]).toEqual([kill.armored ? "east-laser" : "west-laser"]);
        killsByVariant.set(`${kill.enemyType}-${Boolean(kill.armored)}`, tally.count);
      }
    }

    expect(session.getOutcome()).toBe("win");
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
    expect(killsByVariant.size).toBe(6);
    let enemyHp = 0;
    for (const group of ARMOR_TRIAL_MAP.waves.flatMap((wave) => wave.groups)) {
      const { maxHp, maxArmorHp } = enemySpawnStats(group);
      enemyHp += group.count * (maxHp + maxArmorHp);
    }
    const stats = session.getMatchStats();
    expect(stats.damageDealt).toBeCloseTo(enemyHp);
    expect(stats.enemiesDestroyed).toBe(6);
    expect(stats.armorBroken).toBe(3);
    for (const type of ["stoneclaw", "razoreel", "abyssal_colossus"]) {
      const unarmoredHits = killsByVariant.get(`${type}-false`)!;
      const armoredHits = killsByVariant.get(`${type}-true`)!;
      expect(armoredHits / unarmoredHits).toBeGreaterThan(1.8);
      expect(armoredHits / unarmoredHits).toBeLessThanOrEqual(2);
    }
  });

  it("points the Bubble Machine Gun along the volley and tracks its target during cooldown", () => {
    const doc = combatMap();
    doc.defenses[0]!.type = "bubble_shotgun";
    const session = new GameSession(doc, undefined, {}, "spread");

    expect(session.getBubbleShotgunAim("d1")).toBeUndefined();
    session.tick(0.01);

    const [targetX, targetZ] = session.getBubbleShotgunAim("d1")!;
    const [towerX, towerZ] = doc.defenses[0]!.position;
    const distance = Math.hypot(targetX - towerX, targetZ - towerZ);
    const centralBubble = session.getBubbleProjectiles()[1]!;
    expect(centralBubble.vgx).toBeCloseTo((targetX - towerX) / distance);
    expect(centralBubble.vgz).toBeCloseTo((targetZ - towerZ) / distance);
    expect(session.getMatchStats().bubblesFired).toBe(3);

    session.tick(0.1);
    const enemy = [...session.getEnemies().values()][0]!;
    expect(session.getDefenseCooldownRemaining("d1")).toBeGreaterThan(0);
    expect(session.getBubbleShotgunAim("d1")).toEqual(enemy.getGridPosition());
    expect(session.getBubbleShotgunAim("d1")).not.toEqual([targetX, targetZ]);
    expect(session.getMatchStats().bubblesFired).toBe(3);
  });

  it("runs wave spawn, tower damage, and wave advance", () => {
    const session = combatSession(combatMap());

    expect(session.waveDirector.getPhase()).toBe("prep");
    session.tick(0.01);
    expect(session.waveDirector.getPhase()).toBe("active");
    expect(session.getLivingEnemyCount()).toBe(1);
    const [enemyId] = session.getEnemies().keys();

    for (let i = 0; i < 80 && session.getLivingEnemyCount() > 0; i++) {
      session.tick(0.15);
    }

    expect(session.getLivingEnemyCount()).toBe(0);
    expect(session.castle.maxHp).toBe(20);
    expect(session.waveDirector.getPhase()).toBe("completed");
    expect(session.getOutcome()).toBe("win");
    expect(session.economy.getShells()).toBeGreaterThan(0);
    expect(session.consumeKillShellPops()).toEqual([
      expect.objectContaining({ enemyId, enemyType: "stoneclaw", direction: { dx: 1, dz: 0 } }),
    ]);
    expect(session.consumeKillShellPops()).toEqual([]);
  });

  it("pays the wave budget by kill, skips leaks, and resets rewards each wave", () => {
    const doc = combatMap();
    doc.defenses = [];
    const wave = doc.waves[0]!;
    const group = { ...wave.groups[0]!, count: 3, speedMultiplier: 1 };
    doc.waves = [
      { ...wave, shellBudget: 10, groups: [group] },
      { ...wave, wave: 2, shellBudget: 10, groups: [group] },
      { ...wave, wave: 3 },
    ];
    const session = combatSession(doc);

    session.startWaveEarly();
    [...session.getEnemies().values()][0]!.applyDamage(Infinity);
    session.tick(0.05);
    expect(session.consumeKillShellPops().map((kill) => kill.shells)).toEqual([3]);
    expect(session.economy.getTotalShellsEarned()).toBe(3);

    for (let frame = 0; frame < 600 && session.waveDirector.getWaveIndex() === 0; frame++) {
      session.tick(0.05);
    }
    expect(session.castle.getCurrentHp()).toBe(14);
    expect(session.economy.getTotalShellsEarned()).toBe(3);

    session.startWaveEarly();
    for (const enemy of session.getEnemies().values()) enemy.applyDamage(Infinity);
    session.tick(0.05);
    expect(session.consumeKillShellPops().map((kill) => kill.shells)).toEqual([3, 3, 4]);

    session.startWaveEarly();
    for (const enemy of session.getEnemies().values()) enemy.applyDamage(Infinity);
    session.tick(0.05);
    expect(session.consumeKillShellPops().map((kill) => kill.shells)).toEqual([8]);
    expect(session.economy.getTotalShellsEarned()).toBe(21);
    expect(session.getOutcome()).toBe("win");
    expect(session.getMatchStats()).toMatchObject({ enemiesDestroyed: 5, enemiesLeaked: 2 });
  });

  it("starts with MVP shells and can place Arc Spine L1", () => {
    const doc = combatMap();
    doc.defenses = [];
    const session = combatSession(doc);
    expect(session.economy.getShells()).toBe(50);
    expect(session.tryPurchaseArcSpineL1("t1", [2, 2])).toBe(true);
    expect(session.economy.getShells()).toBe(25);
    expect(session.map.getDefenses()).toHaveLength(1);
    expect(session.tryUpgradeDefense("t1")).toBe(false);
    expect(session.getDefensePlacementBlockReason("arc_spine", [2, 2])).toBe("occupied");
    expect(session.tryPurchaseArcSpineL1("t2", [2, 2])).toBe(false);
    expect(session.economy.getShells()).toBe(25);
    session.economy.earn(40);
    expect(session.tryUpgradeDefense("t1")).toBe(true);
    expect(session.trySalvageDefense("t1")).toBe(true);
    expect(session.getMatchStats()).toMatchObject({ shellsSpent: 75, defensesBuilt: 1, upgrades: 1 });
    expect(session.getDefenseActions()).toEqual([
      { action: "place", type: "arc_spine", position: [2, 2], level: 1 },
      { action: "upgrade", type: "arc_spine", position: [2, 2], level: 2 },
    ]);
    expect(combatSession(doc).getMatchStats()).toMatchObject({ shellsSpent: 0, defensesBuilt: 0, upgrades: 0 });
  });

  it("charges 64 shells to place a Bubble Machine Gun", () => {
    const doc = combatMap();
    doc.defenses = [];
    const session = combatSession(doc);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "b1", [2, 2])).toBe(false);
    session.economy.earn(14);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "b1", [2, 2])).toBe(true);
    expect(session.economy.getShells()).toBe(0);
    const d = session.map.getDefenses()[0];
    expect(d?.type).toBe("bubble_shotgun");
    expect(d?.level).toBe(1);
  });

  it("emits bubble column FX when shotgun muzzle fires", () => {
    const doc = combatMap();
    doc.defenses = [
      {
        id: "bub",
        type: "bubble_shotgun",
        position: [2, 2],
        level: 1,
        targetMode: "first",
      },
    ];
    const session = combatSession(doc);
    session.tick(0.01);
    expect(session.getLivingEnemyCount()).toBe(1);
    session.tick(0.05);
    const cols = session.consumeBubbleColumnFxEvents();
    expect(
      cols.some(
        (e) =>
          e.preset === "bubble_shotgun_muzzle" &&
          e.axis === "world_up" &&
          e.from[0] === 0 &&
          e.from[1] === 0,
      ),
    ).toBe(true);
    expect(cols.some((e) => e.preset === "bubble_shotgun_muzzle")).toBe(true);
    const muzzle = cols.find(
      (e) => e.preset === "bubble_shotgun_muzzle" && e.axis === "segment",
    )!;
    expect(muzzle.from[0]).toBe(2);
    expect(muzzle.to).toBeDefined();
  });

  it("emits upward bubble column FX at each enemy spawn", () => {
    const session = combatSession(combatMap());
    session.tick(0.01);
    const cols = session.consumeBubbleColumnFxEvents();
    const spawns = cols.filter(
      (e) =>
        e.preset === "bubble_shotgun_muzzle" &&
        e.axis === "world_up" &&
        e.splash === false,
    );
    expect(spawns.length).toBeGreaterThanOrEqual(1);
    expect(spawns[0]!.from).toEqual([0, 0]);
  });

  it("bubble machine gun does not spawn projectiles when no enemy is in attack range", () => {
    const doc = combatMap();
    doc.spawnPoints = [{ id: "far", position: [10, 0], pathIds: ["p_far"] }];
    doc.paths = [
      {
        id: "p_far",
        waypoints: [
          [10, 0],
          [10, 7],
          [4, 7],
        ],
      },
    ];
    doc.defenses = [
      {
        id: "bub",
        type: "bubble_shotgun",
        position: [2, 2],
        level: 1,
        targetMode: "first",
      },
    ];
    doc.waves = [
      {
        wave: 1,
        prepTime: 0,
        isBoss: false,
        groups: [
          {
            enemyType: "stoneclaw",
            count: 1,
            spawnId: "far",
            pathId: "p_far",
            interval: 0,
            delay: 0,
            hpMultiplier: 1,
            speedMultiplier: 0,
          },
        ],
      },
    ];
    const session = combatSession(doc);
    session.tick(0.01);
    expect(session.getLivingEnemyCount()).toBe(1);
    for (let i = 0; i < 30; i++) session.tick(0.2);
    expect(session.getBubbleProjectiles().length).toBe(0);
    expect(session.getDefenseCooldownRemaining("bub")).toBe(0);
  });

  it("current cannon does not fire and does not start cooldown when no enemy is in range", () => {
    const doc = combatMap();
    doc.spawnPoints = [{ id: "far", position: [10, 0], pathIds: ["p_far"] }];
    doc.paths = [
      {
        id: "p_far",
        waypoints: [
          [10, 0],
          [10, 7],
          [4, 7],
        ],
      },
    ];
    doc.defenses = [
      {
        id: "can",
        type: "current_cannon",
        position: [2, 2],
        level: 1,
        targetMode: "first",
      },
    ];
    doc.waves = [
      {
        wave: 1,
        prepTime: 0,
        isBoss: false,
        groups: [
          {
            enemyType: "stoneclaw",
            count: 1,
            spawnId: "far",
            pathId: "p_far",
            interval: 0,
            delay: 0,
            hpMultiplier: 1,
            speedMultiplier: 0,
          },
        ],
      },
    ];
    const session = combatSession(doc);
    session.tick(0.01);
    expect(session.getLivingEnemyCount()).toBe(1);
    for (let i = 0; i < 30; i++) session.tick(0.2);
    expect(session.getCannonProjectiles().length).toBe(0);
    expect(session.getDefenseCooldownRemaining("can")).toBe(0);
  });

  it("retains the Nautilus field after impact and suspends arriving enemies without damage", () => {
    const doc = combatMap();
    doc.defenses = [{ id: "cannon", type: "current_cannon", position: [2, 2], level: 1, targetMode: "first" }];
    doc.spawnPoints = [
      { id: "center", position: [5, 2], pathIds: ["direct"] },
      { id: "east", position: [7, 2], pathIds: ["arrival"] },
    ];
    doc.paths = [
      { id: "direct", waypoints: [[5, 2], [5, 7], [4, 7]] },
      { id: "arrival", waypoints: [[7, 2], [4, 2], [4, 7]] },
    ];
    doc.waves[0]!.groups = [
      { ...doc.waves[0]!.groups[0]!, spawnId: "center", pathId: "direct", speedMultiplier: 0 },
      { ...doc.waves[0]!.groups[0]!, spawnId: "east", pathId: "arrival", enemyType: "razoreel", delay: 0.80, speedMultiplier: 1 },
    ];
    const session = combatSession(doc);
    for (let i = 0; i < 27; i++) session.tick(0.05);
    expect(session.getCannonFields()).toEqual([{ center: [5, 2], level: 1, ageSec: expect.any(Number) }]);
    const arrival = [...session.getEnemies().values()].find((enemy) => enemy.pathId === "arrival")!;
    expect(arrival.getGridPosition()[0]).toBeCloseTo(6.5);
    expect(arrival.getCannonLiftYOffset()).toBeGreaterThan(0);
    expect(arrival.hp).toBe(arrival.maxHp);

    for (let i = 0; i < 21; i++) session.tick(0.05);
    expect(arrival.getCannonLiftYOffset()).toBe(0);
    expect(arrival.getGridPosition()[0]).toBeLessThan(6.5);
    expect(arrival.hp).toBe(arrival.maxHp);
  });

  it("exposes per-defense cooldown remaining for UI", () => {
    const doc = combatMap();
    doc.defenses = [
      {
        id: "d_arc",
        type: "arc_spine",
        position: [2, 2],
        level: 1,
        targetMode: "first",
      },
    ];
    doc.waves[0]!.groups[0]!.count = 2;
    const session = combatSession(doc);
    expect(session.getDefenseCooldownRemaining("d_arc")).toBe(0);
    session.tick(0.05);
    const r = session.getDefenseCooldownRemaining("d_arc");
    expect(r).toBeGreaterThan(1.2);
    expect(r).toBeLessThanOrEqual(1.275);
    expect(session.getMatchStats().shocksLanded).toBe(2);
  });

  it("keeps all Tideheart damage ticks but exposes only the latest volley and its cooldown", () => {
    const doc = combatMap();
    doc.defenses[0]!.level = 3;
    Object.assign(doc.waves[0]!.groups[0]!, { count: 4, interval: 0, hpMultiplier: 20 });
    const session = combatSession(doc);
    expect(session.getDefenseCooldownRemaining("d1")).toBe(0);

    session.tick(0.18);
    const [attack] = session.consumeCombatEvents();
    expect(attack?.hits).toHaveLength(6);
    expect(attack?.tideheartBeamHits).toEqual(attack?.hits.slice(-3));
    expect(new Set(attack?.tideheartBeamHits?.map((hit) => hit.enemyId)).size).toBe(3);
    expect(session.getDefenseCooldownRemaining("d1")).toBeCloseTo(0.06);

    for (const enemy of session.getEnemies().values()) enemy.applyDamage(enemy.hp);
    session.tick(0.08);
    expect(session.getDefenseCooldownRemaining("d1")).toBe(0);
  });

  it("stacks fractional Tideheart damage after every five hits, even through armor", () => {
    const doc = combatMap();
    Object.assign(doc.waves[0]!.groups[0]!, { hpMultiplier: 100, speedMultiplier: 0 });
    const session = combatSession(doc);

    session.tick(1.105);
    const [attack] = session.consumeCombatEvents();
    const [enemy] = session.getEnemies().values();
    expect(attack?.hits.map((hit) => hit.damage)).toEqual([
      1, 1, 1, 1, 1, 1.005, 1.005, 1.005, 1.005, 1.005, 1.01,
    ]);
    expect(enemy?.hp).toBeCloseTo(enemy!.maxHp - 11.035, 5);

    session.tick(99.55);
    expect(session.consumeCombatEvents()[0]?.hits.at(-1)?.damage).toBeCloseTo(2.005, 5);
  });

  it("tracks Tideheart hits independently per target and resumes them after retargeting", () => {
    const doc = combatMap();
    doc.defenses[0]!.level = 2;
    const wave = doc.waves[0]!;
    const firstGroup = { ...wave.groups[0]!, count: 2, hpMultiplier: 20 };
    wave.groups = [firstGroup, { ...firstGroup, count: 1, delay: 0.55 }];
    const session = combatSession(doc);

    session.tick(0.51);
    session.consumeCombatEvents();
    const [first, second] = session.getEnemies().keys();
    expect(session.getTideheartTargetBonuses("d1")).toEqual([
      { enemyId: first, enemyType: "stoneclaw", damageBonus: 0.005 },
      { enemyId: second, enemyType: "stoneclaw", damageBonus: 0.005 },
    ]);
    expect(session.cycleDefenseTargetMode("d1")).toBe(true); // last
    session.tick(0.1);
    const third = [...session.getEnemies().keys()].at(-1);
    expect(session.consumeCombatEvents()[0]?.hits).toEqual([
      expect.objectContaining({ enemyId: third, damage: 1 }),
      expect.objectContaining({ enemyId: first, damage: 1.005 }),
    ]);
    expect(session.getTideheartTargetBonuses("d1")).toEqual([
      { enemyId: first, enemyType: "stoneclaw", damageBonus: 0.005 },
      { enemyId: second, enemyType: "stoneclaw", damageBonus: 0.005 },
      { enemyId: third, enemyType: "stoneclaw", damageBonus: 0 },
    ]);

    for (let i = 0; i < 4; i++) session.cycleDefenseTargetMode("d1"); // first
    session.tick(0.1);
    expect(session.consumeCombatEvents()[0]?.hits).toEqual([
      expect.objectContaining({ enemyId: first, damage: 1.005 }),
      expect.objectContaining({ enemyId: second, damage: 1.005 }),
    ]);

    const defeated = session.getEnemies().get(first!)!;
    defeated.applyDamage(defeated.hp);
    expect(session.getTideheartTargetBonuses("d1").map((target) => target.enemyId)).toEqual([second, third]);
    expect(session.trySalvageDefense("d1")).toBe(true);
    expect(session.getTideheartTargetBonuses("d1")).toEqual([]);
  });

  it("does not start defense cooldown until an attack actually fires", () => {
    const doc = combatMap();
    doc.waves = [
      {
        wave: 1,
        prepTime: 60,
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
            speedMultiplier: 0.05,
          },
        ],
      },
    ];
    doc.defenses = [
      {
        id: "d_arc",
        type: "arc_spine",
        position: [2, 2],
        level: 1,
        targetMode: "first",
      },
    ];
    const session = combatSession(doc);
    for (let i = 0; i < 20; i++) session.tick(0.1);
    expect(session.getLivingEnemyCount()).toBe(0);
    expect(session.getDefenseCooldownRemaining("d_arc")).toBe(0);
  });

  it.each([
    { armored: undefined, breakArmor: false, damage: 3 },
    { armored: true, breakArmor: false, damage: 4 },
    { armored: true, breakArmor: true, damage: 4 },
  ])("deals $damage citadel damage (armored=$armored, broken=$breakArmor)", ({ armored, breakArmor, damage }) => {
    const doc = combatMap();
    doc.defenses = [];
    doc.waves = [
      {
        wave: 1,
        prepTime: 0,
        isBoss: false,
        groups: [
          {
            enemyType: "stoneclaw",
            armored,
            count: 1,
            spawnId: "s1",
            pathId: "p1",
            interval: 0,
            delay: 0,
            hpMultiplier: 1,
            speedMultiplier: 40,
          },
        ],
      },
    ];
    const session = combatSession(doc);
    session.tick(0.01);
    if (breakArmor) {
      const [enemy] = session.getEnemies().values();
      enemy!.applyDamage(enemy!.maxArmorHp);
      expect(enemy!.armorHp).toBe(0);
      expect(enemy!.hp).toBe(enemy!.maxHp);
    }
    for (let i = 0; i < 50 && session.getLivingEnemyCount() > 0; i++) {
      session.tick(0.05);
    }
    expect(session.getLivingEnemyCount()).toBe(0);
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp - damage);
    expect(session.consumeKillShellPops()).toEqual([]);
  });

  it("cycleDefenseTargetMode updates the placed defense", () => {
    const session = combatSession(combatMap());
    expect(session.map.getDefenses()[0]!.targetMode).toBe("first");
    expect(session.cycleDefenseTargetMode("d1")).toBe(true);
    expect(session.map.getDefenses()[0]!.targetMode).toBe("last");
  });

  it("getWaveFeedbackState distinguishes first prep, release, and later prep", () => {
    const doc = combatMap();
    doc.waves = [
      {
        wave: 1,
        prepTime: 2,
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
            speedMultiplier: 0.02,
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
            speedMultiplier: 0.02,
          },
        ],
      },
    ];
    const session = combatSession(doc);
    expect(session.getWaveFeedbackState()).toBe("not_started");
    session.tick(2);
    expect(session.getWaveFeedbackState()).toBe("started");
    expect(session.waveDirector.getWaveSpawnReleaseFraction()).toBe(0);
    session.tick(0.05);
    expect(session.waveDirector.getWaveSpawnReleaseFraction()).toBe(1);
    expect(session.getWaveFeedbackState()).toBe("passed");
    for (let i = 0; i < 500 && session.getLivingEnemyCount() > 0; i++) {
      session.tick(0.2);
    }
    expect(session.waveDirector.getWaveIndex()).toBe(1);
    expect(session.getWaveFeedbackState()).toBe("preparation");
  });
});
