import { describe, it, expect } from "vitest";
import { Box3, Vector3 } from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { vibrationArrivalSec } from "../src/game/vibration-pulses.js";
import { makeSurface, createField } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  foot,
  radius,
  seismicBed,
  stroke,
} from "../src/render/terrain-lab/seismic-bed.js";
import {
  pressLevels,
  pressDrive,
} from "../src/render/terrain-lab/seismic-levels.js";
import { vibrationZone } from "../src/render/terrain-lab/vibration-zone.js";

import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { bubbles, WATER_HZ } from "../src/render/terrain-lab/bubble-water.js";
import {
  bank,
  school,
  swim,
  swimTime,
  SHARK_HP,
  recovery,
} from "../src/render/terrain-lab/shark-school.js";
import {
  airHeight,
  dazeState,
  seismicCombat,
  stunWeight,
} from "../src/render/terrain-lab/seismic-combat.js";

const doc = source as unknown as MapDocument;
const scale = doc.gridSize[0] / doc.gridSize[1];
const { stompSec, cycleSec, echoDelaySec } = VIBRATION_PULSE;
const field = createField(doc, 42);
function setup() {
  const geo = makeSurface(field, 4);
  const ground = walkingSurface(geo, scale, 10);
  const bed = seismicBed(geo, doc);
  return { geo, ground, bed };
}
describe("Vibration Zone on Drowned Terrace", () => {
  it("lands the moving weight on the anvil at the campaign stomp, then rebounds", () => {
    const { ground } = setup();
    const tower = vibrationZone(doc, ground.height);
    const { hammer, anvilY } = tower;
    const clearance = () => {
      tower.scene.updateMatrixWorld(true);
      return new Box3().setFromObject(hammer).min.y - anvilY;
    };
    tower.update(stompSec - 0.2, true, true);
    expect(clearance()).toBeGreaterThan(0.45);
    tower.update(stompSec, true, true);
    expect(clearance()).toBeCloseTo(0, 5);
    tower.update(stompSec + 0.04, true, true);
    expect(clearance()).toBeGreaterThan(0.04);
    expect(stroke(stompSec + cycleSec).travel).toBeCloseTo(0);
    tower.update(1, false, true);
    expect(tower.scene.visible).toBe(false);
  });
  it("propagates two crests across the walking surface without moving the grid or the ballistics reference", () => {
    const { geo, bed, ground } = setup();
    const { position, normal } = geo.attributes;
    const original = position.array.slice(),
      normals = normal.array.slice();
    const [x, z] = foot;
    const pathY = (d: number) => ground.height(x - d, z * scale);
    const base = pathY(1),
      far = pathY(3);
    const peak = vibrationArrivalSec(1, radius) + 0.055;
    bed.update(peak, true);
    expect(pathY(1) - base).toBeGreaterThan(0.085);
    expect(ground.restingHeight(x - 1, z * scale)).toBe(base);
    expect(pathY(3)).toBe(far);
    expect(ground.height(x, z * scale)).toBe(
      ground.restingHeight(x, z * scale),
    );
    const first = pathY(1) - base;
    bed.update(peak, true);
    expect(pathY(1) - base).toBe(first);
    bed.update(peak + 0.125, true);
    expect(pathY(1)).toBeLessThan(base);
    bed.update(vibrationArrivalSec(3, radius) + 0.055, true);
    expect(pathY(3)).toBeGreaterThan(far);
    bed.update(peak + echoDelaySec, true);
    expect(pathY(1) - base).toBeCloseTo(first * 0.62, 5);
    expect(
      position.array.every((v, i) => i % 3 === 1 || v === original[i]),
    ).toBe(true);
    expect(normal.array.every(Number.isFinite)).toBe(true);
    for (const enabled of [false, true]) {
      bed.update(peak, true);
      bed.update(enabled ? cycleSec : peak, enabled);
      expect(position.array.every((v, i) => v === original[i])).toBe(true);
      expect(normal.array.every((v, i) => v === normals[i])).toBe(true);
    }
  });
  it("leaves the independent ramp motion intact when the pulse is disabled", () => {
    const { ground, bed } = setup();
    ground.move(0.5, true);
    const before = ground.height(10, 1.5 * scale);
    expect(before).not.toBe(ground.restingHeight(10, 1.5 * scale));
    bed.update(0.33, true);
    bed.update(0.33, false);
    expect(ground.height(10, 1.5 * scale)).toBe(before);
  });

  it("damages only at contact and counts each ring once, even on lethal damage", () => {
    const zone = seismicCombat(doc);
    const mob = { id: 1, hp: 11, daze: dazeState() };
    const x = foot[0] - 1,
      z = foot[1] * scale;
    const dt = 1 / 30;
    const hit = (t: number) =>
      zone.hit(mob, "walkers", zone.fronts(t, dt), t, dt, x, z, x, z);
    const arrive = stompSec + vibrationArrivalSec(1, radius);
    expect(hit(arrive - 0.001)).toBe(false);
    expect(hit(arrive + 0.001)).toBe(true);
    expect(mob.hp).toBe(3);
    expect(hit(arrive + 0.002)).toBe(false);
    expect(hit(arrive + echoDelaySec + 0.001)).toBe(true);
    expect(zone.stats).toEqual({ walkers: 2, sharks: 0, damage: 11, kills: 1 });
  });
  it("launches the whole walker, holds its landing through the echo and staggers waking by at most one second", () => {
    const { ground } = setup();
    const sim = simulate(
      doc,
      distribute(channels(doc, ground.height), 200, 0.1),
      true,
    );
    // Isolate the two seismic hits from the coil and its burn ticks.
    sim.combat!.update = () => false;
    sim.advance(1.4);
    const hit = sim.targets.filter(
      (t) => !t.grounded && t.z > foot[1] * scale && t.daze.start < 1.34,
    );
    expect(hit.length).toBeGreaterThan(1);
    const wakes = hit.map((t) => t.daze.until);
    expect(Math.max(...wakes) - Math.min(...wakes)).toBeGreaterThan(0.2);
    expect(Math.max(...wakes) - Math.min(...wakes)).toBeLessThanOrEqual(1);
    const t = hit[0],
      { x, z, distance, hp, id } = t;
    expect(airHeight(t.daze, 1.4)).toBeGreaterThan(0.1);
    sim.advance(1.85);
    expect(t.grounded).toBe(true);
    expect(stunWeight(t.daze, 1.85)).toBe(1);
    sim.advance(3.1);
    expect(t).toMatchObject({ x, z, distance, hp: hp - 8, id, grounded: true });
    sim.advance(t.daze.until + 0.12);
    expect(t.distance).toBeGreaterThan(distance);
    sim.reset();
    expect(t.daze.start).toBe(-Infinity);
    expect(sim.zone!.stats.damage).toBe(0);
  });
  it("drifts radially, rolls with a loose tail and rejoins the swimming curve without jumps", () => {
    const { ground } = setup();
    const sim = simulate(
      doc,
      distribute(channels(doc, ground.height), 50, 0.1),
      true,
    );
    const sharks = school(doc, ground.height);
    const water = bubbles(
      sharks,
      new Vector3(-100, 0, -100),
      doc,
      ground.height,
    );
    water.advance(1.6, sim);
    const struck = sharks.filter((e) => e.daze.start > 0);
    expect(struck.length).toBeGreaterThan(3);
    const wakes = struck.map((e) => e.daze.until);
    expect(Math.max(...wakes) - Math.min(...wakes)).toBeLessThanOrEqual(1);
    expect(new Set(wakes).size).toBe(struck.length);
    const samples = [0, 0.5, 1];
    const previous = struck.map((e) =>
      samples.map((u) => swim(e, 1.6, u, new Vector3())),
    );
    const v = new Vector3();
    for (const e of struck) {
      const start = e.daze.start;
      expect(e.hp).toBe(SHARK_HP - 8);
      const p = swim(e, start, 0.5, new Vector3());
      const radial = new Vector3(
        p.x - foot[0],
        0,
        p.z - foot[1] * scale,
      ).normalize();
      expect(
        swim(e, start + 0.4, 0.5, v)
          .sub(p)
          .dot(radial),
      ).toBeGreaterThan(0.6);
      expect(swimTime(e, start + 0.4)).toBeCloseTo(swimTime(e, start));
      const tail = swim(e, start + 0.5, 1, new Vector3());
      expect(tail.y).toBeLessThan(swim(e, start + 0.5, 0, v).y);
      expect(tail.distanceTo(swim(e, start + 0.7, 1, v))).toBeGreaterThan(
        0.001,
      );
    }
    let maxStep = 0;
    for (let tick = 1.6 * WATER_HZ + 1; tick <= 5.2 * WATER_HZ; tick++) {
      const time = tick / WATER_HZ;
      water.advance(time, sim);
      struck.forEach((e, i) =>
        samples.forEach((u, j) => {
          const prev = previous[i][j];
          maxStep = Math.max(maxStep, prev.distanceTo(swim(e, time, u, v)));
          prev.copy(v);
        }),
      );
    }
    expect(maxStep).toBeLessThan(0.085);
    for (const [i, e] of struck.entries()) {
      expect(e.hp).toBe(SHARK_HP - 16);
      expect(e.daze.until).toBeCloseTo(wakes[i]);
      expect(e.daze.until + recovery).toBeLessThan(5.2);
      const normal = { ...e, delay: 5.2 - swimTime(e, 5.2), daze: dazeState() };
      for (const u of samples)
        expect(
          swim(e, 5.2, u, v).distanceTo(swim(normal, 5.2, u, new Vector3())),
        ).toBeLessThan(1e-6);
    }
    expect(struck.some((e) => Math.abs(bank(e, 2.3)) > 2.5)).toBe(true);
    water.reset();
    expect(struck.every((e) => e.hp === SHARK_HP && swimTime(e, 1) === 1)).toBe(
      true,
    );
  });
});

