import { describe, expect, it } from "vitest";
import { defenseCoverageAt, defenseEngagementRadius } from "../src/game/defense-coverage.js";
import { ENEMY_VARIANT_KEYS } from "../src/game/enemy-variants.js";
import { GameSession } from "../src/game/game-session.js";
import { analyzeMapStrategyHints } from "../src/game/map-strategy-hints.js";
import type { MapDocument } from "../src/game/map-types.js";
import { terrainGroundBarrier, terrainHeightAt, terrainHeightBounds } from "../src/game/map-terrain.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import { SUPPLY_CARDS } from "../src/game/supply-cards.js";
import type { DefenseLevel, DefenseTypeKey, GridPos, TargetMode } from "../src/game/types.js";
import { missionDepths } from "../src/render/descent-data.js";
import { CAMPAIGNS, HARD_LEVELS, NIGHTMARE_LEVELS, NORMAL_LEVELS, campaignForDifficulty } from "../src/render/levels.js";
import { TUTORIAL_LEVELS } from "../src/render/tutorial-levels.js";
import builds from "./fixtures/campaign-builds.json" with { type: "json" };
import normalBuilds from "./fixtures/normal-builds.json" with { type: "json" };
import hardBuilds from "./fixtures/hard-builds.json" with { type: "json" };

type Build = readonly [DefenseTypeKey, number, number, DefenseLevel, TargetMode?];
type DefenseBoost = readonly ["defenseBoost", x: number, z: number, expectedUpgrades: number];
type CampaignAction = Build | DefenseBoost;
const referenceBuilds = builds as unknown as Readonly<Record<string, readonly (readonly CampaignAction[])[]>>;
const normalReferenceBuilds = normalBuilds as unknown as typeof referenceBuilds;
const hardReferenceBuilds = hardBuilds as unknown as typeof referenceBuilds;
const STEP_SEC = 1 / 30;

function expectContinuousRoutes(doc: MapDocument): void {
  for (const { id, waypoints } of doc.paths) {
    for (let i = 1; i < waypoints.length; i++) {
      const from = waypoints[i - 1]!;
      const to = waypoints[i]!;
      expect(terrainGroundBarrier(doc.terrain, from, to), `${id}: ${from} → ${to}`).toBeUndefined();
    }
  }
}

function replay(doc: MapDocument, plan: readonly (readonly CampaignAction[])[], startEarly: boolean) {
  const session = new GameSession(doc);
  for (const wave of doc.waves) {
    if (session.getOutcome() !== "playing") break;
    const actions = plan[wave.wave - 1] ?? [];
    for (const action of actions) {
      if (action[0] === "defenseBoost") {
        const [, x, z, expectedUpgrades] = action;
        const shellsBefore = session.economy.getShells();
        expect(session.hasCastSpell()).toBe(false);
        expect(session.tryCastSpell("defenseBoost", [x, z]), `wave ${wave.wave}, Defense Boost at ${x},${z}`).toBe(expectedUpgrades);
        expect(session.economy.getShells()).toBe(shellsBefore - SUPPLY_CARDS.defenseBoost.castCost);
        expect(session.hasCastSpell()).toBe(true);
        continue;
      }

      const [type, x, z, level, target = "first"] = action;
      const id = `defense_${x}_${z}`;
      const position: GridPos = [x, z];
      const applied = level === 1
        ? session.tryPurchaseDefenseL1(type, id, position)
        : session.tryUpgradeDefense(id);
      expect(applied, `wave ${wave.wave}, ${type} Lv${level} at ${position}`).toBe(true);
      if (target !== "first") session.map.trySetDefenseTargetMode(id, target);
    }
    if (startEarly) session.startWaveEarly();
    while (session.waveDirector.getPhase() === "prep") session.tick(STEP_SEC);

    const frameLimit = 4 * 60 / STEP_SEC;
    for (let frame = 0; frame < frameLimit && session.getOutcome() === "playing" &&
      session.waveDirector.getPhase() === "active"; frame++) {
      session.tick(STEP_SEC);
      session.consumeKillShellPops();
      session.consumeCombatEvents();
      session.consumeBubbleColumnFxEvents();
      session.consumeBubblePopFx();
    }
    expect(session.waveDirector.getPhase() === "active" && session.getOutcome() === "playing").toBe(false);
  }
  return session.getOutcome();
}

