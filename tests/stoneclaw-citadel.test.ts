import { carapace } from "../src/render/terrain-lab/mutation-shell.js";
import { sharkSkin, Part } from "../src/render/terrain-lab/shark-skin.js";
import { sharkModel } from "../src/render/terrain-lab/shark-model.js";
import { describe, it, expect, vi } from "vitest";
import {
  Mesh,
  Texture,
  Vector3,
  OrthographicCamera,
  InstancedMesh,
} from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  school,
  swim,
  resetSchool,
} from "../src/render/terrain-lab/shark-school.js";
import {
  channels,
  distribute,
  gait,
  channel,
  footholds,
  type Shift,
  point,
} from "../src/render/terrain-lab/shoal-paths.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { machineGun } from "../src/render/terrain-lab/bubble-gun.js";
import {
  bubbles,
  sharkContact,
} from "../src/render/terrain-lab/bubble-water.js";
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

  it("retains each shark silhouette and five gill slits on either side at both detail levels", () => {
    for (const detailed of [false, true]) {
      const profiles = ([1, 2, 3] as const).map((level) => {
        const g = sharkSkin(detailed, level);
        const { position, mark } = g.attributes;
        let eye = 0,
          peak = 0,
          depth = 0,
          lower = 0,
          span = 0;
        const slits = new Set<number>();
        for (let i = 0; i < position.count; i++) {
          const part = mark.getX(i),
            x = Math.abs(position.getX(i)),
            y = position.getY(i),
            z = position.getZ(i);
          if (part === Part.Eye) eye = Math.max(eye, x);
          if (part === Part.Skin) depth = Math.max(depth, y);
          if (part === Part.Fin && z < 0.5) peak = Math.max(peak, y);
          if (part === Part.Fin && z > 0.8) lower = Math.min(lower, y);
          if (part === Part.Pectoral) span = Math.max(span, x);
          // Each slit starts a separate connected strip.
          if (part === Part.Gills) slits.add(i);
        }
        const triangles = g.index!.array;
        for (let i = 0; i < triangles.length; i += 3) {
          const a = triangles[i],
            b = triangles[i + 1],
            c = triangles[i + 2];
          const first = Math.min(a, b, c);
          for (const j of [a, b, c]) if (j !== first) slits.delete(j);
        }
        expect(slits.size).toBe(10);
        expect(g.index!.array.every((i) => i < position.count)).toBe(true);
        g.dispose();
        return { eye, peak, depth, lower, span };
      });
      const [tiger, hammer, white] = profiles;
      expect(hammer.eye).toBeGreaterThan(2 * Math.max(tiger.eye, white.eye));
      expect(hammer.peak).toBeGreaterThan(white.peak);
      expect(white.depth).toBeGreaterThan(tiger.depth);
      expect(white.lower).toBeLessThan(hammer.lower);
      expect(white.span).toBeGreaterThan(hammer.span);
    }
  });

  it("hits either end of the hammer without extending the hit volume to the surrounding water", () => {
    const shark = school(doc, () => 0).find((s) => s.mutation.level === 2)!;
    shark.start = 0.5;
    const head = swim(shark, 0, 0.044, new Vector3());
    const direction = swim(shark, 0, 0.102, new Vector3()).sub(head);
    const axis = new Vector3(0, 1, 0).cross(direction).normalize();
    for (const side of [-1, 1]) {
      const eye = head
        .clone()
        .addScaledVector(axis, side * 0.15 * shark.bodyLength);
      expect(sharkContact(shark, 0, eye)).toBe(true);
      expect(
        sharkContact(shark, 0, eye.addScaledVector(axis, side * 0.1)),
      ).toBe(false);
    }
  });

  it("points tiger and hammerhead snouts along their velocity through bends", () => {
    const axis = new Vector3(),
      velocity = new Vector3(),
      tmp = new Vector3();
    for (const shark of school(doc, ground.height)) {
      if (shark.mutation.level === 3) continue;
      shark.start = 0;
      let worst = 0;
      for (let t = 0.02; t < shark.length / shark.speed - 0.02; t += 1 / 30) {
        // The first two samples are the actual nose segment in the GPU spine.
        swim(shark, t, 0, axis)
          .sub(swim(shark, t, 1 / 18, tmp))
          .setY(0);
        swim(shark, t + 1 / 120, 0, velocity)
          .sub(swim(shark, t - 1 / 120, 0, tmp))
          .setY(0);
        worst = Math.max(worst, axis.angleTo(velocity));
      }
      expect(worst).toBeLessThan((5 * Math.PI) / 180);
    }
  });

  it("drives the tail harder than the head while holding the lane", () => {
    for (const level of [1, 2, 3]) {
      const shark = school(doc, () => 0).find(
        (s) => s.mutation.level === level,
      )!;
      shark.start = 0.35;
      shark.rate = 0;
      shark.speed = 0;
      const span = (u: number) => {
        const points = Array.from(
          { length: 120 },
          (_, i) => swim(shark, i / 60, u, new Vector3()).z,
        );
        return Math.max(...points) - Math.min(...points);
      };
      expect(span(1)).toBeGreaterThan(4 * span(0));
    }
  });

  it("keeps quick juvenile steps tied to travel across render rates, stun and reset", () => {
    const flat = () => 0;
    const a = distribute(channels(doc, flat), 50, 0.1).find(
      (a) => a.route.mutation.level === 1,
    )!;
    const stride = 6.3926;
    for (const fps of [30, 60, 120]) {
      const sim = simulate(doc, [{ ...a, start: 1 }]);
      const shift: Shift = { x: 0, z: 0 };
      const motion = gait(a, stride, shift);
      const phase = (time: number) => {
        sim.advance(time);
        return motion.cycle(sim.pose(0, shift));
      };
      const start = phase(0);
      let previous = start;
      for (let i = 1; i <= fps; i++) {
        const next = phase(i / fps);
        expect(next - previous).toBeGreaterThanOrEqual(0);
        expect(next - previous).toBeLessThan(6.1 / fps);
        previous = next;
      }
      expect(previous - start).toBeCloseTo((5.9 * 29) / 30, 1);
      sim.targets[0].daze.until = 3;
      const stopped = phase(1.1);
      expect(phase(2)).toBe(stopped);
      expect(phase(0)).toBe(start);
    }
    const shift: Shift = { x: 0, z: 0, routeDistance: 1 };
    const place = footholds(a, stride, shift);
    const toe = new Vector3(0, 0, 12),
      foot = new Vector3();
    place(0, 0.01, 0, toe, flat, foot);
    const planted = foot.clone();
    shift.x += 0.003;
    shift.routeDistance = 1.02;
    place(0, 0.59, 0, toe, flat, foot);
    expect(foot).toEqual(planted);
    place(0, 0.8, 0, toe, flat, foot);
    expect(foot.y).toBeGreaterThan(0);
  });

  it("builds distinct silhouettes and keeps each active shark on its own spine after a kill", () => {
    for (const models of [
      [carapace(2), carapace(3)],
      [sharkSkin(false, 1), sharkSkin(false, 2), sharkSkin(false, 3)],
      [sharkSkin(true, 1), sharkSkin(true, 2), sharkSkin(true, 3)],
    ]) {
      let vertices = 0;
      for (const g of models) {
        expect(g.attributes.position.count).toBeGreaterThan(vertices);
        vertices = g.attributes.position.count;
        for (const attr of Object.values(g.attributes))
          expect(attr.array.every(Number.isFinite)).toBe(true);
        g.dispose();
      }
    }
    const sharks = school(doc, ground.height);
    const model = sharkModel(sharks);
    sharks[1].hp = 0;
    const active = sharks.filter((e) => e.hp);
    model.update(0, true, new OrthographicCamera());
    expect(model.count).toBe(active.length);
    const rows = new Set<number>();
    for (const child of model.mesh.children) {
      const batch = child as InstancedMesh;
      const roll = batch.geometry.attributes.roll;
      for (let j = 0; j < batch.count; j++) {
        const row = roll.getW(j);
        rows.add(row);
        expect(roll.getZ(j)).toBe(active[row].mutation.size);
      }
    }
    expect(rows.size).toBe(active.length);
  });

  it("omits the Colossus only in the siege and fields three levels of each species", () => {
    expect(campaign.waves.some((w) => w.isBoss)).toBe(true);
    expect(doc.waves.every((w) => !w.isBoss)).toBe(true);
    expect(
      new Set(doc.waves.flatMap((w) => w.groups.map((g) => g.enemyType))),
    ).toEqual(new Set(["stoneclaw", "razoreel"]));
    const sharks = school(doc, ground.height);
    const agents = distribute(channels(doc, ground.height), 500, 0.1);
    expect(sharks).toHaveLength(108);
    const speeds = [1, 0.72, 0.48];
    for (const [i, size] of [1, 2, 4].entries()) {
      const e = sharks.find((e) => e.mutation.level === i + 1)!;
      // Isolate each shell so a full entrance cannot delay the replacement.
      const a = agents.find((a) => a.route.mutation.level === i + 1)!;
      const crowd = simulate(doc, [a], true);
      const t = crowd.targets[0];
      expect(e.bodyLength).toBeCloseTo(0.42 * size);
      expect(t.radius).toBeCloseTo(((0.13 * 25) / 40.6) * size);
      expect(e.speed).toBeCloseTo(2.2 * speeds[i]);
      expect(t.speed).toBeCloseTo(0.21 * speeds[i]);
      expect(e.hp).toBe(42 * size);
      expect(t.hp).toBe(36 * size);
      e.hp = 0;
      t.hp = 1;
      const id = t.id;
      crowd.bubbleHit(t, 0);
      expect(t.id).not.toBe(id);
      expect(t.hp).toBe(36 * size);
    }
    resetSchool(sharks);
    expect(sharks.every((e) => e.hp === 42 * e.mutation.size)).toBe(true);
  });

  it("keeps faster and wider weaving inside the channels, including shark tails", () => {
    const paths = channels(doc, ground.height);
    const position = point(),
      tip = new Vector3();
    const turns = [0, 0, 0];
    let farthest = 0;
    for (const variants of paths)
      for (const route of variants) {
        for (let d = 0; d < route.length; d += 0.04) {
          route.at(d, position);
          farthest = Math.max(
            farthest,
            field.distance(position.x, position.z / scale) +
              ((0.13 * 25) / 40.6) * route.mutation.size,
          );
        }
      }
    for (const level of [1, 2, 3]) {
      const route = paths[0].find((r) => r.mutation.level === level)!;
      for (let d = 0.1; d < 3.4; d += 0.04)
        turns[level - 1] += Math.abs(route.at(d, position).dz);
    }
    expect(turns[0]).toBeGreaterThan(turns[1]);
    expect(turns[1]).toBeGreaterThan(turns[2]);
    expect(farthest).toBeLessThan(0.5);
    const sway = [0, 0, 0];
    for (const e of school(doc, ground.height)) {
      e.start = 0;
      for (let d = 0; d <= e.length; d += 0.05) {
        for (const u of [0, 0.5, 1]) {
          swim(e, d / e.speed, u, tip);
          farthest = Math.max(farthest, field.distance(tip.x, tip.z / scale));
        }
        if (e.lane === 0 && d < 3) {
          swim(e, d / e.speed, 1, tip);
          const i = e.mutation.level - 1;
          sway[i] = Math.max(sway[i], Math.abs(tip.z - 4 * scale + e.offset));
        }
      }
    }
    expect(sway[0]).toBeGreaterThan(sway[1]);
    expect(sway[1]).toBeGreaterThan(sway[2]);
    expect(farthest).toBeLessThan(0.5);
  });

  it("walks over a slower giant and returns to the floor without skipping a step", () => {
    const agents = distribute(channels(doc, ground.height), 500, 0.1);
    const pair = ([1, 3] as const).map((level) => {
      const seed = agents.find((a) => a.route.mutation.level === level)!;
      const route = channel(
        doc.paths[0].waypoints,
        scale,
        0,
        0,
        () => 0,
        seed.route.mutation,
      );
      return { ...seed, path: 0, route, start: level === 1 ? 0.55 : 1.05 };
    });
    const crowd = simulate(doc, pair);
    const [small, large] = crowd.targets;
    let peak = 0,
      ascent = false,
      descent = false;
    expect(small.elevation).toBe(0);
    for (let tick = 1; tick <= 330; tick++) {
      crowd.step();
      expect(small.distance - small.previousDistance).toBeCloseTo(
        small.speed / 30,
        8,
      );
      expect(large.elevation).toBe(0);
      expect(Math.abs(small.elevation - small.prevElevation)).toBeLessThan(
        0.02,
      );
      peak = Math.max(peak, small.elevation);
      if (small.elevation > small.prevElevation) ascent = true;
      if (small.elevation < small.prevElevation) descent = true;
    }
    expect(ascent && descent).toBe(true);
    expect(peak).toBeGreaterThan(0.5 * large.radius);
    expect(small.distance).toBeGreaterThan(large.distance);
    expect(small.elevation).toBe(0);
  });

  it("keeps the siege moving within the path and separates overlapping cores vertically", () => {
    const agents = distribute(channels(doc, ground.height), 500, 0.11);
    const crowd = simulate(doc, agents, true);
    const snapshot = () =>
      crowd.targets.map((t) => [
        t.x,
        t.z,
        t.elevation,
        t.slopeX,
        t.slopeZ,
        t.hp,
        t.speed,
        t.radius,
      ]);
    const initial = snapshot();
    for (const time of [0, 2, 12]) {
      crowd.advance(time);
      expect(crowd.waiting).toBe(0);
      expect(crowd.climbing).toBeGreaterThan(0);
      let edge = 0,
        crossings = 0;
      for (const a of crowd.targets) {
        edge = Math.max(edge, field.distance(a.x, a.z / scale) + a.radius);
        for (const b of crowd.targets) {
          if (a.slot <= b.slot) continue;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 0.21 * (a.radius + b.radius)) {
            const base = a.elevation < b.elevation ? a : b;
            expect(Math.abs(a.elevation - b.elevation)).toBeGreaterThan(
              0.5 * base.radius,
            );
            crossings++;
          }
        }
      }
      expect(edge).toBeLessThan(0.5);
      expect(crossings).toBeGreaterThan(0);
    }
    crowd.reset();
    expect(snapshot()).toEqual(initial);
  });

  it("registers live attacks at all eight walls from each species against one health pool", () => {
    const sharks = school(doc, ground.height);
    const water = bubbles(
      sharks,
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
    expect(attacks).toHaveBeenCalledTimes(stoneclaw + razoreel);
    const expected = attacks.mock.calls.reduce(
      (sum, [, type, , , , m]) =>
        sum + (type === "stoneclaw" ? 3 : 6) * 2 ** (m!.level - 1),
      0,
    );
    expect(damage).toBe(expected);
    expect(fort.hp).toBe(fort.maxHp - damage);
    expect(stoneclaw).toBe(crowd.exits.reduce((a, b) => a + b, 0));
    for (const type of ["stoneclaw", "razoreel"]) {
      const lanes = attacks.mock.calls
        .filter((a) => a[1] === type)
        .map((a) => a[0]);
      expect(new Set(lanes).size).toBe(8);
      const levels = attacks.mock.calls
        .filter((a) => a[1] === type)
        .map((a) => a[5]!.level);
      expect(new Set(levels)).toEqual(new Set([1, 2, 3]));
    }
    for (const [lane, type, , x, z, mutation] of attacks.mock.calls) {
      const c = fort.cells[lane];
      const gap = Math.max(
        Math.abs(x - c.x) - 0.5,
        Math.abs(z - c.z * scale) - 0.5 * scale,
      );
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(
        type === "stoneclaw" ? 0.081 * mutation!.size + 0.031 : 0.1,
      );
    }
    water.reset();
    crowd.reset();
    expect(fort.hp).toBe(fort.maxHp);
    expect(fort.cells.every((c) => !c.hits)).toBe(true);
    expect(fort.stats.damage).toBe(0);
    for (const e of sharks) {
      e.start = e.length - 0.001;
      e.hp = 0;
    }
    water.advance(1 / 60, crowd);
    expect(fort.stats.razoreel).toBe(0);
  }, 15000);
});
