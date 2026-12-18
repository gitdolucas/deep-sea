import { describe, expect, it } from "vitest";
import { EnemyController } from "../src/game/enemy-controller.js";
import type { GridPos } from "../src/game/types.js";

/** Typing for white-box tests against TS `private` methods (compile-time only). */
interface EnemyControllerPrivate {
  clamp(value: number, min: number, max: number): number;
  totalPathLength(): number;
  segmentLength(a: GridPos, b: GridPos): number;
  positionFromProgress(progress: number): GridPos;
  effectiveSpeedTilesPerSec(): number;
}

function priv(e: EnemyController): EnemyControllerPrivate {
  return e as unknown as EnemyControllerPrivate;
}

function makeStoneclaw(
  overrides: Partial<ConstructorParameters<typeof EnemyController>[0]> = {},
): EnemyController {
  return new EnemyController({
    id: "e1",
    enemyType: "stoneclaw",
    pathId: "path_main",
    waypoints: [
      [0, 0],
      [0, 3],
      [4, 3],
    ],
    pathProgress: 0,
    hp: 10,
    maxHp: 10,
    speedMultiplier: 1,
    ...overrides,
  });
}

describe("EnemyController", () => {
  it("depletes armor before taking HP damage, including excess damage on the breaking hit", () => {
    const enemy = makeStoneclaw({ maxArmorHp: 5 });
    enemy.applyDamage(2);
    expect(enemy.armorHp).toBe(3);
    expect(enemy.hp).toBe(10);

    enemy.applyDamage(4);
    expect(enemy.armorHp).toBe(0);
    expect(enemy.hp).toBe(9);
    enemy.applyDamage(9);
    expect(enemy.isAlive()).toBe(false);
  });

  describe("private helpers (white-box)", () => {
    it("clamp limits to [min, max]", () => {
      const e = makeStoneclaw();
      const p = priv(e);
      expect(p.clamp(5, 0, 10)).toBe(5);
      expect(p.clamp(-1, 0, 10)).toBe(0);
      expect(p.clamp(11, 0, 10)).toBe(10);
    });

    it("segmentLength is Euclidean on the xz grid", () => {
      const e = makeStoneclaw();
      expect(priv(e).segmentLength([0, 0], [3, 4])).toBe(5);
    });

    it("totalPathLength sums waypoint segments", () => {
      const e = makeStoneclaw();
      // [0,0]->[0,3] = 3, [0,3]->[4,3] = 4
      expect(priv(e).totalPathLength()).toBe(7);
    });

    it("positionFromProgress interpolates along the polyline", () => {
      const e = makeStoneclaw();
      const p = priv(e);
      expect(p.positionFromProgress(0)).toEqual([0, 0]);
      expect(p.positionFromProgress(3 / 7)).toEqual([0, 3]);
      expect(p.positionFromProgress(1)).toEqual([4, 3]);
    });

    it("effectiveSpeedTilesPerSec scales base speed by multiplier", () => {
      const e = makeStoneclaw({ speedMultiplier: 2 });
      expect(priv(e).effectiveSpeedTilesPerSec()).toBeCloseTo(3, 5);
    });
  });

  describe("public movement", () => {
    it("slows a mob entering frozen ground and releases it when leaving or thawing", () => {
      const ground = { center: [4, 0] as const, remainingSec: 3 };
      const at = (x: number) => makeStoneclaw({
        waypoints: [[0, 0], [10, 0]], pathProgress: x / 10, speedMultiplier: 2 / 3,
      });
      const entering = at(1.5);
      entering.tickMovement(1, [], ground);
      expect(entering.getGridPosition()[0]).toBeCloseTo(2.25, 1);
      expect(entering.isFrozen()).toBe(false);

      const exiting = at(5.75);
      exiting.tickMovement(1, [], ground);
      expect(exiting.getGridPosition()[0]).toBeCloseTo(6.5, 1);

      const thawing = at(3);
      thawing.tickMovement(1, [], { ...ground, remainingSec: 0.25 });
      expect(thawing.getGridPosition()[0]).toBeCloseTo(3.875, 5);
    });

    it("moves a Razoreel 2.2 tiles in one second at base speed", () => {
      const enemy = makeStoneclaw({ enemyType: "razoreel" });
      enemy.tickMovement(1);
      expect(enemy.getGridPosition()[1]).toBeCloseTo(2.2);
    });

    it.each(["stoneclaw", "razoreel", "abyssal_colossus"] as const)(
      "%s gains the 1.005× speed multiplier only after armor breaks",
      (enemyType) => {
        const armored = makeStoneclaw({ enemyType, maxArmorHp: 5, speedMultiplier: 1.2 });
        const unarmored = makeStoneclaw({ enemyType, speedMultiplier: 1.2 });
        armored.applyVibrationAura(0.25, false);
        unarmored.applyVibrationAura(0.25, false);
        armored.applyDamage(4);
        expect(armored.isEnraged()).toBe(false);
        expect(unarmored.isEnraged()).toBe(false);
        armored.tickMovement(0.2);
        unarmored.tickMovement(0.2);
        const armoredProgress = armored.getPathProgress();
        expect(unarmored.getPathProgress()).toBeCloseTo(armoredProgress, 10);

        armored.applyDamage(1);
        expect(armored.isEnraged()).toBe(true);
        armored.tickMovement(0.2);
        expect(armored.getPathProgress() - armoredProgress).toBeCloseTo(armoredProgress * 1.005, 10);
      },
    );

    it("tick advances pathProgress toward 1", () => {
      const e = makeStoneclaw();
      const before = e.getPathProgress();
      e.tickMovement(1);
      expect(e.getPathProgress()).toBeGreaterThan(before);
      expect(e.getPathProgress()).toBeLessThanOrEqual(1);
    });

    it("getGridPosition matches end of path at progress 1", () => {
      const e = makeStoneclaw({ pathProgress: 1 });
      expect(e.getGridPosition()).toEqual([4, 3]);
    });

    it("getPathTangentGrid matches the active segment (normalized)", () => {
      const e = makeStoneclaw({ pathProgress: 0.1 });
      const t = e.getPathTangentGrid();
      expect(t.dx).toBeCloseTo(0, 5);
      expect(t.dz).toBeCloseTo(1, 5);
    });

    it("samples position and heading along the path between movement ticks", () => {
      const e = makeStoneclaw({ pathProgress: 2.9 / 7 });
      expect(e.getInterpolatedPathProgress(0)).toBe(e.getPathProgress());

      e.tickMovement(0.2);
      const beforeBend = e.getInterpolatedPathProgress(0.25);
      const afterBend = e.getInterpolatedPathProgress(0.75);
      expect(e.getGridPosition(beforeBend)[0]).toBe(0);
      expect(e.getGridPosition(beforeBend)[1]).toBeCloseTo(2.975);
      expect(e.getGridPosition(afterBend)[0]).toBeCloseTo(0.125);
      expect(e.getGridPosition(afterBend)[1]).toBe(3);
      expect(e.getPathTangentGrid(beforeBend)).toEqual({ dx: 0, dz: 1 });
      expect(e.getPathTangentGrid(afterBend)).toEqual({ dx: 1, dz: 0 });
      expect(e.getGridPosition()[0]).toBeCloseTo(0.2);

      e.addStun(1);
      e.tickMovement(0.2);
      expect(e.getInterpolatedPathProgress(0)).toBe(e.getPathProgress());
      expect(e.getInterpolatedPathProgress(0.5)).toBe(e.getPathProgress());
      expect(e.getStunElapsedSec()).toBeCloseTo(0.2);
      e.addStun(1);
      expect(e.getStunElapsedSec()).toBeCloseTo(0.2);
      e.tickMovement(1);
      expect(e.getStunElapsedSec()).toBeUndefined();
    });
  });
});
