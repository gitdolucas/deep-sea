import { describe, expect, it } from "vitest";
import { EnemyController } from "../src/game/enemy-controller.js";
import { resolveCurrentCannonAttack } from "../src/game/damage-resolver.js";
import { EconomyController } from "../src/game/economy-controller.js";
import { damageAfterArmorEffective } from "../src/game/combat-damage.js";
import { CANNON_FIELD, CANNON_LIFT_FALL_SEC } from "../src/game/combat-balance.js";

function stoneclaw(over: Partial<ConstructorParameters<typeof EnemyController>[0]> = {}) {
  return new EnemyController({
    id: "e",
    enemyType: "stoneclaw",
    pathId: "p",
    waypoints: [
      [0, 0],
      [10, 0],
    ],
    pathProgress: 0.5,
    hp: 50,
    maxHp: 50,
    speedMultiplier: 1,
    ...over,
  });
}

describe("status effects (docs/combat.md §5)", () => {
  it("vibration slow reduces movement progress per second", () => {
    const a = stoneclaw();
    const b = stoneclaw({ id: "e2" });
    a.resetAuraForTick();
    b.resetAuraForTick();
    a.applyVibrationAura(0.2, false);
    a.postAuraTick(0);
    b.postAuraTick(0);
    a.tickMovement(1);
    b.tickMovement(1);
    expect(a.getPathProgress()).toBeLessThan(b.getPathProgress());
  });

  it("ink blind reduces citadel leak multiplier while in cloud", () => {
    const e = stoneclaw();
    e.resetAuraForTick();
    e.applyInkAura(0.7, 0);
    e.postAuraTick(0);
    expect(e.getCitadelLeakMultiplier()).toBe(0.7);
  });

  it("ink L3 armor shred increases damage taken (lower effective armor)", () => {
    const e = stoneclaw();
    e.resetAuraForTick();
    e.applyInkAura(0.3, 5);
    expect(e.effectiveArmorValue()).toBe(0);
    const raw = 4;
    expect(damageAfterArmorEffective(e, raw)).toBe(4);
  });

  it("current cannon freezes the primary target's path progress until stun ends", () => {
    const economy = new EconomyController({ shells: 0 });
    const e = stoneclaw({ pathProgress: 0.9 });
    const enemies = new Map([[e.id, e]]);
    const p = e.getPathProgress();
    resolveCurrentCannonAttack(
      {
        enemies,
        economy,
        targeting: { castlePosition: [10, 0] },
      },
      {
        id: "c",
        type: "current_cannon",
        position: [5, 0],
        level: 2,
        targetMode: "first",
      },
    );
    expect(e.getPathProgress()).toBe(p);
    e.tickMovement(0.05);
    expect(e.getCannonLiftYOffset()).toBeGreaterThan(0);
    expect(e.getPathProgress()).toBe(p);
    // Small steps: one tick ≥ remaining stun applies movement in the same frame.
    let guard = 0;
    while (e.getPathProgress() === p && guard++ < 300) {
      e.tickMovement(0.01);
    }
    expect(e.getPathProgress()).toBeGreaterThan(p);
    expect(e.isAlive()).toBe(true);
  });

  it("holds an armored Colossus until the field ends and the enemy lands", () => {
    const economy = new EconomyController({ shells: 0 });
    const e = new EnemyController({
      id: "boss",
      enemyType: "abyssal_colossus",
      pathId: "p",
      waypoints: [
        [0, 0],
        [10, 0],
      ],
      pathProgress: 0.9,
      hp: 500,
      maxHp: 500,
      maxArmorHp: 50,
      speedMultiplier: 1,
    });
    const enemies = new Map([[e.id, e]]);
    const p = e.getPathProgress();
    const armorBefore = e.armorHp;
    resolveCurrentCannonAttack(
      {
        enemies,
        economy,
        targeting: { castlePosition: [10, 0] },
      },
      {
        id: "c",
        type: "current_cannon",
        position: [5, 0],
        level: 2,
        targetMode: "first",
      },
    );
    expect(e.armorHp).toBeLessThan(armorBefore);
    e.tickMovement(0.5);
    expect(e.getPathProgress()).toBe(p);
    expect(e.getCannonLiftYOffset()).toBeGreaterThan(0);
    e.tickMovement(CANNON_FIELD[2].durationSec - 0.5 + CANNON_LIFT_FALL_SEC * 0.5);
    expect(e.getPathProgress()).toBe(p);
    expect(e.getCannonLiftElapsedSec()).toBeDefined();
    expect(e.getInterpolatedPathProgress(0.5)).toBe(p);
    expect(e.getCannonLiftYOffset()).toBeGreaterThan(0);
    e.tickMovement(CANNON_LIFT_FALL_SEC * 0.5 + 0.02);
    expect(e.getPathProgress()).toBeGreaterThan(p);
    expect(e.getCannonLiftYOffset()).toBe(0);
    expect(e.getCannonLiftElapsedSec()).toBeUndefined();
  });

  it("catches a fast enemy between ticks and respects expiry at a later crossing", () => {
    const input = {
      waypoints: [[0, -3], [3, -3], [3, 0], [8, 0]] as const,
      pathProgress: 0,
      speedMultiplier: 5,
    };
    const caught = stoneclaw(input);
    const missed = stoneclaw(input);
    caught.tickMovement(1.30, [{ center: [5, 0], level: 1, ageSec: 0 }]);
    expect(caught.getGridPosition()).toEqual([3.5, 0]);
    expect(caught.getGridPosition(caught.getInterpolatedPathProgress(0.25))).toEqual([3.5, 0]);
    expect(caught.getCannonLiftYOffset()).toBeGreaterThan(0);
    missed.tickMovement(1.30, [{ center: [5, 0], level: 1, ageSec: 0.55 }]);
    expect(missed.getGridPosition()[0]).toBeCloseTo(6.75);
    expect(missed.getCannonLiftYOffset()).toBe(0);
  });

  it("Arc L3 refresh burn adds tick charges", () => {
    const e = stoneclaw();
    e.refreshArcBurn();
    let ticks = 0;
    e.tickDamageOverTime(2.1, (_en, _amt) => {
      ticks += 1;
    });
    expect(ticks).toBeGreaterThan(0);
  });
});
