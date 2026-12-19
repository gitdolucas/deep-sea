import * as T from "three";
import { attackRangeTiles } from "../../game/combat-balance.js";
import { terrainBlocksSight } from "../../game/defense-coverage.js";
import type { MapDocument } from "../../game/map-types.js";
import {
  BUBBLE_DAMAGE,
  applyBubbleDamage,
  type simulate,
} from "./shoal-simulation.js";
import type { Height } from "./shoal-paths.js";
import {
  GUN,
  gunTiers,
  boreAngle,
  deployment,
  type GunTier,
} from "./bubble-gun.js";
import {
  EEL_HP,
  EEL_SCALE,
  resetSchool,
  pushEel,
  spaceSchool,
  lap,
  recovery,
  swim,
  type Eel,
} from "./razor-school.js";

type Crowd = ReturnType<typeof simulate>;
type Walker = Crowd["targets"][number];
type Target = Eel | Walker;
const waveSeconds = 10;
// Habitat motes reach y=6 + .22 of drift. Leave a clear column above.
export const SURFACE_Y = 9;
const maxBurst = gunTiers[2].burst;
// Spread the same damage budget over the whole rotor cycle.
const cycleTicks = 52;
export const WATER_HZ = 60;
const drag = 3.1,
  rise = 2.2,
  lead = 0.55;
const advanceFactor = (t: number) => -Math.expm1(-drag * t) / drag;
export const bubbleRadius = 0.032;
const eelBounds = bubbleRadius + 0.43 * EEL_SCALE;
type Flight = { origin: T.Vector3; velocity: T.Vector3 };
// Closed form for dv/dt = drag * (terminal velocity - v).
export function trajectory(b: Flight, age: number, out: T.Vector3) {
  const f = advanceFactor(age);
  out.copy(b.origin).addScaledVector(b.velocity, f);
  out.y += rise * (age - f);
  return out;
}
function firingSolution(
  pivot: T.Vector3,
  target: T.Vector3,
  scale: number,
  flight: number,
) {
  const f = advanceFactor(flight);
  const x = target.x - pivot.x,
    z = target.z - pivot.z;
  const up = target.y - pivot.y - rise * (flight - f);
  const d = Math.hypot(x, z, up);
  // Aim down the centre of the six bores.
  return {
    yaw: Math.atan2(x, z),
    pitch: -Math.atan2(up, Math.hypot(x, z)),
    speed: (d - GUN.muzzle * scale) / f,
  };
}

// Blend target changes at simulation frequency. The destination keeps
// moving with the intercept so tracking a swimming eel adds no steady lag.
export function gunDrive() {
  const initial = { yaw: 0.92, pitch: 0.42, speed: 0, load: 0 };
  const from = { ...initial };
  const state = { ...initial, spin: 0 };
  let elapsed = 0,
    duration = 0,
    heading = initial.yaw;
  function shortest(turn: number) {
    return Math.atan2(Math.sin(turn), Math.cos(turn));
  }
  function reset() {
    Object.assign(state, initial);
    state.spin = 0;
    elapsed = duration = 0;
    heading = initial.yaw;
  }
  function step(next: typeof initial, changed: boolean) {
    if (changed) {
      Object.assign(from, state);
      elapsed = 0;
      heading = state.yaw;
      // Longer travel needs more time. Use a shared interval for swivel,
      // elevation, outlet speed and intake so they settle together.
      duration = Math.max(
        0.16,
        Math.abs(shortest(next.yaw - heading)) / 3.6,
        Math.abs(next.pitch - state.pitch) / 2.2,
        Math.abs(next.speed - state.speed) / 30,
      );
    }
    elapsed += 1 / WATER_HZ;
    const t =
      elapsed >= duration ? 1 : T.MathUtils.smoothstep(elapsed, 0, duration);
    // Unwrap the moving destination so crossing ±π cannot flip a turn.
    heading += shortest(next.yaw - heading);
    // A new shock can move the intercept even with the same target.
    const limit = T.MathUtils.clamp;
    state.yaw += limit(
      T.MathUtils.lerp(from.yaw, heading, t) - state.yaw,
      -0.095,
      0.095,
    );
    state.pitch += limit(
      T.MathUtils.lerp(from.pitch, next.pitch, t) - state.pitch,
      -0.048,
      0.048,
    );
    state.speed += limit(
      T.MathUtils.lerp(from.speed, next.speed, t) - state.speed,
      -0.95,
      0.95,
    );
    state.load = T.MathUtils.lerp(from.load, next.load, t);
    return state;
  }
  return { reset, step, state };
}

