import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  school,
  swim,
  recovery,
} from "../src/render/terrain-lab/razor-school.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { machineGun } from "../src/render/terrain-lab/bubble-gun.js";
import { bubbles, WATER_HZ } from "../src/render/terrain-lab/bubble-water.js";
import { siegeTerrace } from "../src/render/terrain-lab/citadel-siege.js";

const doc = siegeTerrace(source as unknown as MapDocument);
const field = createField(doc, 42);
const scale = field.w / field.h;
const { height } = walkingSurface(makeSurface(field, 4), scale, 10);
const routes = channels(doc, height);

describe("Razor Eel displacement in the horde demo", () => {
  it("keeps the tail on the snout trail as swimmers recover, even across queue stops", () => {
    const crowd = simulate(doc, distribute(routes, 50, 0.1), true);
    const eels = school(doc, height);
    const water = bubbles(eels, new Vector3(-100, 0, -100), doc, height);
    const prev = eels.map((e) =>
      Array.from({ length: 19 }, (_, j) => swim(e, 0, j / 18, new Vector3())),
    );
    const p = new Vector3();
    let maxStep = 0,
      minimumGap = Infinity,
      followers = 0;
    for (let tick = 1; tick <= 6 * WATER_HZ; tick++) {
      const time = tick / WATER_HZ;
      water.advance(time, crowd);
      for (const e of eels) {
        if (!e.hp || time > e.daze.until + recovery) continue;
        const spine = prev[e.id - 1];
        const awake = time - e.daze.until;
        for (let j = 0; j < spine.length; j++) {
          swim(e, time, j / 18, p);
          if (time - e.daze.start > 1 / WATER_HZ)
            maxStep = Math.max(maxStep, p.distanceTo(spine[j]));
          minimumGap = Math.min(minimumGap, p.y - height(p.x, p.z));
          spine[j].copy(p);
        }
        // Once the head has passed the wake-up point by half a body,
        // the midpoint should pass through that same point.
        if (
          awake > 0 &&
          awake < 0.36 &&
          spine[0].distanceTo(e.trail.points[0]) > 0.2 &&
          spine[0].distanceTo(e.trail.points[0]) < 0.24
        ) {
          expect(spine[9].distanceTo(e.trail.points[0])).toBeLessThan(0.08);
          followers++;
        }
      }
    }
    expect(followers).toBeGreaterThan(0);
    expect(maxStep).toBeLessThan(0.085);
    expect(minimumGap).toBeGreaterThan(0.08);
  });
  it("aims at and damages stunned swimmers more than half a tile from their original route", () => {
    const crowd = simulate(doc, distribute(routes, 50, 0.1), true);
    const eels = school(doc, height);
    const water = bubbles(eels, machineGun(scale, height).pivot, doc, height);
    const p = new Vector3(),
      origin = new Vector3();
    const victims = new Set<number>();
    let tracked = 0;
    for (let k = 1; k <= 5 * WATER_HZ; k++) {
      const time = k / WATER_HZ;
      water.advance(time, crowd);
      const target = water.targetEel;
      if (target && time < target.daze.until) tracked++;
      for (const e of eels) {
        if (time >= e.daze.until || e.hit !== time || e.hit === e.daze.launch)
          continue;
        swim(e, e.daze.start, 0.5, origin);
        swim(e, time, 0.5, p);
        if (Math.hypot(p.x - origin.x, p.z - origin.z) < 0.5) continue;
        // Check actual bubble positions at impact, not the weapon counter.
        if (
          water.pool.some(
            (b) =>
              b.ended === time &&
              !b.surface &&
              !b.ground &&
              b.position.distanceTo(p) < 0.3,
          )
        )
          victims.add(e.id);
      }
    }
    expect(tracked).toBeGreaterThan(WATER_HZ);
    expect(victims.size).toBeGreaterThan(1);
    expect(water.stats.stunnedHits).toBeGreaterThan(0);
    const replay = { ...water.stats };
    crowd.reset();
    water.reset();
    expect(water.stats.stunnedHits).toBe(0);
    water.advance(5, crowd);
    expect(water.stats).toEqual(replay);
  });
});
