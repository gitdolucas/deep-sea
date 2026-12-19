import { CRAB_SPEED } from "./mob-mutations.js";
import { siege } from "./citadel-siege.js";
import type { MapDocument } from "../../game/map-types.js";
import { point, type Agent } from "./shoal-paths.js";

import { seismicCombat, dazeState } from "./seismic-combat.js";
import { arcCombat } from "./shoal-combat.js";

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
  const citadel = siege(doc);
  const count = agents.length;
  const checkEntry = armed || !!citadel;
  const boxes = corridors(doc);
  // The last tile of each branch is shared at the junctions.
  const junctions = boxes.map((row) => [
    ...row,
    ...boxes.map((path) => path[path.length - 1]),
  ]);
  const scaleZ = doc.gridSize[0] / doc.gridSize[1];
  const alive = new Uint32Array(boxes.length),
    exits = new Uint32Array(boxes.length);
  const targets = agents.map((a, i) => {
    // Retire at the approach to the citadel. The next individual gets a
    // new ID in the same slot and may wait for space at the entrance.
    const length =
      a.route.length -
      (citadel ? citadel.cells[a.path].stop + a.scale * REACH : 0.5);
    const start = (a.start * length) / a.route.length;
    const p = a.route.at(start, point());
    return {
      id: i + 1,
      grounded: true,
      daze: dazeState(),
      previousDistance: start,
      slot: i,
      speed: a.speed,
      path: a.path,
      mutation: a.route.mutation,
      hp: a.route.mutation.hp.stoneclaw,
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
  // Leave a full bucket of padding even when a 4x shell is wider
  // than the remaining space behind the entry cell.
  const stride = Math.ceil((doc.gridSize[0] + 2) / side) + 4;
  const heads = new Int32Array(stride * stride),
    links = new Int32Array(count);
  const moved = new Uint8Array(count);
  const key = (x: number, z: number) =>
    (1 + Math.floor((z + 1) / side)) * stride + 1 + Math.floor((x + 1) / side);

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
    const corridorsHere =
      citadel && t.distance > t.length - 4 ? junctions[t.path] : boxes[t.path];
    for (const rect of corridorsHere) {
      let u = Math.max(rect.left, Math.min(rect.right, x));
      let v = Math.max(rect.top, Math.min(rect.bottom, z));
      // Match the rounded tips of the terrain mask when a replacement
      // enters diagonally near a corner.
      if (checkEntry) {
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
    if (citadel && tick > 0) {
      // A neighbour can deflect a shell, but cannot catapult it faster
      // than a full-speed lateral step. Keep the planted feet in reach.
      const dx = t.x - t.prevX,
        dz = t.z - t.prevZ;
      const limit = (1.25 * CRAB_SPEED) / HZ;
      if (dx * dx + dz * dz > limit * limit) {
        const f = limit / Math.hypot(dx, dz);
        t.x = t.prevX + dx * f;
        t.z = t.prevZ + dz * f;
      }
    }
    if (citadel && t.distance > t.length - 4) {
      // The rest of the horde can push the leader sideways into a different
      // sector. Keep the entire 3x3 hull solid, including the corners.
      citadel.constrain(t);
    }
  }

  // Insert in stable slot order. Only earlier neighbours can appear in
  // the nine buckets. A pair is therefore considered once per pass.
  function separate(mode: "steer" | "settle" | "thin" | "queue" | "hold") {
    const steer = mode === "steer";
    const queueEvery = mode === "thin" ? 16 : mode === "queue" ? 1 : 0;
    heads.fill(-1);
    let unresolved = 0,
      overlaps = 0;
    for (let i = 0; i < count; i++) {
      const a = targets[i];
      if (!a.hp) continue;
      const cell = key(a.x, a.z);
      neighbours: for (let k = cell - stride; k <= cell + stride; k += stride) {
        for (let h = k - 1; h <= k + 1; h++) {
          for (let j = heads[h]; j !== -1; j = links[j]) {
            const b = targets[j];
            checks++;
            const x = a.x - b.x,
              z = a.z - b.z;
            const d2 = x * x + z * z;
            const min = a.radius + b.radius;
            if (d2 >= min * min * (steer ? 1.21 ** 2 : 1.035 ** 2)) continue;
            if (mode === "hold") {
              // A packed turn may have no legal sidestep. Yield this tick
              // and propagate the stop to the next follower, if necessary.
              if (
                d2 < min * min &&
                (a.x !== a.prevX ||
                  a.z !== a.prevZ ||
                  b.x !== b.prevX ||
                  b.z !== b.prevZ)
              ) {
                a.x = a.prevX;
                a.z = a.prevZ;
                b.x = b.prevX;
                b.z = b.prevZ;
                unresolved++;
              }
              continue;
            }
            // At the densest presets a bend may be full even after
            // settling. Queue the excess shell instead of stacking it.
            if (queueEvery && d2 < min * min && ++overlaps % queueEvery === 0) {
              a.hp = a.distance = a.previousDistance = 0;
              alive[a.path]--;
              agents[i].route.at(0, a.guide);
              queues[a.path].push(i);
              break neighbours;
            }
            if (queueEvery === 1) continue;
            const fixedA = a.daze.until > tick / HZ,
              fixedB = b.daze.until > tick / HZ;
            if (fixedA && fixedB) continue;
            const d = Math.sqrt(d2);
            if (d < min * 1.006) unresolved++;
            // Soft repulsion starts before contact. Project both centres
            // apart if the desired paths would exhaust the safety margin.
            const push =
              0.5 *
              Math.max(min * 1.035 - d, steer ? (min * 1.21 - d) * 0.055 : 0);
            const dx = d > 1e-10 ? (push * x) / d : -push * a.guide.dz;
            const dz = d > 1e-10 ? (push * z) / d : push * a.guide.dx;
            // Preserve the landing spot. Only walkers still on the move
            // can sidestep a stunned neighbour.
            if (!fixedA) {
              a.x += fixedB ? 2 * dx : dx;
              a.z += fixedB ? 2 * dz : dz;
              constrain(i);
            }
            if (!fixedB) {
              b.x -= fixedA ? 2 * dx : dx;
              b.z -= fixedA ? 2 * dz : dz;
              constrain(j);
            }
            moved[i] = moved[j] = 1;
          }
        }
      }
      if (!a.hp) continue;
      const bucket = key(a.x, a.z);
      links[i] = heads[bucket];
      heads[bucket] = i;
    }
    return unresolved;
  }
  function settle(initial: boolean) {
    checks = 0;
    moved.fill(0);
    separate("steer");
    for (let pass = 0; pass < (initial ? 50 : citadel ? 10 : 6); pass++) {
      // Gradually release the crowded bends at startup. Let neighbours
      // fill each freed space before deciding which slots still need to wait.
      const thin = initial && citadel && pass >= 10 && pass % 6 === 0;
      if (separate(thin ? "thin" : "settle") === 0) break;
    }
    if (initial && citadel) {
      separate("queue");
      for (let pass = 0; pass < 30; pass++) if (!separate("settle")) break;
      separate("queue");
    }
    if (citadel && !initial) {
      // Each additional pass stops at least one moving agent.
      while (separate("hold")) {}
    }
    avoiding = 0;
    for (let i = 0; i < count; i++) avoiding += moved[i];
  }
  // Search backwards into the entrance cell. Never insert a replacement
  // through its neighbour and let the solver kick the neighbour away.
  const arrivals: number[] = [];
  const queues = boxes.map(() => [] as number[]);
  function enterAt(i: number) {
    const t = targets[i];

    const { x, z, dx, dz } = t.guide;
    let best = -Infinity;
    for (let n = 0; n < (checkEntry ? 110 : 13); n++) {
      const lateral =
        !checkEntry || n < 11
          ? 0
          : Math.ceil(Math.floor(n / 11) / 2) *
            (Math.floor(n / 11) % 2 ? 1 : -1) *
            0.12;
      const back = checkEntry ? n % 11 : n;
      const u = x - 0.028 * back * dx + lateral * dz,
        v = z - 0.028 * back * dz - lateral * dx;
      if (checkEntry && !fits(t, u, v)) continue;
      let gap = Infinity;
      const cell = key(u, v);
      for (let k = cell - stride; k <= cell + stride; k += stride)
        for (let h = k - 1; h <= k + 1; h++)
          for (let j = heads[h]; j !== -1; j = links[j]) {
            if (j === i) continue;
            const b = targets[j];
            if (!b.hp) continue;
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
    if (checkEntry && best < 1.06 ** 2) return false;
    if (checkEntry) arrivals.push(i);
    t.hp = t.mutation.hp.stoneclaw;
    alive[t.path]++;
    t.prevX = t.x;
    t.prevZ = t.z;
    return true;
  }
  function requestSpawn(i: number) {
    const t = targets[i];
    t.daze = dazeState();
    t.grounded = true;
    t.previousDistance = t.distance;
    const queue = queues[targets[i].path];
    if (queue.length || !enterAt(i)) queue.push(i);
  }
  // Both combat and the end of a lap retire the old lifetime. A blocked
  // slot remains inactive until the entrance has room for its full radius.
  function replace(i: number) {
    const t = targets[i];
    t.hp = 0;
    t.id = ++serial;
    alive[t.path]--;
    t.distance = 0;
    agents[i].route.at(0, t.guide);
    requestSpawn(i);
  }
  const zone = armed ? seismicCombat(doc) : undefined;
  const combat = armed ? arcCombat(doc, targets, HZ, replace) : undefined;
  function step() {
    tick++;
    const time = tick / HZ;
    arrivals.length = 0;
    for (let i = 0; i < count; i++) {
      const a = agents[i],
        t = targets[i];
      if (!t.hp) continue;
      t.prevX = t.x;
      t.prevZ = t.z;
      t.previousDistance = t.distance;
      t.grounded = time >= t.daze.launch + t.daze.flight;
      if (t.daze.until > time) continue;
      const dx = t.x - t.guide.x,
        dz = t.z - t.guide.z;
      t.distance += a.speed / HZ;
      const sector =
        citadel && t.distance > t.length - 4 ? citadel.contact(t) : -1;
      const enter = citadel ? sector !== -1 : t.distance >= t.length;
      if (enter) {
        if (armed)
          citadel?.strike(sector, "stoneclaw", time, t.x, t.z, t.mutation);
        exits[t.path]++;
        t.distance = citadel ? 0 : t.distance - t.length;
        t.hp = 0;
        alive[t.path]--;
        t.id = ++serial;
      }
      a.route.at(t.distance, t.guide);
      // Preserve the previous sidestep and ease back towards the desired
      // curve as space opens up. Never carry it across a respawn.
      if (enter) {
        requestSpawn(i);
        if (!t.hp) continue;
      } else if (citadel && t.distance >= t.length) {
        citadel.closeGap(t, a.speed / HZ);
      } else {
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
    for (const queue of queues) {
      while (queue.length && enterAt(queue[0])) queue.shift();
    }
    settle(false);
    arrivals.length = 0;
    const waves = zone?.fronts(time, 1 / HZ);
    if (zone && waves?.length) {
      for (const t of targets) {
        if (
          !zone.hit(
            t,
            "walkers",
            waves,
            time,
            1 / HZ,
            t.prevX,
            t.prevZ,
            t.x,
            t.z,
          )
        )
          continue;
        if (!t.hp) replace(t.slot);
        else t.grounded = false;
      }
      if (arrivals.length) settle(false);
    }
    if (combat?.update(tick)) settle(false);
    arrivals.length = 0;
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
    alive.fill(0);
    for (const q of queues) q.length = 0;
    arrivals.length = 0;
    exits.fill(0);
    combat?.reset();
    zone?.reset();
    citadel?.reset();
    for (let i = 0; i < count; i++) {
      const a = agents[i],
        t = targets[i];
      alive[t.path]++;
      t.previousDistance = t.distance = t.start;
      t.daze = dazeState();
      t.grounded = true;
      t.id = i + 1;
      t.hp = t.mutation.hp.stoneclaw;
      a.route.at(t.start, t.guide);
      t.x = t.guide.x;
      t.z = t.guide.z;
      if (citadel) constrain(i);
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
    const distance =
      t.previousDistance + (t.distance - t.previousDistance) * alpha;
    a.route.at(distance, sample);
    shift.id = t.id;
    shift.x = t.prevX + (t.x - t.prevX) * alpha - sample.x;
    shift.z = t.prevZ + (t.z - t.prevZ) * alpha - sample.z;
    return distance;
  }
  // The same spatial index serves selection, with grid Z converted to
  // world units once. Ties resolve by lifetime ID, independent of rendering.
  type Walker = (typeof targets)[number];
  function nearest(x: number, gridZ: number, range: number) {
    return nearestWorld(x, gridZ * scaleZ, range);
  }
  function nearestWorld(
    x: number,
    z: number,
    range: number,
    exclude?: Walker,
    second?: Walker,
  ) {
    let best = range * range;
    let found: (typeof targets)[number] | undefined;
    const start = key(x, z);
    const r = Math.ceil(range / side) + 1;
    for (let row = -r; row <= r; row++)
      for (let col = -r; col <= r; col++) {
        const k = start + row * stride + col;
        if (k < 0 || k >= heads.length) continue;
        for (let i = heads[k]; i !== -1; i = links[i]) {
          const t = targets[i];
          if (
            !t.hp ||
            (exclude && !t.grounded) ||
            t === exclude ||
            t === second
          )
            continue;
          const d = (t.x - x) ** 2 + (t.z - z) ** 2;
          if (d < best || (d === best && (!found || t.id < found.id))) {
            found = t;
            best = d;
          }
        }
      }
    return found;
  }
  // Resolve all three recipients before replacing anyone. A replacement
  // cannot be hit by the bubble that killed its previous occupant.
  const group: Walker[] = [];
  function bubbleHit(primary: Walker, radius: number) {
    const { x, z } = primary;
    group.length = 0;
    group.push(primary);
    const second = nearestWorld(x, z, radius, primary);
    if (second) {
      group.push(second);
      const third = nearestWorld(x, z, radius, primary, second);
      if (third) group.push(third);
    }
    for (const t of group) t.hp--;
    let kills = 0;
    for (const t of group)
      if (!t.hp) {
        kills++;
        replace(t.slot);
      }
    if (kills) {
      settle(false);
      for (const i of arrivals) {
        const t = targets[i];
        t.prevX = t.x;
        t.prevZ = t.z;
      }
      arrivals.length = 0;
    }
    return { kills, damage: group.length };
  }
  return {
    citadel,
    nearestWorld,
    bubbleHit,
    targets,
    zone,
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
    get waiting() {
      return queues.reduce((n, q) => n + q.length, 0);
    },
    get checks() {
      return checks;
    },
    get avoiding() {
      return avoiding;
    },
  };
}
