import { mutations } from "./mob-mutations.js";
import { siege } from "./citadel-siege.js";
import * as T from "three";
import {
  dazeState,
  type seismicCombat,
  type SeismicFront,
} from "./seismic-combat.js";
import { foot } from "./seismic-bed.js";
import { ENEMY_BASE_SPEED_TILES_PER_SEC } from "../../game/enemy-stats.js";
import type { MapDocument } from "../../game/map-types.js";
import { point, sampleRoute, type Height } from "./shoal-paths.js";

// Split each original health budget between two smaller eels in the lab.
const density = 2;
export const EEL_SCALE = 0.75;
const baseLength = 0.56;
export const EEL_LENGTH = baseLength * EEL_SCALE;
export const EEL_HP = mutations[0].hp.razoreel;
const speed = ENEMY_BASE_SPEED_TILES_PER_SEC.razoreel;
// Enter each bend before the corner. Cubic handles preserve the tangent
// on both straights. Adjacent bends share at most 98% of a short run.
function swimRoute(nodes: T.Vector2[], height: Height, mixed: boolean) {
  const samples: T.Vector2[] = [];
  let start = nodes[0];
  for (let i = 1; i < nodes.length; i++) {
    const corner = nodes[i],
      next = nodes[i + 1];
    const trim = next
      ? Math.min(
          mixed ? 0.75 : 1.1,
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
  let serial = 0;
  const citadel = siege(doc);
  return doc.paths
    .map((p) => p.waypoints.map(([x, z]) => new T.Vector2(x, z * scale)))
    .flatMap((nodes, lane) => {
      const route = swimRoute(nodes, height, !!citadel);
      // Preserve lap duration while doubling the arrival rate on each route.
      const cell = citadel?.cells[lane];

      // Partition the existing 42 / 34 / 32 swimmers among their exits.
      const count = cell
        ? [14, 14, 14, 12, 11, 11, 16, 16][lane]
        : Math.floor((route.length - baseLength - 0.4) / 1.04) * density;
      // Each size swims in its own layer. Keep cyclic order within that
      // layer so a slow giant cannot set the speed of the entire shoal.
      return (cell ? mutations : [mutations[0]]).flatMap((mutation) => {
        const size = mutation.size;
        const bodyLength = EEL_LENGTH * size;
        const length =
          route.length -
          (cell ? cell.stop + bodyLength + 0.04 : baseLength + 0.4);
        const population = cell ? [count - 4, 3, 1][mutation.level - 1] : count;
        const offset = cell
          ? [-0.18, 0, 0.18, 0.18, 0, -0.18, -0.12, 0.12][lane] / size
          : 0;
        const entry = cell
          ? (0.38 + lane * 0.382 + (mutation.level - 1) * 0.31) % 1
          : 0.38;
        return Array.from({ length: population }, (_, i) => ({
          id: ++serial,
          lane,
          offset,
          mutation,
          bodyLength,
          speed: speed * mutation.speed,

          weave: cell ? mutation.weave : 0.074,
          frequency: cell ? mutation.frequency : 1.8,
          route,
          length,
          start: (length * (i + entry)) / population,
          phase: i * 2.39 + lane,
          daze: dazeState(),
          delay: 0,
          held: 0,
          tickTime: 0,
          rate: 1,
          carryX: 0,
          carryZ: 0,
          turn: 0,
          dx: 0,
          dz: 0,
          priorX: 0,
          priorZ: 0,
          priorY: 0,
          clearance: 0,
          hp: mutation.hp.razoreel,
          grounded: false as const,
          lap: 0,
          hit: -Infinity,
        }));
      });
    });
}
export type Eel = ReturnType<typeof school>[number];
export function resetSchool(eels: Eel[]) {
  for (const e of eels) {
    e.tickTime = 0;
    e.rate = 1;
    e.lap = 0;
    e.delay = e.held = 0;
    clearKick(e);
    e.hp = e.mutation.hp.razoreel;
    e.hit = -Infinity;
  }
}
export const recovery = 0.86;
function clearKick(e: Eel) {
  e.daze = dazeState();
  e.dx = e.dz = e.priorX = e.priorZ = e.priorY = e.clearance = 0;
}
// Freeze the path clock at contact. Integrate a smoothstep velocity ramp
// during recovery so the head cannot skip ahead or snap back after a hit.
export function swimTime(e: Eel, time: number) {
  const { start, until } = e.daze;
  if (time <= start || start === -Infinity) return time - e.delay;
  const t = T.MathUtils.clamp((time - until) / recovery, 0, 1);
  return (
    start -
    e.delay +
    recovery * t * t * t * (1 - 0.5 * t) +
    Math.max(0, time - until - recovery)
  );
}
// A pushed swimmer reserves room to rejoin its lane. Each route is already
// in cyclic order, so following slots only need to yield to their leader.
// Two backwards sweeps also propagate a queue across the lap seam.
export function spaceSchool(eels: Eel[], time: number, dt: number) {
  let first = 0;
  while (first < eels.length) {
    let end = first + 1;
    while (
      end < eels.length &&
      eels[end].lane === eels[first].lane &&
      eels[end].mutation === eels[first].mutation
    )
      end++;
    for (let pass = 0; pass < 2; pass++) {
      const leader = eels[first];
      let front =
        leader.start + swimTime(leader, time) * leader.speed + leader.length;
      for (let i = end - 1; i >= first; i--) {
        const e = eels[i];
        if (!pass) {
          e.tickTime = time;
          e.held = 0;
          e.rate = Math.min(1, e.rate + dt * 4);
        }
        const speed = e.speed;
        let position = e.start + swimTime(e, time) * speed;
        const excess = position + e.bodyLength + 0.04 - front;
        if ((excess > 0 || e.rate < 1) && e.daze.until < time) {
          const progress = Math.max(
            0,
            swimTime(e, time) - swimTime(e, time - dt) - e.held,
          );
          const wait = Math.min(
            progress,
            Math.max(excess / speed, dt * (1 - e.rate) - e.held),
          );
          e.held += wait;
          e.rate = Math.min(e.rate, Math.max(0, 1 - e.held / dt));
          e.delay += wait;
          position -= wait * speed;
        }
        front = position;
      }
    }
    first = end;
  }
}

const before = new T.Vector3();
export function pushEel(
  e: Eel,
  zone: ReturnType<typeof seismicCombat>,
  waves: SeismicFront[],
  time: number,
  dt: number,
  center: T.Vector3,
  scaleZ: number,
  height: Height,
) {
  if (e.daze.start !== -Infinity && time - dt >= e.daze.until + recovery) {
    e.delay = time - swimTime(e, time);
    clearKick(e);
  }
  swim(e, time - dt + e.held, 0.5, before);
  if (
    !zone.hit(
      e,
      "eels",
      waves,
      time,
      dt,
      before.x,
      before.z,
      center.x,
      center.z,
    )
  )
    return;
  // Only the fraction of this tick preceding contact could have been spent
  // yielding. Freeze at the interpolated position, never back up in the lane.
  if (e.daze.start === e.daze.launch)
    e.delay -= (e.held * (time - e.daze.start)) / dt;
  e.hit = e.daze.launch;
  if (!e.hp) return;
  const fraction = (e.daze.launch - time + dt) / dt;
  const x = T.MathUtils.lerp(before.x, center.x, fraction) - foot[0],
    z = T.MathUtils.lerp(before.z, center.z, fraction) - foot[1] * scaleZ;
  const len = Math.hypot(x, z) || 1;
  const initial = e.daze.start === e.daze.launch;
  if (initial) {
    // The first Hermite handle carries the incoming velocity. Turn towards
    // the lane by the short arc while the body is still drifting.
    e.carryX = (center.x - before.x) / dt;
    e.carryZ = (center.z - before.z) / dt;
    const p = e.route.at(
      distance(e, e.daze.start) + e.bodyLength * 0.5,
      sample,
    );
    e.turn = Math.atan2(p.dz * x - p.dx * z, -p.dx * x - p.dz * z);
  }
  const force = e.daze.power * (initial ? 0.76 : 0.28);
  e.priorY += e.clearance;
  e.clearance = 0;
  e.priorX += e.dx;
  e.priorZ += e.dz;
  e.dx = (x / len) * force;
  e.dz = (z / len) * force;
  // Clear terrace lips on the way out and on the return curve.
  for (let j = 1; j <= 6; j++) {
    const floor = height(center.x + (e.dx * j) / 6, center.z + (e.dz * j) / 6);
    e.clearance = Math.max(
      e.clearance,
      floor + 0.32 * e.mutation.size - center.y,
    );
  }
  swim(e, time, 0.5, center);
}
export function lap(e: Eel, time: number) {
  return Math.floor((e.start + swimTime(e, time) * e.speed) / e.length);
}
// Rendering may run between simulation ticks. Hold the end of the route
// until the simulation decides whether the next pass is allowed to spawn.
function distance(e: Eel, time: number) {
  // Between fixed ticks, extrapolate only at the allowed lane speed.
  const extra = Math.min(1 / 60, Math.max(0, time - e.tickTime));
  return Math.min(
    e.length,
    e.start +
      swimTime(e, time - extra * (1 - e.rate)) * e.speed -
      e.lap * e.length,
  );
}
const behind = point(),
  ahead = point();
// Signed change of course around the body, independent of tail oscillation.
export function bank(e: Eel, time: number) {
  const d = distance(e, time) + e.bodyLength * 0.55;
  const a = e.route.at(d - 0.55, behind),
    b = e.route.at(d + 0.55, ahead);
  const turn = Math.atan2(a.dz * b.dx - a.dx * b.dz, a.dx * b.dx + a.dz * b.dz);
  const normal = T.MathUtils.clamp(0.8 * turn, -Math.PI / 2, Math.PI / 2);
  const age = time - e.daze.start;
  const weight =
    T.MathUtils.smoothstep(age, 0, 0.5) *
    (1 - T.MathUtils.smoothstep(time - e.daze.until, 0, 0.55));
  if (!weight) return normal;
  return T.MathUtils.lerp(
    normal,
    (e.turn < 0 ? -1 : 1) *
      (2.35 + 0.58 * Math.sin(e.phase) + 0.2 * Math.sin(age * 4 + e.phase)),
    weight,
  );
}
const sample = point();
// u runs from snout to tail. The tail traces the previous path through bends.
export function swim(e: Eel, time: number, u: number, out: T.Vector3) {
  const d = distance(e, time) + e.bodyLength * (1 - u);
  const p = e.route.at(d, sample);
  // Tail beats continue even when another swimmer holds the lane.
  const clock = time * e.mutation.speed;
  const phase = e.phase + clock * 3.8;
  const lateral =
    e.offset +
    e.weave * Math.sin(d * e.frequency + e.phase) +
    EEL_SCALE *
      (0.012 + 0.085 * u * u) *
      Math.sin(u * 8.4 - clock * 14 + e.phase);
  const x = p.x + p.dz * lateral,
    z = p.z - p.dx * lateral;
  out.set(
    x,
    e.route.elevation(d) +
      e.mutation.swimHeight +
      EEL_SCALE *
        (0.069 * Math.sin(phase - u * 1.8) +
          0.022 * Math.cos(u * 9 - clock * 9)),
    z,
  );
  if (time <= e.daze.start || time >= e.daze.until + recovery) return out;
  const elapsed = time - e.daze.start;
  const age = time - e.daze.launch;
  const wake = time - e.daze.until;
  const smooth = T.MathUtils.smoothstep;
  // Cubic Hermite spline in the moving lane frame. Both the displacement
  // and its derivative vanish at re-entry. The echo adds its own segment.
  const t = Math.min(1, elapsed / 0.36);
  const carry = 0.36 * t * (1 - t) * (1 - t);
  const kick = smooth(age, 0, 0.36);
  const back = 1 - smooth(wake, 0, recovery);
  const drift = smooth(elapsed, 0, 0.5) * back;
  const sway = 0.065 * Math.sin(elapsed * 3 + e.phase) * drift;
  const dx = e.priorX + e.dx * kick;
  const dz = e.priorZ + e.dz * kick;
  const bend = 0.24 * Math.sin(Math.PI * (1 - back)) ** 2 * Math.sign(e.turn);
  const offsetX = dx * back + e.carryX * carry - dz * bend - p.dz * sway;
  const offsetZ = dz * back + e.carryZ * carry + dx * bend + p.dx * sway;
  const lift =
    back * (e.priorY + e.clearance * smooth(age, 0, 0.23)) +
    drift * e.daze.power * (0.14 + 0.05 * Math.sin(elapsed * 4 + e.phase));
  // Relax around the midline, then steer the snout first. A bounded lag
  // along the spine lets the tail trail the head without folding in half.
  const loose = smooth(elapsed, 0, 0.28) * (1 - smooth(wake, 0.55, recovery));
  const mid = distance(e, time) + e.bodyLength * 0.5;
  const c = e.route.at(mid, ahead);
  const lag = u * 0.12;
  const yaw =
    e.turn *
    smooth(
      time - lag,
      Math.max(e.daze.start + 0.16, e.daze.until - 0.72),
      e.daze.until + 0.12,
    ) *
    (1 - smooth(wake - lag, 0.12, recovery - 0.12));
  const cosine = Math.cos(yaw),
    sine = Math.sin(yaw);
  const fx = c.dx * cosine - c.dz * sine,
    fz = c.dz * cosine + c.dx * sine;
  const side = e.offset + e.weave * Math.sin(mid * e.frequency + e.phase);
  const arc = u * (1 - u) * Math.sin(elapsed * 4 - u * 2 + e.phase);
  const reach = e.bodyLength * (0.5 - u);
  const curl =
    0.17 * arc + 0.065 * u * u * Math.sin(elapsed * 3 - u * 3 + e.phase);
  out.x = T.MathUtils.lerp(
    out.x,
    c.x + c.dz * side + fx * reach + fz * curl,
    loose,
  );
  out.z = T.MathUtils.lerp(
    out.z,
    c.z - c.dx * side + fz * reach - fx * curl,
    loose,
  );
  out.y = T.MathUtils.lerp(
    out.y,
    e.route.elevation(mid) + e.mutation.swimHeight - 0.105 * u * u + 0.11 * arc,
    loose,
  );
  out.x += offsetX;
  out.z += offsetZ;
  out.y += lift;
  return out;
}
