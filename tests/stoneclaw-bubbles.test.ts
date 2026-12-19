import { describe, it, expect } from "vitest";
import { Color, Group, Vector3 } from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";

import {
  bank,
  school,
  swim,
  EEL_HP,
  EEL_LENGTH,
  EEL_SCALE,
} from "../src/render/terrain-lab/razor-school.js";
import { BUBBLE_BURST_DIRECT_DAMAGE } from "../src/game/combat-balance.js";
import {
  ENEMY_BASE_SPEED_TILES_PER_SEC,
  ENEMY_BASE_MAX_HP,
  ENEMY_GLOBAL_STRENGTH_MULT,
} from "../src/game/enemy-stats.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { bubbleFx } from "../src/render/terrain-lab/bubble-fx.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import {
  intakeFlow,
  intakeTrail,
} from "../src/render/terrain-lab/bubble-intake.js";
import {
  GUN,
  gunTiers,
  machineGun,
} from "../src/render/terrain-lab/bubble-gun.js";
import {
  bubbles,
  gunDrive,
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
    expect(crowd.bubbleHit(a, radius)).toEqual({
      damage: 6,
      kills: 0,
      splashHits: 2,
    });
    expect(crowd.targets.map((t) => t.hp)).toEqual([
      hp - 2,
      hp - 2,
      hp - 2,
      hp,
      hp,
    ]);
    expect(crowd.bubbleHit(isolated, radius)).toEqual({
      damage: 2,
      kills: 0,
      splashHits: 0,
    });
    expect(crowd.bubbleHit(c, 0.18)).toEqual({
      damage: 4,
      kills: 0,
      splashHits: 1,
    });
    const ids = [a.id, b.id, c.id];
    a.hp = b.hp = c.hp = 1;
    expect(crowd.bubbleHit(a, radius)).toEqual({
      damage: 3,
      kills: 3,
      splashHits: 2,
    });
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
    expect(isolated.hp).toBe(hp - 2);
  });
  it("doubles every lane with smaller bodies and the same total starting health", () => {
    const eels = school(doc, ground.height);
    const originalHp = ENEMY_BASE_MAX_HP.razoreel * ENEMY_GLOBAL_STRENGTH_MULT;
    expect(eels).toHaveLength(108);
    expect(EEL_SCALE).toBe(0.75);
    expect(EEL_LENGTH).toBeCloseTo(0.42);
    for (const [lane, previousCount] of [21, 17, 16].entries()) {
      const entries = eels.filter((e) => e.lane === lane);
      expect(entries).toHaveLength(2 * previousCount);
      expect(entries.reduce((sum, e) => sum + e.hp, 0)).toBe(
        previousCount * originalHp,
      );
      for (const [i, e] of entries.entries()) {
        const next = entries[(i + 1) % entries.length];
        const gap = (next.start - e.start + e.length) % e.length;
        expect(gap).toBeGreaterThan(EEL_LENGTH);
      }
    }
  });
  it("pauses only new arrivals and preserves survivors across successive spawn windows", () => {
    const eels = school(doc, ground.height);
    // Keep the turret out of range so only natural exits remove eels.
    const water = bubbles(eels, new Vector3(-100, 0, -100), doc, ground.height);
    const previous = eels.map((e) => swim(e, 0, 0.5, new Vector3()));
    const point = new Vector3();
    const seen = new Set<number>();
    for (let tick = 1; tick <= 41 * WATER_HZ; tick++) {
      const time = tick / WATER_HZ;
      const before = eels.map((e) => [e.hp, e.lap]);
      water.advance(time);
      const open = time % 20 < 10;
      expect(water.spawning).toBe(open);
      for (const [i, e] of eels.entries()) {
        const [hp, pass] = before[i];
        if (e.lap !== pass) {
          expect(e.hp).toBe(open ? EEL_HP : 0);
          if (e.hp) {
            const [x, z] = doc.paths[e.lane].waypoints[0];
            swim(e, time, 0.5, point);
            expect(Math.abs(point.x - x)).toBeLessThan(0.5);
            expect(Math.abs(point.z / scale - z)).toBeLessThan(0.5);
            if (time >= 20) seen.add(e.lane);
          }
        } else if (e.hp !== hp) {
          throw new Error(`Unexpected HP change mid-route at ${time}s`);
        }
        if (!e.hp) continue;
        swim(e, time, 0.5, point);
        if (pass === e.lap && point.distanceTo(previous[i]) > 0.1)
          throw new Error(`Teleport mid-route at ${time}s`);
        previous[i].copy(point);
        if (tick === 10 * WATER_HZ) e.hp--;
      }
      if (time === 10 || time === 30)
        expect(eels.some((e) => e.hp > 0)).toBe(true);
    }
    expect(seen.size).toBe(doc.paths.length);
  });
  it("switches to ground and back without a blank tick while spawning is active", () => {
    const paths = channels(doc, ground.height);
    const crowd = simulate(doc, distribute(paths, 200, 0.1), true);
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot, doc, ground.height);
    for (const e of eels) e.hp = 0;
    const eel = eels.find((e) => e.lane === 1)!;
    eel.start = 3;
    for (let i = 1; i <= 3; i++) {
      eel.hp = i === 2 ? EEL_HP : 0;
      const shots = water.stats.shots;
      water.advance(i / WATER_HZ, crowd);
      expect(water.spawning).toBe(true);
      expect(water.targetKind).toBe(i === 2 ? "Razor Eel" : "Stoneclaw");
      expect(water.stats.shots).toBeGreaterThan(shots);
      expect(water.pool[shots].ground).toBe(i !== 2);
    }
  });
  it("prioritizes passing eels independently of the spawn timer and replays ground damage consistently", () => {
    const paths = channels(doc, ground.height);
    const crowd = simulate(doc, distribute(paths, 2000, 0.1), true);
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot, doc, ground.height);
    let tick = 0;
    function fireUntil(end: number) {
      while (tick < end) {
        const before = water.stats.shots;
        water.advance(++tick / WATER_HZ, crowd);
        expect(water.stats.shots).toBeGreaterThan(before);
      }
    }
    fireUntil(10 * WATER_HZ - 1);
    expect(water.spawning).toBe(true);
    expect(water.remaining).toBe(1);
    expect(water.stats.groundShots).toBe(0);
    expect(water.stats.splashHits).toBe(0);
    const hits = water.stats.hits;
    fireUntil(10 * WATER_HZ);
    expect(water.spawning).toBe(false);
    expect(water.remaining).toBe(10);
    expect(water.targetKind).toBe("Razor Eel");
    fireUntil(20 * WATER_HZ - 1);
    expect(water.spawning).toBe(false);
    // Bubbles already in flight can still hit a passing eel.
    expect(water.stats.hits - water.stats.groundHits).toBeGreaterThan(hits);
    expect(water.stats.groundShots).toBeGreaterThan(0);
    expect(water.stats.groundKills).toBeGreaterThan(0);
    expect(water.stats.splashHits).toBeGreaterThan(0);
    expect(water.stats.splashHits).toBeLessThanOrEqual(
      2 * water.stats.groundHits,
    );
    const potential = 2 * (water.stats.hits + water.stats.splashHits);
    // Only a lethal hit on a target with 1 HP can lose one damage point.
    expect(water.stats.damage).toBeLessThanOrEqual(potential);
    expect(water.stats.damage).toBeGreaterThanOrEqual(
      potential - water.stats.kills,
    );
    expect(crowd.targets.some((t) => t.id > 2000)).toBe(true);
    const groundShots = water.stats.groundShots;
    fireUntil(20 * WATER_HZ);
    expect(water.spawning).toBe(true);
    expect(water.remaining).toBe(10);
    fireUntil(22 * WATER_HZ);
    expect(water.stats.groundShots).toBeGreaterThan(groundShots);
    expect(water.targetKind).toBe("Razor Eel");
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
    for (let i = 0; i < 22000; i += 73) water.advance(i / 1000, crowd);
    water.advance(22, crowd);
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
  it("eases pressure, yaw and pitch in both directions and takes the short turn across pi", () => {
    const drive = gunDrive();
    const near = { yaw: 3.1, pitch: 0.55, speed: 5, load: 0.2 };
    const far = { yaw: -3.1, pitch: 0.18, speed: 20, load: 0.9 };
    for (let i = 0; i < WATER_HZ; i++) drive.step(near, i === 0);
    for (const next of [far, near]) {
      const frames = [{ ...drive.state }];
      for (let i = 0; i < WATER_HZ / 2; i++)
        frames.push({ ...drive.step(next, i === 0) });
      for (const key of ["speed", "yaw", "pitch", "load"] as const) {
        const delta = frames.slice(1).map((f, i) => f[key] - frames[i][key]);
        expect(Math.abs(delta[0])).toBeLessThan(Math.abs(delta[14]));
        expect(Math.abs(delta[29])).toBeLessThan(Math.abs(delta[14]));
        expect(delta.every((d) => d * delta[14] >= 0)).toBe(true);
      }
      expect(Math.abs(drive.state.yaw - frames[0].yaw)).toBeLessThan(0.1);
      expect(drive.state.speed).toBeCloseTo(next.speed);
      expect(drive.state.pitch).toBeCloseTo(next.pitch);
      expect(drive.state.load).toBeCloseTo(next.load);
    }
  });
  it("keeps the barrel and launch speed continuous through real target changes", () => {
    const paths = channels(doc, ground.height);
    const crowd = simulate(doc, distribute(paths, 2000, 0.1), true);
    const water = bubbles(
      school(doc, ground.height),
      pivot,
      doc,
      ground.height,
    );
    let maxSpeedStep = 0,
      maxYawStep = 0,
      maxPitchStep = 0;
    for (let tick = 1; tick <= 12 * WATER_HZ; tick++) {
      const { yaw, pitch, speed } = water.aim;
      const index = water.stats.shots % water.pool.length;
      water.advance(tick / WATER_HZ, crowd);
      maxSpeedStep = Math.max(maxSpeedStep, Math.abs(water.aim.speed - speed));
      maxYawStep = Math.max(maxYawStep, Math.abs(water.aim.yaw - yaw));
      maxPitchStep = Math.max(maxPitchStep, Math.abs(water.aim.pitch - pitch));
      // Each bore adds up to 4.5% dispersion to the current outlet speed.
      expect(
        Math.abs(water.pool[index].velocity.length() - water.aim.speed),
      ).toBeLessThanOrEqual(water.aim.speed * 0.045);
    }
    expect(maxSpeedStep).toBeLessThan(1);
    expect(maxYawStep).toBeLessThan(0.1);
    expect(maxPitchStep).toBeLessThan(0.05);
    const paused = { ...water.aim };
    water.advance(12, crowd);
    expect(water.aim).toEqual(paused);
    water.reset();
    expect(water.aim.speed).toBe(0);
  });
  it("switches on the next tick once there is lethal damage in flight, before the first hit", () => {
    const pair = school(doc, ground.height)
      .filter((e) => e.lane === 1)
      .slice(0, 2);
    const [first, next] = pair;
    first.start = 3;
    next.start = 4.5;
    const water = bubbles(pair, pivot, doc, ground.height);
    for (let k = 1; k <= WATER_HZ; k++) {
      water.advance(k / WATER_HZ);
      expect(water.targetEel).toBe(first);
      const inFlight = water.pool.filter(
        (b) => b.active && b.intended === first && b.due >= k,
      ).length;
      if (inFlight * 2 < first.hp) continue;
      expect(inFlight).toBe(21);
      expect(water.stats.shots).toBeGreaterThan(inFlight);
      expect(first.hp).toBe(EEL_HP);
      water.advance((k + 1) / WATER_HZ);
      expect(water.targetEel).toBe(next);
      expect(water.stats.earlySwitches).toBe(1);
      expect(first.hp).toBe(EEL_HP);
      water.advance(1);
      expect(first.hp).toBe(0);
      return;
    }
    throw new Error("No lethal volley");
  });
  it("holds fire for a covered lone eel and resumes when a bubble is intercepted", () => {
    const eel = school(doc, ground.height).find((e) => e.lane === 1)!;
    eel.start = 3;
    const water = bubbles([eel], pivot, doc, ground.height);
    water.advance(0.4);
    expect(water.awaitingImpact).toBe(true);
    const fired = water.stats.shots;
    water.advance(0.5);
    expect(water.stats.shots).toBe(fired);
    const intercepted = water.pool.find((b) => b.active && b.intended === eel)!;
    intercepted.active = false;
    water.advance(0.5 + 1 / WATER_HZ);
    expect(water.targetEel).toBe(eel);
    expect(water.stats.shots).toBeGreaterThan(fired);
    water.reset();
    expect(water.awaitingImpact).toBe(false);
    expect(water.stats.earlySwitches).toBe(0);
    expect(water.pool.some((b) => b.intended)).toBe(false);
  });
  it("discards the old intercept after a shock or a new lap in the same slot", () => {
    for (const event of ["shock", "respawn"]) {
      const eel = school(doc, ground.height).find((e) => e.lane === 1)!;
      eel.start = 3;
      const water = bubbles([eel], pivot, doc, ground.height);
      water.advance(0.4);
      expect(water.awaitingImpact).toBe(true);
      const fired = water.stats.shots;
      if (event === "shock") eel.daze.pulse++;
      else eel.start += eel.length;
      water.advance(0.4 + 1 / WATER_HZ);
      expect(water.targetEel).toBe(eel);
      expect(water.stats.shots).toBeGreaterThan(fired);
    }
  });
  it("counts splash damage before firing at the next Stoneclaw", () => {
    const route = distribute(channels(doc, ground.height), 400, 0.1).find(
      (a) => a.path === 1,
    )!;
    const crowd = simulate(
      doc,
      [4.5, 4.65, 5.5].map((start) => ({ ...route, start })),
    );
    const water = bubbles([], pivot, doc, ground.height);
    const [a, b, other] = crowd.targets;
    const hp = a.hp;
    for (let k = 1; k < WATER_HZ; k++) {
      water.advance(k / WATER_HZ, crowd);
      if (!water.stats.earlySwitches) continue;
      expect(water.targetWalker).toBe(other);
      expect(a.hp).toBe(hp);
      expect(b.hp).toBe(hp);
      expect(
        water.pool.filter(
          (p) =>
            p.active && (p.intended === a || p.intended === b) && p.due >= k,
        ),
      ).toHaveLength(hp / 2);
      water.advance(1, crowd);
      expect(water.stats.groundKills).toBeGreaterThanOrEqual(2);
      return;
    }
    throw new Error("No early ground switch");
  });

  // Give intake and full-cycle fixtures enough HP to require sustained fire.
  function sustainedFire(start: number) {
    const eel = school(doc, ground.height).find((e) => e.lane === 1)!;
    eel.start = start;
    eel.hp = 1000;
    return bubbles([eel], pivot, doc, ground.height);
  }
  it("drives intake from the predicted shot distance and idles without a shot", () => {
    const water = sustainedFire(3);
    water.advance(1 / WATER_HZ);
    const startup = water.intakeLoad;
    water.advance(0.5);
    const load = water.intakeLoad;
    expect(load).toBeGreaterThan(startup);
    expect(load).toBeGreaterThan(0);
    expect(load).toBeLessThan(1);
    const intercept = swim(water.targetEel!, 0.5 + 0.55, 0.32, new Vector3());
    expect(load).toBeCloseTo(intercept.distanceTo(pivot) / 6, 6);
    const full = sustainedFire(6.4);
    full.advance(0.5);
    expect(full.intakeLoad).toBeGreaterThan(load * 1.5);
    water.reset();
    expect(water.intakeLoad).toBe(0);
    const empty = bubbles([], pivot, doc, ground.height);
    empty.advance(1);
    expect(empty.intakeLoad).toBe(0);
  });
  it("extends and widens the intake on long shots without changing combat", () => {
    function measure(start: number) {
      const time = 0.5;
      const water = sustainedFire(start);
      const fx = bubbleFx(water, new Group());
      const geo = fx.mesh.geometry;
      const centres = geo.getAttribute("centre");
      const styles = geo.getAttribute("style");
      water.advance(time);
      const stats = { ...water.stats };
      fx.update(time);
      expect(water.stats).toEqual(stats);
      expect(geo.instanceCount).toBeLessThanOrEqual(centres.count);
      let width = 0,
        depth = 0;
      for (let i = 0; i < geo.instanceCount; i++) {
        const kind = styles.getX(i);
        if (kind !== -1) continue;
        width = Math.max(width, Math.hypot(centres.getX(i), centres.getY(i)));
        depth = Math.max(depth, -centres.getZ(i) - 0.334);
      }
      fx.mesh.geometry.dispose();
      fx.mesh.material.dispose();
      return { width, depth };
    }
    const near = measure(3);
    const far = measure(6.4);
    expect(near.width).toBeGreaterThan(0);
    expect(far.width).toBeGreaterThan(near.width);
    expect(far.depth).toBeGreaterThan(near.depth);
  });
  it("speeds up the vortex smoothly, freezes on pause and unwinds after a long shot", () => {
    const flow = intakeFlow();
    flow.update(0, 0.2);
    flow.update(0.1, 0.2);
    const slow = flow.phase;
    flow.update(0.2, 1);
    expect(flow.phase - slow).toBeGreaterThan(slow);
    expect(flow.strength).toBeGreaterThan(0.2);
    expect(flow.strength).toBeLessThan(1);
    const phase = flow.phase;
    flow.update(0.2, 0);
    expect(flow.phase).toBe(phase);
    flow.update(0.4, 0);
    expect(flow.phase).toBeGreaterThan(phase);
    expect(flow.strength).toBeLessThan(0.2);
    flow.update(0, 0);
    expect(flow.phase).toBe(0);
    expect(flow.strength).toBe(0);
  });
  it("blends the neon with each mechanical stroke and retraces it on reversal", () => {
    const gun = machineGun(scale, ground.height);
    const water = bubbles(
      school(doc, ground.height),
      gun.pivot,
      doc,
      ground.height,
    );
    water.select(gunTiers[0]);
    water.reset();
    water.select(gunTiers[2]);
    const [blue, yellow, red] = gunTiers.map((t) => new Color(t.neon));
    const sample = (time: number) => {
      water.advance(time);
      gun.configure(water.pose);
      return gun.pairs[0].material.emissive.clone();
    };
    expect(sample(0)).toEqual(blue);
    expect(sample(0.5)).toEqual(blue.clone().lerp(yellow, 0.5));
    expect(sample(1).getHex()).toBe(yellow.getHex());
    const mid = sample(1.5);
    expect(mid.getHex()).toBe(yellow.clone().lerp(red, 0.5).getHex());
    expect(sample(2).getHex()).toBe(red.getHex());
    water.select(gunTiers[0]);
    expect(sample(2.5)).toEqual(mid);
    water.select(gunTiers[2]);
    expect(sample(2.5)).toEqual(mid);
    expect(sample(3).getHex()).toBe(red.getHex());
    const mask = gun.pairs[0].geometry.getAttribute("neon").array;
    expect(mask).toContain(0);
    expect(mask).toContain(1);
  });
  it("deploys one pair per second and fires only from extended bores through reversals", () => {
    const gun = machineGun(scale, ground.height);
    const water = bubbles(
      school(doc, ground.height),
      gun.pivot,
      doc,
      ground.height,
    );
    water.select(gunTiers[0]);
    water.reset();
    water.select(gunTiers[2]);
    const muzzle = new Vector3();
    for (let tick = 1; tick <= 4 * WATER_HZ; tick++) {
      const shots = water.stats.shots;
      const prev = water.pose;
      water.advance(tick / WATER_HZ);
      expect(water.stats.shots).toBeGreaterThan(shots);
      expect(Math.abs(water.pose.scale - prev.scale)).toBeLessThan(0.004);
      gun.configure(water.pose);
      const { yaw, pitch, spin } = water.aim;
      gun.aim(yaw, pitch, spin);
      for (let i = shots; i < water.stats.shots; i++) {
        const bubble = water.pool[i % water.pool.length];
        const aligned = gun.pairs.some(
          (pair) =>
            pair.visible &&
            pair.position.z === 0 &&
            [-1, 1].some(
              (sign) =>
                pair
                  .localToWorld(muzzle.set(0, sign * GUN.bore, GUN.muzzle))
                  .distanceTo(bubble.origin) < 1e-6,
            ),
        );
        expect(aligned).toBe(true);
      }
      if (tick === WATER_HZ - 1) expect(water.tier.level).toBe(1);
      if (tick === WATER_HZ) expect(water.tier.level).toBe(2);
      if (tick === 3 * WATER_HZ) expect(water.tier.level).toBe(3);
      if (tick === 2 * WATER_HZ) {
        expect(water.tier.level).toBe(3);
        water.select(gunTiers[0]);
      }
      if (tick === 2.5 * WATER_HZ) {
        const paused = water.pose;
        water.select(gunTiers[2]);
        water.advance(tick / WATER_HZ);
        expect(water.pose).toBe(paused);
      }
    }
    expect(water.tier.level).toBe(3);
    water.select(gunTiers[0]);
    water.advance(6);
    expect(water.pose.stage).toBe(1);
  });
  it("steps up the barrel count, fire rate and kills while keeping every muzzle aligned", () => {
    const gun = machineGun(scale, ground.height);
    let previousShots = 0,
      previousKills = 0;
    for (const tier of gunTiers) {
      const water = bubbles(
        school(doc, ground.height),
        gun.pivot,
        doc,
        ground.height,
      );
      water.select(tier);
      water.reset();
      gun.configure(water.pose);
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
      // Compare the opening engagement while each tier has a live target.
      // The first school can be wiped out before the 16-second mark.
      water.advance(2);
      expect(water.stats.damage).toBe(2 * water.stats.hits);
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
  it("keeps the burst count and deals two damage per bubble from each bore", () => {
    const water = sustainedFire(3);
    water.advance(1 / WATER_HZ);
    const first = water.pool.filter((b) => b.active);
    expect(first.length).toBeGreaterThanOrEqual(3);
    for (const b of first.slice(1)) {
      expect(b.origin.distanceTo(first[0].origin)).toBeGreaterThan(0.04);
      expect(b.velocity.equals(first[0].velocity)).toBe(false);
    }
    // A full cycle delivers the same budget with no blank ticks.
    for (
      let t = 2;
      t <= 60 && water.stats.shots < 6 * BUBBLE_BURST_DIRECT_DAMAGE[3];
      t++
    )
      water.advance(t / WATER_HZ);
    expect(water.stats.shots).toBe(6 * BUBBLE_BURST_DIRECT_DAMAGE[3]);
    expect(water.stats.hits).toBeGreaterThan(0);
    expect(water.stats.damage).toBe(2 * water.stats.hits);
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
  it("keeps the original hit rate against a school with the same time to kill", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot, doc, ground.height);
    // Double HP only in this accuracy fixture, including each respawn.
    const laps = eels.map((e) => e.lap);
    for (const e of eels) e.hp *= 2;
    for (let tick = 1; tick <= 12 * WATER_HZ; tick++) {
      water.advance(tick / WATER_HZ);
      for (const [i, e] of eels.entries()) {
        if (e.lap !== laps[i] && e.hp) e.hp += EEL_HP;
        laps[i] = e.lap;
      }
    }
    expect(water.stats.hits).toBeGreaterThan(water.stats.shots / 2);
  });
  it("fires down, hits on the ascent and bursts misses at the surface exactly once", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot, doc, ground.height);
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
    expect(water.stats.damage).toBe(2 * hits);
    // A quicker kill leaves more bubbles in flight without a target.
    expect(water.stats.damage).toBeGreaterThan(shots / 2);
    expect(misses).toBeGreaterThan(0);
    expect(shots).toBe(
      hits + misses + water.pool.filter((b) => b.active).length,
    );
  });
  it("replays identically at irregular frame intervals and leaves no projectiles on reset", () => {
    const eels = school(doc, ground.height);
    const water = bubbles(eels, pivot, doc, ground.height);
    water.advance(12);
    const stats = { ...water.stats },
      hp = eels.map((e) => e.hp);
    water.reset();
    expect(water.pool.some((b) => b.active)).toBe(false);
    expect(eels.every((e) => e.hp === EEL_HP)).toBe(true);
    for (let i = 0; i < 22000; i += 37) water.advance(i / 1000);
    water.advance(12);
    expect(water.stats).toEqual(stats);
    expect(eels.map((e) => e.hp)).toEqual(hp);
    const empty = bubbles([], pivot, doc, ground.height);
    empty.advance(12);
    expect(empty.stats.shots).toBe(0);
  });
});
