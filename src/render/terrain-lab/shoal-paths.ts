import {
  CRAB_SIZE,
  CRAB_SPEED,
  mutations,
  type Mutation,
} from "./mob-mutations.js";
import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import { randomSequence } from "./surface.js";

export type Height = (x: number, z: number) => number;
type Point = { x: number; z: number; dx: number; dz: number };
export const point = (): Point => ({ x: 0, z: 0, dx: 1, dz: 0 });

// Offset each axis-aligned run inside its own corridor. Intersect adjoining
// offsets inside the corner cell, then round the turn with a quadratic arc.
export function channel(
  points: readonly (readonly number[])[],
  scaleZ: number,
  side: number,
  wave: number,
  height: Height,
  mutation?: Mutation,
) {
  const nodes = points.map(([x, z], i) => {
    const prev = points[Math.max(0, i - 1)]!,
      next = points[Math.min(points.length - 1, i + 1)]!;
    return new T.Vector2(
      x - side * Math.sign(next[1] - prev[1]),
      z * scaleZ + side * Math.sign(next[0] - prev[0]),
    );
  });
  const samples: T.Vector2[] = [];
  let start = nodes[0]!;
  for (let i = 1; i < nodes.length; i++) {
    const corner = nodes[i]!,
      next = nodes[i + 1];
    const trim = next
      ? Math.min(
          0.31,
          corner.distanceTo(start) * 0.42,
          corner.distanceTo(next) * 0.36,
        )
      : 0;
    const end = corner.clone().lerp(start, trim / corner.distanceTo(start));
    const len = end.distanceTo(start),
      n = Math.ceil(len * 40);
    const normal = new T.Vector2(start.y - end.y, end.x - start.x).normalize();
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const drift =
        (mutation?.weave ?? 0.068) *
        Math.sin(Math.PI * t) ** 2 *
        Math.sin(wave + i * 7.2 + len * t * (mutation?.frequency ?? 2.4));
      samples.push(start.clone().lerp(end, t).addScaledVector(normal, drift));
    }
    if (next) {
      start = corner.clone().lerp(next, trim / corner.distanceTo(next));
      const curve = new T.QuadraticBezierCurve(end, corner, start);
      for (let j = 0; j < 24; j++) samples.push(curve.getPoint(j / 24));
    } else samples.push(corner);
  }
  return {
    ...sampleRoute(samples, height),
    mutation: mutation ?? mutations[0],
  };
}

export function sampleRoute(samples: T.Vector2[], height: Height) {
  // Parameterise by 3D arc length on the original relief. Equal spacing
  // gives constant-time lookup for the torso and the next eight footholds.
  const arc = [0];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    arc.push(
      arc[i - 1] +
        Math.hypot(b.x - a.x, b.y - a.y, height(b.x, b.y) - height(a.x, a.y)),
    );
  }
  const length = arc.at(-1)!;
  const n = Math.ceil(length * 48),
    table = new Float32Array((n + 1) * 4);
  for (let i = 0, j = 1; i <= n; i++) {
    const d = (i * length) / n;
    while (j < arc.length - 1 && arc[j] < d) j++;
    const p = samples[j - 1]
      .clone()
      .lerp(samples[j], (d - arc[j - 1]) / (arc[j] - arc[j - 1]));
    table[4 * i] = p.x;
    table[4 * i + 1] = p.y;
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.max(0, i - 2) * 4,
      b = Math.min(n, i + 2) * 4;
    const dx = table[b] - table[a],
      dz = table[b + 1] - table[a + 1],
      len = Math.hypot(dx, dz);
    table[4 * i + 2] = dx / len;
    table[4 * i + 3] = dz / len;
  }
  function at(distance: number, out: Point) {
    const k = T.MathUtils.clamp(distance / length, 0, 1) * n;
    const j = Math.min(n - 1, Math.floor(k)),
      t = k - j,
      a = j * 4;
    out.x = table[a] + (table[a + 4] - table[a]) * t;
    out.z = table[a + 1] + (table[a + 5] - table[a + 1]) * t;
    out.dx = table[a + 2] + (table[a + 6] - table[a + 2]) * t;
    out.dz = table[a + 3] + (table[a + 7] - table[a + 3]) * t;
    return out;
  }
  return { length, at };
}

