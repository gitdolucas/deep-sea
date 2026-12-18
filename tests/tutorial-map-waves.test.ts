import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assert, describe, expect, it } from "vitest";
import { REINFORCEMENTS } from "./fixtures/tutorial-reinforcements.js";
import type { EnemyController } from "../src/game/enemy-controller.js";
import { GameSession } from "../src/game/game-session.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import type { MapDocument } from "../src/game/map-types.js";
import type { DefenseTypeKey, GridPos } from "../src/game/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("map-01-tutorial waves (docs/prd-mvp.md pins)", () => {
  it("matches PRD counts, intervals, prep times, and wave-3 HP/speed multipliers", () => {
    const raw = readFileSync(
      join(__dirname, "../data/maps/map-01-tutorial.json"),
      "utf8",
    );
    const doc = JSON.parse(raw) as MapDocument;
    const [w1, w2, w3] = doc.waves;

    expect(w1?.prepTime).toBe(20);
    expect(w1?.groups[0]?.count).toBe(5);
    expect(w1?.groups[0]?.interval).toBe(1.8);
    expect(w1?.groups[0]?.hpMultiplier).toBe(1);
    expect(w1?.groups[0]?.speedMultiplier).toBe(1);

    expect(w2?.prepTime).toBe(15);
    expect(w2?.groups[0]?.count).toBe(10);
    expect(w2?.groups[0]?.interval).toBe(1.2);

    expect(w3?.prepTime).toBe(15);
    expect(w3?.groups[0]?.count).toBe(8);
    expect(w3?.groups[0]?.interval).toBe(0.8);
    expect(w3?.groups[0]?.hpMultiplier).toBe(1.2);
    expect(w3?.groups[0]?.speedMultiplier).toBe(1.1);
    expect(w3?.groups[1]?.count).toBe(6);
    expect(w3?.groups[1]?.interval).toBe(0.6);
    expect(w3?.groups[1]?.delay).toBe(8);
    expect(w3?.groups[1]?.hpMultiplier).toBe(1.3);
    expect(w3?.groups[1]?.speedMultiplier).toBe(1.15);
  });
});

describe("Split Current", () => {
  const doc = JSON.parse(
    readFileSync(join(__dirname, "../tutorial/02-split-current.json"), "utf8"),
  ) as MapDocument;

  it("alternates the two entrances and introduces armor in the fifth wave", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.availableDefenses).toEqual(["arc_spine"]);
    expect(doc.paths).toHaveLength(2);
    expect(doc.waves.map((wave) => wave.groups.map((group) => group.pathId))).toEqual([
      ["path_left"], ["path_right"], ["path_left"], ["path_right"], ["path_left"],
    ]);
    for (const wave of doc.waves) {
      for (const group of wave.groups) {
        expect(group.enemyType).toBe("stoneclaw");
        expect(group.armored ?? false).toBe(wave.wave === 5);
      }
    }
  });

  it.each([
    { opening: "at the left bend", buildSites: [[2, 4], [12, 4], [4, 7], [10, 7]], takesEarlyDamage: false },
    { opening: "near the left entrance", buildSites: [[1, 1], [12, 4], [2, 4], [10, 7]], takesEarlyDamage: true },
  ] as const)("earns a second tower and is winnable after starting $opening", ({ buildSites, takesEarlyDamage }) => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });

    for (const [index] of doc.waves.entries()) {
      expect(session.waveDirector.getWaveIndex()).toBe(index);
      if (index === 1) {
        expect(session.castle.getCurrentHp() < session.castle.maxHp).toBe(takesEarlyDamage);
      }
      const site = buildSites[index];
      if (site) expect(session.tryPurchaseArcSpineL1(`arc_${index}`, site)).toBe(true);
      if (index === 0) {
        expect(session.tryPurchaseArcSpineL1("right_too_early", buildSites[1])).toBe(false);
      }

      session.waveDirector.skipPrep();
      for (let tick = 0; tick < 850 && session.waveDirector.getWaveIndex() === index; tick++) {
        if (session.getOutcome() !== "playing") break;
        session.tick(0.05);
      }
    }

    expect(session.getOutcome()).toBe("win");
  });
});

