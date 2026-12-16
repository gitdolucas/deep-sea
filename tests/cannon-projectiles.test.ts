import { describe, expect, it } from "vitest";
import {
  sampleCannonFlight,
  spawnCannonProjectile,
  simulateCannonProjectiles,
} from "../src/game/cannon-projectiles.js";
import { EconomyController } from "../src/game/economy-controller.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import type { DefenseSnapshot, GridPos } from "../src/game/types.js";

describe("cannon projectiles", () => {
  it.each([1, 2, 3] as const)("rises, descends, and meets the board at the landing position at L%i", (level) => {
    const shot = spawnCannonProjectile([1, 1], [6, 4], level, "cannon");
    const launchHeight = shot.height;
    expect(shot.verticalSpeed).toBeGreaterThan(0);
    sampleCannonFlight(shot, shot.flightSec * 0.24);
    expect(shot.height).toBeGreaterThan(launchHeight);
    sampleCannonFlight(shot, shot.flightSec * 0.85);
    expect(shot.height).toBeGreaterThan(0);
    expect(shot.verticalSpeed).toBeLessThan(0);
    sampleCannonFlight(shot, shot.flightSec * 2);
    expect([shot.gx, shot.gz, shot.height]).toEqual([6, 4, 0]);
  });

  it("removes the helix on contact and resolves the field exactly once", () => {
    const cannon: DefenseSnapshot = {
      id: "cannon", type: "current_cannon", level: 2, position: [1, 1], targetMode: "first",
    };
    const neighbor = new EnemyController({
      id: "neighbor", enemyType: "stoneclaw", pathId: "path", waypoints: [[6, 3], [8, 3]],
      pathProgress: 0, hp: 80, maxHp: 80, speedMultiplier: 1,
    });
    const shot = spawnCannonProjectile(cannon.position, [5.05, 2.10], 1, cannon.id);
    const shots = [shot];
    const castle: GridPos = [10, 3];
    const economy = new EconomyController({ shells: 0 });
    const ctx = { enemies: new Map([[neighbor.id, neighbor]]), economy, targeting: { castlePosition: castle } };
    const impacts: unknown[] = [];
    const tick = (dt: number) => simulateCannonProjectiles(shots, dt, ctx, () => cannon, (event) => impacts.push(event));
    tick(shot.flightSec * 0.9);
    expect(impacts).toHaveLength(0);
    tick(shot.flightSec * 0.2);
    expect(shots).toHaveLength(0);
    expect(impacts).toEqual([expect.objectContaining({ cannonBlast: { gx: 5.05, gz: 2.10, level: 1 } })]);
    expect(neighbor.hp).toBeLessThan(80);
    neighbor.tickMovement(0.05);
    expect(neighbor.getPathProgress()).toBe(0);
    expect(neighbor.getCannonLiftYOffset()).toBeGreaterThan(0);
    tick(1);
    tick(1);
    expect(impacts).toHaveLength(1);
  });
});
