import { describe, expect, it } from "vitest";
import { classifyMapCellSurface, createMapCellSurfaceContext } from "../src/game/map-cell-surface.js";
import { MapController } from "../src/game/map-controller.js";
import { decorationCells } from "../src/game/map-decorations.js";
import type { DecorationDefinition, MapDocument } from "../src/game/map-types.js";
import { validateMapDocument } from "../src/game/map-validation.js";
import { MINIMAL_MAP_DOCUMENT } from "../src/game/minimal-map-document.js";

const wreck: DecorationDefinition = {
  type: "shipwreck", position: [1, 0, 1], size: 3, rotation: 37, scale: 0.8,
};

function makeMap(overrides: Partial<MapDocument> = {}): MapDocument {
  return { ...MINIMAL_MAP_DOCUMENT, decorations: [wreck], ...overrides };
}

describe("large map decorations", () => {
  it.each([2, 3] as const)("reserves all cells of a %i-tile square in game and preview", (size) => {
    const decoration = { ...wreck, size };
    const doc = makeMap({ decorations: [decoration] });
    const map = new MapController(doc);
    const surface = createMapCellSurfaceContext(doc);
    const cells = decorationCells(decoration);

    expect(validateMapDocument(doc)).toEqual([]);
    expect(cells).toHaveLength(size * size);
    expect(cells).toContainEqual([size, size]);
    for (const cell of cells) {
      expect(map.isLegalTowerTile(cell)).toBe(false);
      expect(classifyMapCellSurface(surface, ...cell).surfaceKind).toBe("decoration");
    }
    expect(map.isLegalTowerTile([size + 1, 1])).toBe(true);
    expect(classifyMapCellSurface(surface, size + 1, 1).surfaceKind).toBe("sand");
    expect(decorationCells({ ...wreck, size: undefined })).toEqual([[1, 1], [2, 1], [1, 2], [2, 2]]);
  });

  it("validates bounds, integer anchors, model scale, and collisions at the far edge", () => {
    const codes = (overrides: Partial<MapDocument>) => validateMapDocument(makeMap(overrides)).map(({ code }) => code);
    expect(codes({ decorations: [{ ...wreck, position: [7, 0, 7] }] })).toContain("grid.bounds");
    expect(codes({ decorations: [{ ...wreck, position: [1.5, 0, 1] }] })).toContain("decoration.anchor");
    expect(codes({ decorations: [{ ...wreck, scale: 1.1 }] })).toContain("decoration.scale");
    expect(codes({ castle: { ...MINIMAL_MAP_DOCUMENT.castle, position: [3, 3] } })).toContain("decoration.occupied");
    expect(codes({ paths: [{ id: "route", waypoints: [[0, 3], [4, 3], [4, 4]] }] })).toContain("decoration.occupied");
    expect(codes({ spawnPoints: [{ id: "spawn", position: [3, 3], pathIds: [] }] })).toContain("decoration.occupied");
    expect(codes({ defenses: [
      { id: "tower", type: "arc_spine", position: [3, 3], level: 1, targetMode: "first" },
    ] })).toContain("defense.decoration");
  });

  it("rejects either order of overlap with a small prop and accepts legacy stacked props", () => {
    const rock: DecorationDefinition = { type: "rock_small", position: [3.2, 0, 3.5], rotation: 0, scale: 1.25 };
    expect(decorationCells(rock)).toEqual([[3, 3]]);
    for (const decorations of [[wreck, rock], [rock, wreck]]) {
      expect(validateMapDocument(makeMap({ decorations }))).toContainEqual(expect.objectContaining({
        code: "decoration.overlap",
      }));
    }
    expect(validateMapDocument(makeMap({ decorations: [rock, rock] }))).toEqual([]);
  });
});
