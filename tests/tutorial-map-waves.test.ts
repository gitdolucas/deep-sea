import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GameSession } from "../src/game/game-session.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import type { MapDocument } from "../src/game/map-types.js";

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
    const session = new GameSession(doc);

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

  it("unlocks Bubble Shotgun and introduces Razoreels in the second wave", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(doc.availableDefenses).toEqual(["arc_spine", "bubble_shotgun"]);
    expect(doc.defenses).toEqual([]);
    expect(doc.waves.map((wave) => wave.groups.map((group) => group.enemyType))).toEqual([
      ["stoneclaw"], ["razoreel"], ["stoneclaw", "razoreel"],
    ]);
  });

  it.each([
    { opening: "at the shared bend", bubble: [10, 8], needsReinforcement: false },
    { opening: "near the reef entrance", bubble: [2, 2], needsReinforcement: true },
  ] as const)("is winnable with a shotgun $opening", ({ bubble, needsReinforcement }) => {
    const session = new GameSession(doc);
    expect(session.tryPurchaseDefenseL1("bubble_shotgun", "first_bubble", bubble)).toBe(true);
    expect(session.tryPurchaseArcSpineL1("arc", [8, 7])).toBe(true);

    for (const [index] of doc.waves.entries()) {
      expect(session.waveDirector.getWaveIndex()).toBe(index);
      if (index === 2 && needsReinforcement) {
        expect(session.castle.getCurrentHp()).toBeLessThan(session.castle.maxHp);
        expect(session.tryPurchaseDefenseL1("bubble_shotgun", "choke_bubble", [10, 8])).toBe(true);
      }

      session.startWaveEarly();
      let bubbleHits = 0;
      let eelKills = 0;
      for (let tick = 0; tick < 900 && session.waveDirector.getWaveIndex() === index; tick++) {
        if (session.getOutcome() !== "playing") break;
        session.tick(0.05);
        bubbleHits += session.consumeBubblePopFx().length;
        eelKills += session.consumeKillShellPops().filter((kill) => kill.enemyType === "razoreel").length;
      }
      if (index !== 1 || !needsReinforcement) expect(bubbleHits).toBeGreaterThan(0);
      if (index === 2) expect(eelKills).toBe(4);
    }

    expect(session.getOutcome()).toBe("win");
    if (!needsReinforcement) expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
  });
});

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
    const session = new GameSession(doc);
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
