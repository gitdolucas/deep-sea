import { describe, it, expect, vi } from "vitest";
import { Mesh, Texture } from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import { school } from "../src/render/terrain-lab/razor-school.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { machineGun } from "../src/render/terrain-lab/bubble-gun.js";
import { bubbles } from "../src/render/terrain-lab/bubble-water.js";
import {
  siegeTerrace,
  siege,
} from "../src/render/terrain-lab/citadel-siege.js";
import { industrialCitadel } from "../src/render/terrain-lab/industrial-citadel.js";

const campaign = source as unknown as MapDocument;
const doc = siegeTerrace(campaign);
const field = createField(doc, 42),
  scale = field.w / field.h;
const ground = walkingSurface(makeSurface(field, 4), scale, 10);
describe("Drowned Terrace industrial citadel", () => {
  it("keeps the original center and three entrances and opens eight distinct outer targets", () => {
    expect(campaign.castle).toMatchObject({ position: [10, 14], size: [1, 1] });
    expect(siege(campaign)).toBeUndefined();
    expect(doc.castle).toMatchObject({ position: [9, 13], size: [3, 3] });
    expect(doc.spawnPoints.map((s) => s.position)).toEqual(
      campaign.spawnPoints.map((s) => s.position),
    );
    expect(doc.spawnPoints.flatMap((s) => s.pathIds)).toEqual(
      doc.paths.map((p) => p.id),
    );
    expect(doc.paths.map((p) => p.waypoints.at(-1)!.join(",")).sort()).toEqual(
      [
        "9,13",
        "10,13",
        "11,13",
        "9,14",
        "11,14",
        "9,15",
        "10,15",
        "11,15",
      ].sort(),
    );
    const { group } = industrialCitadel(doc, ground.height, new Texture());
    expect(group.position.x).toBe(10);
    expect(group.position.z).toBeCloseTo(14 * scale);
    const hull = (group.children[0] as Mesh).geometry;
    hull.computeBoundingBox();
    for (const axis of ["x", "z"] as const) {
      expect(hull.boundingBox!.min[axis]).toBeGreaterThanOrEqual(-1.5);
      expect(hull.boundingBox!.max[axis]).toBeLessThanOrEqual(1.5);
    }
  });

  it("registers live attacks at all eight walls from each species against one health pool", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(
      eels,
      machineGun(scale, ground.height).pivot,
      doc,
      ground.height,
    );
    const crowd = simulate(
      doc,
      distribute(channels(doc, ground.height), 2000, 0.1),
      true,
    );
    const fort = crowd.citadel!;
    const attacks = vi.spyOn(fort, "strike");
    water.advance(12, crowd);
    const { stoneclaw, razoreel, damage } = fort.stats;
    expect(damage).toBe(3 * stoneclaw + 6 * razoreel);
    expect(fort.hp).toBe(fort.maxHp - damage);
    expect(stoneclaw).toBe(crowd.exits.reduce((a, b) => a + b, 0));
    for (const type of ["stoneclaw", "razoreel"]) {
      const lanes = attacks.mock.calls
        .filter((a) => a[1] === type)
        .map((a) => a[0]);
      expect(new Set(lanes).size).toBe(8);
    }
    for (const [lane, , , x, z] of attacks.mock.calls) {
      const c = fort.cells[lane];
      const gap = Math.max(
        Math.abs(x - c.x) - 0.5,
        Math.abs(z - c.z * scale) - 0.5 * scale,
      );
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(0.1);
    }
    water.reset();
    crowd.reset();
    expect(fort.hp).toBe(fort.maxHp);
    expect(fort.cells.every((c) => !c.hits)).toBe(true);
    expect(fort.stats.damage).toBe(0);
    for (const e of eels) {
      e.start = e.length - 0.001;
      e.hp = 0;
    }
    water.advance(1 / 60, crowd);
    expect(fort.stats.razoreel).toBe(0);
  }, 15000);
});
