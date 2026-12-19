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

export function noiseField(seed: number) {
  const random = randomSequence(seed);
  const samples = Float32Array.from({ length: 65536 }, random);
  const get = (x: number, z: number) => samples[(x & 255) + ((z & 255) << 8)]!;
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
  // Evaluate each side of a cliff using its own cell. The visual offset is shared
  // across continuous seams, including the ends of ramps.
  function height(
    x: number,
    z: number,
    cx = Math.round(x),
    cz = Math.round(z),
  ) {
    const region = cell(cx, cz)?.region;
    const base = region ? regionHeightAt(region, x, z) : 0;
    const outside = edge(x, z);
    if (outside > 0) {
      const ridge =
        noise(x * 0.37, z * 0.37) * 1.8 + noise(x * 1.3, z * 1.3) * 0.6;
      return (
        T.MathUtils.smoothstep(outside, 0, 2.5) * (ridge - 0.8 - outside * 0.63)
      );
    }
    const border = T.MathUtils.smoothstep(-outside, 0, 0.5);
    const center = Math.max(
      Math.abs(x - Math.round(x)),
      Math.abs(z - Math.round(z)),
    );
    const roughness =
      T.MathUtils.smoothstep(center, 0.25, 0.5) *
      T.MathUtils.smoothstep(distance(x, z), 0.35, 0.95);
    return (
      base +
      border *
        roughness *
        (0.17 * (noise(x * 0.78, z * 0.78) - 0.25) +
          0.06 * (noise(x * 3, z * 3) - 0.5))
    );
  }
  return { cells, height, distance, edge, noise, w, h };
}
export type Field = ReturnType<typeof createField>;

export function makeSurface(field: Field, steps: number) {
  const vertices: number[] = [],
    indices: number[] = [];
  const { height, w, h } = field;
  function patch(x: number, z: number, n: number) {
    const base = vertices.length / 3;
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const px = x - 0.5 + i / n,
          pz = z - 0.5 + j / n;
        vertices.push(px, height(px, pz, x, z), pz);
        const a = base + j * (n + 1) + i;
        if (i < n && j < n)
          indices.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
  }
  for (const { x, z } of field.cells) patch(x, z, steps);
  // Each interior edge is visited once. Endpoints of slopes may meet at one end only.
  for (const { x, z } of field.cells)
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
    ] as const) {
      if (x + dx >= w || z + dz >= h) continue;
      for (let i = 0; i < steps; i++) {
        const a = x + dx * 0.5 + dz * (i / steps - 0.5),
          b = z + dz * 0.5 + dx * (i / steps - 0.5);
        const c = a + dz / steps,
          d = b + dx / steps;
        const y0 = height(a, b, x, z),
          y1 = height(c, d, x, z);
        const y2 = height(a, b, x + dx, z + dz),
          y3 = height(c, d, x + dx, z + dz);
        if (y0 === y2 && y1 === y3) continue;
        const k = vertices.length / 3;
        vertices.push(a, y0, b, c, y1, d, a, y2, b, c, y3, d);
        indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    }
  // Low resolution apron outside the board. Perimeter samples all have height zero.
  for (let z = -9; z < h + 9; z++)
    for (let x = -9; x < w + 9; x++) {
      if (x < 0 || z < 0 || x >= w || z >= h) patch(x, z, 2);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