describe("Vibration Zone levels", () => {
  it("reverses at the current extension and locks both rings to the completed level at impact", () => {
    const [one, two, three] = pressLevels;
    const drive = pressDrive();
    drive.reset(one);
    drive.select(three, 0);
    expect(drive.active(0.999)).toBe(one);
    expect(drive.active(1)).toBe(two);
    expect(drive.wave(stompSec)).toBe(two);
    drive.select(one, 1.6);
    expect(drive.stage(1.6)).toBeCloseTo(2.6);
    expect(drive.active(1.61)).toBe(two);
    expect(drive.stage(2.2)).toBeCloseTo(2);
    expect(drive.wave(stompSec + echoDelaySec)).toBe(two);
    expect(drive.active(3.2)).toBe(one);
    expect(drive.wave(cycleSec + stompSec)).toBe(one);
    drive.select(three, 9);
    drive.reset();
    expect(drive.active(0)).toBe(three);
    expect(drive.wave(stompSec)).toBe(three);
  });
  it("keeps hammer contact and blends the lamps during both mechanical upgrades", () => {
    const { ground } = setup();
    const tower = vibrationZone(doc, ground.height);
    let previousHeight = 0;
    for (const step of [1, 1.5, 2, 2.5, 3]) {
      tower.update(stompSec, true, true, step);
      tower.scene.updateMatrixWorld(true);
      expect(new Box3().setFromObject(tower.hammer).min.y).toBeCloseTo(
        tower.anvilY,
        5,
      );
      expect(tower.jackets.visible).toBe(step > 1);
      expect(tower.crown.visible).toBe(step > 2);
      tower.update(0.9, true, true, step);
      tower.scene.updateMatrixWorld(true);
      const lift = new Box3().setFromObject(tower.hammer).min.y - tower.anvilY;
      expect(lift).toBeGreaterThan(previousHeight);
      previousHeight = lift;
      if (step === 1.5 || step === 2.5) {
        const middle = tower.glow.color.clone();
        tower.update(0.9, true, true, step - 0.5);
        const lower = tower.glow.color.clone();
        tower.update(0.9, true, true, step + 0.5);
        const expected = lower.lerp(tower.glow.color, 0.5);
        for (const c of ["r", "g", "b"] as const)
          expect(middle[c]).toBeCloseTo(expected[c]);
      }
    }
  });
  it("increases surface displacement, reach, launch height and radial push in the same cycle", () => {
    const { ground, bed } = setup();
    const [x, z] = foot;
    const rest = ground.height(x - 1, z * scale);
    let rise = 0,
      jump = 0,
      kick = 0;
    for (const tier of pressLevels) {
      const { radius, level } = tier;
      expect(radius).toBe(level + 1);
      const peak = vibrationArrivalSec(1, radius) + 0.055;
      bed.update(peak, true, tier);
      const y = ground.height(x - 1, z * scale) - rest;
      expect(y).toBeGreaterThan(rise);
      rise = y;
      const outside = x - radius - 0.25;
      bed.update(
        vibrationArrivalSec(radius + 0.25, radius) + 0.055,
        true,
        tier,
      );
      expect(ground.height(outside, z * scale)).toBeCloseTo(
        ground.restingHeight(outside, z * scale),
      );
      bed.update(0, false, tier);
      const zone = seismicCombat(doc);
      zone.drive.reset(tier);
      const dt = 1 / 30;
      const target = { id: 1, hp: 36, daze: dazeState() };
      const contact = stompSec + peak - 0.055 + 0.001;
      const waves = zone.fronts(contact, dt);
      expect(waves[0].radius).toBe(radius);
      expect(
        zone.hit(
          target,
          "walkers",
          waves,
          contact,
          dt,
          x - 1,
          z * scale,
          x - 1,
          z * scale,
        ),
      ).toBe(true);
      expect(target.hp).toBe(36 - [4, 6, 8][level - 1]);
      const height = airHeight(
        target.daze,
        target.daze.launch + target.daze.flight / 2,
      );
      expect(height).toBeGreaterThan(jump);
      jump = height;
      const sim = simulate(
        doc,
        distribute(channels(doc, ground.height), 50, 0.1),
        true,
      );
      sim.zone!.drive.reset(tier);
      const sharks = school(doc, ground.height);
      const water = bubbles(
        sharks,
        new Vector3(-100, 0, -100),
        doc,
        ground.height,
      );
      water.advance(1.6, sim);
      const e = sharks.find((e) => e.daze.pulse === 0)!;
      const push = Math.hypot(e.dx, e.dz);
      expect(push).toBeGreaterThan(kick);
      kick = push;
    }
  });
});
