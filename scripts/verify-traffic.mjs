import { siegeTerrace } from "../src/render/terrain-lab/citadel-siege.ts";
// node --import tsx scripts/verify-traffic.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { loadStoneclaw } from "./load-stoneclaw.mjs";
import {
  createField,
  makeSurface,
  MAP_METRES,
} from "../src/render/terrain-lab/surface.ts";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.ts";
import {
  channels,
  distribute,
  footholds,
  gait,
  support,
  frame,
} from "../src/render/terrain-lab/shoal-paths.ts";
import { rigData } from "../src/render/terrain-lab/shoal-rig.ts";
import {
  simulate,
  HZ,
  REACH,
  maxSpanPercent,
} from "../src/render/terrain-lab/shoal-simulation.ts";

const source = JSON.parse(
  readFileSync("data/campaign/normal/map-10-drowned-terrace.json", "utf8"),
);
const doc = process.env.SIEGE === "1" ? siegeTerrace(source) : source;
const field = createField(doc, 42);
const scaleZ = field.w / field.h,
  metres = MAP_METRES / field.w;
const ground = walkingSurface(makeSurface(field, 4), scaleZ, 10);
const paths = channels(doc, ground.height);
const gltf = await loadStoneclaw();
const mesh = gltf.scene.getObjectByProperty("isSkinnedMesh", true);
const rig = rigData(
  gltf.scene,
  mesh,
  T.AnimationClip.findByName(gltf.animations, "Walk"),
);
const data = new Float32Array(rig.width);
const root = new T.Matrix4(),
  bone = new T.Matrix4(),
  tip = new T.Vector3();

// Check both pincers and legs against the protection radius in the GLB.
const { position, skinIndex } = mesh.geometry.attributes;
let reach = 0;
for (let offset = 0; offset < rig.cache.length; offset += rig.width) {
  for (let i = 0; i < position.count; i++) {
    bone.fromArray(rig.cache, offset + 16 * skinIndex.getX(i));
    reach = Math.max(
      reach,
      tip.fromBufferAttribute(position, i).applyMatrix4(bone).length(),
    );
  }
}
assert.ok(reach <= REACH);
console.log("GLB radius", reach, "protected", REACH);