export function channels(doc: MapDocument, height: Height) {
  const random = randomSequence(42);
  // Keep the original traffic benchmark for the single-cell map.
  // The siege has shared route tables for each body size, so the feet,
  // steering and collision prediction all follow the same bends.
  const siege = doc.castle.size[0] === 3;
  return doc.paths.map((p) =>
    (siege ? mutations : [undefined]).flatMap((mutation) => {
      const n = mutation ? [36, 16, 8][mutation.level - 1] : 36;
      const spread = mutation ? [0.46, 0.36, 0.105][mutation.level - 1] : 0.54;
      return Array.from({ length: n }, (_, i) =>
        channel(
          p.waypoints,
          doc.gridSize[0] / doc.gridSize[1],
          (i / (n - 1) - 0.5) * spread,
          i * (siege ? 2.4 : 0.075) + random() * 0.32,
          height,
          mutation,
        ),
      );
    }),
  );
}
export type Route = ReturnType<typeof channel>;
export function distribute(paths: Route[][], count: number, span: number) {
  const random = randomSequence(71);
  const total = paths.reduce((sum, p) => sum + p[18].length, 0);
  let left = count;
  return paths.flatMap((variants, r) => {
    const n =
      r === paths.length - 1
        ? left
        : Math.round((count * variants[18].length) / total);
    left -= n;
    // Keep neighbouring walkers at similar progress down the channel.
    // Synchronise lap times within each band to prevent pile-ups after a
    // few laps, but vary lateral curves, cadence, and spacing individually.
    const density = (n * span) / variants[18].length;
    const bands = Math.min(5, Math.max(2, Math.ceil(density * 1.7)));
    const bias = Array.from({ length: bands }, () => random());
    const routes = mutations.map((m) =>
      variants.filter((v) => v.mutation === m),
    );
    const mixed = routes[2].length > 0;
    // A 4x shell occupies 16x the area. Spread the largest mutations
    // across entrances and thin their numbers at stress-test densities.
    const rare = count >= 2000 ? 71 : count >= 1000 ? 43 : 19;
    const medium = count >= 2000 ? 17 : count >= 1000 ? 11 : 7;
    return Array.from({ length: n }, (_, i) => {
      const slot = count - left - n + i;
      const pool = !mixed
        ? variants
        : routes[slot % rare === 2 ? 2 : slot % medium === 0 ? 1 : 0];
      const band = i % bands,
        row = Math.floor(i / bands),
        rows = Math.ceil((n - band) / bands);
      const center = (band + 0.15) / (bands - 0.7);
      const drift = (random() - 0.5) * (0.52 / bands);
      const route =
        pool[
          Math.round(
            T.MathUtils.clamp(center + drift, 0, 1) * (pool.length - 1),
          )
        ];
      const scale =
        (span *
          (mixed ? CRAB_SIZE * route.mutation.size : 0.88 + 0.2 * random())) /
        40.6;
      const start =
        ((row +
          0.28 +
          0.44 * bias[band] +
          (random() - 0.5) * Math.min(0.54, 0.46 / density)) /
          rows) *
        route.length;
      return {
        path: r,
        route,
        scale,
        start,
        phase: random(),
        speed: mixed
          ? CRAB_SPEED * route.mutation.speed
          : (0.079 * (0.93 + 0.14 * bias[band]) * route.length) /
            variants[18].length,
      };
    });
  });
}

// Local X follows the path. Estimate a support plane across the footprint,
// including the cross slope and live displacement, to avoid pitching at seams.
const xAxis = new T.Vector3(),
  yAxis = new T.Vector3(),
  zAxis = new T.Vector3(),
  sample = point();
export function frame(
  route: Route,
  distance: number,
  scale: number,
  height: Height,
  out: T.Matrix4,
  shift?: Shift,
) {
  const { dx, dz } = route.at(distance, sample);
  const x = sample.x + (shift?.x ?? 0);
  const z = sample.z + (shift?.z ?? 0);
  const r = scale * 14;
  const sx =
    (height(x + r, z) - height(x - r, z)) / (2 * r) + (shift?.slopeX ?? 0);
  const sz =
    (height(x, z + r) - height(x, z - r)) / (2 * r) + (shift?.slopeZ ?? 0);
  yAxis.set(-sx, 1, -sz).normalize();
  xAxis.set(dx, sx * dx + sz * dz, dz).normalize();
  zAxis.crossVectors(xAxis, yAxis);
  return out
    .makeBasis(xAxis, yAxis, zAxis)
    .scale(sampleScale.setScalar(scale))
    .setPosition(x, height(x, z) + support(shift, x, z), z);
}
const sampleScale = new T.Vector3();

