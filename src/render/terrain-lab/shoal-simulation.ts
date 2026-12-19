import type { MapDocument } from "../../game/map-types.js";
import {
  ENEMY_BASE_MAX_HP,
  ENEMY_GLOBAL_STRENGTH_MULT,
} from "../../game/enemy-stats.js";
import { point, type Agent } from "./shoal-paths.js";

import { arcCombat } from "./shoal-combat.js";

const maxHp = ENEMY_BASE_MAX_HP.stoneclaw * ENEMY_GLOBAL_STRENGTH_MULT;
export const HZ = 30;
// Conservative horizontal envelope in GLB metres, including open pincers.
export const REACH = 25;
export function maxSpanPercent(count: number) {
  return count >= 2000 ? 10 : count >= 1000 ? 14 : count >= 500 ? 19 : 20;
}

function corridors(doc: MapDocument) {
  const scaleZ = doc.gridSize[0] / doc.gridSize[1];
  // Each segment is the union of consecutive walkable cells, inset to
  // leave room for the shell. Overlapping rectangles also cover turns.
  return doc.paths.map((path) =>
    path.waypoints.slice(1).map(([x, z], i) => {
      const [a, b] = path.waypoints[i]!;
      return {
        x0: Math.min(a, x),
        x1: Math.max(a, x),
        z0: Math.min(b, z) * scaleZ,
        z1: Math.max(b, z) * scaleZ,
        left: Math.min(a, x) - 0.35,
        right: Math.max(a, x) + 0.35,
        top: Math.min(b, z) * scaleZ - 0.35,
        bottom: Math.max(b, z) * scaleZ + 0.35,
      };
    }),
  );
}