// Independent broad phase for the audit. Compute the minimum spacing every
// tick, including across different routes and across bucket boundaries.
function audit(count, percent, seconds) {
  const agents = distribute(paths, count, percent / 100);
  const tour = process.env.ARC === "auto";
  const sim = simulate(doc, agents, tour || process.env.ARC === "1");
  if (tour) sim.combat.reset(true);
  const last = agents.map(() =>
    Array.from({ length: 8 }, () => new T.Vector3()),
  );
  const identities = new Int32Array(count);
  const down = new Uint8Array(count);
  const shifts = agents.map(() => ({ x: 0, z: 0 }));
  const steps = agents.map((a, i) => gait(a, rig.stride, shifts[i]));
  const place = agents.map((a, i) => footholds(a, rig.stride, shifts[i]));
  const stats = {
    count,
    percent,
    ticks: seconds * HZ,
    respawns: 0,
    collisions: 0,
    crossings: 0,
    peakHeight: 0,
    peakWaiting: 0,
    peakClimbing: 0,
    peakRise: 0,
    closest: 10,
    outside: 0,
    maxStep: 0,
    supports: 0,
    misses: 0,
    maxError: 0,
    maxSlip: 0,
    checks: 0,
  };
  // Cover the full diameter of a pair of level III shells in adjacent cells.
  const bucket = Math.max(1 / 3, ...sim.targets.map((t) => 2 * t.radius));
  const heads = new Int32Array(96 * 96),
    next = new Int32Array(count);
  let worst;
  for (let k = 0; k <= stats.ticks; k++) {
    sim.advance(k / HZ);
    if (k % 2 === 0) ground.move((k / HZ) * 0.47, true);
    heads.fill(-1);
    stats.checks += sim.checks;
    stats.peakWaiting = Math.max(stats.peakWaiting, sim.waiting);
    stats.peakClimbing = Math.max(stats.peakClimbing, sim.climbing);
    for (let i = 0; i < count; i++) {
      const a = agents[i],
        t = sim.targets[i];
      if (!t.hp) continue;
      stats.peakHeight = Math.max(stats.peakHeight, t.elevation);
      stats.peakRise = Math.max(stats.peakRise, t.elevation - t.prevElevation);
      const replaced = identities[i] !== t.id;
      if (k && replaced) {
        const [x, z] = doc.paths[t.path].waypoints[0];
        assert.ok(
          Math.abs(t.x - x) <= 0.5 && Math.abs(t.z / scaleZ - z) <= 0.5,
          `Stoneclaw ${t.id} reappeared outside spawn on path ${t.path}`,
        );
        stats.respawns++;
      }
      identities[i] = t.id;
      const cell =
        Math.floor((t.x + 2) / bucket) + 96 * Math.floor((t.z + 2) / bucket);
      for (let h = cell - 96; h <= cell + 96; h += 96)
        for (let l = h - 1; l <= h + 1; l++)
          for (let j = heads[l]; j !== -1; j = next[j]) {
            const b = sim.targets[j];
            const ratio =
              ((t.x - b.x) ** 2 + (t.z - b.z) ** 2) /
              (t.radius + b.radius) ** 2;
            stats.closest = Math.min(stats.closest, ratio);
            if (!sim.citadel) {
              if (ratio < 1) stats.collisions++;
            } else if (ratio < 0.21 ** 2 && t.grounded && b.grounded) {
              // Overlapping walking envelopes are intentional. When the
              // cores coincide they must occupy different vertical layers.
              const base = t.elevation < b.elevation ? t : b;
              if (Math.abs(t.elevation - b.elevation) < 0.5 * base.radius)
                stats.collisions++;
              else stats.crossings++;
            }
          }
      next[i] = heads[cell];
      heads[cell] = i;
      stats.maxStep = Math.max(
        stats.maxStep,
        (t.x - t.prevX) ** 2 + (t.z - t.prevZ) ** 2,
      );
      if (field.distance(t.x, t.z / scaleZ) + t.radius > 0.5) stats.outside++;
      // Follow a stable subset throughout the entire walk, including respawns.
      if (i % 17 !== 0) continue;
      const d = sim.pose(i, shifts[i]);
      const cycle = steps[i].cycle(d);
      if (d === 0 || replaced) down[i] = 0;
      frame(a.route, d, a.scale, ground.height, root, shifts[i]);
      rig.solve(data, 0, root, cycle, ground.height, place[i]);
      for (const leg of rig.legs) {
        bone.fromArray(data, 16 * leg.l);
        tip.copy(leg.toe).applyMatrix4(bone).applyMatrix4(root);
        const bit = 1 << leg.index;
        if ((cycle + leg.offset) % 1 > 0.6) {
          down[i] &= ~bit;
          continue;
        }
        stats.supports++;
        const error =
          Math.abs(
            tip.y -
              ground.height(tip.x, tip.z) -
              support(shifts[i], tip.x, tip.z),
          ) * metres;
        if (error > 0.001) stats.misses++;
        if (error > stats.maxError)
          worst = { i, k, x: t.x, z: t.z, leg: leg.index };
        stats.maxError = Math.max(stats.maxError, error);
        const prev = last[i][leg.index];
        if (down[i] & bit)
          stats.maxSlip = Math.max(
            stats.maxSlip,
            Math.hypot(prev.x - tip.x, prev.z - tip.z) * metres,
          );
        prev.copy(tip);
        down[i] |= bit;
      }
    }
  }
  stats.closest = Math.sqrt(stats.closest);
  stats.maxStep = Math.sqrt(stats.maxStep);
  stats.checks = Math.round(stats.checks / (stats.ticks + 1));
  if (sim.combat) console.log(sim.combat.stats);
  console.log({ ...stats, exits: Array.from(sim.exits), worst });
  if (sim.citadel) assert.equal(stats.peakWaiting, 0);
  assert.equal(stats.collisions, 0);
  assert.equal(stats.outside, 0);
  assert.ok(stats.maxStep < 0.009);
  assert.ok(stats.maxError < 0.001 && stats.maxSlip < 0.001);
}
const count = Number(process.env.COUNT ?? 2000);
audit(
  count,
  Number(
    process.env.SPAN ??
      (process.env.SIEGE === "1" ? 10 : maxSpanPercent(count)),
  ),
  Number(process.env.SECONDS_TO_TEST ?? 360),
);
