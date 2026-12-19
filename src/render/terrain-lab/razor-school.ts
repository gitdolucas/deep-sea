import * as T from "three";
import {
  ENEMY_BASE_MAX_HP,
  ENEMY_GLOBAL_STRENGTH_MULT,
  ENEMY_BASE_SPEED_TILES_PER_SEC,
} from "../../game/enemy-stats.js";
import type { MapDocument } from "../../game/map-types.js";
import { point, sampleRoute, type Height } from "./shoal-paths.js";

// Split each original health budget between two smaller eels in the lab.
const density = 2;
export const EEL_SCALE = 0.75;
const baseLength = 0.56;
export const EEL_LENGTH = baseLength * EEL_SCALE;
export const EEL_HP =
  (ENEMY_BASE_MAX_HP.razoreel * ENEMY_GLOBAL_STRENGTH_MULT) / density;
const speed = ENEMY_BASE_SPEED_TILES_PER_SEC.razoreel;
// Enter each bend before the corner. Cubic handles preserve the tangent
// on both straights. Adjacent bends share at most 98% of a short run.
function swimRoute(nodes: T.Vector2[], height: Height) {
  const samples: T.Vector2[] = [];
  let start = nodes[0];
  for (let i = 1; i < nodes.length; i++) {
    const corner = nodes[i],
      next = nodes[i + 1];
    const trim = next
      ? Math.min(
          1.1,
          0.49 * corner.distanceTo(nodes[i - 1]),
          0.49 * corner.distanceTo(next),
        )
      : 0;
    const end = corner.clone().lerp(start, trim / corner.distanceTo(start));
    const steps = Math.ceil(start.distanceTo(end) * 40);
    for (let j = 0; j < steps; j++)
      samples.push(start.clone().lerp(end, j / steps));
    if (!next) {
      samples.push(corner);
      break;
    }
    start = corner.clone().lerp(next, trim / corner.distanceTo(next));
    const turn = new T.CubicBezierCurve(
      end,
      end.clone().lerp(corner, 0.59),
      start.clone().lerp(corner, 0.59),
      start,
    );
    for (let j = 0; j < 64; j++) samples.push(turn.getPoint(j / 64));
  }
  // Filter ramp seams over a body length. The water column follows the
  // seabed's mean elevation, independently of small waves on the ground.
  const route = sampleRoute(samples, height);
  const n = Math.ceil(route.length * 48);
  const profile = new Float32Array(n + 1),
    smoothed = new Float32Array(n + 1);
  const p = point();
  for (let i = 0; i <= n; i++) {
    route.at((i * route.length) / n, p);
    profile[i] = height(p.x, p.z);
  }
  const window = 24;
  for (let i = 0; i <= n; i++) {
    let sum = 0;
    for (let j = 1 - window; j < window; j++)
      sum += profile[T.MathUtils.clamp(i + j, 0, n)] * (window - Math.abs(j));
    smoothed[i] = sum / (window * window);
  }
  function elevation(d: number) {
    const f = (d * n) / route.length;
    const i = Math.floor(f);
    return T.MathUtils.lerp(smoothed[i], smoothed[i + 1], f - i);
  }
  return { ...route, elevation };
}

export function school(doc: MapDocument, height: Height) {
  const scale = doc.gridSize[0] / doc.gridSize[1];
  return doc.paths
    .map((p) => p.waypoints.map(([x, z]) => new T.Vector2(x, z * scale)))
    .flatMap((nodes, lane) => {
      const route = swimRoute(nodes, height);
      // Preserve lap duration while doubling the arrival rate on each route.
      const length = route.length - baseLength - 0.4;
      const count = Math.floor(length / 1.04) * density;
      return Array.from({ length: count }, (_, i) => ({
        lane,
        route,
        length,
        start: (length * (i + 0.38)) / count,
        phase: i * 2.39 + lane,
        hp: EEL_HP,
        grounded: false as const,
        lap: 0,
        hit: -Infinity,
      }));
    });
}
export type Eel = ReturnType<typeof school>[number];
export function resetSchool(eels: Eel[]) {
  for (const e of eels) {
    e.lap = 0;
    e.hp = EEL_HP;
    e.hit = -Infinity;
  }
}
export function lap(e: Eel, time: number) {
  return Math.floor((e.start + time * speed) / e.length);
}
// Rendering may run between simulation ticks. Hold the end of the route
// until the simulation decides whether the next pass is allowed to spawn.
function distance(e: Eel, time: number) {
  return Math.min(e.length, e.start + time * speed - e.lap * e.length);
}
const behind = point(),
  ahead = point();
// Signed change of course around the body, independent of tail oscillation.
export function bank(e: Eel, time: number) {
  const d = distance(e, time) + EEL_LENGTH * 0.55;
  const a = e.route.at(d - 0.55, behind),
    b = e.route.at(d + 0.55, ahead);
  const turn = Math.atan2(a.dz * b.dx - a.dx * b.dz, a.dx * b.dx + a.dz * b.dz);
  return T.MathUtils.clamp(0.8 * turn, -Math.PI / 2, Math.PI / 2);
}
const sample = point();
// u runs from snout to tail. The tail traces the previous path through bends.
export function swim(e: Eel, time: number, u: number, out: T.Vector3) {
  const d = distance(e, time) + EEL_LENGTH * (1 - u);
  const p = e.route.at(d, sample);
  const phase = e.phase + time * 3.8;
  const lateral =
    0.074 * Math.sin(d * 1.8 + e.phase) +
    EEL_SCALE *
      (0.012 + 0.085 * u * u) *
      Math.sin(u * 8.4 - time * 14 + e.phase);
  const x = p.x + p.dz * lateral,
    z = p.z - p.dx * lateral;
  return out.set(
    x,
    e.route.elevation(d) +
      0.57 +
      EEL_SCALE *
        (0.069 * Math.sin(phase - u * 1.8) +
          0.022 * Math.cos(u * 9 - time * 9)),
    z,
  );
}
