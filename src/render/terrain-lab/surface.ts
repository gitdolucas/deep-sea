import * as T from "three";
import { regionHeightAt, terrainRegionAt } from "../../game/map-terrain.js";
import {
  createMapCellSurfaceContext,
  classifyMapCellSurface,
} from "../../game/map-cell-surface.js";
import type { MapDocument } from "../../game/map-types.js";

export function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function noiseField(seed: number, period = 256) {
  const random = randomSequence(seed);
  const samples = Float32Array.from({ length: period * period }, random);
  const get = (x: number, z: number) =>
    samples[(x & (period - 1)) + (z & (period - 1)) * period]!;
  return (x: number, z: number) => {
    const i = Math.floor(x),
      j = Math.floor(z);
    const u = T.MathUtils.smoothstep(x - i, 0, 1),
      v = T.MathUtils.smoothstep(z - j, 0, 1);
    return T.MathUtils.lerp(
      T.MathUtils.lerp(get(i, j), get(i + 1, j), u),
      T.MathUtils.lerp(get(i, j + 1), get(i + 1, j + 1), u),
      v,
    );
  };
}

export function createField(doc: MapDocument, seed: number) {
  const [w, h] = doc.gridSize;
  const noise = noiseField(seed);
  const ctx = createMapCellSurfaceContext(doc);
  const cells = Array.from({ length: w * h }, (_, i) => {
    const x = i % w,
      z = Math.floor(i / w);
    return {
      x,
      z,
      region: terrainRegionAt(doc.terrain, [x, z]),
      kind: classifyMapCellSurface(ctx, x, z).surfaceKind,
    };
  });
  const cell = (x: number, z: number) =>
    x >= 0 && x < w && z >= 0 && z < h ? cells[z * w + x] : undefined;
  const segments = doc.paths.flatMap((p) =>
    p.waypoints.slice(1).map(([x, z], i) => {
      const [a, b] = p.waypoints[i]!;
      return { a, b, dx: x - a, dz: z - b, len: (x - a) ** 2 + (z - b) ** 2 };
    }),
  );
  function distance(x: number, z: number) {
    let d = Infinity;
    for (const { a, b, dx, dz, len } of segments) {
      const t = T.MathUtils.clamp(
        ((x - a) * dx + (z - b) * dz) / (len || 1),
        0,
        1,
      );
      d = Math.min(d, (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2);
    }
    return Math.sqrt(d);
  }
  const edge = (x: number, z: number) =>
    Math.max(-x - 0.5, x - w + 0.5, -z - 0.5, z - h + 0.5);

  const smooth = T.MathUtils.smoothstep;
  // Evaluate the authored planes with clamped coordinates, even for adjacent ramps.
  function sample(cx: number, cz: number, x: number, z: number) {
    const r = cell(cx, cz)?.region;
    return r
      ? regionHeightAt(
          r,
          T.MathUtils.clamp(x, cx - 0.5, cx + 0.5),
          T.MathUtils.clamp(z, cz - 0.5, cz + 0.5),
        )
      : 0;
  }

  // A subcell erosion band tapers off before any build pad or channel center.
  // Displace the sampling coordinates, never the mesh's X/Z nodes.
  function height(x: number, z: number, routeDistance?: number) {
    const outside = edge(x, z);
    const cx = Math.round(x),
      cz = Math.round(z);
    const base = sample(cx, cz, x, z);
    const u = Math.abs(x - cx),
      v = Math.abs(z - cz);
    const n = noise(x * 0.68, z * 0.68),
      f = noise(x * 2.7, z * 2.7);
    const ridge = 1 - Math.abs(n * 2 - 1);
    const crest = ridge * ridge * (0.35 + 0.65 * f);
    if (outside >= 0) {
      const range = noise(x * 0.31, z * 0.31);
      // Hollow the apron behind each entrance. Keep the playable grid,
      // including the first footfall and the ramp, at its authored height.
      let hollow = 0;
      if (outside < 1.15)
        for (const {
          position: [sx, sz],
        } of doc.spawnPoints) {
          const r = Math.hypot(x - sx, z - sz);
          hollow = Math.max(hollow, 1 - smooth(r, 0.92, 1.65));
        }
      return (
        -1.06 * hollow * smooth(outside, 0, 0.57) +
        smooth(outside, 0, 1.65) *
          ((range - 0.46) * 3.5 + 1.75 * crest + 0.42 * f - 0.54 * outside)
      );
    }
    const d = routeDistance ?? distance(x, z);
    const protect = smooth(d, 0.12, 0.47);
    const pad = smooth(Math.max(u, v), 0.13, 0.36);
    const rough = protect * pad;
    const tx = x + rough * ((n - 0.5) * 0.57 + (f - 0.5) * 0.26);
    const tz =
      z +
      rough *
        ((noise(z * 0.85, 12 + x * 0.8) - 0.5) * 0.59 +
          (noise(z * 3, x * 3) - 0.5) * 0.25);
    const i = Math.floor(tx),
      j = Math.floor(tz);
    const sx = smooth(tx - i, 0.11, 0.89),
      sz = smooth(tz - j, 0.11, 0.89);
    const a = sample(i, j, x, z),
      b = sample(i + 1, j, x, z);
    const c = sample(i, j + 1, x, z),
      e = sample(i + 1, j + 1, x, z);
    const lerp = T.MathUtils.lerp;
    const blend = lerp(lerp(a, b, sx), lerp(c, e, sx), sz);
    const fall =
      4 *
      (sx * (1 - sx) * lerp(Math.abs(a - b), Math.abs(c - e), sz) +
        sz * (1 - sz) * lerp(Math.abs(a - c), Math.abs(b - e), sx));
    const detail =
      fall * (0.38 * crest + 0.17 * (f - 0.6)) +
      0.22 * crest +
      0.12 * (n - 0.6);
    return lerp(base, blend, rough) + smooth(-outside, 0, 0.7) * rough * detail;
  }
  return { cells, height, distance, edge, noise, w, h };
}
export type Field = ReturnType<typeof createField>;

export const MAP_METRES = 1000;

// Refine only rows/columns that touch terraces. Shared coordinates prevent
// T-junctions, and normals span neighbouring cells even where density changes.
export function makeSurface(field: Field, steps: number) {
  const { cells, height, w, h } = field;
  function axis(key: "x" | "z", length: number) {
    const dense = new Set<number>();
    for (const cell of cells)
      if (cell.region) {
        for (let d = -1; d <= 1; d++) dense.add(cell[key] + d);
      }
    const values: number[] = [];
    for (let i = -10; i < length + 10; i++) {
      const apron = Math.max(-i, i - length + 1);
      const n =
        apron > 3 ? 1 : apron > 0 ? 2 : dense.has(i) ? steps + 4 : steps;
      for (let j = 0; j < n; j++) values.push(i - 0.5 + j / n);
    }
    values.push(length + 9.5);
    return values;
  }
  const xs = axis("x", w),
    zs = axis("z", h);
  const positions = new Float32Array(xs.length * zs.length * 3);
  const indices: number[] = [];
  for (const [row, z] of zs.entries())
    for (const [col, x] of xs.entries()) {
      const a = row * xs.length + col;
      positions[a * 3] = x;
      positions[a * 3 + 1] = height(x, z);
      positions[a * 3 + 2] = z;
      if (row && col) {
        const d = a - xs.length;
        if ((row + col) % 2) indices.push(d - 1, a - 1, d, d, a - 1, a);
        else indices.push(d - 1, a - 1, a, d - 1, a, d);
      }
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