describe("Bubble Narrows", () => {
  const doc = JSON.parse(
    readFileSync(join(__dirname, "../tutorial/03-bubble-narrows.json"), "utf8"),
  ) as MapDocument;

  it("unlocks Bubble Machine Gun and introduces Razoreels in the second wave", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.availableDefenses).toEqual(["arc_spine", "bubble_shotgun"]);
    expect(doc.defenses).toEqual([]);
    expect(doc.waves.map((wave) => wave.groups.map((group) => group.enemyType))).toEqual([
      ["stoneclaw"], ["razoreel"], ["stoneclaw", "stoneclaw", "razoreel"],
    ]);
    expect(doc.waves[2]!.groups[0]).toMatchObject({ armored: true, count: 2, delay: 0 });
  });

  it.each([
    { opening: "at the shared bend", bubble: [10, 8] },
    { opening: "near the reef entrance", bubble: [2, 2] },
  ] as const)("is winnable by reinforcing a machine gun $opening", ({ bubble }) => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "first_bubble", bubble)).toBe(true);
    expect(session.tryPurchaseArcSpineL1("arc", [8, 7])).toBe(true);

    for (const [index] of doc.waves.entries()) {
      expect(session.waveDirector.getWaveIndex()).toBe(index);
      if (index === 1) {
        expect(session.tryPurchaseArcSpineL1("trench_arc", [10, 7])).toBe(true);
        expect(session.tryPurchaseArcSpineL1("reef_arc", [7, 5])).toBe(true);
      }
      if (index === 2) {
        expect(session.tryPurchaseArcSpineL1("bend_arc", [7, 7])).toBe(true);
        expect(session.tryPurchaseArcSpineL1("merge_arc", [8, 8])).toBe(true);
      }
      const { bubbleHits, eelKills, armoredKills } = playTutorialWave(session);
      if (index === 0) expect(bubbleHits).toBeGreaterThan(0);
      if (index === 1) expect(eelKills).toBe(5);
      if (index === 2) {
        expect(eelKills).toBeGreaterThanOrEqual(7);
        expect(armoredKills).toBe(2);
      }
    }

    expect(session.getOutcome()).toBe("win");
  });

  it("overruns the opening without reinforcements", () => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "bubble", [10, 8])).toBe(true);
    expect(session.tryPurchaseArcSpineL1("arc", [8, 7])).toBe(true);
    for (const _wave of doc.waves) playTutorialWave(session);
    expect(session.getOutcome()).toBe("lose");
  });
});

