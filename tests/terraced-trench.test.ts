import { OrthographicCamera, Group, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import pilot from "../data/maps/terraced-trench.json" with { type: "json" };
import { DefenseController } from "../src/game/defense-controller.js";
import { defenseCoverageAt, defenseEngagementRadius } from "../src/game/defense-coverage.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { GameSession } from "../src/game/game-session.js";
import { terrainHeightAt, terrainSlopeAt } from "../src/game/map-terrain.js";
import type { MapDocument } from "../src/game/map-types.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import { TargetingSystem } from "../src/game/targeting-system.js";
import type { DefenseTypeKey, GridPos } from "../src/game/types.js";
import { poseEnemyOnSlope } from "../src/render/enemy-visuals.js";

const doc = pilot as unknown as MapDocument;
const upperLaser: GridPos = [5, 4];

describe("Terraced Trench", () => {
  it("joins the one-tile shelf to the seabed and leaves the ramp clear of defenses", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    expect(terrainHeightAt(doc.terrain, [5.49, 3])).toBe(1);
    expect(terrainHeightAt(doc.terrain, [5.5, 3])).toBe(1);
    expect(terrainHeightAt(doc.terrain, [7, 3])).toBeCloseTo(0.5);
    expect(terrainHeightAt(doc.terrain, [8.49, 3])).toBeCloseTo(0.00333);
    expect(terrainHeightAt(doc.terrain, [8.5, 3])).toBe(0);
    expect(terrainHeightAt(undefined, upperLaser)).toBe(0);

    const game = new GameSession(doc);
    expect(game.canPlaceDefense("tideheart_laser", upperLaser)).toBe(true);
    expect(game.canPlaceDefense("tideheart_laser", [6, 2])).toBe(false);
    expect(game.canPlaceDefense("bubble_shotgun", [8, 7])).toBe(true);
  });

  it("lets players build and maps preload a defense on a pillar top", () => {
    const pillar: GridPos = [5, 6];
    expect(terrainHeightAt(doc.terrain, pillar)).toBe(1);
    const game = new GameSession(doc);
    expect(game.tryPurchaseDefenseL1("tideheart_laser", "pillar-laser", pillar)).toBe(true);
    const defense = game.map.getDefenseAt(pillar);
    expect(defense?.id).toBe("pillar-laser");
    expect(validateMapDocument({ ...doc, defenses: [defense] })).toEqual([]);
    expect(game.canPlaceDefense("bubble_shotgun", pillar)).toBe(false);
  });

  it("tilts the enemy body along the ramp without rotating its path anchor", () => {
    const slope = terrainSlopeAt(doc.terrain, [7, 3]);
    expect(slope).toEqual([-1 / 3, 0]);
    expect(terrainSlopeAt(doc.terrain, [5.49, 3])).toBeUndefined();
    expect(terrainSlopeAt(doc.terrain, [8.5, 3])).toBeUndefined();
    const root = new Group();
    const body = new Group();
    root.add(body);
    poseEnemyOnSlope({ root, body, hpBarY: 0.5 }, slope!, { dx: 1, dz: 0 }, new OrthographicCamera());
    const travel = new Vector3(1, 0, 0).applyQuaternion(body.quaternion);
    expect(travel.y / travel.x).toBeCloseTo(-1 / 3);
    expect(root.quaternion.w).toBe(1);
  });

  it("reports overlapping terrain and solid rock in an enemy route", () => {
    const issues = validateMapDocument({
      ...doc,
      terrain: [
        ...doc.terrain!,
        { position: [5, 3], size: [1, 1], height: 1, rock: true },
      ],
    });
    expect(issues.map(({ code }) => code)).toEqual(expect.arrayContaining(["terrain.overlap", "terrain.path"]));
  });

  it("uses the same rock obstruction for preview coverage and a multi-beam lock", () => {
    const defense = new DefenseController({
      id: "laser", type: "tideheart_laser", position: upperLaser, level: 2, targetMode: "first",
    });
    const radius = defenseEngagementRadius(defense.type, defense.level);
    const enemy = (id: string, waypoints: readonly GridPos[], progress: number) => new EnemyController({
      id, waypoints, pathProgress: progress,
      pathId: id, enemyType: "stoneclaw", hp: 12, maxHp: 12, speedMultiplier: 1,
    });
    const visible = enemy("ramp", [[6, 3], [8, 3]], 0.5);
    const sheltered = enemy("bend", [[5, 5], [5, 9]], 0.75);
    expect(defenseCoverageAt(defense.type, upperLaser, visible.getGridPosition(), radius, doc.terrain)).toBe("covered");
    expect(defenseCoverageAt(defense.type, upperLaser, sheltered.getGridPosition(), radius, doc.terrain)).toBe("blocked");
    expect(defenseCoverageAt(defense.type, upperLaser, sheltered.getGridPosition(), radius)).toBe("covered");
    expect(TargetingSystem.selectTargetsUnique(
      defense, [sheltered, visible], "first", { maxAttackRangeTiles: radius },
      { castlePosition: doc.castle.position, terrain: doc.terrain }, 2,
    )).toEqual([visible]);
  });

  type Build = readonly [type: DefenseTypeKey, position: GridPos];
  const earlyLowerBubble: Build = ["bubble_shotgun", [4, 9]];
  const bendBubble: Build = ["bubble_shotgun", [8, 7]];
  const exitVibration: Build = ["vibration_zone", [10, 7]];
  const openings: { name: string; builds: readonly (readonly Build[])[] }[] = [
    { name: "laser on the upper shelf", builds: [
      [["tideheart_laser", upperLaser]],
      [["bubble_shotgun", [11, 7]], earlyLowerBubble],
      [exitVibration],
    ] },
    { name: "shotgun at the lower bend", builds: [
      [bendBubble],
      [earlyLowerBubble],
      [["tideheart_laser", [12, 7]], exitVibration],
    ] },
  ];

  it.each(openings)("clears all three waves starting with $name", ({ builds }) => {
    const game = new GameSession(doc);
    for (const [wave, orders] of builds.entries()) {
      for (const [slot, [type, position]] of orders.entries()) {
        expect(game.tryPurchaseDefenseL1(type, `defense-${wave}-${slot}`, position)).toBe(true);
      }
      game.startWaveEarly();
      for (let frame = 0; frame < 2400 &&
          game.getOutcome() === "playing" && game.waveDirector.getWaveIndex() === wave; frame++) {
        game.tick(1 / 30);
      }
    }
    expect(game.getOutcome()).toBe("win");
    expect(game.castle.getCurrentHp()).toBeGreaterThan(0);
  });
});
