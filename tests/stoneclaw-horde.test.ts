import { describe, expect, it } from "vitest";
import * as T from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  channels,
  channel,
  distribute,
  footholds,
  frame,
  point,
} from "../src/render/terrain-lab/shoal-paths.js";

const doc = source as unknown as MapDocument;
const field = createField(doc, 42);
const scaleZ = field.w / field.h;
const floor = walkingSurface(makeSurface(field, 4), scaleZ, 10);
const paths = channels(doc, floor.height);

describe("Stoneclaw horde", () => {
  it("keeps all lateral variants inside the original path cells, including corners", () => {
    const routeCells = doc.paths.map((p) => {
      const cells = new Set<number>();
      for (let i = 1; i < p.waypoints.length; i++) {
        const [x, z] = p.waypoints[i - 1]!,
          [u, v] = p.waypoints[i]!;
        for (let j = 0; j <= Math.abs(x - u) + Math.abs(z - v); j++)
          cells.add(
            x + j * Math.sign(u - x) + field.w * (z + j * Math.sign(v - z)),
          );
      }
      return cells;
    });
    const q = point();
    for (const [i, variants] of paths.entries()) {
      const cells = routeCells[i]!;
      for (const route of variants) {
        for (let d = 0; d <= route.length + 0.01; d += 0.01) {
          route.at(d, q);
          // Allow room around the centre for even the largest animals.
          for (const dx of [-0.14, 0.14])
            for (const dz of [-0.14, 0.14]) {
              const x = Math.round(q.x + dx),
                z = Math.round((q.z + dz) / scaleZ);
              if (!cells.has(x + field.w * z))
                throw Error("Escaped channel " + i + " at " + x + "," + z);
            }
        }
      }
    }
  });
  it.each([50, 200, 500, 1000, 2000])(
    "replays %i independent walkers across all three routes",
    (count) => {
      const first = distribute(paths, count, 0.17);
      const again = distribute(paths, count, 0.17);
      expect(first).toHaveLength(count);
      expect(
        first.every(
          (a, i) =>
            a.start === again[i]!.start &&
            a.route === again[i]!.route &&
            a.speed === again[i]!.speed,
        ),
      ).toBe(true);
      expect(
        first.every(
          (a) =>
            a.start >= 0 && a.start < a.route.length && a.scale * 40.6 < 0.2,
        ),
      ).toBe(true);
      expect(new Set(first.map((a) => a.phase)).size).toBe(count);
      for (const variants of paths) {
        const used = new Set(
          first.filter((a) => variants.includes(a.route)).map((a) => a.route),
        );
        expect(used.size).toBeGreaterThan(1);
      }
    },
  );
  it("avoids sustained bunching on a long run at the default load", () => {
    const agents = distribute(paths, 500, 0.17);
    for (const t of [0, 20, 80, 230, 600]) {
      const poses = agents.map((a) =>
        a.route.at((a.start + t * a.speed) % a.route.length, point()),
      );
      let nearPairs = 0;
      for (let i = 0; i < poses.length; i++)
        for (let j = 0; j < i; j++) {
          const a = poses[i]!,
            b = poses[j]!;
          if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 0.08 ** 2) nearPairs++;
        }
      expect(nearPairs).toBeLessThan(10);
    }
  });
  it("measures distance along a slope and keeps a rigid, orthogonal root frame", () => {
    const height = (x: number, z: number) => 0.75 * x + 0.3 * z;
    const route = channel(
      [
        [0, 0],
        [4, 0],
      ],
      1,
      0,
      0,
      height,
    );
    expect(route.length).toBeGreaterThanOrEqual(5);
    const matrix = frame(route, 2, 0.005, height, new T.Matrix4());
    const x = new T.Vector3(),
      y = new T.Vector3(),
      z = new T.Vector3();
    matrix.extractBasis(x, y, z);
    for (const axis of [x, y, z]) expect(axis.length()).toBeCloseTo(0.005, 8);
    expect(
      y.normalize().distanceTo(new T.Vector3(-0.75, 1, -0.3).normalize()),
    ).toBeLessThan(1e-7);
    expect(matrix.determinant()).toBeCloseTo(0.005 ** 3, 12);
  });
  it("locks a planted toe in XZ on a turn but follows live changes in Y", () => {
    const route = channel(
      [
        [0, 0],
        [2, 0],
        [2, 2],
      ],
      1,
      0.2,
      1,
      () => 0,
    );
    const agent = { route, phase: 0, start: 0, scale: 0.004, speed: 0.08 };
    const stride = 6.4,
      cycle = Math.floor(route.length / (2 * agent.scale * stride));
    const target = footholds(agent, stride);
    const toe = new T.Vector3(16, 0, -8);
    const foot = new T.Vector3();
    target(0, cycle + 0.01, 0, toe, () => 0, foot);
    const before = foot.clone();
    target(0, cycle + 0.59, 0, toe, () => 0.02, foot);
    expect(foot).toEqual(before.setY(0.02));
    target(0, cycle + 0.8, 0, toe, () => 0.02, foot);
    expect(foot.y).toBeGreaterThan(0.02);
    target(0, cycle + 1.1, 0, toe, () => 0.02, foot);
    expect(foot.distanceTo(before)).toBeGreaterThan(0.01);
  });
});
