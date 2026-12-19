import { siege } from "./citadel-siege.js";
import * as T from "three";
import {
  dazeState,
  type seismicCombat,
  type SeismicFront,
} from "./seismic-combat.js";
import { foot } from "./seismic-bed.js";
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
  let serial = 0;
  const citadel = siege(doc);
  return doc.paths
    .map((p) => p.waypoints.map(([x, z]) => new T.Vector2(x, z * scale)))
    .flatMap((nodes, lane) => {
      const route = swimRoute(nodes, height);
      // Preserve lap duration while doubling the arrival rate on each route.
      const cell = citadel?.cells[lane];
      const length =
        route.length -
        (cell ? cell.stop + EEL_LENGTH + 0.04 : baseLength + 0.4);
      // Partition the existing 42 / 34 / 32 swimmers among their exits.
      const count = cell
        ? [14, 14, 14, 12, 11, 11, 16, 16][lane]
        : Math.floor(length / 1.04) * density;
      return Array.from({ length: count }, (_, i) => ({
        id: ++serial,
        lane,
        offset: cell ? [-0.18, 0, 0.18, 0.18, 0, -0.18, -0.12, 0.12][lane] : 0,
        route,
        length,
        start: (length * (i + 0.38)) / count,
        phase: i * 2.39 + lane,
        daze: dazeState(),
        delay: 0,
        held: 0,
        tickTime: 0,
        rate: 1,
        trail: new ReturnTrail(),
        carryX: 0,
        carryZ: 0,
        turn: 0,
        dx: 0,
        dz: 0,
        priorX: 0,
        priorZ: 0,
        priorY: 0,
        clearance: 0,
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
    e.tickTime = 0;
    e.rate = 1;
    e.lap = 0;
    e.delay = e.held = 0;
    clearKick(e);
    e.hp = EEL_HP;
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
    while (end < eels.length && eels[end].lane === eels[first].lane) end++;
    for (let pass = 0; pass < 2; pass++) {
      const leader = eels[first];
      let front = leader.start + swimTime(leader, time) * speed + leader.length;
      for (let i = end - 1; i >= first; i--) {
        const e = eels[i];
        if (!pass) {
          e.tickTime = time;
          e.held = 0;
          e.rate = Math.min(1, e.rate + dt * 4);
        }
        let position = e.start + swimTime(e, time) * speed;
        const excess = position + EEL_LENGTH + 0.04 - front;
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
    const p = e.route.at(distance(e, e.daze.start) + EEL_LENGTH * 0.5, sample);
    // Aim ahead along the route. Limit the steering angle when the
    // current already points towards the next waypoint.
    e.turn = Math.atan2(p.dz * x - p.dx * z, len * 1.09 - p.dx * x - p.dz * z);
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
    e.clearance = Math.max(e.clearance, floor + 0.48 - center.y);
  }
  e.trail.build(e);
  swim(e, time, 0.5, center);
}
export function lap(e: Eel, time: number) {
  return Math.floor((e.start + swimTime(e, time) * speed) / e.length);
}
// Rendering may run between simulation ticks. Hold the end of the route
// until the simulation decides whether the next pass is allowed to spawn.
function distance(e: Eel, time: number) {
  // Between fixed ticks, extrapolate only at the allowed lane speed.
  const extra = Math.min(1 / 60, Math.max(0, time - e.tickTime));
  return Math.min(
    e.length,
    e.start +
      swimTime(e, time - extra * (1 - e.rate)) * speed -
      e.lap * e.length,
  );
}
const behind = point(),
  ahead = point();
// Signed change of course around the body, independent of tail oscillation.
export function bank(e: Eel, time: number) {
  const d = distance(e, time) + EEL_LENGTH * 0.55;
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
  const d = distance(e, time);
  if (time <= e.daze.start || time >= e.daze.until + recovery)
    return lanePose(e, time, u, d, out);
  if (time > e.daze.until) return e.trail.follow(e, time, u, d, out);
  return driftingPose(e, time, u, d, out);
}
function lanePose(
  e: Eel,
  time: number,
  u: number,
  base: number,
  out: T.Vector3,
) {
  const d = base + EEL_LENGTH * (1 - u);
  const p = e.route.at(d, sample);
  // Tail beats continue even when another swimmer holds the lane.
  const clock = time;
  const phase = e.phase + clock * 3.8;
  const lateral =
    e.offset +
    0.074 * Math.sin(d * 1.8 + e.phase) +
    EEL_SCALE *
      (0.012 + 0.085 * u * u) *
      Math.sin(u * 8.4 - clock * 14 + e.phase);
  const x = p.x + p.dz * lateral,
    z = p.z - p.dx * lateral;
  out.set(
    x,
    e.route.elevation(d) +
      0.57 +
      EEL_SCALE *
        (0.069 * Math.sin(phase - u * 1.8) +
          0.022 * Math.cos(u * 9 - clock * 9)),
    z,
  );
  return out;
}
function driftingPose(
  e: Eel,
  time: number,
  u: number,
  base: number,
  out: T.Vector3,
) {
  lanePose(e, time, u, base, out);
  const p = sample;
  const elapsed = time - e.daze.start;
  const age = time - e.daze.launch;
  const smooth = T.MathUtils.smoothstep;
  // Retain the incident velocity. The pressure front ripples down the
  // spine, so the flexible tail lags the nose during both pulses.
  const t = Math.min(1, elapsed / 0.36);
  const carry = 0.36 * t * (1 - t) * (1 - t);
  const kick = smooth(age, 0, 0.36 + u * 0.052);
  const drift = smooth(elapsed, 0, 0.5);
  const sway = 0.065 * Math.sin(elapsed * 3 + e.phase) * drift;
  const offsetX = e.priorX + e.dx * kick + e.carryX * carry - p.dz * sway;
  const offsetZ = e.priorZ + e.dz * kick + e.carryZ * carry + p.dx * sway;
  const lift =
    e.priorY +
    e.clearance * smooth(age, 0, 0.23) +
    drift * e.daze.power * (0.14 + 0.05 * Math.sin(elapsed * 4 + e.phase));
  const loose = smooth(elapsed, 0, 0.28);
  const mid = base + EEL_LENGTH * 0.5;
  const c = e.route.at(mid, ahead);
  const lag = u * 0.12;
  const yaw =
    e.turn *
    smooth(
      time - lag,
      Math.max(e.daze.start + 0.16, e.daze.until - 0.72),
      e.daze.until - 0.12,
    );
  const cosine = Math.cos(yaw),
    sine = Math.sin(yaw);
  const fx = c.dx * cosine - c.dz * sine,
    fz = c.dz * cosine + c.dx * sine;
  const side = e.offset + 0.074 * Math.sin(mid * 1.8 + e.phase);
  const arc = u * (1 - u) * Math.sin(elapsed * 4 - u * 2 + e.phase);
  const reach = EEL_LENGTH * (0.5 - u);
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
    e.route.elevation(mid) + 0.57 - 0.105 * u * u + 0.11 * arc,
    loose,
  );
  out.x += offsetX;
  out.z += offsetZ;
  out.y += lift;
  return out;
}
// Same principle as the landing page eel. The snout steers, the spine
// follows by distance along its trail. Cache the entire return per impulse
// so lead queries cannot advance the animation or mutate another swimmer.
const trailSteps = 48;
class ReturnTrail {
  readonly points = Array.from(
    { length: trailSteps + 1 },
    () => new T.Vector3(),
  );
  readonly arc = new Float32Array(trailSteps + 1);
  readonly path = new T.CubicBezierCurve3();
  readonly laneEnd = new T.Vector3();
  readonly tangent = new T.Vector3();
  origin = 0;

  build(e: Eel) {
    const at = e.daze.until;
    const { v0, v1, v2, v3 } = this.path;
    this.origin = distance(e, at);
    swim(e, at, 0, v0);
    swim(e, at, 0.12, v1);
    // Continue along the nose tangent, then merge parallel to the route.
    this.tangent.subVectors(v0, v1).normalize();
    const end = Math.min(e.length, this.origin + speed * recovery * 0.5);
    lanePose(e, at + recovery, 0, end, v3);
    const dir = e.route.at(end + EEL_LENGTH, sample);
    const handle = Math.max(0.18, v0.distanceTo(v3) * 0.33);
    v1.copy(v0).addScaledVector(this.tangent, handle);
    v2.set(v3.x - dir.dx * handle, v3.y, v3.z - dir.dz * handle);
    this.points[0].copy(v0);
    for (let i = 1; i <= trailSteps; i++) {
      const point = this.path.getPoint(i / trailSteps, this.points[i]);
      this.arc[i] = this.arc[i - 1] + point.distanceTo(this.points[i - 1]);
    }
  }
  follow(e: Eel, time: number, u: number, d: number, out: T.Vector3) {
    const t = (time - e.daze.until) / recovery;
    const length = this.arc[trailSteps];
    // Zero initial speed, join at lane speed. Limit the end tangent for
    // short turns where the wave already threw the head towards the lane.
    const travel =
      t *
      t *
      ((3 - 2 * t) * length + (t - 1) * Math.min(2 * length, speed * recovery));
    const s = travel - u * EEL_LENGTH;
    if (s < 0) {
      // This part of the tail has not yet reached the old nose.
      driftingPose(e, e.daze.until, -s / EEL_LENGTH, this.origin, out);
    } else {
      let lo = 0,
        hi = trailSteps;
      while (hi - lo > 1) {
        const j = (lo + hi) >> 1;
        if (this.arc[j] < s) lo = j;
        else hi = j;
      }
      out.lerpVectors(
        this.points[lo],
        this.points[hi],
        (s - this.arc[lo]) / (this.arc[hi] - this.arc[lo] || 1),
      );
    }
    // Carry the path back with the lane when the swimmer ahead makes us yield.
    const expected = Math.min(
      e.length,
      this.origin + speed * recovery * t * t * t * (1 - 0.5 * t),
    );
    lanePose(e, time, u, d, this.laneEnd);
    if (expected > d) {
      const a = e.route.at(expected + EEL_LENGTH, behind),
        b = e.route.at(d + EEL_LENGTH, ahead);
      out.x += b.x - a.x;
      out.z += b.z - a.z;
      out.y +=
        e.route.elevation(d + EEL_LENGTH) -
        e.route.elevation(expected + EEL_LENGTH);
    }
    const beat =
      0.028 *
      u *
      Math.sin(Math.PI * t) *
      Math.sin(8.4 * u - 14 * time + e.phase);
    const dir = e.route.at(d + EEL_LENGTH, sample);
    out.x += dir.dz * beat;
    out.z -= dir.dx * beat;
    return out.lerp(this.laneEnd, T.MathUtils.smoothstep(t, 0.36, 1));
  }
}
