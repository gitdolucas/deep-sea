import { describe, expect, it } from "vitest";
import map from "../tutorial/06-citadel-crossroads.json" with { type: "json" };
import { REINFORCEMENTS } from "./fixtures/tutorial-reinforcements.js";
import { GameSession } from "../src/game/game-session.js";
import { analyzeMapStrategyHints } from "../src/game/map-strategy-hints.js";
import type { MapDocument } from "../src/game/map-types.js";
import { validateMapDocument } from "../src/game/map-validation.js";

const doc = map as unknown as MapDocument;

function playCrossroads(guideThroughWave: number) {
  const session = new GameSession(doc);
  let peakLiving = 0;
  let defeated = 0;
  const waveRewards: number[] = [];
  for (const [index, wave] of doc.waves.entries()) {
    expect(session.waveDirector.getWaveIndex()).toBe(index);
    const objectives = doc.tutorialObjectives!.filter((objective) =>
      objective.wave === wave.wave && objective.wave <= guideThroughWave,
    );
    for (const objective of objectives) {
      const id = `defense-${objective.position.join("-")}`;
      const success = objective.action === "build"
        ? session.tryPurchaseDefenseL1(objective.defense, id, objective.position)
        : session.tryUpgradeDefense(id);
      expect(success, `Wave ${wave.wave}, ${objective.action} ${id}`).toBe(true);
    }
    // After the opening lessons, the same defenses are independent player choices.
    for (const extra of (REINFORCEMENTS[doc.id] ?? []).filter((step) => step.wave === wave.wave && step.wave <= guideThroughWave)) {
      const defense = session.map.getDefenseAt(extra.position);
      const success = extra.action === "build"
        ? session.tryPurchaseDefenseL1(extra.defense, `defense-${extra.position.join("-")}`, extra.position)
        : defense && session.tryUpgradeDefense(defense.id);
      expect(success, `Wave ${wave.wave}, optional ${extra.action}`).toBe(true);
    }
    let shellsDropped = 0;
    const earnedBeforeWave = session.economy.getTotalShellsEarned();
    session.startWaveEarly();
    for (let frame = 0; frame < 1200 && session.waveDirector.getWaveIndex() === index; frame++) {
      if (session.getOutcome() !== "playing") break;
      session.tick(0.05);
      peakLiving = Math.max(peakLiving, session.getLivingEnemyCount());
      const kills = session.consumeKillShellPops();
      defeated += kills.length;
      shellsDropped += kills.reduce((total, kill) => total + kill.shells, 0);
      session.consumeCombatEvents();
      session.consumeBubbleColumnFxEvents();
      session.consumeBubblePopFx();
    }
    expect(session.economy.getTotalShellsEarned() - earnedBeforeWave).toBe(shellsDropped);
    waveRewards.push(shellsDropped);
    if (session.getOutcome() !== "playing") break;
  }
  return { session, defeated, peakLiving, waveRewards };
}

describe("Citadel Crossroads", () => {
  it("brings four routes into the center and escalates to all six enemy variants", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(analyzeMapStrategyHints(doc)).toEqual([]);
    expect(doc.waves).toHaveLength(10);
    expect(doc.castle.position).toEqual(doc.gridSize.map((tiles) => (tiles - 1) / 2));
    expect(doc.paths).toHaveLength(4);
    for (const path of doc.paths) {
      expect(path.waypoints.at(-1)).toEqual(doc.castle.position);
    }

    const finale = doc.waves[9]!;
    expect(finale.groups.reduce((total, group) => total + group.count, 0)).toBe(100);
    expect(new Set(finale.groups.map((group) => group.spawnId)).size).toBe(4);
    expect(new Set(finale.groups.map((group) => `${group.enemyType}:${group.armored}`)).size).toBe(6);
  });

  it("funds independent reinforcements and pays the exact budget on each full clear", () => {
    const { session, defeated, peakLiving, waveRewards } = playCrossroads(10);
    expect(session.getOutcome()).toBe("win");
    expect(session.tutorial?.remaining).toBe(0);
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
    expect(defeated).toBe(680);
    expect(peakLiving).toBeGreaterThanOrEqual(40);
    expect(waveRewards).toEqual(doc.waves.map((wave) => wave.shellBudget));
  });

  it("breaches the Citadel if reinforcements stop after wave five", () => {
    const { session } = playCrossroads(5);
    expect(session.waveDirector.getWaveIndex()).toBeGreaterThanOrEqual(5);
    expect(session.castle.getCurrentHp()).toBe(0);
    expect(session.getOutcome()).toBe("lose");
  });
});
