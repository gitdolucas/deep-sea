import { describe, it, expect } from "vitest";
import {
  missions,
  schedule,
  blank,
  hull,
} from "../src/render/terrain-lab/academy-plan.js";
import { arm, resolved } from "../src/render/terrain-lab/academy-combat.js";
import { channels } from "../src/render/terrain-lab/shoal-paths.js";
import { school } from "../src/render/terrain-lab/razor-school.js";
import { simulate } from "../src/render/terrain-lab/shoal-simulation.js";
import { bubbles } from "../src/render/terrain-lab/bubble-water.js";
import { GUN } from "../src/render/terrain-lab/bubble-gun.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { surfaceSampler } from "../src/render/terrain-lab/stoneclaw-ground.js";
import { Vector3 } from "three";

describe("V2 tutorial", () => {
  it("keeps the west queue moving around both bends even without towers", () => {
    const siege = missions.find((m) => m.free)!;
    const paths = channels(siege.doc, () => 0);
    const { ground } = schedule(siege, 2, blank(), paths, []);
    const sim = simulate(siege.doc, ground.agents, true, ground);
    sim.advance(30);
    expect(sim.citadel!.stats.stoneclaw).toBe(siege.lessons[2].walkers);
  });

  for (const m of missions)
    it(m.doc.name, () => {
      const ratio = m.doc.gridSize[0] / m.doc.gridSize[1];
      const geometry = makeSurface(createField(m.doc, 42), 4);
      const { height } = surfaceSampler(geometry, ratio);
      const paths = channels(m.doc, height),
        eels = school(m.doc, height);
      let stunnedEels = 0;
      const [x, z] = m.sites.gun;
      const pivot = new Vector3(x, height(x, z * ratio) + GUN.pivot, z * ratio);
      const levels = blank();
      let hp = hull;
      for (const [i, w] of m.lessons.entries()) {
        const from = { ...levels };
        if (levels[w.tower] < 3) levels[w.tower]++;
        const { ground, air, lastSpawn } = schedule(m, i, levels, paths, eels);
        const sim = simulate(m.doc, ground.agents, true, ground);
        const water = bubbles(eels, pivot, m.doc, height, air);
        arm(sim, water, from, levels);
        let t = 0,
          peak = 0;
        while (t < 60 && !resolved(t, lastSpawn, sim, eels)) {
          water.advance((t += 0.25), sim);
          const active =
            sim.targets.filter((target) => target.hp).length +
            eels.filter((e) => e.hp).length;
          peak = Math.max(peak, active);
        }
        if (m.free && i === m.lessons.length - 1) {
          // A larger siege must put more enemies on screen at once.
          expect(peak).toBeGreaterThanOrEqual(50);
          expect(lastSpawn).toBeLessThan(12);
        }
        const { damage, stoneclaw, razoreel } = sim.citadel!.stats;
        hp -= damage;
        stunnedEels += sim.zone?.stats.eels ?? 0;
        expect(sim.waiting).toBe(0);
        water.advance(t + 5, sim);
        expect(sim.targets.every((target) => !target.hp)).toBe(true);
        expect(eels.every((e) => !e.hp)).toBe(true);
        expect(sim.citadel!.stats.damage).toBe(damage);
        expect(t).toBeLessThan(60);
        expect(
          stoneclaw +
            (sim.combat?.stats.kills ?? 0) +
            razoreel +
            water.stats.kills +
            (sim.zone?.stats.kills ?? 0),
        ).toBe(w.walkers + w.eels);
      }
      if (levels.press) expect(stunnedEels).toBeGreaterThan(0);
      expect(hp).toBeGreaterThan(0);
      geometry.dispose();
    });
});
