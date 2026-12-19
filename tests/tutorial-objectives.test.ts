import { describe, expect, it } from "vitest";
import { REINFORCEMENTS } from "./fixtures/tutorial-reinforcements.js";
import { GameSession } from "../src/game/game-session.js";
import { buildCostL1 } from "../src/game/defense-build-costs.js";
import { DefenseController } from "../src/game/defense-controller.js";
import { terrainGroundBarrier, terrainHeightBounds } from "../src/game/map-terrain.js";
import type { MapDocument } from "../src/game/map-types.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import { legacyTutorialLevels } from "../src/render/legacy-tutorial-levels.js";
import firstSpark from "../tutorial/01-first-spark.json" with { type: "json" };

describe("guided tutorial missions", () => {
  it("introduces shelves, then a buildable pillar, then trenches with continuous routes", () => {
    const maps = legacyTutorialLevels().map(({ document }) => document);
    expect(maps.map(({ terrain }) => terrainHeightBounds(terrain))).toEqual([
      { min: 0, max: 0 }, { min: 0, max: 1 }, { min: 0, max: 2 }, { min: -1, max: 2 },
    ]);
    const reach = maps[2]!;
    const pillar = reach.terrain!.find(({ rock }) => rock);
    expect(pillar).toMatchObject({ position: reach.tutorialObjectives![0]!.position, size: [1, 1], height: 2 });
    for (const { terrain, paths } of maps) {
      for (const { waypoints } of paths) {
        for (let i = 1; i < waypoints.length; i++) {
          expect(terrainGroundBarrier(terrain, waypoints[i - 1]!, waypoints[i]!)).toBeUndefined();
        }
      }
    }
  });

  const plans = legacyTutorialLevels().flatMap(({ document: doc, name }) => [
    { doc, name, launch: "Send Wave" },
    { doc, name, launch: "prep countdown" },
  ]);

  it.each(plans)("defends the Citadel without leaks in $name with $launch", ({ doc, launch }) => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.tutorialObjectives?.length).toBeGreaterThan(0);
    const session = new GameSession(doc);

    for (const [index, wave] of doc.waves.entries()) {
      expect(session.waveDirector.getWaveIndex()).toBe(index);
      for (const objective of doc.tutorialObjectives!.filter((step) => step.wave === wave.wave)) {
        expect(session.tutorial?.next).toBe(objective);
        const before = session.economy.getShells();
        const reserve = session.getTutorialShellReserve()?.shells ?? 0;
        if (objective.action === "build") {
          const id = `guided_${session.map.getDefenses().length}`;
          expect(session.getDefenseBuildCost(objective.defense, objective.position)).toBeLessThanOrEqual(buildCostL1(objective.defense));
          expect(session.tryPurchaseDefenseL1(objective.defense, id, objective.position)).toBe(true);
        } else {
          const defense = session.map.getDefenseAt(objective.position);
          expect(session.getDefenseUpgradeCost(defense!)).toBeLessThanOrEqual(
            DefenseController.upgradeShellCost(defense!.level, buildCostL1(objective.defense))!,
          );
          expect(session.tryUpgradeDefense(defense!.id)).toBe(true);
        }
        expect(session.economy.getShells()).toBeGreaterThanOrEqual(Math.min(before, reserve));
      }
      // Later maps leave reinforcement choices to the player after the guided action.
      for (const extra of (REINFORCEMENTS[doc.id] ?? []).filter((step) => step.wave === wave.wave)) {
        const defense = session.map.getDefenseAt(extra.position);
        const success = extra.action === "build"
          ? session.tryPurchaseDefenseL1(extra.defense, `optional_${extra.position.join("_")}`, extra.position)
          : defense && session.tryUpgradeDefense(defense.id);
        expect(success, `Optional ${extra.action} in wave ${wave.wave}`).toBe(true);
      }
      if (launch === "Send Wave") {
        session.startWaveEarly();
      } else {
        for (let frame = 0; frame < 3600 && session.waveDirector.getPhase() === "prep"; frame++) {
          session.tick(Math.min(1 / 30, session.waveDirector.getPrepRemaining() || Number.EPSILON));
        }
      }
      for (let frame = 0; frame < 3600 && session.waveDirector.getPhase() === "active"; frame++) {
        if (session.getOutcome() !== "playing") break;
        session.tick(1 / 30);
      }
      expect(session.castle.getCurrentHp(), `Citadel after wave ${wave.wave}`).toBe(doc.castle.hp);
    }

    expect(session.tutorial?.remaining).toBe(0);
    expect(session.getOutcome()).toBe("win");
  });

  it("covers both routes in Tideheart Reach from the marked bubble position", () => {
    const original = legacyTutorialLevels().find(({ name }) => name === "Tideheart Reach")!.document;
    const playThroughWaveThree = (position: [number, number]) => {
      const doc = structuredClone(original);
      for (const objective of doc.tutorialObjectives!) {
        if (objective.defense === "bubble_shotgun" && objective.position[0] === 9 && objective.position[1] === 7) {
          objective.position = position;
        }
      }
      const session = new GameSession(doc);
      for (const wave of doc.waves.slice(0, 3)) {
        for (const objective of doc.tutorialObjectives!.filter((step) => step.wave === wave.wave)) {
          if (objective.action === "build") {
            expect(session.tryPurchaseDefenseL1(objective.defense, `d${session.map.getDefenses().length}`, objective.position)).toBe(true);
          } else {
            expect(session.tryUpgradeDefense(session.map.getDefenseAt(objective.position)!.id)).toBe(true);
          }
        }
        session.startWaveEarly();
        for (let frame = 0; frame < 3600 && session.getOutcome() === "playing" && session.waveDirector.getPhase() === "active"; frame++) {
          session.tick(1 / 30);
        }
      }
      return session.castle.getCurrentHp();
    };
    expect(playThroughWaveThree([9, 7])).toBe(original.castle.hp);
    expect(playThroughWaveThree([12, 7])).toBeLessThan(original.castle.hp);
  });

  it("covers a build shortfall only on the due tile", () => {
    const doc: MapDocument = {
      ...firstSpark as unknown as MapDocument,
      startingShells: 14,
      tutorialObjectives: [
        { action: "build", wave: 1, defense: "arc_spine", position: [6, 3] },
        { action: "build", wave: 2, defense: "arc_spine", position: [8, 6] },
      ],
    };
    const session = new GameSession(doc);
    expect(session.economy.getShells()).toBe(14);
    expect(session.getDefenseBuildCost("arc_spine", [6, 3])).toBe(0);
    expect(session.tryPurchaseArcSpineL1("elsewhere", [2, 1])).toBe(false);
    expect(session.tryPurchaseArcSpineL1("early", [8, 6])).toBe(false);
    expect(session.tryPurchaseArcSpineL1("guided", [6, 3])).toBe(true);
    expect(session.economy.getShells()).toBe(14);
    expect(session.economy.getTotalShellsEarned()).toBe(0);
    expect(session.trySalvageDefense("guided")).toBe(true);
    expect(session.economy.getShells()).toBe(14);
    expect(session.tryPurchaseArcSpineL1("replacement", [6, 3])).toBe(false);
  });

  it("covers only the marked upgrade and refunds only the paid shells on downgrade", () => {
    const doc: MapDocument = {
      ...firstSpark as unknown as MapDocument,
      startingShells: 35,
      defenses: [{ id: "other", type: "arc_spine", position: [9, 8], level: 1, targetMode: "first" }],
      tutorialObjectives: [
        { action: "build", wave: 1, defense: "arc_spine", position: [6, 3] },
        { action: "upgrade", wave: 1, defense: "arc_spine", position: [6, 3], level: 2 },
      ],
    };
    const session = new GameSession(doc);
    expect(session.tryPurchaseArcSpineL1("guided", [6, 3])).toBe(true);
    expect(session.tryUpgradeDefense("other")).toBe(false);
    const guided = session.map.getDefenseAt([6, 3])!;
    expect(session.getDefenseUpgradeCost(guided)).toBe(10);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.tutorial?.remaining).toBe(0);
    expect(session.getDefenseSalvageValue(guided)).toBe(17);
    expect(session.tryDowngradeDefense("guided")).toBe(true);
    expect(session.economy.getShells()).toBe(10);
    expect(session.tryUpgradeDefense("guided")).toBe(false);
  });

  it("allows early reinforcement while preserving the scheduled upgrade lesson", () => {
    const doc: MapDocument = {
      ...firstSpark as unknown as MapDocument,
      startingShells: 350,
      waves: firstSpark.waves.map(({ wave }) => ({ wave, prepTime: 20, groups: [], isBoss: false })),
      tutorialObjectives: [
        { action: "build", wave: 1, defense: "arc_spine", position: [6, 3] },
        { action: "build", wave: 2, defense: "arc_spine", position: [8, 6] },
        { action: "upgrade", wave: 3, defense: "arc_spine", position: [6, 3], level: 3 },
      ],
    };
    const session = new GameSession(doc);
    expect(session.tryPurchaseArcSpineL1("elsewhere", [2, 1])).toBe(false);
    expect(session.tryPurchaseArcSpineL1("early", [8, 6])).toBe(false);
    expect(session.economy.getShells()).toBe(350);
    expect(session.tryPurchaseArcSpineL1("first", [6, 3])).toBe(true);
    expect(session.tryPurchaseArcSpineL1("early", [8, 6])).toBe(true);
    expect(session.tryUpgradeDefense("first")).toBe(false);
    expect(session.tryMoveDefenseStep("first", "down")).toBe(false);
    expect(session.economy.getShells()).toBe(300);

    session.startWaveEarly();
    session.tick(1 / 30);
    expect(session.tutorial?.remaining).toBe(1);
    expect(session.tryUpgradeDefense("first")).toBe(false);
    expect(session.tryUpgradeDefense("early")).toBe(false);
    expect(session.economy.getShells()).toBe(300);

    session.startWaveEarly();
    session.tick(1 / 30);
    expect(session.tryUpgradeDefense("early")).toBe(false);
    expect(session.tryUpgradeDefense("first")).toBe(true);
    expect(session.tutorial?.remaining).toBe(1);
    expect(session.tryUpgradeDefense("first")).toBe(true);
    expect(session.tutorial?.remaining).toBe(0);
    expect(session.tryUpgradeDefense("early")).toBe(true);
    expect(session.tryPurchaseArcSpineL1("extra", [2, 1])).toBe(true);
  });

  it("allows rebuilding a missing defense on its due upgrade tile", () => {
    const session = new GameSession({
      ...firstSpark as unknown as MapDocument,
      tutorialObjectives: [
        { action: "build", wave: 1, defense: "arc_spine", position: [6, 3] },
        { action: "upgrade", wave: 1, defense: "arc_spine", position: [6, 3], level: 2 },
      ],
    });
    expect(session.tryPurchaseArcSpineL1("first", [6, 3])).toBe(true);
    expect(session.trySalvageDefense("first")).toBe(true);
    expect(session.tryPurchaseArcSpineL1("replacement", [6, 3])).toBe(true);
    expect(session.tutorial?.remaining).toBe(1);
    expect(session.tryUpgradeDefense("replacement")).toBe(true);
    expect(session.tutorial?.remaining).toBe(0);
  });

  it("requires a fresh attempt after clearing every wave without the objectives", () => {
    const doc: MapDocument = {
      ...firstSpark as unknown as MapDocument,
      waves: [{ wave: 1, prepTime: 0, groups: [], isBoss: false }],
      tutorialObjectives: [{ action: "build", wave: 1, defense: "arc_spine", position: [6, 3] }],
    };
    const session = new GameSession(doc);
    session.tick(1 / 30);
    expect(session.waveDirector.getPhase()).toBe("completed");
    expect(session.castle.getCurrentHp()).toBe(doc.castle.hp);
    expect(session.hasFailedTutorial()).toBe(true);
    expect(session.getOutcome()).toBe("lose");
    expect(session.tryPurchaseArcSpineL1("late", [6, 3])).toBe(false);
    expect(new GameSession(doc).tutorial?.remaining).toBe(1);
  });
});
