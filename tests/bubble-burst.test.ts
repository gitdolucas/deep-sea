import { describe, expect, it } from "vitest";
import { BUBBLE_BURST, BubbleBurst, bubbleAttackModeFromQuery } from "../src/game/bubble-burst.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { buildDefenseUpgradeCompare, buildPlacedDefenseTooltipSpec } from "../src/game/placed-defense-tooltip.js";
import { GameSession } from "../src/game/game-session.js";
import { defenseCoverageAt } from "../src/game/defense-coverage.js";
import type { MapDocument, TerrainRegion } from "../src/game/map-types.js";
import type { GridPos } from "../src/game/types.js";
import axial from "../data/experiments/bubble-burst-axial.json" with { type: "json" };
import transverse from "../data/experiments/bubble-burst-transverse.json" with { type: "json" };

function enemy(id: string, x: number, z = 0, pathId = "lane"): EnemyController {
  return new EnemyController({
    id, pathId, enemyType: "stoneclaw", waypoints: [[0, z], [10, z]],
    pathProgress: x / 10, hp: 100, maxHp: 100, speedMultiplier: 1,
  });
}

const angle = (origin: GridPos, aim: GridPos) => Math.atan2(aim[1] - origin[1], aim[0] - origin[0]);
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

describe("bubble burst", () => {
  it("defaults game URLs to burst while allowing explicit legacy spread", () => {
    expect(bubbleAttackModeFromQuery(null)).toBe("sweep");
    expect(bubbleAttackModeFromQuery("sweep")).toBe("sweep");
    expect(bubbleAttackModeFromQuery("invalid")).toBe("sweep");
    expect(bubbleAttackModeFromQuery("spread")).toBe("spread");
  });

  it("fires exactly six straight shots at 90 ms intervals down a line", () => {
    const enemies = [enemy("first", 8), enemy("second", 6), enemy("third", 4)];
    const burst = new BubbleBurst([9, 0], 5, enemies[0]!, enemies);
    const shots = [burst.aim];
    expect(burst.tick(0.089, enemies)).toEqual([]);
    shots.push(...burst.tick(0.001, enemies).map(shot => shot.aim));
    expect(shots).toHaveLength(2);
    shots.push(...burst.tick(1, enemies).map(shot => shot.aim));
    expect(shots).toHaveLength(6);
    expect(burst.finished).toBe(true);
    for (const aim of shots) expect(aim).toEqual([8, expect.closeTo(0, 6)]);
    expect(burst.tick(1, enemies)).toEqual([]);
  });

  it("sweeps backwards across a transverse lane without exceeding turn speed", () => {
    const enemies = [enemy("first", 7), enemy("second", 5), enemy("third", 3)];
    const origin: GridPos = [5, 2];
    const burst = new BubbleBurst(origin, 5, enemies[0]!, enemies);
    const angles = [angle(origin, burst.aim)];
    for (let i = 1; i < BUBBLE_BURST.count; i++) {
      const shots = burst.tick(BUBBLE_BURST.intervalSec, enemies);
      expect(shots).toHaveLength(1);
      angles.push(angle(origin, shots[0]!.aim));
    }
    for (let i = 1; i < angles.length; i++) {
      const delta = angleDelta(angles[i - 1]!, angles[i]!);
      expect(delta).toBeLessThanOrEqual(1e-6);
      expect(Math.abs(delta)).toBeLessThanOrEqual(BUBBLE_BURST.turnRateRadPerSec * BUBBLE_BURST.intervalSec + 1e-6);
    }
    expect(angles.at(-1)!).toBeLessThan(angles[0]!);
    expect(angles.at(-1)!).toBeGreaterThan(-3 * Math.PI / 4);
  });

  it("does not change routes when the locked route is empty", () => {
    const initial = enemy("first", 4);
    const other = enemy("decoy", 4, 5, "other");
    const origin: GridPos = [4, 2];
    const burst = new BubbleBurst(origin, 6, initial, [initial, other]);
    const aim = burst.aim;
    const shots = burst.tick(1, [other]);
    expect(shots).toHaveLength(5);
    expect(shots.every(shot => shot.aim[0] === aim[0] && shot.aim[1] === aim[1])).toBe(true);
    expect(burst.pathId).toBe("lane");
  });

  it("does not retarget enemies ahead of the selected one", () => {
    const current = enemy("current", 4);
    const ahead = enemy("ahead", 7);
    const behind = enemy("behind", 2);
    const burst = new BubbleBurst([4, 2], 5, current, [current, ahead, behind]);
    const shots = burst.tick(1, [current, ahead, behind]);
    expect(shots.every(shot => shot.aim[0] <= 4)).toBe(true);
  });

  it("keeps the locked heading instead of tracking a trailing enemy behind a rock", () => {
    const terrain: TerrainRegion[] = [{ position: [5, 1], size: [1, 1], height: 2, rock: true }];
    const origin: GridPos = [5, 2];
    const first = enemy("first", 7);
    const hidden = enemy("hidden", 5);
    expect(defenseCoverageAt("bubble_shotgun", origin, first.getGridPosition(), 5, terrain)).toBe("covered");
    expect(defenseCoverageAt("bubble_shotgun", origin, hidden.getGridPosition(), 5, terrain)).toBe("blocked");
    const burst = new BubbleBurst(origin, 5, first, [first, hidden], terrain);
    const aim = burst.aim;
    for (const shot of burst.tick(1, [first, hidden])) {
      expect(shot.aim).toEqual(aim);
      expect(shot.pitchRad).toBe(0);
    }
  });

  it("tracks vertically across elevations within the turn-rate budget", () => {
    const terrain: TerrainRegion[] = [{ position: [7, 0], size: [1, 1], height: 1 }];
    const origin: GridPos = [5, 2];
    const enemies = [enemy("upper", 7), enemy("lower", 3)];
    const burst = new BubbleBurst(origin, 5, enemies[0]!, enemies, terrain);
    expect(burst.pitchRad).toBeCloseTo(Math.atan2(1, Math.sqrt(8)));
    let prior = burst.shot;
    for (let i = 1; i < BUBBLE_BURST.count; i++) {
      const [next] = burst.tick(BUBBLE_BURST.intervalSec, enemies);
      expect(next).toBeDefined();
      expect(Math.hypot(angleDelta(angle(origin, prior.aim), angle(origin, next!.aim)), next!.pitchRad - prior.pitchRad))
        .toBeLessThanOrEqual(BUBBLE_BURST.turnRateRadPerSec * BUBBLE_BURST.intervalSec + 1e-6);
      prior = next!;
    }
    expect(prior.pitchRad).toBeGreaterThan(0);
    expect(prior.pitchRad).toBeLessThan(Math.atan2(1, Math.sqrt(8)));
  });

  it("fires a downward 3D burst from an elevated tower in the real session", () => {
    const terrain: TerrainRegion[] = [{ position: [13, 4], size: [1, 1], height: 1 }];
    const session = new GameSession({ ...(axial as unknown as MapDocument), terrain }, undefined, {}, "sweep");
    session.delayDefenseFire("bubble", 6.25);
    for (let i = 0; i < 751; i++) session.tick(1 / 120);
    expect(session.getMatchStats().bubblesFired).toBe(1);
    expect(session.getBubbleShotgunPitch("bubble")).toBeLessThan(0);
    const shot = session.getBubbleProjectiles()[0]!;
    expect(shot.flight?.originHeight).toBeCloseTo(1.6);
    expect(shot.flight?.risePerTile).toBeLessThan(0);
    for (let i = 0; i < 120; i++) session.tick(1 / 120);
    expect(session.getMatchStats().bubblesFired).toBe(6);
    expect(session.getMatchStats().damageDealt).toBeGreaterThan(0);
  });

  it("cancels an active burst on relocation", () => {
    const session = new GameSession(axial as unknown as MapDocument, undefined, {}, "sweep");
    session.delayDefenseFire("bubble", 6.25);
    for (let i = 0; i < 751; i++) session.tick(1 / 120);
    expect(session.getMatchStats().bubblesFired).toBe(1);
    expect(session.isBubbleBurstActive("bubble")).toBe(true);
    expect(session.tryMoveDefenseStep("bubble", "right")).toBe(true);
    expect(session.isBubbleBurstActive("bubble")).toBe(false);
    session.tick(0.5);
    expect(session.getMatchStats().bubblesFired).toBe(1);
  });

  it("uses burst details by default and supports the spread tooltip", () => {
    const snap = (axial as unknown as MapDocument).defenses[0]!;
    expect(buildPlacedDefenseTooltipSpec(snap, "spread").mechanics[0]).toContain("Volley");
    expect(buildPlacedDefenseTooltipSpec(snap).mechanics[0]).toContain("6 straight projectiles");
    expect(buildPlacedDefenseTooltipSpec(snap, "sweep").core.find(row => row.label === "Base damage")?.value).toBe("19 (pre-armor)");
    expect(buildPlacedDefenseTooltipSpec(snap, "spread").core.find(row => row.label === "Base damage")?.value).toBe("19 (pre-armor)");
    const comparison = buildDefenseUpgradeCompare(snap, "sweep")!;
    expect(comparison.find(row => row.label === "Damage")).toEqual({
      label: "Damage", before: "19 (pre-armor)", after: "31 (pre-armor)", changed: true,
    });
    expect(comparison.find(row => row.label === "Bubbles / burst")).toEqual({
      label: "Bubbles / burst", before: "6", after: "6", changed: false,
    });
  });

  it("lets successive burst shots damage an armored Razoreel", () => {
    const doc = structuredClone(axial) as unknown as MapDocument;
    doc.defenses[0]!.position = [2, 5];
    Object.assign(doc.waves[0]!.groups[0]!, { enemyType: "razoreel", count: 1, armored: true, hpMultiplier: 100, speedMultiplier: 0.01 });
    const session = new GameSession(doc, undefined, {});
    session.startWaveEarly();
    for (let i = 0; i < 150; i++) session.tick(1 / 120);
    const [eel] = session.getEnemies().values();
    expect(session.getMatchStats().bubblesFired).toBe(6);
    expect(eel!.maxArmorHp - eel!.armorHp).toBeGreaterThan(30);
  });

  it.each([axial, transverse])("uses the real session and projectile pipeline on $id", (map) => {
    const doc = map as unknown as MapDocument;
    const spread = new GameSession(doc, undefined, {}, "spread");
    const sweep = new GameSession(doc, undefined, {});
    expect(sweep.bubbleAttackMode).toBe("sweep");
    for (const session of [spread, sweep]) session.delayDefenseFire("bubble", 6.25);
    const shotAngles: number[] = [];
    for (let i = 0; i < 900; i++) {
      for (const session of [spread, sweep]) {
        session.tick(1 / 120);
        // Keep this comparison to one attack cycle.
        if (session.getMatchStats().bubblesFired > 0) session.delayDefenseFire("bubble", 99);
        const events = session.consumeBubbleColumnFxEvents();
        if (session === sweep) {
          for (const event of events) if (event.singleProjectile && event.to) shotAngles.push(angle(event.from, event.to));
        }
      }
    }
    expect(spread.getMatchStats().bubblesFired).toBe(5);
    expect(sweep.getMatchStats().bubblesFired).toBe(6);
    expect(shotAngles).toHaveLength(6);
    expect(sweep.getMatchStats().damageDealt).toBeGreaterThan(0);
    expect(sweep.isBubbleBurstActive("bubble")).toBe(false);
    const totalTurn = Math.abs(angleDelta(shotAngles[0]!, shotAngles[5]!));
    if (map.id.endsWith("axial")) expect(totalTurn).toBeCloseTo(0, 6);
    else expect(totalTurn).toBeGreaterThan(0.5);
  });
});