describe("Resonant Bend", () => {
  const doc = JSON.parse(
    readFileSync(join(__dirname, "../tutorial/04-resonant-bend.json"), "utf8"),
  ) as MapDocument;

  it("unlocks Vibration Zone for the swarm before introducing armored Razoreels", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.availableDefenses).toEqual(["arc_spine", "bubble_shotgun", "vibration_zone"]);
    const [swarm, armored, mix] = doc.waves;
    expect(swarm!.groups).toMatchObject([{ enemyType: "stoneclaw", count: 12, armored: false }]);
    expect(armored!.groups).toMatchObject([{ enemyType: "razoreel", count: 4, armored: true }]);
    expect(mix!.groups).toMatchObject([
      { enemyType: "stoneclaw", armored: false, count: 15 },
      { enemyType: "razoreel", armored: false, count: 4 },
      { enemyType: "razoreel", armored: true, count: 3 },
    ]);
  });

  it("breaks a Razoreel armor before finishing it with a later volley", () => {
    const eelWave = doc.waves[1]!;
    const session = new GameSession({
      ...doc,
      tutorialObjectives: undefined,
      defenses: [{ id: "shotgun", type: "bubble_shotgun", position: [12, 4], level: 2, targetMode: "closest" }],
      waves: [{ ...eelWave, wave: 1, groups: [{ ...eelWave.groups[0]!, count: 1 }] }],
    }, undefined, undefined, "spread");
    session.startWaveEarly();
    let eel: EnemyController | undefined;
    const healthAtShot: [armor: number, hp: number][] = [];
    for (let frame = 0; frame < 1200 && session.getOutcome() === "playing"; frame++) {
      session.tick(1 / 60);
      eel ??= session.getEnemies().values().next().value;
      for (const { defenseId } of session.consumeBubbleColumnFxEvents()) {
        if (defenseId !== "shotgun") continue;
        assert(eel, "The Razoreel must enter combat before the shotgun fires");
        healthAtShot.push([eel.armorHp, eel.hp]);
      }
    }

    assert(eel, "The Razoreel never entered combat");
    expect(healthAtShot).toEqual([[33, 33], [14, 33], [0, 28]]);
    expect(eel.isAlive()).toBe(false);
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
  });

  it.each([
    { opening: "inside the hairpin", zone: [6, 4], bubble: [5, 6], reinforceMerge: true },
    { opening: "near the entrance", zone: [1, 2], bubble: [5, 6], reinforceMerge: false },
  ] as const)("can beat the swarm starting $opening and reinforce for armored Razoreels", ({ zone, bubble, reinforceMerge }) => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("vibration_zone", "slow", zone)).toBe(true);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "hairpin_bubble", bubble)).toBe(true);
    expect(session.tryPurchaseArcSpineL1("opening_arc", [5, 7])).toBe(true);

    for (const [index] of doc.waves.entries()) {
      expect(session.waveDirector.getWaveIndex()).toBe(index);
      if (index === 1) {
        expect(session.tryPurchaseArcSpineL1("trench_arc", [11, 5])).toBe(true);
        expect(session.tryPurchaseDefenseL1("arc_spine", "trench_arc_two", [10, 7])).toBe(true);
      }
      if (index === 2) {
        expect(session.map.trySetDefenseTargetMode("trench_arc_two", "first")).toBe(true);
        if (reinforceMerge) {
          expect(session.tryPurchaseDefenseL1("arc_spine", "merge_arc", [10, 9])).toBe(true);
          expect(session.tryPurchaseArcSpineL1("backup_arc", [11, 6])).toBe(true);
        } else {
          expect(session.tryPurchaseArcSpineL1("merge_arc", [10, 9])).toBe(true);
          expect(session.tryPurchaseArcSpineL1("backup_arc", [11, 6])).toBe(true);
          expect(session.tryPurchaseArcSpineL1("exit_arc", [12, 6])).toBe(true);
        }
      }
      const { peakSlowed, armoredKills } = playTutorialWave(session);
      if (index === 0) expect(peakSlowed).toBeGreaterThanOrEqual(3);
      if (index === 1) expect(armoredKills).toBe(4);
      if (index === 2) expect(armoredKills).toBe(3);
    }

    expect(session.getOutcome()).toBe("win");
  });

  it("overruns the original defense when it stays static for the last wave", () => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("vibration_zone", "slow", [6, 4])).toBe(true);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "hairpin_bubble", [5, 4])).toBe(true);
    playTutorialWave(session);
    expect(session.tryPurchaseArcSpineL1("trench_arc", [11, 5])).toBe(true);
    expect(session.tryPurchaseDefenseL1("arc_spine", "trench_arc_two", [10, 7])).toBe(true);
    playTutorialWave(session);
    playTutorialWave(session);
    expect(session.getOutcome()).toBe("lose");
  });
});