describe("Nightmare campaign maps", () => {
  it("ships 17 distinct layouts and uses all four variants of each campaign enemy", () => {
    expect(NIGHTMARE_LEVELS).toHaveLength(17);
    const layouts = NIGHTMARE_LEVELS.map(({ document }) => JSON.stringify(document.paths.map((p) => p.waypoints)));
    expect(new Set(layouts).size).toBe(17);
    const roster = NIGHTMARE_LEVELS.flatMap(({ document }) => document.waves.flatMap((wave) => wave.groups));
    for (const type of ["stoneclaw", "razoreel", "abyssal_colossus"] as const) {
      const used = roster.filter((g) => g.enemyType === type).map((g) => g.variant ?? "standard");
      expect(new Set(used)).toEqual(new Set(ENEMY_VARIANT_KEYS));
    }
  });

  it.each(NIGHTMARE_LEVELS)("balances $name for both wave start modes", ({ id, document }) => {
    expect(validateMapDocument(document)).toEqual([]);
    expect(analyzeMapStrategyHints(document)).toEqual([]);
    expect(document.difficulty).toBe("nightmare");
    expect(document.tutorialObjectives).toBeUndefined();
    expect(document.defenses).toHaveLength(0);
    expect(document.paths.length).toBeGreaterThanOrEqual(3);
    expect(document.waves.length).toBeGreaterThanOrEqual(9);
    expectContinuousRoutes(document);
    const { min, max } = terrainHeightBounds(document.terrain);
    expect(min).toBeLessThan(0);
    expect(max).toBeGreaterThan(0);
    const pathsWithEnemies = new Set(document.waves.flatMap((wave) => wave.groups.map((g) => g.pathId)));
    expect(pathsWithEnemies.size).toBe(document.paths.length);
    expect(document.waves.every((wave) => (wave.shellBudget ?? 0) > 0)).toBe(true);

    const plan = referenceBuilds[id]!;
    expect(plan).toHaveLength(document.waves.length);
    expect(replay(document, [plan[0]!], true)).toBe("lose");
    expect(replay(document, plan, true)).toBe("win");
    expect(replay(document, plan, false)).toBe("win");
  }, 15_000);

  it.each<{ name: string; low: GridPos; perch: GridPos; route: GridPos }>([
    { name: "Tidebreak Shoals", low: [14, 9], perch: [11, 7], route: [15, 5] },
    { name: "Siege Meridian", low: [11, 6], perch: [11, 7], route: [11, 8] },
    { name: "Vice Grip", low: [10, 14], perch: [13, 14], route: [9, 11] },
    { name: "Double Helix", low: [12, 9], perch: [10, 9], route: [14, 8] },
  ])("breaks line of sight from the low tile in $name", ({ name, low, perch, route }) => {
    const { document } = NIGHTMARE_LEVELS.find((level) => level.name === name)!;
    const { map } = new GameSession(document);
    const radius = defenseEngagementRadius("tideheart_laser", 1);
    expect(map.isLegalTowerTile(low)).toBe(true);
    expect(map.isLegalTowerTile(perch)).toBe(true);
    expect(defenseCoverageAt("tideheart_laser", low, route, radius)).toBe("covered");
    expect(defenseCoverageAt("tideheart_laser", low, route, radius, document.terrain)).toBe("blocked");
    expect(defenseCoverageAt("tideheart_laser", perch, route, radius, document.terrain)).toBe("covered");
  });
});

