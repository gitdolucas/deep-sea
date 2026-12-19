import { describe, expect, it } from "vitest";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { terrainHeightAt } from "../src/game/map-terrain.js";
import { makeMaps } from "../src/render/terrain-lab/seabed.js";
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

  it("keeps build pads flat even beside a cliff", () => {
    for (const { x, z, kind, region } of field.cells) {
      if (kind !== "sand" || region?.slope) continue;
      for (const dx of [-0.125, 0.125])
        for (const dz of [-0.125, 0.125]) {
          expect(field.height(x + dx, z + dz)).toBe(
            terrainHeightAt(doc.terrain, [x, z]),
          );
        }
    }
  });

  it("erodes the vertical step continuously without moving either pad", () => {
    // Plateau at (16,4), sand at (17,4).
    const section = Array.from({ length: 101 }, (_, i) =>
      field.height(16 + i / 100, 4),
    );
    expect(section[0]).toBe(2);
    expect(section[100]).toBe(0);
    expect(section.filter((y) => y > 0.05 && y < 1.95).length).toBeGreaterThan(
      10,
    );
    expect(
      section.slice(1).every((y, i) => Math.abs(y - section[i]!) < 0.35),
    ).toBe(true);
  });

  it("has one shared mesh vertex at every grid corner and cell center", () => {
    const mesh = makeSurface(field, 4);
    const pos = mesh.getAttribute("position");
    const nodes = new Map<string, number>();
    for (let i = 0; i < pos.count; i++)
      nodes.set(pos.getX(i) + "," + pos.getZ(i), pos.getY(i));
    expect(nodes.size).toBe(pos.count);
    for (const { x, z } of field.cells) {
      expect(nodes.get(x + "," + z)).toBeCloseTo(
        terrainHeightAt(doc.terrain, [x, z]),
      );
      for (const dx of [-0.5, 0.5])
        for (const dz of [-0.5, 0.5])
          expect(nodes.has(x + dx + "," + (z + dz))).toBe(true);
    }
    mesh.dispose();
  });

  it("varies the relief by seed while preserving the map", () => {
    const sample = (seed: number) => {
      const terrain = createField(doc, seed);
      return terrain.cells.map(({ x, z }) => terrain.height(x + 0.375, z));
    };
    expect(sample(42)).toEqual(sample(42));
    expect(sample(43)).not.toEqual(sample(42));
  });

  it("keeps the baked channel inside route cells", () => {
    const { bare, coverage, detail } = makeMaps(field, 42);
    const { data, width } = bare.image;
    let painted = 0,
      overflow = 0;
    for (let j = 0; j < width; j++)
      for (let i = 0; i < width; i++) {
        if (!data![(i + j * width) * 4]) continue;
        const x = ((i + 0.5) / width - 0.5) * 36 + (field.w - 1) / 2;
        const z = ((j + 0.5) / width - 0.5) * 36 + (field.h - 1) / 2;
        painted++;
        if (field.distance(x, z) > 0.5) overflow++;
      }
    expect(painted).toBeGreaterThan(0);
    expect(overflow).toBe(0);
    bare.dispose();
    coverage.dispose();
    detail.dispose();
  });

  it.each([2, 4, 8])(
    "never spans two logical cells with one triangle at %i×",
    (steps) => {
      const mesh = makeSurface(field, steps);
      const vertices = mesh.getAttribute("position");
      const ids = mesh.getIndex()!.array;
      let crossings = 0;
      for (let i = 0; i < ids.length; i += 3) {
        const a = ids[i]!,
          b = ids[i + 1]!,
          c = ids[i + 2]!;
        for (const axis of [0, 2]) {
          const u = vertices.getComponent(a, axis),
            v = vertices.getComponent(b, axis),
            w = vertices.getComponent(c, axis);
          const min = Math.min(u, v, w),
            max = Math.max(u, v, w);
          if (Math.floor(min + 0.5) + 0.5 < max) crossings++;
        }
      }
      expect(crossings).toBe(0);
      mesh.dispose();
    },
  );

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
