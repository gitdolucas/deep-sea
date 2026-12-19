import { describe, it, expect } from "vitest";
import { Group, Vector3 } from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";

import {
  bank,
  school,
  swim,
  EEL_HP,
} from "../src/render/terrain-lab/razor-school.js";
import { BUBBLE_BURST_DIRECT_DAMAGE } from "../src/game/combat-balance.js";
import { ENEMY_BASE_SPEED_TILES_PER_SEC } from "../src/game/enemy-stats.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { intakeTrail } from "../src/render/terrain-lab/bubble-intake.js";
import {
  GUN,
  gunTiers,
  machineGun,
} from "../src/render/terrain-lab/bubble-gun.js";
import {
  bubbles,
  bubbleRadius,
  SURFACE_Y,
  trajectory,
  WATER_HZ,
} from "../src/render/terrain-lab/bubble-water.js";

const doc = source as unknown as MapDocument;
const field = createField(doc, 42);
const scale = field.w / field.h;
const ground = walkingSurface(makeSurface(field, 4), scale, 10);

const pivot = new Vector3(
  GUN.x,
  ground.height(GUN.x, GUN.z * scale) + GUN.pivot,
  GUN.z * scale,
);
describe("Bubble Machine Gun on Drowned Terrace", () => {
  it("damages the primary and at most two nearest neighbours, never a respawn", () => {
    const paths = channels(doc, ground.height);
    const first = distribute(paths, 3, 0.1)[0];
    const crowd = simulate(
      doc,
      [0, 0.14, -0.15, 0.19, 0.85].map((offset) => ({
        ...first,
        start: 1 + offset,
      })),
      true,
    );
    const [a, b, c, d, isolated] = crowd.targets;
    const hp = a.hp;
    const radius = a.radius * 4.6;
    expect(crowd.bubbleHit(a, radius)).toEqual({ damage: 3, kills: 0 });
    expect(crowd.targets.map((t) => t.hp)).toEqual([
      hp - 1,
      hp - 1,
      hp - 1,
      hp,
      hp,
    ]);
    expect(crowd.bubbleHit(isolated, radius)).toEqual({ damage: 1, kills: 0 });
    expect(crowd.bubbleHit(c, 0.18)).toEqual({ damage: 2, kills: 0 });
    const ids = [a.id, b.id, c.id];
    a.hp = b.hp = c.hp = 1;
    expect(crowd.bubbleHit(a, radius)).toEqual({ damage: 3, kills: 3 });
    for (const t of [a, b, c]) {
      expect(t.hp).toBe(hp);
      expect(ids).not.toContain(t.id);
      const [x, z] = doc.paths[t.path].waypoints[0];
      expect(t.distance).toBe(0);
      expect(Math.abs(t.x - x)).toBeLessThan(0.5);
      expect(Math.abs(t.z / scale - z)).toBeLessThan(0.5);
      expect([t.prevX, t.prevZ]).toEqual([t.x, t.z]);
    }
    expect(d.hp).toBe(hp);
    expect(isolated.hp).toBe(hp - 1);
  });
  it("switches every five seconds, sharing grounded victims with Arc Spine across frame schedules", () => {
    const paths = channels(doc, ground.height);
    const crowd = simulate(doc, distribute(paths, 2000, 0.1), true);
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot, ground.height);
    water.advance(5 - 1 / WATER_HZ, crowd);
    expect(water.swimming).toBe(true);
    expect(water.remaining).toBe(1);
    expect(water.stats.groundShots).toBe(0);
    expect(water.stats.splashHits).toBe(0);
    const oldHealth = eels.map((e) => e.hp);
    water.advance(5, crowd);
    expect(water.swimming).toBe(false);
    expect(water.remaining).toBe(5);
    expect(water.target!.y).toBeLessThan(pivot.y - 0.5);
    water.advance(10 - 1 / WATER_HZ, crowd);
    expect(water.swimming).toBe(false);
    expect(eels.map((e) => e.hp)).toEqual(oldHealth);
    expect(water.stats.groundShots).toBeGreaterThan(0);
    expect(water.stats.groundKills).toBeGreaterThan(0);
    expect(water.stats.splashHits).toBeGreaterThan(0);
    expect(water.stats.splashHits).toBeLessThanOrEqual(
      2 * water.stats.groundHits,
    );
    expect(water.stats.damage).toBe(water.stats.hits + water.stats.splashHits);
    expect(crowd.targets.some((t) => t.id > 2000)).toBe(true);
    const groundShots = water.stats.groundShots;
    water.advance(10, crowd);
    expect(water.swimming).toBe(true);
    expect(water.remaining).toBe(5);
    expect(eels.filter((e) => e.hp)).toHaveLength(3);
    const position = new Vector3();
    for (const e of eels.filter((e) => e.hp)) {
      const [x, z] = doc.paths[e.lane].waypoints[0];
      swim(e, 10, 0.5, position);
      expect(Math.abs(position.x - x)).toBeLessThan(0.5);
      expect(Math.abs(position.z / scale - z)).toBeLessThan(0.5);
    }
    water.advance(12, crowd);
    expect(water.stats.groundShots).toBe(groundShots);
    expect(water.stats.shots).toBe(
      water.stats.hits +
        water.stats.surfaced +
        water.pool.filter((b) => b.active).length,
    );
    const stats = { ...water.stats };
    const arc = { ...crowd.combat!.stats };
    const victims = crowd.targets.map((t) => [t.id, t.hp]);
    expect(crowd.waiting).toBeGreaterThan(0);
    expect(crowd.waiting).toBe(victims.filter(([, hp]) => !hp).length);
    expect(crowd.alive.reduce((a, b) => a + b) + crowd.waiting).toBe(2000);
    water.reset();
    crowd.reset();
    for (let i = 0; i < 12000; i += 73) water.advance(i / 1000, crowd);
    water.advance(12, crowd);
    expect(water.stats).toEqual(stats);
    expect(crowd.combat!.stats).toEqual(arc);
    expect(crowd.targets.map((t) => [t.id, t.hp])).toEqual(victims);
  });
  it("anchors suction at the rear, retains the old stream through a turn and settles", () => {
    const trail = intakeTrail(),
      head = new Group();
    for (let i = 0; i <= 9; i++) {
      head.rotation.y = (i * Math.PI) / 36;
      trail.update(i / 60, head, 1);
    }
    const anchor = head.localToWorld(new Vector3(0, 0, -0.334));
    const end = head.localToWorld(new Vector3(0, 0, -1.144));
    const at = (distance: number) =>
      trail.sample(distance, 0, 0, new Vector3());
    expect(at(0).distanceTo(anchor)).toBeLessThan(1e-6);
    const previous = at(1);
    expect(previous.distanceTo(end)).toBeGreaterThan(0.06);
    expect(previous.distanceTo(end)).toBeLessThan(0.18);
    trail.update(9 / 60, head, 1);
    expect(at(1)).toEqual(previous);
    for (let i = 10; i <= 33; i++) trail.update(i / 60, head, 1);
    expect(at(1).distanceTo(end)).toBeLessThan(0.005);
    head.rotation.y = 0;
    trail.update(0, head, 1);
    expect(at(1).x).toBeCloseTo(0);
  });
  it("aims the laser at the predicted intercept and clears it without a target", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot);
    water.advance(1 / WATER_HZ);
    expect(water.target).toBeDefined();
    const position = new Vector3();
    expect(
      eels.some(
        (e) =>
          swim(e, 1 / WATER_HZ + 0.55, 0.32, position).distanceTo(
            water.target!,
          ) < 1e-6,
      ),
    ).toBe(true);
    water.reset();
    expect(water.target).toBeUndefined();
    const empty = bubbles([], pivot);
    empty.advance(1);
    expect(empty.target).toBeUndefined();
  });
  it("steps up the barrel count, fire rate and kills while keeping every muzzle aligned", () => {
    const gun = machineGun(scale, ground.height);
    let previousShots = 0,
      previousKills = 0;
    for (const tier of gunTiers) {
      gun.configure(tier);
      const water = bubbles(school(doc, ground.height), gun.pivot);
      water.select(tier);
      water.advance(1 / WATER_HZ);
      const { yaw, pitch, spin } = water.aim;
      gun.aim(yaw, pitch, spin);
      const rotor = gun.head.children[0];
      const bores = Array.from({ length: tier.barrels }, (_, i) => {
        const a = (i * 2 * Math.PI) / tier.barrels;
        return rotor.localToWorld(
          new Vector3(
            -GUN.bore * Math.sin(a),
            GUN.bore * Math.cos(a),
            GUN.muzzle,
          ),
        );
      });
      for (const b of water.pool.filter((b) => b.active))
        expect(bores.some((p) => p.distanceTo(b.origin) < 1e-6)).toBe(true);
      water.advance(12);
      expect(water.stats.shots).toBeGreaterThan(previousShots);
      expect(water.stats.kills).toBeGreaterThan(previousKills);
      previousShots = water.stats.shots;
      previousKills = water.stats.kills;
      const flying = water.pool.find((b) => b.active)!;
      const pos = flying.position.clone();
      water.select(gunTiers[tier.level % 3]);
      expect(flying.position).toEqual(pos);
      expect(flying.active).toBe(true);
      expect(water.stats.shots).toBe(previousShots);
    }
  });
  it("turns gradually inside the three corridors at full speed", () => {
    const eels = school(doc, ground.height);
    const step = ENEMY_BASE_SPEED_TILES_PER_SEC.razoreel / WATER_HZ;
    const point = new Vector3();
    let maxTurn = 0,
      maxDistance = 0;
    for (const [lane, { waypoints }] of doc.paths.entries()) {
      const { route } = eels.find((e) => e.lane === lane)!;
      let previous = route.at(0, { x: 0, z: 0, dx: 0, dz: 0 });
      for (let d = step; d < route.length; d += step) {
        const p = route.at(d, { ...previous });
        const cross = previous.dx * p.dz - previous.dz * p.dx;
        const dot = previous.dx * p.dx + previous.dz * p.dz;
        maxTurn = Math.max(maxTurn, Math.abs(Math.atan2(cross, dot)));
        previous = p;
      }
      const runs = waypoints.slice(1).map(([x, z], i) => {
        const [a, b] = waypoints[i];
        return {
          left: Math.min(x, a),
          right: Math.max(x, a),
          top: Math.min(z, b),
          bottom: Math.max(z, b),
        };
      });
      for (const eel of eels.filter((e) => e.lane === lane)) {
        for (let i = 0; i * step < eel.length; i++) {
          for (const u of [0, 0.25, 0.5, 0.75, 1]) {
            swim(eel, i / WATER_HZ, u, point);
            const x = point.x,
              z = point.z / scale;
            let distance = Infinity;
            for (const r of runs)
              distance = Math.min(
                distance,
                Math.max(r.left - x, x - r.right, r.top - z, z - r.bottom),
              );
            maxDistance = Math.max(maxDistance, distance);
          }
        }
      }
    }
    expect((maxTurn * 180) / Math.PI).toBeLessThan(5);
    expect(maxDistance).toBeLessThan(0.41);
  });
  it("banks into opposite turns and levels off on straight runs", () => {
    const e = school(doc, ground.height)[0];
    e.start = 0;
    expect(bank(e, 0)).toBeCloseTo(0);
    const angles = Array.from({ length: 600 }, (_, i) => bank(e, i / WATER_HZ));
    expect(Math.min(...angles)).toBeLessThan(-0.5);
    expect(Math.max(...angles)).toBeGreaterThan(0.5);
    expect(angles.every((a) => Math.abs(a) <= Math.PI / 2)).toBe(true);
  });
  it("keeps the six-shot budget with independent one-point bubbles from several bores", () => {
    const water = bubbles(school(doc, ground.height), pivot);
    water.advance(1 / WATER_HZ);
    const first = water.pool.filter((b) => b.active);
    expect(first.length).toBeGreaterThanOrEqual(3);
    for (const b of first.slice(1)) {
      expect(b.origin.distanceTo(first[0].origin)).toBeGreaterThan(0.04);
      expect(b.velocity.equals(first[0].velocity)).toBe(false);
    }
    // The aim can briefly pause while slewing to a new target.
    for (
      let t = 2;
      t <= 60 && water.stats.shots < 6 * BUBBLE_BURST_DIRECT_DAMAGE[3];
      t++
    )
      water.advance(t / WATER_HZ);
    expect(water.stats.shots).toBe(6 * BUBBLE_BURST_DIRECT_DAMAGE[3]);
    expect(water.stats.damage).toBe(water.stats.hits);
    expect(SURFACE_Y).toBeGreaterThan(6.22);
  });
  it("keeps a continuous school above each lane, clear of the seabed", () => {
    const eels = school(doc, ground.height);
    const p = new Vector3();
    expect(new Set(eels.map((e) => e.lane)).size).toBe(3);
    for (const e of eels) {
      for (const u of [0, 0.5, 1]) {
        swim(e, 1, u, p);
        expect(p.y - ground.height(p.x, p.z)).toBeGreaterThan(0.4);
      }
    }
  });
  it("fires down, hits on the ascent and bursts misses at the surface exactly once", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot);
    const p = new Vector3();
    let hits = 0,
      misses = 0,
      shots = 0,
      minClearance = Infinity;
    for (let tick = 1; tick <= 12 * WATER_HZ; tick++) {
      const time = tick / WATER_HZ;
      water.advance(time);
      for (const b of water.pool) {
        if (b.born === time) {
          shots++;
          expect(b.velocity.y).toBeLessThan(0);
          expect(b.origin.y).toBeLessThan(pivot.y);
          expect(b.origin.distanceTo(pivot)).toBeCloseTo(
            Math.hypot(GUN.muzzle, GUN.bore),
          );
        }
        if (b.active) {
          minClearance = Math.min(
            minClearance,
            b.position.y - ground.height(b.position.x, b.position.z),
          );
          continue;
        }
        if (b.ended !== time) continue;
        expect(trajectory(b, time - b.born - 0.001, p).y).toBeLessThan(
          trajectory(b, time - b.born, p).y,
        );
        if (b.surface) {
          expect(b.position.y).toBe(SURFACE_Y);
          misses++;
        } else {
          expect(b.position.y).toBeLessThan(SURFACE_Y);
          expect(eels.some((e) => e.hit === time && e.hp < EEL_HP)).toBe(true);
          hits++;
        }
      }
    }
    expect(minClearance).toBeGreaterThan(bubbleRadius);
    expect(water.stats).toMatchObject({ shots, hits, surfaced: misses });
    expect(water.stats.kills).toBeGreaterThan(0);
    expect(water.stats.damage).toBeGreaterThanOrEqual(
      water.stats.kills * EEL_HP,
    );
    expect(hits).toBeGreaterThan(shots / 2);
    expect(misses).toBeGreaterThan(0);
    expect(shots).toBe(
      hits + misses + water.pool.filter((b) => b.active).length,
    );
  });
  it("replays identically at irregular frame intervals and leaves no projectiles on reset", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot);
    water.advance(12);
    const stats = { ...water.stats },
      hp = eels.map((e) => e.hp);
    water.reset();
    expect(water.pool.some((b) => b.active)).toBe(false);
    expect(eels.every((e) => e.hp === EEL_HP)).toBe(true);
    for (let i = 0; i < 12000; i += 37) water.advance(i / 1000);
    water.advance(12);
    expect(water.stats).toEqual(stats);
    expect(eels.map((e) => e.hp)).toEqual(hp);
    const empty = bubbles([], pivot);
    empty.advance(12);
    expect(empty.stats.shots).toBe(0);
  });
});
