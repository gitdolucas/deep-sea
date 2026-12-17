import { describe, expect, it } from "vitest";
import {
  sampleCannonFlight,
  spawnCannonProjectile,
  simulateCannonProjectiles,
} from "../src/game/cannon-projectiles.js";
import { planCannonTrajectory } from "../src/game/cannon-trajectory.js";
import type { TowerAttackResult } from "../src/game/damage-resolver.js";
import type { TerrainRegion } from "../src/game/map-types.js";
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

  it("clears a short wall arcing to the original landing point", () => {
    const ledge: TerrainRegion = { position: [2, 0], size: [1, 1], height: 1 };
    const path = planCannonTrajectory([0, 0], [4, 0], 2, [ledge]);
    expect(path.terrainImpact).toBeUndefined();
    const shot = spawnCannonProjectile([0, 0], [4, 0], 2, "cannon", [ledge]);
    sampleCannonFlight(shot, shot.flightSec * (2 - shot.launch[0]) / (4 - shot.launch[0]));
    expect(shot.height).toBeGreaterThan(1);
    sampleCannonFlight(shot, shot.flightSec);
    expect([shot.gx, shot.gz, shot.height]).toEqual([4, 0, 0]);
  });

  it("detonates on the slope or wall at the first interception, before the intended landing", () => {
    const ledge: TerrainRegion = { position: [2, 0], size: [1, 1], height: 1 };
    const descent = planCannonTrajectory([0, 0], [3, 0], 1, [ledge]);
    expect(descent.terrainImpact?.center[0]).toBeGreaterThan(1.5);
    expect(descent.terrainImpact?.center[0]).toBeLessThan(2.5);
    expect(descent.terrainImpact?.height).toBeCloseTo(1);

    const wall: TerrainRegion = { ...ledge, height: 2 };
    const cannon: DefenseSnapshot = {
      id: "cannon", type: "current_cannon", level: 2, position: [0, 0], targetMode: "first",
    };
    const shot = spawnCannonProjectile(cannon.position, [4, 0], cannon.level, cannon.id, [wall]);
    const contact = shot.terrainImpact!;
    expect(contact.center).toEqual([1.5, 0]);
    expect(contact.timeSec).toBeLessThan(shot.flightSec);
    const enemyAt = (id: string, x: number) => new EnemyController({
      id, enemyType: "stoneclaw", pathId: id, waypoints: [[x, 0], [3.8, 0]],
      pathProgress: 0, hp: 80, maxHp: 80, speedMultiplier: 1,
    });
    const exposed = enemyAt("exposed", 1.1);
    const shielded = enemyAt("shielded", 2.6);
    const shots = [shot];
    const hits: TowerAttackResult[] = [];
    const ctx = {
      enemies: new Map([[exposed.id, exposed], [shielded.id, shielded]]),
      economy: new EconomyController({ shells: 0 }),
      targeting: { castlePosition: [8, 0] as GridPos, terrain: [wall] },
    };

    simulateCannonProjectiles(shots, contact.timeSec * 0.9, ctx, () => cannon, (event) => hits.push(event));
    expect(hits).toHaveLength(0);
    simulateCannonProjectiles(shots, contact.timeSec * 0.2, ctx, () => cannon, (event) => hits.push(event));
    expect(shots).toHaveLength(0);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.cannonBlast).toMatchObject({ gx: 1.5, gz: 0, height: contact.height });
    expect(hits[0]?.hits.map((hit) => hit.enemyId)).toEqual(["exposed"]);
    const cover = hits[0]?.cannonBlast?.cover;
    expect(cover).toBeDefined();
    shielded.tickMovement(0.05, [{ center: contact.center, level: 2, ageSec: 0, cover }]);
    expect(shielded.hp).toBe(80);
    expect(shielded.getCannonLiftYOffset()).toBe(0);
  });

  it("hits the face of a wall right against the muzzle", () => {
    const wall: TerrainRegion = { position: [1, 0], size: [1, 1], height: 1 };
    const path = planCannonTrajectory([0, 0], [3, 0], 1, [wall]);
    expect(path.terrainImpact).toMatchObject({ center: [0.5, 0], timeSec: 0 });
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
