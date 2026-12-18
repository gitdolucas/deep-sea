import { describe, expect, it } from "vitest";
import campaignOpener from "../data/campaign/map-01-tutorial.json" with { type: "json" };
import splitCurrent from "../tutorial/02-split-current.json" with { type: "json" };
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument } from "../src/game/map-types.js";
import { coveredWaveSpawnIds, findWaveDefenseHint } from "../src/game/wave-defense-hint.js";
import { COMBAT_STEP_SEC } from "../src/game/wave-types.js";

const guidedMap = splitCurrent as unknown as MapDocument;
const freeMap = { ...guidedMap, tutorialObjectives: undefined };

describe("preparation defense hint", () => {
  it("reports only next-wave spawns with a reachable route", () => {
    const purchase = { type: "arc_spine" as const, position: [2, 4] as const };
    expect(coveredWaveSpawnIds(guidedMap, guidedMap.waves[0]!, purchase)).toEqual(["spawn_left"]);
    expect(coveredWaveSpawnIds(guidedMap, guidedMap.waves[1]!, purchase)).toEqual([]);
    const both = { ...guidedMap.waves[0]!, groups: [...guidedMap.waves[0]!.groups, ...guidedMap.waves[1]!.groups] };
    expect(coveredWaveSpawnIds(guidedMap, both, purchase)).toEqual(["spawn_left"]);
  });

  it("finds a legal placement that protects the citadel and leaves the live session untouched", () => {
    const session = new GameSession(freeMap);
    const hint = findWaveDefenseHint(structuredClone(session.snapshotWavePrep()!));

    expect(hint).toMatchObject({
      kind: "build",
      purchase: { type: "arc_spine", cost: 25 },
      hpSaved: 12,
      survives: true,
    });
    if (hint.kind !== "build") throw new Error("Expected a build recommendation");
    expect(session.map.getDefenses()).toEqual([]);
    expect(session.economy.getShells()).toBe(freeMap.startingShells);
    expect(session.tryPurchaseDefenseL1(hint.purchase.type, "recommended", hint.purchase.position)).toBe(true);
    expect(findWaveDefenseHint(session.snapshotWavePrep()!)).toEqual({ kind: "no-build" });

    session.startWaveEarly();
    expect(session.snapshotWavePrep()).toBeUndefined();
    for (let tick = 0; tick < 1200 && session.waveDirector.getPhase() === "active"; tick++) {
      session.tick(COMBAT_STEP_SEC);
    }
    expect(session.waveDirector.getWaveIndex()).toBe(1);
    expect(session.castle.getCurrentHp()).toBe(session.castle.maxHp);
    session.castle.applyDamage(4);
    const next = session.snapshotWavePrep()!;
    expect(next.map.waves.map(({ wave }) => wave)).toEqual([2]);
    expect(next.map.defenses).toEqual(session.map.getDefenses());
    expect(next.shells).toBe(session.economy.getShells());
    expect(GameSession.fromWavePrepSnapshot(next).castle.getCurrentHp()).toBe(session.castle.maxHp - 4);
  });

  it("respects the guided build tile and tutorial shell credit", () => {
    const session = new GameSession(guidedMap, { shells: 0 });

    expect(findWaveDefenseHint(session.snapshotWavePrep()!)).toMatchObject({
      kind: "build",
      purchase: { type: "arc_spine", position: [2, 4], cost: 0 },
      hpSaved: 12,
    });
    expect(session.tutorial?.remaining).toBe(guidedMap.tutorialObjectives?.length);
  });

  it("avoids spending shells when the current defenses already hold", () => {
    const session = new GameSession({ ...freeMap, startingShells: 100 });
    expect(session.tryPurchaseDefenseL1("arc_spine", "bend", [2, 4])).toBe(true);

    expect(findWaveDefenseHint(session.snapshotWavePrep()!)).toEqual({ kind: "safe" });
  });

  it("finds the best damage reduction when the citadel still needs more defenses", () => {
    const session = new GameSession(campaignOpener as unknown as MapDocument, undefined, undefined, "spread");
    expect(GameSession.fromWavePrepSnapshot(session.snapshotWavePrep()!).bubbleAttackMode).toBe("spread");
    const hint = findWaveDefenseHint(session.snapshotWavePrep()!);

    expect(hint).toMatchObject({
      kind: "build",
      hpSaved: 0,
      survives: false,
      damagePrevented: expect.any(Number),
    });
    if (hint.kind !== "build") throw new Error("Expected a build recommendation");
    expect(hint.damagePrevented).toBeGreaterThan(0);
    expect(session.economy.canAfford(hint.purchase.cost)).toBe(true);
  });
});