export function simulate(doc: MapDocument, agents: Agent[], armed = false) {
  const count = agents.length;
  const boxes = corridors(doc);
  const scaleZ = doc.gridSize[0] / doc.gridSize[1];
  const alive = new Uint32Array(boxes.length),
    exits = new Uint32Array(boxes.length);
  const targets = agents.map((a, i) => {
    alive[a.path]++;
    // Retire at the approach to the citadel. The next individual gets a
    // new ID in the same slot so the load stays constant.
    const length = a.route.length - 0.5;
    const start = (a.start * length) / a.route.length;
    const p = a.route.at(start, point());
    return {
      id: i + 1,
      grounded: true,
      slot: i,
      speed: a.speed,
      path: a.path,
      hp: maxHp,
      x: p.x,
      z: p.z,
      prevX: p.x,
      prevZ: p.z,
      guide: p,
      start,
      length,
      distance: start,
      radius: a.scale * REACH,
    };
  });
  let tick = 0,
    serial = count,
    checks = 0,
    avoiding = 0;
  const side = 1.25 * 2 * Math.max(...targets.map((t) => t.radius));
  const stride = Math.ceil((doc.gridSize[0] + 2) / side) + 3;
  const heads = new Int32Array(stride * stride),
    links = new Int32Array(count);
  const moved = new Uint8Array(count);
  const key = (x: number, z: number) =>
    Math.floor((z + 1) / side) * stride + Math.floor((x + 1) / side);

  function fits(t: (typeof targets)[number], x: number, z: number) {
    for (const r of boxes[t.path]) {
      if (x < r.left || x > r.right || z < r.top || z > r.bottom) continue;
      const dx = x - Math.max(r.x0, Math.min(r.x1, x)),
        dz = z - Math.max(r.z0, Math.min(r.z1, z));
      if (dx * dx + (dz / scaleZ) ** 2 <= (0.498 - t.radius) ** 2) return true;
    }
    return false;
  }
  function constrain(i: number) {
    const t = targets[i],
      x = t.x,
      z = t.z;
    let best = Infinity;
    for (const rect of boxes[t.path]) {
      let u = Math.max(rect.left, Math.min(rect.right, x));
      let v = Math.max(rect.top, Math.min(rect.bottom, z));
      // Match the rounded tips of the terrain mask when a replacement
      // enters diagonally near a corner.
      if (armed) {
        const dx = u - Math.max(rect.x0, Math.min(rect.x1, u)),
          dz = v - Math.max(rect.z0, Math.min(rect.z1, v));
        const sq = dx * dx + (dz / scaleZ) ** 2;
        if (sq > (0.498 - t.radius) ** 2) {
          const excess = 1 - (0.498 - t.radius) / Math.sqrt(sq);
          u -= dx * excess;
          v -= dz * excess;
        }
      }
      const d = (x - u) ** 2 + (z - v) ** 2;
      if (d < best) {
        best = d;
        t.x = u;
        t.z = v;
        if (d === 0) break;
      }
    }
  }

  // Insert in stable slot order. Only earlier neighbours can appear in
  // the nine buckets. A pair is therefore considered once per pass.
  function separate(steer: boolean) {
    heads.fill(-1);
    let unresolved = 0;
    for (let i = 0; i < count; i++) {
      const a = targets[i];
      const cell = key(a.x, a.z);
      for (let k = cell - stride; k <= cell + stride; k += stride) {
        for (let h = k - 1; h <= k + 1; h++) {
          for (let j = heads[h]; j !== -1; j = links[j]) {
            const b = targets[j];
            checks++;
            const x = a.x - b.x,
              z = a.z - b.z;
            const d2 = x * x + z * z;
            const min = a.radius + b.radius;
            if (d2 >= min * min * (steer ? 1.21 ** 2 : 1.035 ** 2)) continue;
            const d = Math.sqrt(d2);
            if (d < min * 1.006) unresolved++;
            // Soft repulsion starts before contact. Project both centres
            // apart if the desired paths would exhaust the safety margin.
            const push =
              0.5 *
              Math.max(min * 1.035 - d, steer ? (min * 1.21 - d) * 0.055 : 0);
            const dx = d > 1e-10 ? (push * x) / d : -push * a.guide.dz;
            const dz = d > 1e-10 ? (push * z) / d : push * a.guide.dx;
            a.x += dx;
            a.z += dz;
            b.x -= dx;
            b.z -= dz;
            constrain(i);
            constrain(j);
            moved[i] = moved[j] = 1;
          }
        }
      }
      const bucket = key(a.x, a.z);
      links[i] = heads[bucket];
      heads[bucket] = i;
    }
    return unresolved;
  }
  function settle(initial: boolean) {
    checks = 0;
    moved.fill(0);
    separate(true);
    for (let pass = 0; pass < (initial ? 50 : 6); pass++) {
      if (separate(false) === 0) break;
    }
    avoiding = 0;
    for (let i = 0; i < count; i++) avoiding += moved[i];
  }
  // Search backwards into the entrance cell. Never insert a replacement
  // through its neighbour and let the solver kick the neighbour away.
  function enterAt(i: number) {
    const t = targets[i];
    const { x, z, dx, dz } = t.guide;
    let best = -Infinity;
    for (let n = 0; n < (armed ? 110 : 13); n++) {
      const lateral =
        !armed || n < 11
          ? 0
          : Math.ceil(Math.floor(n / 11) / 2) *
            (Math.floor(n / 11) % 2 ? 1 : -1) *
            0.12;
      const back = armed ? n % 11 : n;
      const u = x - 0.028 * back * dx + lateral * dz,
        v = z - 0.028 * back * dz - lateral * dx;
      if (armed && !fits(t, u, v)) continue;
      let gap = Infinity;
      const cell = key(u, v);
      for (let k = cell - stride; k <= cell + stride; k += stride)
        for (let h = k - 1; h <= k + 1; h++)
          for (let j = heads[h]; j !== -1; j = links[j]) {
            if (j === i) continue;
            const b = targets[j];
            const d =
              ((u - b.x) ** 2 + (v - b.z) ** 2) / (t.radius + b.radius) ** 2;
            gap = Math.min(gap, d);
          }
      for (const slot of arrivals) {
        const b = targets[slot];
        gap = Math.min(
          gap,
          ((u - b.x) ** 2 + (v - b.z) ** 2) / (t.radius + b.radius) ** 2,
        );
      }
      if (gap > best) {
        t.x = u;
        t.z = v;
        best = gap;
      }
      if (best >= 1.09 ** 2) break;
    }
    if (armed && best < 1.06 ** 2) replace(i);
    if (armed) arrivals.push(i);
  }
  // Keep the population constant without pushing a cluster through a crowded
  // spawn. Probe the same route with a low-discrepancy sequence of distances and offsets.
  const arrivals: number[] = [];
  const replacements: number[] = [];
  function replace(i: number) {
    const t = targets[i],
      route = agents[i].route;
    let gap = -Infinity,
      distance = 0,
      x = 0,
      z = 0;
    const maxRadius = side / 2.5;
    // Extend the search only when the first batch would displace a neighbour.
    for (let n = 0; n < 1536; n++) {
      if (n >= 512 && gap > t.radius * 1.08) break;
      const d =
        0.6 + (t.length - 1.2) * ((n * 0.754877666 + (serial % 19) / 19) % 1);
      const p = route.at(d, t.guide);
      const offset = (((n * 0.56984029) % 1) - 0.5) * 0.8;
      p.x += offset * p.dz;
      p.z -= offset * p.dx;
      if (!fits(t, p.x, p.z)) continue;
      const near = nearest(p.x, p.z / scaleZ, side * 1.5);
      let free = near
        ? Math.hypot(near.x - p.x, near.z - p.z) - maxRadius
        : side * 1.5 - maxRadius;
      for (const slot of replacements) {
        const b = targets[slot];
        free = Math.min(free, Math.hypot(b.x - p.x, b.z - p.z) - b.radius);
      }
      if (free > gap) {
        gap = free;
        distance = d;
        x = p.x;
        z = p.z;
      }
      if (gap > 1.7 * t.radius) break;
    }
    t.distance = distance;
    route.at(distance, t.guide);
    t.x = x;
    t.z = z;
    constrain(i);
    if (t.hp === 0) t.id = ++serial;
    t.hp = maxHp;
    replacements.push(i);
  }
  const combat = armed ? arcCombat(doc, targets, HZ, replace) : undefined;
  function step() {
    tick++;
    arrivals.length = 0;
    for (let i = 0; i < count; i++) {
      const a = agents[i],
        t = targets[i];
      t.prevX = t.x;
      t.prevZ = t.z;
      const dx = t.x - t.guide.x,
        dz = t.z - t.guide.z;
      t.distance += a.speed / HZ;
      const enter = t.distance >= t.length;
      if (enter) {
        exits[t.path]++;
        t.distance -= t.length;
        t.hp = maxHp;
        t.id = ++serial;
      }
      a.route.at(t.distance, t.guide);
      // Preserve the previous sidestep and ease back towards the desired
      // curve as space opens up. Never carry it across a respawn.
      if (enter) enterAt(i);
      else {
        const relax =
          1 -
          Math.min(
            0.025,
            0.00065 / (Math.max(Math.abs(dx), Math.abs(dz)) || 1),
          );
        t.x = t.guide.x + dx * relax;
        t.z = t.guide.z + dz * relax;
      }
      constrain(i);
    }
    settle(false);
    if (combat?.update(tick)) settle(false);
    if (replacements.length) {
      for (const slot of replacements) {
        const t = targets[slot];
        t.prevX = t.x;
        t.prevZ = t.z;
      }
      replacements.length = 0;
    }
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      if (t.distance < agents[i].speed / HZ) {
        t.prevX = t.x;
        t.prevZ = t.z;
      }
    }
  }
  function reset() {
    tick = 0;
    serial = count;
    exits.fill(0);
    combat?.reset();
    for (let i = 0; i < count; i++) {
      const a = agents[i],
        t = targets[i];
      t.distance = t.start;
      t.id = i + 1;
      t.hp = maxHp;
      a.route.at(t.start, t.guide);
      t.x = t.guide.x;
      t.z = t.guide.z;
    }
    settle(true);
    for (const t of targets) {
      t.prevX = t.x;
      t.prevZ = t.z;
    }
  }
  reset();
  let alpha = 0;
  function advance(seconds: number) {
    const end = Math.floor(seconds * HZ + 1e-8);
    if (end < tick) reset();
    while (tick < end) step();
    alpha = Math.max(0, seconds * HZ - tick);
  }
  const sample = point();
  function pose(i: number, shift: { x: number; z: number; id?: number }) {
    const t = targets[i],
      a = agents[i];
    const distance = Math.max(
      0,
      t.distance - (tick === 0 ? 0 : ((1 - alpha) * a.speed) / HZ),
    );
    a.route.at(distance, sample);
    shift.id = t.id;
    shift.x = t.prevX + (t.x - t.prevX) * alpha - sample.x;
    shift.z = t.prevZ + (t.z - t.prevZ) * alpha - sample.z;
    return distance;
  }
  // The same spatial index serves selection, with grid Z converted to
  // world units once. Ties resolve by lifetime ID, independent of rendering.
  function nearest(x: number, gridZ: number, range: number) {
    const z = gridZ * scaleZ;
    let best = range * range;
    let found: (typeof targets)[number] | undefined;
    const start = key(x, z);
    const r = Math.ceil(range / side) + 1;
    for (let row = -r; row <= r; row++)
      for (let col = -r; col <= r; col++) {
        const k = start + row * stride + col;
        if (k < 0 || k >= heads.length) continue;
        for (let i = heads[k]; i !== -1; i = links[i]) {
          const t = targets[i],
            d = (t.x - x) ** 2 + (t.z - z) ** 2;
          if (d < best || (d === best && (!found || t.id < found.id))) {
            found = t;
            best = d;
          }
        }
      }
    return found;
  }
  // Both weapons damage the same slot. Retire a lethal bubble impact
  // before the next shot queries the spatial index, just like an arc kill.
  function bubbleHit(t: (typeof targets)[number]) {
    if (--t.hp > 0) return false;
    replace(t.slot);
    settle(false);
    t.prevX = t.x;
    t.prevZ = t.z;
    replacements.length = 0;
    return true;
  }
  function nearestWorld(x: number, z: number, radius: number) {
    return nearest(x, z / scaleZ, radius);
  }
  return {
    nearestWorld,
    bubbleHit,
    targets,
    combat,
    advance,
    pose,
    nearest,
    step,
    reset,
    alive,
    exits,
    get tick() {
      return tick;
    },
    get checks() {
      return checks;
    },
    get avoiding() {
      return avoiding;
    },
  };
}
