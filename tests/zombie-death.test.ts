import { describe, expect, it } from "vitest";
import * as T from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { bubbles } from "../src/render/terrain-lab/bubble-water.js";
import { GUN } from "../src/render/terrain-lab/bubble-gun.js";
import { mutations } from "../src/render/terrain-lab/mob-mutations.js";
import { school } from "../src/render/terrain-lab/shark-school.js";
import { sharkSkin } from "../src/render/terrain-lab/shark-skin.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  deathDuration,
  zombieDeaths,
} from "../src/render/terrain-lab/zombie-death.js";
import { zombieShell } from "../src/render/terrain-lab/zombie-stoneclaw.js";

const doc = source as unknown as MapDocument;
const field = createField(doc, 42);
const scale = field.w / field.h;
const { height } = walkingSurface(makeSurface(field, 4), scale, 10);
const paths = channels(doc, height);

describe("Zombie deaths", () => {
  it("captures splash victims before slot reuse and ignores route exits", () => {
    const first = distribute(paths, 3, 0.1)[0];
    const sim = simulate(
      doc,
      [1, 1.14, 1.29].map((start) => ({ ...first, start })),
    );
    const victims: number[] = [];
    sim.events.death = (t) => victims.push(t.id);
    const [a] = sim.targets;
    sim.bubbleHit(a, 1);
    expect(victims).toEqual([]);
    for (const t of sim.targets) t.hp = 1;
    sim.bubbleHit(a, 1);
    expect(victims.sort()).toEqual([1, 2, 3]);
    expect(a.id).toBeGreaterThan(3);
    a.distance = a.length;
    sim.step();
    expect(sim.exits[a.path]).toBe(1);
    expect(victims).toHaveLength(3);
  });
  it("matches the kills from the coil, seismic waves and bubble gun", () => {
    const sim = simulate(doc, distribute(paths, 200, 0.1), true);
    const sharks = school(doc, height);
    const x = GUN.x,
      z = GUN.z * scale;
    let walkers = 0,
      swimmers = 0;
    const water = bubbles(
      sharks,
      new T.Vector3(x, height(x, z) + GUN.pivot, z),
      doc,
      height,
      (e) => {
        expect(e.hp).toBe(0);
        swimmers++;
      },
    );
    sim.events.death = () => {
      walkers++;
    };
    // Make the first seismic pulse lethal for both species.
    for (const t of [...sim.targets, ...sharks]) t.hp = 1;
    water.advance(12, sim);
    expect(walkers).toBeGreaterThan(0);
    expect(swimmers).toBeGreaterThan(0);
    expect(sim.zone!.stats.kills).toBeGreaterThan(0);
    expect(walkers + swimmers).toBe(
      sim.combat!.stats.kills + water.stats.kills + sim.zone!.stats.kills,
    );
  });
  it("splits all six variants into rigid chunks, freezes and recycles the batches", () => {
    const fx = zombieDeaths(
      height,
      (level) => [zombieShell(level)],
      (level) => sharkSkin(true, level, true),
    );
    const camera = new T.OrthographicCamera(-50, 50, 50, -50, 0.01, 200);
    camera.position.z = 70;
    const shark = school(doc, height)[0];
    for (const mutation of mutations) {
      fx.crab(mutation.level, 1, 3, 6, 0, 0.13 * mutation.size, 1, 0);
      fx.shark({ ...shark, mutation }, 1);
    }
    fx.update(1.5, camera);
    const [cloud, ...parts] = fx.group.children as T.InstancedMesh[];
    expect(parts).toHaveLength(6);
    expect(cloud.count).toBe(18);
    for (const mesh of parts) {
      expect(mesh.count).toBe(1);
      const { pivot, position, life } = mesh.geometry.attributes;
      expect(pivot.count).toBe(position.count);
      expect(pivot.array.every(Number.isFinite)).toBe(true);
      const ids = new Set<number>();
      for (let i = 0; i < pivot.count; i += 3) {
        ids.add(pivot.getW(i));
        if (
          pivot.getW(i) !== pivot.getW(i + 1) ||
          pivot.getW(i) !== pivot.getW(i + 2)
        )
          throw Error("split triangle");
      }
      expect(ids.size).toBeGreaterThan(9);
      expect(life.getX(0)).toBe(0.5);
    }
    fx.update(1.5, camera);
    expect(cloud.geometry.attributes.life.getX(0)).toBe(0.5);
    fx.update(1 + deathDuration, camera);
    expect([cloud, ...parts].every((m) => !m.count)).toBe(true);
    for (let i = 0; i < 100; i++) fx.crab(1, 4, 3, 6, 0, 0.13, 1, 0);
    fx.update(4.1, camera);
    expect(cloud.count).toBe(cloud.instanceMatrix.count);
    expect(parts[0].count).toBe(parts[0].instanceMatrix.count);
    fx.clear();
    fx.update(4.2, camera);
    expect([cloud, ...parts].every((m) => !m.count)).toBe(true);
  });
});
