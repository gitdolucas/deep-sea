import { describe, expect, it } from "vitest";
import data from "../data/maps/trench-traverse.json" with { type: "json" };
import { defenseCoverageAt } from "../src/game/defense-coverage.js";
import { GameSession } from "../src/game/game-session.js";
import { terrainHeightAt } from "../src/game/map-terrain.js";
import type { MapDocument, TerrainRegion } from "../src/game/map-types.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import type { DefenseTypeKey, GridPos } from "../src/game/types.js";
import { makeTerrainWalls } from "../src/render/terrain-visuals.js";

const doc = data as unknown as MapDocument;

describe("Trench Traverse", () => {
  it("lets enemies walk continuously from level 2 down to −1 and back up to 0", () => {
    expect(validateMapDocument(doc)).toEqual([]);
    const heights: number[] = [];
    const points = doc.paths[0]!.waypoints;
    let previous = terrainHeightAt(doc.terrain, points[0]!);
    for (let i = 1; i < points.length; i++) {
      const [x0, z0] = points[i - 1]!;
      const [x1, z1] = points[i]!;
      const length = Math.hypot(x1 - x0, z1 - z0);
      const count = Math.ceil(length * 20);
      for (let step = 0; step <= count; step++) {
        const t = step / count;
        const h = terrainHeightAt(doc.terrain, [x0 + t * (x1 - x0), z0 + t * (z1 - z0)]);
        expect(Math.abs(h - previous)).toBeLessThanOrEqual(length / count / 2 + 1e-8);
        if (Number.isInteger(h) && h !== heights.at(-1)) heights.push(h);
        previous = h;
      }
    }
    expect(heights).toEqual([2, 1, 0, -1, 0]);
    expect(terrainHeightAt(doc.terrain, doc.castle.position)).toBe(0);
  });

  it.each(["tideheart_laser", "bubble_shotgun", "arc_spine"] as const)("blocks %s through the bank between two sunken cells", (type) => {
    const cuts: TerrainRegion[] = [
      { position: [1, 1], size: [2, 1], height: -1 },
      { position: [4, 1], size: [1, 1], height: -1 },
    ];
    expect(defenseCoverageAt(type, [1, 1], [4, 1], 4, cuts)).toBe("blocked");
    expect(defenseCoverageAt(type, [1, 1], [2, 1], 4, cuts)).toBe("covered");
  });

  it("closes all four walls around a sunken cell at the default sea floor", () => {
    const walls = makeTerrainWalls([{ position: [1, 1], size: [1, 1], height: -1 }], [3, 3], 0);
    const vertices = walls.geometry.getAttribute("position");
    expect(vertices.count).toBe(24);
    expect(new Set(Array.from({ length: vertices.count }, (_, i) => vertices.getY(i)))).toEqual(new Set([-1, 0]));
    walls.geometry.dispose();
    walls.material.dispose();
  });

  it("wins all three waves using the trench floor and pillar", () => {
    const builds: readonly (readonly (readonly [DefenseTypeKey, GridPos])[])[] = [
      [["bubble_shotgun", [13, 7]], ["tideheart_laser", [11, 3]]],
      [["tideheart_laser", [15, 9]]],
      [["tideheart_laser", [12, 6]], ["tideheart_laser", [11, 6]]],
    ];
    const game = new GameSession(doc);
    expect(game.canPlaceDefense("tideheart_laser", [10, 7])).toBe(false);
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
