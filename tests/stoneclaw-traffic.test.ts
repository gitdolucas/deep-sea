import { describe, it, expect } from "vitest";
import docJson from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import {
  channels,
  distribute,
  point,
} from "../src/render/terrain-lab/shoal-paths.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  simulate,
  HZ,
  maxSpanPercent,
} from "../src/render/terrain-lab/shoal-simulation.js";

const doc = docJson as unknown as MapDocument;
const field = createField(doc, 42),
  scaleZ = field.w / field.h;
const paths = channels(
  doc,
  walkingSurface(makeSurface(field, 4), scaleZ, 10).height,
);
const make = (n: number) => distribute(paths, n, maxSpanPercent(n) / 100);

describe("Stoneclaw fixed-step simulation", () => {
  it("moves coincident walkers sideways and keeps the full radius inside the channel", () => {
    const seed = { ...make(50)[0]!, start: 1 };
    const sim = simulate(doc, [seed, { ...seed }]);
    const [a, b] = sim.targets;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(
      a.radius + b.radius,
    );
    for (const t of sim.targets)
      expect(field.distance(t.x, t.z / scaleZ) + t.radius).toBeLessThan(0.5);
  });
  it("replays the same ticks and IDs regardless of frame schedule", () => {
    const agents = make(500);
    const sim = simulate(doc, agents);
    const snapshot = () => [
      sim.tick,
      ...sim.exits,
      ...sim.targets.flatMap((t) => [t.id, t.x, t.z, t.distance]),
    ];
    sim.advance(10);
    const expected = snapshot();
    expect(sim.tick).toBe(10 * HZ);
    expect(sim.exits.every((e) => e > 0)).toBe(true);
    expect(sim.alive.reduce((a, b) => a + b)).toBe(500);
    expect(new Set(sim.targets.map((t) => t.id)).size).toBe(500);
    sim.advance(0);
    expect([...sim.exits]).toEqual([0, 0, 0]);
    for (let f = 1; f <= 970; f++) sim.advance(f / 97);
    expect(snapshot()).toEqual(expected);
    sim.advance(10);
    expect(snapshot()).toEqual(expected);
  });
  it("replaces an exiting target without interpolating through other cells", () => {
    const a = make(50)[0]!;
    const sim = simulate(doc, [{ ...a, start: a.route.length - 0.00001 }]);
    sim.advance(1 / HZ);
    const t = sim.targets[0]!;
    expect(t.id).toBe(2);
    expect(t.prevX).toBe(t.x);
    expect(t.prevZ).toBe(t.z);
    expect(sim.exits[t.path]).toBe(1);
    expect(sim.alive[t.path]).toBe(1);
    expect(t.hp).toBeGreaterThan(0);
  });
  it("finds the same nearest target as an exhaustive search, including the scaled Z axis", () => {
    const sim = simulate(doc, make(2000));
    sim.advance(1.3);
    for (let i = 0; i < sim.targets.length; i += 41) {
      const { x, z } = sim.targets[i]!;
      const dx = x + 0.15,
        dz = z - 0.08;
      const d = (t: (typeof sim.targets)[number]) =>
        (dx - t.x) ** 2 + (dz - t.z) ** 2;
      const exact = sim.targets
        .filter((t) => d(t) <= 0.2 ** 2)
        .sort((a, b) => d(a) - d(b) || a.id - b.id)[0];
      expect(sim.nearest(dx, dz / scaleZ, 0.2)).toBe(exact);
    }
    expect(sim.nearest(0, 0, 0.1)).toBeUndefined();
  });
  it("separates all 2,000 targets and interpolates sidesteps without leaving route cells", () => {
    const agents = make(2000),
      sim = simulate(doc, agents);
    const shift = { x: 0, z: 0 },
      p = point();
    for (const time of [0, 0.15, 2.625, 4.72]) {
      sim.advance(time);
      expect(sim.checks).toBeLessThan(100000);
      expect(sim.avoiding).toBeGreaterThan(0);
      const pts = agents.map((a, i) => {
        a.route.at(sim.pose(i, shift), p);
        const x = p.x + shift.x,
          z = p.z + shift.z,
          r = sim.targets[i]!.radius;
        if (field.distance(x, z / scaleZ) + r > 0.5) throw Error("Left path");
        return { x, z, r };
      });
      let min = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!;
        for (let j = 0; j < i; j++) {
          const b = pts[j]!;
          const dx = a.x - b.x;
          if (Math.abs(dx) > 0.2) continue;
          min = Math.min(min, dx * dx + (a.z - b.z) ** 2 - (a.r + b.r) ** 2);
        }
      }
      expect(min).toBeGreaterThan(0);
    }
  });
});