export function bubbles(
  eels: Eel[],
  pivot: T.Vector3,
  doc: MapDocument,
  height: Height,
  wave?: { gun: boolean; arrivals: number[]; hp: number },
) {
  const gridZ = doc.gridSize[1] / doc.gridSize[0];
  const origin: [number, number] = [pivot.x, pivot.z * gridZ];
  const tile: [number, number] = [0, 0];
  let selected: GunTier = gunTiers[2];
  let gearTick = selected.level * WATER_HZ;
  let pose = deployment(selected.level);
  let tier = pose.tier;
  function moveTo(nextTick: number) {
    if (gearTick === nextTick) return;
    gearTick = nextTick;
    pose = deployment(gearTick / WATER_HZ);
    if (pose.tier !== tier) previousTarget = undefined;
    tier = pose.tier;
  }
  const drive = gunDrive();
  const aim = drive.state;
  const stats = {
    shots: 0,
    hits: 0,
    stunnedHits: 0,
    kills: 0,
    damage: 0,
    surfaced: 0,
    earlySwitches: 0,
    groundShots: 0,
    groundHits: 0,
    splashHits: 0,
    groundKills: 0,
  };
  // Six seconds at full cadence, including surface ripples.
  const pool = Array.from(
    {
      length: Math.ceil((6 * WATER_HZ) / cycleTicks) * maxBurst,
    },
    () => ({
      origin: new T.Vector3(),
      velocity: new T.Vector3(),
      position: new T.Vector3(),
      born: -Infinity,
      ended: -Infinity,
      ground: false,
      splash: 0,
      lift: Infinity,
      active: false,
      surface: false,
      intended: undefined as Target | undefined,
      lifetime: 0,
      pulse: 0,
      due: 0,
      delay: 0,
    }),
  );
  const mark = new T.Vector3(),
    goal = new T.Vector3(),
    point = new T.Vector3();
  const pending = new Map<Target, number>();
  const splash = new Map<Walker, number>();
  const predicted = new T.Vector3();
  const centres = eels.map(() => new T.Vector3());
  let ceiling = 0;
  let previousTarget: Eel | number | undefined;
  const forward = new T.Vector3(),
    up = new T.Vector3();
  const waveTicks = WATER_HZ * waveSeconds;
  let spawning = true,
    walker: Crowd["targets"][number] | undefined,
    walkerId = 0;
  let tick = 0,
    aimedEel: Eel | undefined,
    phase = 0;
  function reset() {
    tick = 0;
    moveTo(selected.level * WATER_HZ);
    drive.reset();
    previousTarget = undefined;
    phase = 0;
    aimedEel = undefined;
    walker = undefined;
    spawning = true;
    pending.clear();
    splash.clear();
    stats.earlySwitches = 0;
    stats.stunnedHits =
      stats.splashHits =
      stats.groundShots =
      stats.groundHits =
      stats.groundKills =
        0;

    stats.shots = stats.hits = stats.kills = stats.damage = stats.surfaced = 0;
    resetSchool(eels);
    if (wave)
      eels.forEach((e, i) => {
        e.start = 0;
        e.hp = 0;
        e.delay = wave.arrivals[i] / WATER_HZ;
      });
    for (const b of pool) {
      b.intended = undefined;
      b.active = false;
      b.born = b.ended = -Infinity;
    }
  }
  function distanceSq(t: { x: number; z: number }) {
    return (t.x - pivot.x) ** 2 + ((t.z - pivot.z) * gridZ) ** 2;
  }
  function visible(t: { x: number; z: number }) {
    tile[0] = t.x;
    tile[1] = t.z * gridZ;
    return !terrainBlocksSight(doc.terrain, origin, tile);
  }
  function intersectsEel(e: Eel, at: number, position: T.Vector3) {
    for (let j = 0; j < 7; j++) {
      const u = (j + 0.5) / 7;
      swim(e, at, u, point);
      if (
        point.distanceToSquared(position) <=
        (bubbleRadius + EEL_SCALE * 0.05 * (1 - 0.75 * u)) ** 2
      )
        return true;
    }
    return false;
  }

  // Same ballistic path for previews and live shots. Keep the projected
  // seabed contact local, so it cannot change the real shot.
  function advanceBubble(b: Flight, age: number, lift: number, p: T.Vector3) {
    trajectory(b, age, p);
    if (p.y < pivot.y || lift < Infinity) {
      const floor = height(p.x, p.z) + bubbleRadius + 0.001;
      if (lift === Infinity && p.y <= floor) lift = age;
      if (lift < Infinity) {
        const u = age - lift;
        p.y = floor + rise * (u - advanceFactor(u));
      }
    }
    return lift;
  }
  function rising(b: Flight, age: number) {
    return rise + (b.velocity.y - rise) * Math.exp(-drag * age) > 0;
  }

  function walkerTravel(t: Walker, time: number, flight: number) {
    return Math.max(0, flight - Math.max(0, t.daze.until - time)) * t.speed;
  }

  // Only project newly launched bubbles. Include spread, rotation while
  // switching targets, and the rising part of the shot near interception.
  function impactTick(b: Flight, target: Target, flight: number) {
    let lift = Infinity;
    const end = Math.ceil((flight + 0.14) * WATER_HZ);
    for (let k = 0; k <= end; k++) {
      const age = k / WATER_HZ;
      lift = advanceBubble(b, age, lift, predicted);
      if ("lap" in target) {
        if (!rising(b, age)) continue;
        const at = (tick + k) / WATER_HZ;
        if (lap(target, at) !== target.lap) break;
        swim(target, at, 0.5, point);
        if (
          point.distanceToSquared(predicted) <= eelBounds ** 2 &&
          intersectsEel(target, at, predicted)
        )
          return tick + k;
      } else {
        if (
          predicted.y >= pivot.y - 0.48 ||
          !(lift < Infinity ? age > lift : rising(b, age))
        )
          continue;
        const travel = walkerTravel(target, tick / WATER_HZ, age);
        const x = target.x + target.guide.dx * travel,
          z = target.z + target.guide.dz * travel;
        if (
          (x - predicted.x) ** 2 +
            (z - predicted.z) ** 2 +
            (height(x, z) + target.radius * 0.62 - predicted.y) ** 2 <=
          (target.radius + bubbleRadius) ** 2
        )
          return tick + k;
      }
    }
    return 0;
  }
  function covered(target: Target) {
    return (pending.get(target) ?? 0) >= target.hp;
  }
  // Rebuild from live projectiles. Hits on other bodies, missed windows,
  // new lives and seismic impulses all invalidate the old prediction.
  function forecast(crowd?: Crowd) {
    pending.clear();
    splash.clear();
    for (const b of pool) {
      const t = b.intended;
      if (!t || !b.active || b.due < tick || !t.hp || b.pulse !== t.daze.pulse)
        continue;
      if ("lap" in t) {
        if (b.lifetime !== t.lap || Math.abs(t.delay - b.delay) > 0.03)
          continue;
        pending.set(t, (pending.get(t) ?? 0) + BUBBLE_DAMAGE);
      } else if (t.id === b.lifetime && t.grounded) {
        splash.set(t, (splash.get(t) ?? 0) + BUBBLE_DAMAGE);
      }
    }
    if (crowd)
      for (const [primary, damage] of splash) {
        for (const t of crowd.bubbleGroup(primary, primary.radius * 4.6))
          pending.set(t, (pending.get(t) ?? 0) + damage);
      }
  }
  function track(time: number, crowd?: Crowd) {
    spawning = tick % (waveTicks * 2) < waveTicks;
    ceiling = 0;
    const zone = crowd?.zone;
    const waves = zone?.fronts(time, 1 / WATER_HZ);
    if (!wave && zone?.stats.eels) spaceSchool(eels, time, 1 / WATER_HZ);
    const rangeSq = attackRangeTiles("bubble_shotgun", tier.level) ** 2;
    let best = Infinity,
      choice: Eel | undefined;
    for (let i = 0; i < eels.length; i++) {
      const e = eels[i];
      if (wave) {
        if (tick === wave.arrivals[i]) e.hp = wave.hp;
        if (!e.hp) continue;
      }
      const pass = lap(e, time);
      // A stun delays the next pass. Skip only
      // entries during the pause, never reset a surviving eel mid-route.
      if (e.lap !== pass) {
        if (e.hp && crowd?.citadel && (wave || crowd.zone)) {
          swim(e, time, 0, point);
          crowd.citadel.strike(e.lane, "razoreel", time, point.x, point.z);
        }
        e.lap = pass;
        e.hp = !wave && spawning ? EEL_HP : 0;
        e.hit = -Infinity;
      }
      if (!e.hp) continue;
      swim(e, time, 0.5, centres[i]);
      if (zone && waves?.length) {
        pushEel(
          e,
          zone,
          waves,
          time,
          1 / WATER_HZ,
          centres[i],
          1 / gridZ,
          height,
        );
        if (!e.hp) continue;
      }
      ceiling = Math.max(ceiling, centres[i].y + eelBounds);
    }
    if (wave && !wave.gun) return;
    forecast(crowd);
    const current = aimedEel ?? walker;
    const switching = current && current.hp && covered(current);
    for (let i = 0; i < eels.length; i++) {
      const e = eels[i];
      if (!e.hp || distanceSq(centres[i]) > rangeSq || covered(e)) continue;
      const pass = e.lap;
      const displaced = time < e.daze.until + recovery;
      if (lap(e, time + lead) !== pass) continue;
      swim(e, time + lead, 0.32, mark);
      // Prefer a swimmer the barrel can reach before it wakes. Keep
      // tracking its moving spine through the return, including the echo.
      let score: number;
      if (displaced) {
        const turn = Math.atan2(mark.x - pivot.x, mark.z - pivot.z) - aim.yaw;
        const yawCost = 1 - Math.cos(turn);
        const settled =
          time + lead + Math.sqrt(2 * yawCost) / 3.6 < e.daze.until;
        score =
          (settled ? -5 : -1) +
          (0.4 * distanceSq(mark)) / rangeSq +
          0.7 * yawCost -
          (e === aimedEel ? 0.4 : 0);
      } else {
        // Keep passing schools exposed on the open bend.
        score = (mark.x - pivot.x - 1.52) ** 2 + (mark.z - pivot.z - 1.13) ** 2;
      }
      if (score < best && visible(centres[i])) {
        best = score;
        choice = e;
        goal.copy(mark);
      }
    }
    aimedEel = choice;
    if (choice) {
      walker = undefined;
      if (switching) stats.earlySwitches++;
      fire(time, lead);
      return;
    }
    // Scan the crowd only when a ground target needs replacing.
    if (
      !walker ||
      !walker.hp ||
      !walker.grounded ||
      covered(walker) ||
      walker.id !== walkerId ||
      distanceSq(walker) > rangeSq ||
      !visible(walker)
    ) {
      walker = undefined;
      if (!crowd) return;
      best = rangeSq;
      for (const t of crowd.targets) {
        if (!t.hp || !t.grounded || covered(t)) continue;
        const d = distanceSq(t);
        if (d <= best && visible(t)) {
          walker = t;
          best = d;
        }
      }
      walkerId = walker?.id ?? 0;
    }
    if (!walker) return;
    if (switching) stats.earlySwitches++;
    const flight = 0.3;
    const travel = walkerTravel(walker, time, flight);
    const x = walker.x + walker.guide.dx * travel;
    const z = walker.z + walker.guide.dz * travel;
    goal.set(x, height(x, z) + walker.radius * 0.62, z);
    fire(time, flight);
  }
  function fire(time: number, flight: number) {
    const { barrels, burst } = tier;
    const { scale } = pose;
    const s = firingSolution(pivot, goal, scale, flight);
    const shotDistance = goal.distanceTo(pivot);
    const victim = aimedEel ?? walker!;
    const target = aimedEel ?? walkerId;
    drive.step(
      {
        ...s,
        load: Math.min(
          1,
          shotDistance / attackRangeTiles("bubble_shotgun", tier.level),
        ),
      },
      previousTarget !== target,
    );
    previousTarget = target;
    const index = phase;
    phase = (phase + 1) % cycleTicks;
    aim.spin = (phase * 2 * Math.PI) / cycleTicks;
    const count =
      Math.floor(((index + 1) * burst) / cycleTicks) -
      Math.floor((index * burst) / cycleTicks);
    // Narrow the stream against smaller swimming bodies. Ground fire keeps
    // its original spread, and both use the same distance falloff.
    const spread =
      scale * (aimedEel ? 0.65 : 1) * Math.min(1, 1.6 / shotDistance);
    const sin = Math.sin(aim.yaw),
      cos = Math.cos(aim.yaw);
    const cp = Math.cos(aim.pitch),
      sp = Math.sin(aim.pitch);
    forward.set(sin * cp, -sp, cos * cp);
    up.set(sin * sp, cp, cos * sp);
    for (let j = 0; j < count; j++) {
      const b = pool[stats.shots % pool.length];
      const slot = (index + Math.floor((j * barrels) / count)) % barrels;
      const angle = aim.spin + boreAngle(slot, pose);
      const side = -GUN.bore * scale * Math.sin(angle);
      b.origin
        .copy(pivot)
        .addScaledVector(forward, GUN.muzzle * scale)
        .addScaledVector(up, GUN.bore * scale * Math.cos(angle));
      b.origin.x += cos * side;
      b.origin.z -= sin * side;
      // Independent pressure and dispersion per bore, no homing.
      const yaw = aim.yaw + 0.06 * spread * Math.sin(stats.shots * 4.61);
      const pitch = aim.pitch + 0.039 * spread * Math.cos(stats.shots * 2.33);
      const speed =
        aim.speed * (1 + 0.045 * spread * Math.sin(stats.shots * 1.73));
      b.velocity
        .set(
          Math.sin(yaw) * Math.cos(pitch),
          -Math.sin(pitch),
          Math.cos(yaw) * Math.cos(pitch),
        )
        .multiplyScalar(speed);
      b.born = time;
      b.active = true;
      b.splash = 0;
      b.ground = !!walker;
      b.lift = Infinity;
      if (b.ground) stats.groundShots++;
      b.surface = false;
      b.ended = -Infinity;
      stats.shots++;
      b.due = impactTick(b, victim, flight);
      b.intended = b.due ? victim : undefined;
      if (b.due) {
        b.pulse = victim.daze.pulse;
        b.lifetime = "lap" in victim ? victim.lap : victim.id;
        b.delay = "lap" in victim ? victim.delay : 0;
        pending.set(victim, (pending.get(victim) ?? 0) + BUBBLE_DAMAGE);
        if (covered(victim)) break;
      }
    }
  }
  function step(crowd?: Crowd) {
    const time = ++tick / WATER_HZ;
    // One second per upgrade. Reversing direction retraces the same stroke.
    moveTo(gearTick + Math.sign(selected.level * WATER_HZ - gearTick));
    crowd?.advance(time);
    track(time, crowd);
    if (!walker && !aimedEel) {
      drive.step(
        { yaw: aim.yaw, pitch: aim.pitch, speed: 0, load: 0 },
        previousTarget !== undefined,
      );
      previousTarget = undefined;
    }
    for (const b of pool) {
      if (!b.active) continue;
      const age = time - b.born;
      const p = b.position;
      b.lift = advanceBubble(b, age, b.lift, p);
      if (b.ground && crowd) {
        if (
          p.y < pivot.y - 0.48 &&
          (b.lift < Infinity ? age > b.lift : rising(b, age))
        ) {
          const victim = crowd.nearestWorld(p.x, p.z, 0.16);
          if (
            victim?.grounded &&
            (victim.x - p.x) ** 2 +
              (victim.z - p.z) ** 2 +
              (height(victim.x, victim.z) + victim.radius * 0.62 - p.y) ** 2 <=
              (victim.radius + bubbleRadius) ** 2
          ) {
            // Just over two body widths also covers a row of three
            // when the first contact is at one end of the row.
            b.splash = victim.radius * 4.6;
            p.set(
              victim.x,
              height(victim.x, victim.z) + victim.radius * 0.62,
              victim.z,
            );
            const { damage, kills, splashHits } = crowd.bubbleHit(
              victim,
              b.splash,
            );
            stats.hits++;
            stats.groundHits++;
            stats.splashHits += splashHits;
            stats.damage += damage;
            stats.kills += kills;
            stats.groundKills += kills;
            b.active = false;
            b.ended = time;
            continue;
          }
        }
      }
      if (b.position.y >= SURFACE_Y) {
        b.position.y = SURFACE_Y;
        b.surface = true;
        b.active = false;
        b.ended = time;
        stats.surfaced++;
        continue;
      }
      // Only rising bubbles can land a hit. Test the articulated length
      // rather than an oversized sphere around the eel's centre.
      if (b.ground || b.position.y > ceiling || !rising(b, age)) continue;
      for (let i = 0; i < eels.length; i++) {
        const e = eels[i];
        if (!e.hp || centres[i].distanceToSquared(b.position) > eelBounds ** 2)
          continue;
        if (intersectsEel(e, time, p)) {
          if (time < e.daze.until) stats.stunnedHits++;
          stats.damage += applyBubbleDamage(e);
          e.hit = time;
          stats.hits++;
          if (!e.hp) stats.kills++;
          b.active = false;
          b.ended = time;
          break;
        }
      }
    }
  }
  function targetKind() {
    if (walker?.hp && walker.id === walkerId) return "Stoneclaw";
    if (aimedEel?.hp) return "Razor Eel";
    return undefined;
  }
  function advance(time: number, crowd?: Crowd) {
    const end = Math.floor(time * WATER_HZ + 1e-8);
    if (end < tick) reset();
    while (tick < end) step(crowd);
    crowd?.advance(time);
  }
  return {
    reset,
    get spawning() {
      return spawning;
    },
    get remaining() {
      return Math.ceil((waveTicks - (tick % waveTicks)) / WATER_HZ);
    },
    get awaitingImpact() {
      return !aimedEel && !walker && pending.size > 0;
    },
    get targetWalker() {
      return walker;
    },
    get targetEel() {
      return aimedEel;
    },
    get targetKind() {
      return targetKind();
    },
    get intakeLoad() {
      return aim.load;
    },
    get tier() {
      return tier;
    },
    get pose() {
      return pose;
    },
    get selected() {
      return selected;
    },
    select(next: GunTier) {
      selected = next;
    },
    advance,
    pool,
    stats,
    aim,
  };
}
export type BubbleFire = ReturnType<typeof bubbles>;
