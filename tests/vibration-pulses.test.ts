import { describe, expect, it } from "vitest";
import { applyAurasFromDefenses } from "../src/game/aura-system.js";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { RAZOREEL_STUN_MOTION } from "../src/game/enemy-stats.js";
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument } from "../src/game/map-types.js";
import type { DefenseSnapshot } from "../src/game/types.js";
import { vibrationCooldownRemainingSec, vibrationWaveContact, vibrationWavesInTick } from "../src/game/vibration-pulses.js";

const zone: DefenseSnapshot = {
  id: "gong", type: "vibration_zone", level: 3, position: [0, 0], targetMode: "first",
};

function enemy(speedMultiplier = 0.1, elevation = 0, maxArmorHp = 0) {
  return new EnemyController({
    id: "mob", enemyType: "stoneclaw", pathId: "lane", waypoints: [[1, 0], [1, 10]],
    pathProgress: 0, hp: 100, maxHp: 100, speedMultiplier, elevation, maxArmorHp,
  });
}

describe("Vibration Zone dizzy waves", () => {
  it("counts down to the next primary strike across both waves", () => {
    const { stompSec, echoDelaySec, cycleSec } = VIBRATION_PULSE;
    expect(cycleSec).toBe(5);
    expect(vibrationCooldownRemainingSec(0)).toBeCloseTo(stompSec);
    expect(vibrationCooldownRemainingSec(stompSec)).toBeCloseTo(5);
    expect(vibrationCooldownRemainingSec(stompSec + echoDelaySec)).toBeCloseTo(5 - echoDelaySec);
    expect(vibrationCooldownRemainingSec(stompSec + cycleSec - 0.1)).toBeCloseTo(0.1);
    expect(vibrationCooldownRemainingSec(stompSec + cycleSec)).toBeCloseTo(5);
  });
  it.each([-2, 0, 2])("affects every mob within one level of a tower at elevation %i", (source) => {
    const defense = { ...zone, elevation: source };
    for (const delta of [-2, -1, 0, 1, 2]) {
      const mob = enemy(0.01, source + delta);
      const inReach = Math.abs(delta) <= 1;
      applyAurasFromDefenses(new Map([[mob.id, mob]]), [defense], 0.01);
      expect(mob.isVibrationSlowed()).toBe(inReach);
      mob.tickDamageOverTime(0.5, (target, damage) => target.applyDamage(damage));
      expect(mob.hp).toBe(inReach ? 98 : 100);
      mob.tickMovement(0.1, [], undefined, vibrationWavesInTick([defense], VIBRATION_PULSE.stompSec, 0.1));
      expect(mob.getStunElapsedSec() !== undefined).toBe(inReach);
    }
  });

  it("holds enemies continuously through both waves, even in overlapping zones", () => {
    const mob = enemy();
    const zones = [zone, { ...zone, id: "overlap", position: [0, 1] as const }];
    const hits: { start: number; end?: number; progress: number; releasedProgress?: number }[] = [];
    const dt = 0.01;
    let stunned = false;
    for (let i = 0; i < (VIBRATION_PULSE.cycleSec + 4) / dt; i++) {
      const time = i * dt;
      mob.tickMovement(dt, [], undefined, vibrationWavesInTick(zones, time, dt));
      const active = mob.getStunElapsedSec() !== undefined;
      if (active && !stunned) hits.push({ start: time, progress: mob.getPathProgress() });
      if (active && stunned) expect(mob.getPathProgress()).toBe(hits.at(-1)!.progress);
      if (!active && stunned) {
        hits.at(-1)!.end = time;
        hits.at(-1)!.releasedProgress = mob.getPathProgress();
      }
      stunned = active;
    }
    expect(hits).toHaveLength(2);
    const { stompSec, cycleSec, echoDelaySec, travelSec } = VIBRATION_PULSE;
    for (const [cycle, hit] of hits.entries()) {
      expect(hit.start).toBeLessThan(stompSec + cycle * cycleSec + echoDelaySec);
      expect(hit.end).toBeCloseTo(stompSec + cycle * cycleSec + echoDelaySec + travelSec, 1);
    }
    expect(hits[1]!.progress).toBeGreaterThan(hits[0]!.releasedProgress!);
  });

  it("lets a Razoreel coast into the primary stun, holds it through the echo, and then accelerates", () => {
    const eel = new EnemyController({
      id: "eel", enemyType: "razoreel", pathId: "lane", waypoints: [[0, 0], [0, 10]],
      pathProgress: 0, hp: 100, maxHp: 100, speedMultiplier: 1, maxArmorHp: 40,
    });
    applyAurasFromDefenses(new Map([[eel.id, eel]]), [zone], 0);
    const { brakeSec, recoverySec } = RAZOREEL_STUN_MOTION;
    let time = VIBRATION_PULSE.stompSec;
    const tick = (dt: number) => {
      eel.tickMovement(dt, [], undefined, vibrationWavesInTick([zone], time, dt));
      time += dt;
    };
    tick(brakeSec / 2);
    expect(eel.getGridPosition()[1]).toBeGreaterThan(0);
    expect(eel.getStunElapsedSec()).toBeDefined();
    tick(brakeSec / 2);
    const stopped = eel.getGridPosition()[1];
    expect(stopped).toBeCloseTo(1.1 * brakeSec / 2);
    const echoEnd = VIBRATION_PULSE.stompSec + VIBRATION_PULSE.echoDelaySec + VIBRATION_PULSE.travelSec;
    tick(echoEnd - time);
    expect(eel.getGridPosition()[1]).toBeCloseTo(stopped);
    expect(eel.getStunElapsedSec()).toBeUndefined();
    expect(eel.armorHp).toBe(24);
    tick(recoverySec);
    expect(eel.getGridPosition()[1] - stopped).toBeCloseTo(1.1 * recoverySec / 2);
  });

  it("sweeps both pulses even in a long movement tick and leaves out-of-range enemies alone", () => {
    const mob = enemy(0.01);
    const baseline = enemy(0.01);
    const dt = 3;
    const waves = vibrationWavesInTick([zone], 0, dt);
    mob.tickMovement(dt, [], undefined, waves);
    baseline.tickMovement(dt);
    const firstContact = vibrationWaveContact(waves[0]!, [1, 0], baseline.getGridPosition(), 0, dt)!;
    const echoEnd = VIBRATION_PULSE.stompSec + VIBRATION_PULSE.echoDelaySec + VIBRATION_PULSE.travelSec;
    expect(mob.getPathProgress() / baseline.getPathProgress()).toBeCloseTo((dt - echoEnd + firstContact) / dt);
    expect(mob.getStunElapsedSec()).toBeUndefined();
    const outside = enemy();
    const control = enemy();
    outside.tickMovement(dt, [], undefined, vibrationWavesInTick([{ ...zone, position: [8, 8] }], 0, dt));
    control.tickMovement(dt);
    expect(outside.getPathProgress()).toBe(control.getPathProgress());
  });

  it.each([[1, 4], [2, 6], [3, 8]] as const)("L%i removes %i armor per wave even with overlapping towers", (level, damage) => {
    const mob = enemy(0.01, 0, 40);
    const waves = vibrationWavesInTick([{ ...zone, level }, { ...zone, id: "overlap", level }], 0, 3);
    const hits: number[] = [];
    mob.onDamageApplied = (amount) => hits.push(amount);
    mob.tickMovement(3, [], undefined, waves);
    expect(hits).toEqual([damage, damage]);
    expect(mob.armorHp).toBe(40 - 2 * damage);
    expect(mob.hp).toBe(100);
    expect(mob.consumeVibrationArmorChips()).toBe(2);
    expect(mob.consumeVibrationArmorChips()).toBe(0);
  });

  it("breaks the remaining armor without spilling damage into health", () => {
    const waves = vibrationWavesInTick([zone], 0, 3);
    const armored = enemy(0.01, 0, 10);
    const unarmored = enemy(0.01);
    const hits: [number, boolean, number][] = [];
    armored.onDamageApplied = (...hit) => hits.push(hit);
    armored.tickMovement(3, [], undefined, waves);
    unarmored.tickMovement(3, [], undefined, waves);
    expect(hits).toEqual([[8, false, 8], [2, true, 2]]);
    expect(armored.isEnraged()).toBe(true);
    expect(armored.hp).toBe(100);
    expect(unarmored.hp).toBe(100);
    expect(armored.consumeVibrationArmorChips()).toBe(1);
    expect(unarmored.consumeVibrationArmorChips()).toBe(0);
  });

  it("does not hit an enemy introduced behind an already-passed primary wave", () => {
    const mob = enemy(0.01);
    const elapsed = VIBRATION_PULSE.stompSec + 0.5;
    mob.tickMovement(0.1, [], undefined, vibrationWavesInTick([zone], elapsed, 0.1));
    expect(mob.getStunElapsedSec()).toBeUndefined();
    const echoStart = VIBRATION_PULSE.stompSec + VIBRATION_PULSE.echoDelaySec;
    mob.tickMovement(0.1, [], undefined, vibrationWavesInTick([zone], echoStart, 0.1));
    expect(mob.getStunElapsedSec()).toBeDefined();
    const progress = mob.getPathProgress();
    const echoEnd = echoStart + VIBRATION_PULSE.travelSec;
    mob.tickMovement(0.8, [], undefined, vibrationWavesInTick([zone], echoStart + 0.1, 0.8));
    expect(mob.getPathProgress()).toBe(progress);
    mob.tickMovement(0.1, [], undefined, vibrationWavesInTick([zone], echoEnd - 0.06, 0.1));
    expect(mob.getStunElapsedSec()).toBeUndefined();
    expect(mob.getPathProgress()).toBeGreaterThan(progress);
  });

  it("drives daze and armor damage with the GameSession simulation clock", () => {
    const doc: MapDocument = {
      id: "daze", name: "Daze", difficulty: "normal", gridSize: [12, 6],
      castle: { position: [11, 0], size: [1, 1], hp: 100 },
      paths: [{ id: "lane", waypoints: [[0, 0], [11, 0]] }],
      spawnPoints: [{ id: "spawn", position: [0, 0], pathIds: ["lane"] }], decorations: [],
      defenses: [{ ...zone, level: 1, position: [1, 1] }],
      waves: [{ wave: 1, prepTime: 0, isBoss: false, groups: [{
        enemyType: "stoneclaw", count: 1, spawnId: "spawn", pathId: "lane", interval: 0,
        delay: 0, hpMultiplier: 1, speedMultiplier: 0.1, armored: true,
      }] }],
    };
    const session = new GameSession(doc, undefined, {});
    expect(session.getDefenseCooldownRemaining(zone.id)).toBeCloseTo(VIBRATION_PULSE.stompSec);
    let hits = 0;
    let dazed = false;
    for (let i = 0; i < 350; i++) {
      session.tick(0.01);
      const mob = session.getEnemies().values().next().value as EnemyController | undefined;
      const active = mob?.getStunElapsedSec() !== undefined;
      if (active && !dazed) hits++;
      dazed = active;
    }
    expect(session.getVibrationElapsedSec()).toBeCloseTo(3.5);
    expect(session.getDefenseCooldownRemaining(zone.id)).toBeCloseTo(2.7);
    expect(hits).toBe(1);
    const [mob] = session.getEnemies().values();
    expect(mob!.armorHp).toBe(mob!.maxArmorHp - 8);
    expect(mob!.hp).toBe(mob!.maxHp);
    expect(session.consumeArmorFeedback()).toEqual({ hits: 2, breaks: 0 });
    expect(session.getMatchStats().damageDealt).toBe(8);
  });
});
