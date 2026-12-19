import { describe, it, expect } from "vitest";
import docJson from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { arcCombat } from "../src/render/terrain-lab/shoal-combat.js";
import { channels, distribute } from "../src/render/terrain-lab/shoal-paths.js";
import { simulate, HZ } from "../src/render/terrain-lab/shoal-simulation.js";
const doc = docJson as unknown as MapDocument;
const flat = { ...doc, terrain: [] };
const target = (id: number, x: number, z = 3) => ({
  id,
  x,
  z: (z * 22) / 19,
  radius: 0.06,
  hp: 36,
  grounded: true,
});

describe("Arc Spine on Drowned Terrace", () => {
  it("activates each adjacent level only after one second, including a direct I to III request", () => {
    const units = Array.from({ length: 22 }, (_, i) => ({
      ...target(i + 1, 9.1 + i * 0.12),
      hp: 1000,
    }));
    const arc = arcCombat(flat, units, HZ, () => {});
    arc.reset(true);
    arc.select(3);
    for (let tick = 1; tick < HZ; tick++) arc.update(tick);
    expect(arc.stage).toMatchObject({ active: 1, to: 2 });
    expect(arc.bursts[0].hits[0].damage).toBe(22);
    expect(arc.bursts[1].hits).toHaveLength(0);
    arc.update(HZ);
    expect(arc.stage).toMatchObject({ active: 2, to: 3 });
    expect(arc.bursts[0].hits[0].damage).toBe(34);
    for (let tick = HZ + 1; tick <= HZ + 4; tick++) arc.update(tick);
    expect(arc.bursts.map((b) => b.hits.length)).toEqual([6, 6, 0]);
    for (let tick = HZ + 5; tick < 2 * HZ; tick++) arc.update(tick);
    expect(arc.stage.active).toBe(2);
    for (let tick = 2 * HZ; tick <= 2 * HZ + 8; tick++) arc.update(tick);
    expect(arc.stage.active).toBe(3);
    expect(arc.bursts.map((b) => b.hits[0].damage)).toEqual([46, 46, 46]);
    arc.select(2);
    for (let tick = 2 * HZ + 9; tick < 3 * HZ + 8; tick++) arc.update(tick);
    expect(arc.stage.active).toBe(3);
    arc.update(3 * HZ + 8);
    expect(arc.stage.active).toBe(2);
  });
  it("previews all tiers and lets a manual selection suspend the automatic sequence", () => {
    const arc = arcCombat(flat, [], HZ, () => {});
    arc.reset(true);
    for (let tick = 1; tick <= 8 * HZ; tick++) {
      arc.update(tick);
      expect(arc.stage.active).toBe(tick < 4 * HZ ? 1 : tick < 8 * HZ ? 2 : 3);
    }
    arc.reset(true);
    arc.select(1);
    for (let tick = 1; tick <= 9 * HZ; tick++) arc.update(tick);
    expect(arc.stage).toMatchObject({ active: 1, to: 1, auto: false });
  });
  it("skips swimmers on the first strike, chain jumps and lingering burn", () => {
    const swimmer = { ...target(1, 9.05), grounded: false };
    const diver = { ...target(2, 9.12), hp: 100 };
    const arc = arcCombat(flat, [swimmer, diver, target(3, 10)], HZ, () => {});
    arc.update(1);
    expect(arc.bursts[0].hits.map((h) => h.id)).toEqual([2, 3]);
    diver.grounded = false;
    for (let tick = 2; tick <= 32; tick++) arc.update(tick);
    expect(swimmer.hp).toBe(36);
    expect(diver.hp).toBe(54);
    expect(arc.stats.burn).toBe(0);
    expect(arc.stats.shots).toBe(1);
  });
  it("chains once per enemy to six neighbours with armor and falloff", () => {
    const units = [1, 4, 2, 7, 6, 3, 5].map((id) => target(id, 9 + 0.2 * id));
    const arc = arcCombat(flat, units, HZ, () => {});
    arc.update(1);
    expect(arc.bursts[0].hits.map((h) => h.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(arc.bursts[0].hits.map((h) => h.damage)).toEqual([
      36, 36, 32, 27, 23, 19,
    ]);
    expect(arc.stats.damage).toBe(173);
    arc.update(16);
    expect(units.find((u) => u.id === 3)!.hp).toBe(2);
    expect(arc.stats.burn).toBe(2);
    expect(arc.stats.damage).toBe(175);
  });
  it("checks tile range on the stretched axis, dead slots and blocked segments", () => {
    const victims = [
      target(1, 9, 8),
      target(2, 9, 13.1),
      { ...target(3, 9, 4), hp: 0 },
    ];
    const arc = arcCombat(flat, victims, HZ, () => {});
    arc.update(1);
    expect(arc.bursts[0].hits.map((h) => h.id)).toEqual([1]);
    const blocked = arcCombat(
      { ...flat, terrain: [{ position: [9, 5], size: [1, 1], height: 3 }] },
      victims,
      HZ,
      () => {},
    );
    blocked.update(1);
    expect(blocked.stats.shots).toBe(0);
  });
  it("fires three independent chains of six, reserves slots and restarts damage per chain", () => {
    const units = Array.from({ length: 20 }, (_, i) =>
      target(i + 1, 9.4 + i * 0.13),
    );
    const arc = arcCombat(flat, units, HZ, (i) => {
      units[i].hp = 36;
      units[i].id += 100;
    });
    for (let k = 1; k <= 9; k++) arc.update(k);
    expect(arc.bursts.map((b) => b.tick)).toEqual([1, 5, 9]);
    expect(arc.stats).toMatchObject({
      volleys: 1,
      shots: 3,
      hits: 18,
      damage: 519,
      kills: 6,
    });
    const victims = arc.bursts.flatMap((b) => b.hits.map((h) => h.slot));
    expect(new Set(victims).size).toBe(18);
    for (const b of arc.bursts) {
      expect(b.hits).toHaveLength(6);
      expect(b.hits[0].damage).toBe(36);
    }
    for (let k = 10; k <= 26; k++) arc.update(k);
    expect(arc.stats.shots).toBe(3);
    arc.update(27);
    expect(arc.stats.volleys).toBe(2);
  });
  it("keeps fractional cooldown without reusing the only slot in the volley", () => {
    const unit = target(1, 10);
    const arc = arcCombat(flat, [unit], HZ, () => {
      unit.hp = 36;
      unit.id++;
    });
    const fired: number[] = [];
    for (let tick = 1; tick <= 52; tick++) {
      arc.update(tick);
      if (arc.fired === tick) fired.push(tick);
    }
    expect(fired).toEqual([1, 27, 52]);
    expect(arc.stats.kills).toBe(3);
    expect(arc.stats.burn).toBe(0);
  });
  it("never transfers a burn to a new occupant of the slot", () => {
    const units = [target(1, 10), target(2, 11), target(3, 12)];
    const arc = arcCombat(flat, units, HZ, () => {});
    arc.update(1);
    expect(units[2].hp).toBe(4);
    units[2] = target(4, 12);
    arc.update(16);
    expect(arc.stats.burn).toBe(0);
    expect(units[2].hp).toBe(36);
  });
  it("caps lethal damage and preserves the dead victim's impact location", () => {
    const unit = { ...target(5, 10), hp: 4 };
    const arc = arcCombat(flat, [unit], HZ, () =>
      Object.assign(unit, target(6, 18)),
    );
    arc.update(1);
    expect(arc.bursts[0].hits[0]).toMatchObject({
      id: 5,
      x: 10,
      hp: 0,
      damage: 4,
    });
    expect(arc.stats.kills).toBe(1);
    expect(unit.hp).toBe(36);
  });
  it("replays 2,000 walkers with the same IDs, health and damage across frame schedules", () => {
    const agents = distribute(
      channels(doc, () => 0),
      2000,
      0.1,
    );
    const sim = simulate(doc, agents, true);
    const snapshot = () =>
      JSON.stringify([
        sim.combat!.stats,
        sim.exits,
        sim.targets.map((t) => [t.id, t.hp, t.x, t.z]),
      ]);
    sim.advance(6);
    const expected = snapshot();
    expect(sim.combat!.stats.kills).toBeGreaterThan(0);
    expect(sim.combat!.stats.hits).toBe(132);
    expect(new Set(sim.targets.map((t) => t.id)).size).toBe(2000);
    expect(sim.targets.filter((t) => !t.hp)).toHaveLength(sim.waiting);
    sim.advance(0);
    expect(sim.targets.every((t) => t.hp === 36)).toBe(true);
    expect(sim.combat!.stats.damage).toBe(0);
    for (let frame = 1; frame <= 6 * 71; frame++) sim.advance(frame / 71);
    expect(snapshot()).toEqual(expected);
    expect(simulate(doc, agents).combat).toBeUndefined();
  });
});
