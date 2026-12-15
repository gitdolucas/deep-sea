import { describe, expect, it } from "vitest";
import { ENEMY_VARIANTS, ENEMY_VARIANT_KEYS } from "../src/game/enemy-variants.js";
import { GameSession } from "../src/game/game-session.js";
import { analyzeMapStrategyHints } from "../src/game/map-strategy-hints.js";
import type { MapDocument } from "../src/game/map-types.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import type { DefenseLevel, DefenseTypeKey, GridPos, TargetMode } from "../src/game/types.js";
import { LEVELS } from "../src/render/levels.js";
import builds from "./fixtures/campaign-builds.json" with { type: "json" };

type Build = readonly [DefenseTypeKey, number, number, DefenseLevel, TargetMode?];
const referenceBuilds = builds as unknown as Readonly<Record<string, readonly (readonly Build[])[]>>;
const STEP_SEC = 1 / 30;

function replay(doc: MapDocument, plan: readonly (readonly Build[])[], startEarly: boolean) {
  const session = new GameSession(doc);
  for (const wave of doc.waves) {
    if (session.getOutcome() !== "playing") break;
    const buys = plan[wave.wave - 1] ?? [];
    for (const [type, x, z, level, target = "first"] of buys) {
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

describe("campaign maps", () => {
  it("ships 17 distinct layouts and uses all four variants of each enemy", () => {
    expect(LEVELS).toHaveLength(17);
    const layouts = LEVELS.map(({ document }) => JSON.stringify(document.paths.map((p) => p.waypoints)));
    expect(new Set(layouts).size).toBe(17);
    const roster = LEVELS.flatMap(({ document }) => document.waves.flatMap((wave) => wave.groups));
    for (const type of Object.keys(ENEMY_VARIANTS)) {
      const used = roster.filter((g) => g.enemyType === type).map((g) => g.variant ?? "standard");
      expect(new Set(used)).toEqual(new Set(ENEMY_VARIANT_KEYS));
    }
  });

  it.each(LEVELS)("balances $name for both wave start modes", ({ id, document }) => {
    expect(validateMapDocument(document)).toEqual([]);
    expect(analyzeMapStrategyHints(document)).toEqual([]);
    expect(document.tutorialObjectives).toBeUndefined();
    expect(document.defenses).toHaveLength(0);
    expect(document.paths.length).toBeGreaterThanOrEqual(3);
    expect(document.waves.length).toBeGreaterThanOrEqual(9);
    const pathsWithEnemies = new Set(document.waves.flatMap((wave) => wave.groups.map((g) => g.pathId)));
    expect(pathsWithEnemies.size).toBe(document.paths.length);
    expect(document.waves.every((wave) => (wave.shellBudget ?? 0) > 0)).toBe(true);

    const plan = referenceBuilds[id]!;
    expect(plan).toHaveLength(document.waves.length);
    expect(replay(document, [plan[0]!], true)).toBe("lose");
    expect(replay(document, plan, true)).toBe("win");
    expect(replay(document, plan, false)).toBe("win");
  }, 15_000);
});
