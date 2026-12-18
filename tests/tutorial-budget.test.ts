import { describe, expect, it } from "vitest";
import firstSpark from "../tutorial/01-first-spark.json" with { type: "json" };
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument } from "../src/game/map-types.js";

function sessionWithReserve(shells = 400): GameSession {
  return new GameSession({
    ...firstSpark as unknown as MapDocument,
    startingShells: shells,
    availableDefenses: ["arc_spine", "bubble_shotgun"],
    waves: firstSpark.waves.map(({ wave }) => ({ wave, prepTime: 20, groups: [], isBoss: false })),
    tutorialObjectives: [
      { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
      { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
      { wave: 2, action: "build", defense: "bubble_shotgun", position: [8, 6] },
      { wave: 2, action: "build", defense: "bubble_shotgun", position: [2, 1] },
      { wave: 2, action: "build", defense: "bubble_shotgun", position: [9, 8] },
    ],
  });
}

describe("tutorial shell reservation", () => {
  it("protects all next-wave builds while allowing affordable upgrades and early planned builds", () => {
    const session = sessionWithReserve();
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 192 });
    expect(session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3])).toBe(true);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.economy.getShells()).toBe(325);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.economy.getShells()).toBe(225);
    expect(session.isTutorialBuildBudgetLocked("bubble_shotgun", [4, 7])).toBe(true);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "optional", [4, 7])).toBe(false);
    expect(session.economy.getShells()).toBe(225);
    expect(session.tryPurchaseDefenseL1("arc_spine", "optional-arc", [4, 7])).toBe(true);
    expect(session.economy.getShells()).toBe(200);
    expect(session.tryPurchaseDefenseL1("arc_spine", "overspend", [3, 7])).toBe(false);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "planned-1", [8, 6])).toBe(true);
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 128 });
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "planned-2", [2, 1])).toBe(true);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "planned-3", [9, 8])).toBe(true);
    expect(session.getTutorialShellReserve()).toBeUndefined();
  });

  it("keeps the complete next-wave budget available even when no enemies pay shells", () => {
    const session = sessionWithReserve();
    expect(session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3])).toBe(true);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.tryPurchaseDefenseL1("arc_spine", "optional", [4, 7])).toBe(true);
    expect(session.economy.getShells()).toBe(200);
    session.startWaveEarly();
    session.tick(1 / 30);
    for (const [id, position] of [["a", [8, 6]], ["b", [2, 1]], ["c", [9, 8]]] as const) {
      expect(session.getDefenseBuildCost("bubble_shotgun", position)).toBe(64);
      expect(session.tryPurchaseDefenseL1("bubble_shotgun", id, position)).toBe(true);
    }
    expect(session.economy.getShells()).toBe(8);
  });

  it("blocks optional upgrades while reserving the next wave", () => {
    const session = sessionWithReserve(300);
    expect(session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3])).toBe(true);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    const tower = session.map.getDefenseAt([6, 3])!;
    expect(session.economy.getShells()).toBe(225);
    expect(session.isTutorialUpgradeBudgetLocked(tower)).toBe(true);
    expect(session.tryUpgradeDefense(tower.id)).toBe(false);
    expect(session.economy.getShells()).toBe(225);
    session.economy.earn(67);
    expect(session.isTutorialUpgradeBudgetLocked(tower)).toBe(false);
    expect(session.tryUpgradeDefense(tower.id)).toBe(true);
    expect(session.economy.getShells()).toBe(192);
  });

  it("releases reserved shells for early guided builds even with a short balance", () => {
    const session = sessionWithReserve(40);
    expect(session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3])).toBe(true);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.economy.getShells()).toBe(40);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "planned", [8, 6])).toBe(false);
    session.economy.earn(24);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "planned", [8, 6])).toBe(true);
    expect(session.economy.getShells()).toBe(0);
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 128 });
  });

  it("covers required spending that would otherwise consume the next-wave reserve", () => {
    const session = new GameSession({
      ...firstSpark as unknown as MapDocument,
      startingShells: 100,
      availableDefenses: ["arc_spine", "bubble_shotgun"],
      tutorialObjectives: [
        { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
        { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
        { wave: 2, action: "build", defense: "bubble_shotgun", position: [8, 6] },
      ],
    });
    expect(session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3])).toBe(true);
    expect(session.economy.getShells()).toBe(75);
    const tower = session.map.getDefenseAt([6, 3])!;
    expect(session.getDefenseUpgradeCost(tower)).toBe(11);
    expect(session.tryUpgradeDefense(tower.id)).toBe(true);
    expect(session.economy.getShells()).toBe(64);
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 64 });
    expect(session.getDefenseSalvageValue(session.map.getDefenseAt([6, 3])!)).toBe(18);
  });

  it("reserves every upgrade step and rebuilding a missing future target", () => {
    const session = new GameSession({
      ...firstSpark as unknown as MapDocument,
      startingShells: 400,
      defenses: [{ id: "prebuilt", type: "arc_spine", position: [8, 6], level: 1, targetMode: "first" }],
      tutorialObjectives: [
        { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
        { wave: 2, action: "upgrade", defense: "arc_spine", position: [8, 6], level: 3 },
      ],
    });
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 150 });
    expect(session.trySalvageDefense("prebuilt")).toBe(true);
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 175 });
  });

  it("allows an early upgrade to use its own reservation without consuming another objective's budget", () => {
    const session = new GameSession({
      ...firstSpark as unknown as MapDocument,
      startingShells: 150,
      availableDefenses: ["arc_spine", "bubble_shotgun"],
      tutorialObjectives: [
        { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
        { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
        { wave: 2, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 3 },
        { wave: 2, action: "build", defense: "bubble_shotgun", position: [8, 6] },
      ],
    });
    expect(session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3])).toBe(true);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 164 });
    expect(session.economy.getShells()).toBe(150);
    expect(session.tryUpgradeDefense("guided")).toBe(true);
    expect(session.economy.getShells()).toBe(50);
    expect(session.getTutorialShellReserve()).toEqual({ wave: 2, shells: 64 });
  });

  it("does not change spending outside the tutorial", () => {
    const session = new GameSession({ ...firstSpark as unknown as MapDocument, tutorialObjectives: undefined });
    expect(session.getTutorialShellReserve()).toBeUndefined();
    expect(session.tryPurchaseDefenseL1("arc_spine", "normal", [2, 1])).toBe(true);
  });
});
