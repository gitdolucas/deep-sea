import { describe, expect, it } from "vitest";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { terrainHeightAt, regionHeightAt } from "../src/game/map-terrain.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";

const doc = source as unknown as MapDocument;
const field = createField(doc, 42);

describe("Drowned Terrace visual surface", () => {
  it("keeps every cell center at its logical height", () => {
    for (const { x, z } of field.cells) {
      expect(field.height(x, z)).toBe(terrainHeightAt(doc.terrain, [x, z]));
    }
  });

  it("keeps all three centerlines on the authored ramps and terraces", () => {
    for (const path of doc.paths) {
      for (const [i, [x, z]] of path.waypoints.slice(1).entries()) {
        const [a, b] = path.waypoints[i]!;
        for (let t = 0; t <= 1; t += 1 / 32) {
          const u = x + (a - x) * t;
          const v = z + (b - z) * t;
          expect(field.distance(u, v)).toBeCloseTo(0);
          expect(field.height(u, v)).toBe(terrainHeightAt(doc.terrain, [u, v]));
        }
      }
    }
  });

  it("shares edge displacement without smoothing out cliffs", () => {
    for (const { x, z, region } of field.cells) {
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        if (x + dx >= field.w || z + dz >= field.h) continue;
        const other = field.cells[(z + dz) * field.w + x + dx]!.region;
        for (let t = -0.5; t <= 0.5; t += 0.125) {
          const u = x + dx * 0.5 + dz * t;
          const v = z + dz * 0.5 + dx * t;
          const gap = field.height(u, v, x, z) - field.height(u, v, x + dx, z + dz);
          const left = region ? regionHeightAt(region, u, v) : 0;
          const right = other ? regionHeightAt(other, u, v) : 0;
          expect(gap).toBeCloseTo(left - right, 7);
        }
      }
    }
  });

  it("varies the relief by seed while preserving the map", () => {
    const sample = (seed: number) => {
      const terrain = createField(doc, seed);
      return terrain.cells.map(({ x, z }) => terrain.height(x + 0.375, z));
    };
    expect(sample(42)).toEqual(sample(42));
    expect(sample(43)).not.toEqual(sample(42));
  });

  it.each([2, 4, 8])("builds a valid indexed mesh at %i subdivisions", (n) => {
    const mesh = makeSurface(field, n);
    const vertices = mesh.getAttribute("position");
    const indices = mesh.getIndex()!;
    expect(indices.count / 3).toBeGreaterThan(field.w * field.h * 2 * n * n);
    expect(indices.array.every((i) => i < vertices.count)).toBe(true);
    expect(vertices.array.every(Number.isFinite)).toBe(true);
    expect(mesh.getAttribute("normal").array.every(Number.isFinite)).toBe(true);
    mesh.dispose();
  });
});