export type Agent = ReturnType<typeof distribute>[number];
// A planted foot belongs to the world, even as the body rotates around a bend.
// Cache the centre-of-stance XZ. Only its height changes with the live terrain.
export type Shift = {
  x: number;
  z: number;
  id?: number;
  travel?: number;
  routeDistance?: number;
  elevation?: number;
  centerX?: number;
  centerZ?: number;
  slopeX?: number;
  slopeZ?: number;
};

// A local tangent shared by torso and feet, clipped to the seabed.
export function support(shift: Shift | undefined, x: number, z: number) {
  if (!shift?.elevation) return 0;
  return Math.max(
    0,
    shift.elevation +
      (x - shift.centerX!) * shift.slopeX! +
      (z - shift.centerZ!) * shift.slopeZ!,
  );
}

// Keep full-speed juveniles near six cycles/s. The contact solver and
// animation clock must use the same longer stride in board units.
export function gait(
  agent: Omit<Agent, "path">,
  stride: number,
  shift?: Shift,
) {
  const fast = agent.speed / (stride * agent.scale) > 7;
  const step = fast ? agent.speed / 5.9 : stride * agent.scale;
  function cycle(distance: number) {
    return (fast ? (shift?.travel ?? distance) : distance) / step + agent.phase;
  }
  const spread = fast ? 0.77 : agent.route.mutation.level === 1 ? 0.87 : 0.8;
  return { step, cycle, fast, spread };
}
export function footholds(
  agent: Omit<Agent, "path">,
  stride: number,
  shift?: Shift,
) {
  const matrix = new T.Matrix4();
  const cache = Array.from({ length: 8 }, () => ({
    key: NaN,
    id: shift?.id,
    shiftX: 0,
    shiftZ: 0,
    from: new T.Vector3(),
    to: new T.Vector3(),
  }));
  // Leave reach in reserve for the outside foot on eroded banks and
  // for the extra arc swept by the shell when crossing a bend.
  const { step, fast, spread } = gait(agent, stride, shift);
  return (
    i: number,
    cycle: number,
    offset: number,
    toe: T.Vector3,
    height: Height,
    target: T.Vector3,
  ) => {
    const k = Math.floor(cycle + offset),
      phase = cycle + offset - k;
    const anchor = cache[i];
    if (anchor.id !== shift?.id) {
      anchor.id = shift?.id;
      anchor.key = NaN;
    }
    if (anchor.key !== k) {
      // Convert the stride phase back to the guide at the current body
      // position, even when its accumulated travel differs from the guide.
      const d =
        fast && shift?.routeDistance !== undefined
          ? shift.routeDistance + (0.3 - phase) * step
          : (k + 0.3 - offset - agent.phase) * step;
      if (anchor.key === k - 1) anchor.from.copy(anchor.to);
      else
        anchor.from
          .copy(toe)
          .multiplyScalar(spread)
          .applyMatrix4(
            frame(agent.route, d, agent.scale, height, matrix, shift),
          );
      anchor.to
        .copy(toe)
        .multiplyScalar(spread)
        .applyMatrix4(
          frame(agent.route, d + step, agent.scale, height, matrix, shift),
        );
      anchor.shiftX = shift?.x ?? 0;
      anchor.shiftZ = shift?.z ?? 0;
      anchor.key = k;
    }
    const swing = Math.max(0, (phase - 0.6) / 0.4);
    // Redirect a swinging toe with its shell, then freeze XZ on landing.
    if (swing > 0 && fast && shift?.routeDistance !== undefined) {
      // Steering can advance the path guide faster than the body moves.
      const next = shift.routeDistance + (1.3 - phase) * step;
      anchor.to
        .copy(toe)
        .multiplyScalar(spread)
        .applyMatrix4(
          frame(agent.route, next, agent.scale, height, matrix, shift),
        );
    } else if (swing > 0 && shift) {
      anchor.to.x += shift.x - anchor.shiftX;
      anchor.to.z += shift.z - anchor.shiftZ;
      anchor.shiftX = shift.x;
      anchor.shiftZ = shift.z;
    }
    target.lerpVectors(anchor.from, anchor.to, swing * swing * (3 - 2 * swing));
    target.y =
      height(target.x, target.z) +
      support(shift, target.x, target.z) +
      agent.scale * 1.68 * Math.sin(Math.PI * swing) ** 2;
  };
}