describe("Normal campaign maps", () => {
  it("ships five distinct layouts per zone across three zones", () => {
    const campaign = campaignForDifficulty(null);
    expect(campaign.levels).toHaveLength(15);
    const depths = missionDepths(campaign.levels.length, campaign.zones);
    expect(depths.map(({ zoneIndex }) => zoneIndex)).toEqual([
      0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2,
    ]);
    const layouts = NORMAL_LEVELS.map(({ document }) => JSON.stringify(document.paths.map((path) => path.waypoints)));
    expect(new Set(layouts).size).toBe(15);
    const ids = [...CAMPAIGNS.flatMap(({ levels }) => levels), ...TUTORIAL_LEVELS].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(NORMAL_LEVELS)("gives $name a viable opening in both wave start modes", ({ id, document }) => {
    expect(validateMapDocument(document)).toEqual([]);
    expect(analyzeMapStrategyHints(document)).toEqual([]);
    expect(document.difficulty).toBe("normal");
    expectContinuousRoutes(document);
    const plan = normalReferenceBuilds[id]!;
    expect(plan).toHaveLength(document.waves.length);
    expect(replay(document, plan, true)).toBe("win");
    expect(replay(document, plan, false)).toBe("win");
  });

  it("leaves time to recover after covering only the inlet in Lantern Bend", () => {
    const { document } = NORMAL_LEVELS[0]!;
    expect(replay(document, [], false)).toBe("lose");
    expect(replay(document, [
      [["arc_spine", 2, 3, 1]],
      [["arc_spine", 4, 4, 1], ["arc_spine", 6, 6, 1]],
      [["bubble_shotgun", 9, 6, 1]],
    ], false)).toBe("win");
  });
});

describe("Hard campaign maps", () => {
  it("ships 15 new layouts across three zones with five maps each", () => {
    const campaign = campaignForDifficulty("hard");
    expect(campaign.levels).toHaveLength(15);
    expect(missionDepths(campaign.levels.length, campaign.zones).map(({ zoneIndex }) => zoneIndex))
      .toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
    const levels = CAMPAIGNS.flatMap(({ levels }) => levels);
    const layouts = levels.map(({ document }) => JSON.stringify(document.paths.map((path) => path.waypoints)));
    expect(new Set(layouts).size).toBe(levels.length);
  });

  it.each(HARD_LEVELS)("requires reinforcements to beat $name", ({ id, document }) => {
    expect(validateMapDocument(document)).toEqual([]);
    expect(analyzeMapStrategyHints(document)).toEqual([]);
    expect(document.difficulty).toBe("hard");
    expect(document.paths.length).toBeGreaterThanOrEqual(3);
    expect(document.waves.length).toBeGreaterThanOrEqual(7);
    expect(document.waves.some(({ isBoss }) => isBoss)).toBe(true);
    expectContinuousRoutes(document);
    const plan = hardReferenceBuilds[id]!;
    expect(plan).toHaveLength(document.waves.length);
    expect(replay(document, [plan[0]!], true)).toBe("lose");
    expect(replay(document, plan, true)).toBe("win");
    expect(replay(document, plan, false)).toBe("win");
  }, 15_000);

  it.each<{
    name: string;
    low: GridPos;
    perch: GridPos;
    route: GridPos;
  }>([
    { name: "Breaker Shelf", low: [6, 8], perch: [8, 10], route: [10, 11] },
    { name: "Fourfold Current", low: [7, 13], perch: [9, 12], route: [5, 9] },
    { name: "Black Kelp Crown", low: [7, 9], perch: [8, 9], route: [10, 7] },
    { name: "Abyssal Lock", low: [8, 7], perch: [9, 9], route: [7, 9] },
  ])("makes the perch a better firing position in $name", ({ name, low, perch, route }) => {
    const { document } = HARD_LEVELS.find((level) => level.name === name)!;
    const { terrain } = document;
    const { map } = new GameSession(document);
    const radius = defenseEngagementRadius("tideheart_laser", 1);
    expect(map.isLegalTowerTile(low)).toBe(true);
    expect(map.isLegalTowerTile(perch)).toBe(true);
    expect(terrainHeightAt(terrain, perch)).toBeGreaterThan(terrainHeightAt(terrain, low));
    expect(defenseCoverageAt("tideheart_laser", low, route, radius, terrain)).toBe("blocked");
    expect(defenseCoverageAt("tideheart_laser", perch, route, radius, terrain)).toBe("covered");
  });
});
