import { describe, expect, it } from "vitest";
import first from "../tutorial/01-first-spark.json" with { type: "json" };
import bubble from "../tutorial/03-bubble-narrows.json" with { type: "json" };
import tideheart from "../tutorial/05-tideheart-reach.json" with { type: "json" };
import crossroads from "../tutorial/06-citadel-crossroads.json" with { type: "json" };
import { GameSession } from "../src/game/game-session.js";
import { isInSupplyArea } from "../src/game/supply-cards.js";
import type { MapDocument } from "../src/game/map-types.js";

function enemyAppears(session: GameSession, armored = false) {
  session.startWaveEarly();
  for (let i = 0; i < 1000; i++) {
    session.tick(1 / 30);
    const enemy = [...session.getEnemies().values()].find((e) => e.isAlive() && (!armored || e.armorHp > 0));
    if (enemy) return enemy;
  }
  throw new Error("No suitable enemy spawned");
}

describe("tutorial spell training", () => {
  it("offers one free Freeze only after an enemy appears", () => {
    const session = new GameSession(first as unknown as MapDocument);
    expect(session.getTutorialSpell()).toBe("freeze");
    expect(session.unlockTutorialSpellIfReady()).toBe(false);
    expect(session.tryCastSpell("freeze", [0, 0])).toBe(0);
    const enemy = enemyAppears(session);
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    const shells = session.economy.getShells();
    expect(session.tryCastSpell("armorBreak", enemy.getGridPosition())).toBe(0);
    expect(session.tryCastSpell("freeze", enemy.getGridPosition())).toBeGreaterThan(0);
    expect(session.economy.getShells()).toBe(shells);
    expect(session.tryCastSpell("freeze", enemy.getGridPosition())).toBe(0);
  });

  it("lets the next First Spark enemy enter the ice before it melts", () => {
    const session = new GameSession(first as unknown as MapDocument);
    expect(session.tryPurchaseDefenseL1("arc_spine", "tower", [6, 3])).toBe(true);
    const firstEnemy = enemyAppears(session);
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    const p = firstEnemy.getGridPosition();
    const center = [Math.round(p[0]), Math.round(p[1])] as const;
    expect(session.tryCastSpell("freeze", center)).toBe(1);
    let newcomerEntered = false;
    for (let i = 0; i < 90 && session.getFrozenGround(); i++) {
      session.tick(1 / 30);
      if ([...session.getEnemies().values()].some((enemy) => enemy.id !== firstEnemy.id &&
          isInSupplyArea(center, enemy.getGridPosition()))) newcomerEntered = true;
    }
    expect(newcomerEntered).toBe(true);
  });

  it("offers Armor Break only once an armored enemy is present", () => {
    const map = bubble as unknown as MapDocument;
    const session = new GameSession({ ...map, waves: [map.waves[2]!] });
    expect(session.unlockTutorialSpellIfReady()).toBe(false);
    const enemy = enemyAppears(session, true);
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    const shells = session.economy.getShells();
    expect(session.tryCastSpell("armorBreak", enemy.getGridPosition())).toBeGreaterThan(0);
    expect(enemy.armorHp).toBe(0);
    expect(session.economy.getShells()).toBe(shells);
  });

  it("teaches Defense Boost at the guided upgrade and records the objective", () => {
    const map = tideheart as unknown as MapDocument;
    const session = new GameSession({ ...map, waves: [map.waves[4]!], tutorialObjectives: [
      { wave: 5, action: "build", defense: "tideheart_laser", position: [7, 6] },
      { wave: 5, action: "upgrade", defense: "tideheart_laser", position: [7, 6], level: 2 },
    ] });
    expect(session.unlockTutorialSpellIfReady()).toBe(false);
    expect(session.tryPurchaseDefenseL1("tideheart_laser", "laser", [7, 6])).toBe(true);
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    const shells = session.economy.getShells();
    expect(session.tryCastSpell("defenseBoost", [7, 6])).toBe(1);
    expect(session.map.getDefenseAt([7, 6])?.level).toBe(2);
    expect(session.tutorial?.remaining).toBe(0);
    expect(session.economy.getShells()).toBe(shells);
  });

  it("unlocks Defense Boost after manual upgrades and affects every tower in range", () => {
    const map = tideheart as unknown as MapDocument;
    const session = new GameSession({ ...map, waves: [map.waves[4]!], tutorialObjectives: [
      { wave: 5, action: "build", defense: "tideheart_laser", position: [7, 6] },
      { wave: 5, action: "build", defense: "arc_spine", position: [6, 5] },
      { wave: 5, action: "upgrade", defense: "tideheart_laser", position: [7, 6], level: 2 },
      { wave: 6, action: "upgrade", defense: "arc_spine", position: [6, 5], level: 2 },
    ] });
    expect(session.tryPurchaseDefenseL1("tideheart_laser", "laser", [7, 6])).toBe(true);
    expect(session.tryPurchaseDefenseL1("arc_spine", "arc", [6, 5])).toBe(true);
    expect(session.tryUpgradeDefense("laser")).toBe(true);
    expect(session.getDueTutorialObjective()).toBeUndefined();
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    expect(session.tryCastSpell("defenseBoost", [7, 6])).toBe(2);
    expect(session.map.getDefenseAt([7, 6])?.level).toBe(3);
    expect(session.map.getDefenseAt([6, 5])?.level).toBe(2);
    expect(session.tutorial?.remaining).toBe(0);
  });

  it("records multiple upgrade objectives satisfied by one area spell", () => {
    const map = tideheart as unknown as MapDocument;
    const session = new GameSession({ ...map, waves: [map.waves[4]!], tutorialObjectives: [
      { wave: 5, action: "build", defense: "tideheart_laser", position: [7, 6] },
      { wave: 5, action: "build", defense: "arc_spine", position: [6, 5] },
      { wave: 5, action: "upgrade", defense: "tideheart_laser", position: [7, 6], level: 2 },
      { wave: 6, action: "upgrade", defense: "arc_spine", position: [6, 5], level: 2 },
    ] });
    expect(session.tryPurchaseDefenseL1("tideheart_laser", "laser", [7, 6])).toBe(true);
    expect(session.tryPurchaseDefenseL1("arc_spine", "arc", [6, 5])).toBe(true);
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    expect(session.tryCastSpell("defenseBoost", [7, 6])).toBe(2);
    expect(session.tutorial?.remaining).toBe(0);
  });

  it("unlocks Citadel Repair only after damage, including in wave one", () => {
    const map = crossroads as unknown as MapDocument;
    const session = new GameSession(map);
    expect(session.unlockTutorialSpellIfReady()).toBe(false);
    const secondWave = new GameSession({ ...map, waves: [map.waves[1]!] });
    expect(secondWave.unlockTutorialSpellIfReady()).toBe(false);
    expect(session.tryCastSpell("citadelRepair")).toBe(0);
    session.castle.applyDamage(3);
    expect(session.unlockTutorialSpellIfReady()).toBe(true);
    const shells = session.economy.getShells();
    expect(session.tryCastSpell("citadelRepair")).toBe(3);
    expect(session.economy.getShells()).toBe(shells);
  });
});