describe("Tideheart Reach", () => {
  const doc = JSON.parse(
    readFileSync(join(__dirname, "../tutorial/05-tideheart-reach.json"), "utf8"),
  ) as MapDocument;

  it("clears with optional reinforcements and the first guided upgrade in wave five", () => {
    const upgrades = doc.tutorialObjectives!.filter((objective) => objective.action === "upgrade");
    expect(Math.min(...upgrades.map((objective) => objective.wave))).toBe(5);
    const session = new GameSession(doc);
    for (let wave = 1; wave <= 6; wave++) {
      let objective = session.getDueTutorialObjective();
      while (objective) {
        const success = objective.action === "build"
          ? session.tryPurchaseDefenseL1(objective.defense, `guided_${objective.position.join("_")}`, objective.position)
          : session.tryUpgradeDefense(session.map.getDefenseAt(objective.position)!.id);
        expect(success).toBe(true);
        objective = session.getDueTutorialObjective();
      }
      for (const extra of REINFORCEMENTS[doc.id]!.filter((step) => step.wave === wave)) {
        const tower = session.map.getDefenseAt(extra.position);
        const success = extra.action === "build"
          ? session.tryPurchaseDefenseL1(extra.defense, `optional_${extra.position.join("_")}`, extra.position)
          : tower && session.tryUpgradeDefense(tower.id);
        expect(success).toBe(true);
      }
      playTutorialWave(session);
      expect(session.getOutcome()).toBe(wave === 6 ? "win" : "playing");
    }
    expect(session.tutorial?.remaining).toBe(0);
  });

  it("lets a laser defeat a base Colossus before teaching the armored fight", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.availableDefenses).toEqual(["arc_spine", "bubble_shotgun", "vibration_zone", "tideheart_laser"]);
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("tideheart_laser", "laser", [7, 6])).toBe(true);

    expect(playTutorialWave(session).eelKills).toBe(8);
    playTutorialWave(session);
    expect(session.getDefensePops("laser")).toBe(9);
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);

    expect(session.tryUpgradeDefense("laser")).toBe(true);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "flank", [9, 7])).toBe(true);
    session.startWaveEarly();
    let sawArmorAbsorbDamage = false;
    let sawArmorBreak = false;
    let defeatedArmoredColossus = false;
    for (let frame = 0; frame < 2400 && session.waveDirector.getWaveIndex() === 2; frame++) {
      if (session.getOutcome() !== "playing") break;
      session.tick(1 / 60);
      defeatedArmoredColossus ||= session.consumeKillShellPops().some(
        (kill) => kill.enemyType === "abyssal_colossus" && kill.armored,
      );
      const colossus = [...session.getEnemies().values()].find(
        (enemy) => enemy.enemyType === "abyssal_colossus",
      );
      if (colossus && colossus.maxArmorHp > 0) {
        sawArmorAbsorbDamage ||= colossus.armorHp < colossus.maxArmorHp && colossus.hp === colossus.maxHp;
        sawArmorBreak ||= colossus.isEnraged();
      }
    }
    expect(sawArmorAbsorbDamage).toBe(true);
    expect(sawArmorBreak).toBe(true);
    expect(defeatedArmoredColossus).toBe(true);
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
    expect(session.waveDirector.getWaveIndex()).toBe(3);
  });

  it.each([
    { omitted: "laser upgrade", remainingHp: 0, outcome: "lose" },
    { omitted: "flank shotgun", remainingHp: 0, outcome: "lose" },
  ])("damages the Citadel in wave three without the $omitted", ({ omitted, remainingHp, outcome }) => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("tideheart_laser", "laser", [7, 6])).toBe(true);
    playTutorialWave(session);
    playTutorialWave(session);

    if (omitted !== "laser upgrade") expect(session.tryUpgradeDefense("laser")).toBe(true);
    if (omitted !== "flank shotgun") {
      expect(session.tryPurchaseDefenseL1("bubble_shotgun", "flank", [9, 7])).toBe(true);
    }
    playTutorialWave(session);
    expect(session.castle.getCurrentHp()).toBe(remainingHp);
    expect(session.getOutcome()).toBe(outcome);
  });

  it.each([
    { opening: "inside the long bend", builds: [
      [["tideheart_laser", [7, 6]]], [],
      [["upgrade", [7, 6]], ["bubble_shotgun", [9, 7]]],
      [["tideheart_laser", [12, 7]], ["tideheart_laser", [6, 6]], ["arc_spine", [10, 7]], ["arc_spine", [10, 8]]],
      [["tideheart_laser", [11, 5]], ["vibration_zone", [5, 5]], ["tideheart_laser", [10, 5]], ["upgrade", [5, 5]], ["vibration_zone", [6, 5]]],
      [["tideheart_laser", [7, 5]], ["arc_spine", [6, 7]], ["tideheart_laser", [12, 5]], ["upgrade", [5, 5]]],
    ] },
    { opening: "across from the bend", builds: [
      [["tideheart_laser", [9, 5]]], [["tideheart_laser", [7, 6]]],
      [["bubble_shotgun", [9, 7]]],
      [["arc_spine", [5, 5]], ["tideheart_laser", [7, 5]], ["tideheart_laser", [6, 7]], ["arc_spine", [10, 5]], ["vibration_zone", [7, 7]]],
      [["tideheart_laser", [6, 6]], ["upgrade", [6, 7]], ["vibration_zone", [12, 7]]],
      [["arc_spine", [12, 4]], ["upgrade", [5, 5]], ["arc_spine", [11, 5]], ["arc_spine", [10, 7]], ["upgrade", [11, 5]]],
    ] },
  ] as const)("can clear all six waves after starting $opening", ({ builds }) => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    for (const [index, orders] of builds.entries()) {
      for (const [type, tile] of orders) {
        if (type === "upgrade") {
          expect(session.tryUpgradeDefense(session.map.getDefenseAt(tile)!.id)).toBe(true);
        } else {
          expect(session.tryPurchaseDefenseL1(type, `defense_${tile[0]}_${tile[1]}`, tile)).toBe(true);
        }
      }
      const result = playTutorialWave(session);
      if (index === 3) expect(result.armoredKills).toBe(9);
      if (index === 5) {
        expect(result.peakLiving).toBeGreaterThanOrEqual(25);
        expect(result.eelKills).toBe(18);
        expect(result.armoredKills).toBe(17);
      }
      expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
    }
    expect(session.getOutcome()).toBe("win");
  });

  it("overruns the armor-wave defenses when mixed swarms hit both routes", () => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseDefenseL1("tideheart_laser", "laser", [7, 6])).toBe(true);
    playTutorialWave(session);
    playTutorialWave(session);
    expect(session.tryUpgradeDefense("laser")).toBe(true);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "flank", [9, 7])).toBe(true);
    playTutorialWave(session);
    expect(session.getOutcome()).toBe("playing");
    expect(session.waveDirector.getWaveIndex()).toBe(3);
    playTutorialWave(session);
    expect(session.getOutcome()).toBe("lose");
  });
});

function playTutorialWave(session: GameSession) {
  const index = session.waveDirector.getWaveIndex();
  session.startWaveEarly();
  let bubbleHits = 0;
  let eelKills = 0;
  let armoredKills = 0;
  let peakSlowed = 0;
  let peakLiving = 0;
  for (let tick = 0; tick < 900 && session.waveDirector.getWaveIndex() === index; tick++) {
    if (session.getOutcome() !== "playing") break;
    session.tick(0.05);
    bubbleHits += session.consumeBubblePopFx().length;
    for (const kill of session.consumeKillShellPops()) {
      if (kill.enemyType === "razoreel") eelKills++;
      if (kill.armored) armoredKills++;
    }
    const slowed = [...session.getEnemies().values()].filter((enemy) => enemy.isVibrationSlowed()).length;
    peakSlowed = Math.max(peakSlowed, slowed);
    peakLiving = Math.max(peakLiving, session.getEnemies().size);
    session.consumeCombatEvents();
  }
  return { bubbleHits, eelKills, armoredKills, peakSlowed, peakLiving };
}

describe("First Spark", () => {
  const doc = JSON.parse(
    readFileSync(join(__dirname, "../tutorial/01-first-spark.json"), "utf8"),
  ) as MapDocument;

  it("offers only Arc Spine and spawns only unarmored Stoneclaws", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.availableDefenses).toEqual(["arc_spine"]);
    for (const group of doc.waves.flatMap((wave) => wave.groups)) {
      expect(group.enemyType).toBe("stoneclaw");
      expect(group.armored).toBeFalsy();
    }

    const session = new GameSession(doc);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "locked", [6, 3])).toBe(false);
    expect(session.economy.getShells()).toBe(doc.startingShells);
    expect(session.map.getDefenses()).toEqual([]);
  });

  it.each([
    { opening: "inside the bend", first: [6, 3], second: [8, 6], takesEarlyDamage: false },
    { opening: "near the spawn", first: [2, 1], second: [6, 3], takesEarlyDamage: true },
  ] as const)("is winnable after starting $opening", ({ first, second, takesEarlyDamage }) => {
    const session = new GameSession({ ...doc, tutorialObjectives: undefined });
    expect(session.tryPurchaseArcSpineL1("first", first)).toBe(true);

    for (let index = 0; index < doc.waves.length; index++) {
      if (index === 1) {
        expect(session.castle.getCurrentHp() < session.castle.maxHp).toBe(takesEarlyDamage);
        expect(session.tryPurchaseArcSpineL1("second", second)).toBe(true);
      }

      session.waveDirector.skipPrep();
      let firedChain = false;
      for (let tick = 0; tick < 800; tick++) {
        if (session.getOutcome() !== "playing" || session.waveDirector.getWaveIndex() !== index) break;
        session.tick(0.05);
        const attacks = session.consumeCombatEvents();
        firedChain ||= attacks.some(({ hits }) => hits.length > 1);
      }
      if (index === 1) expect(firedChain).toBe(true);
    }

    expect(session.getOutcome()).toBe("win");
  });
});
