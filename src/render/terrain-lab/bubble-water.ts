import { section } from "./shark-skin.js";
import * as T from "three";
import { attackRangeTiles } from "../../game/combat-balance.js";
import { terrainBlocksSight } from "../../game/defense-coverage.js";
import type { MapDocument } from "../../game/map-types.js";
import type { simulate } from "./shoal-simulation.js";
import type { Height } from "./shoal-paths.js";
import {
  GUN,
  gunTiers,
  boreAngle,
  deployment,
  type GunTier,
} from "./bubble-gun.js";
import {
  sharkNames,
  bank,
  resetSchool,
  pushShark,
  spaceSchool,
  lap,
  swim,
  type Shark,
} from "./shark-school.js";

type Crowd = ReturnType<typeof simulate>;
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
const sharkBounds = (e: Shark) => bubbleRadius + 0.75 * e.bodyLength;
const probes = ([1, 2, 3] as const).map((level) =>
  [0.05, 0.14, 0.24, 0.35, 0.46, 0.56, 0.65, 0.73, 0.803, 0.89].map((u) => {
    const { width, height } = section(level, u);
    return { u, r: Math.max(0.029, width, height) };
  }),
);
const head = new T.Vector3(),
  lateral = new T.Vector3(),
  back = new T.Vector3();
const vertical = new T.Vector3(0, 1, 0);
export function sharkContact(e: Shark, time: number, position: T.Vector3) {
  const length = e.bodyLength;
  for (const { u, r } of probes[e.mutation.level - 1]) {
    swim(e, time, u, head);
    if (head.distanceToSquared(position) <= (bubbleRadius + length * r) ** 2)
      return true;
  }
  // Cover the two wings of the hammer without inflating its entire head.
  if (e.mutation.level !== 2) return false;
  swim(e, time, 0.044, head);
  swim(e, time, 0.102, back).sub(head).normalize();
  lateral
    .crossVectors(vertical, back)
    .normalize()
    .applyAxisAngle(back, bank(e, time));
  const side = T.MathUtils.clamp(
    lateral.dot(back.subVectors(position, head)),
    -0.15 * length,
    0.15 * length,
  );
  head.addScaledVector(lateral, side);
  return (
    head.distanceToSquared(position) <= (bubbleRadius + length * 0.021) ** 2
  );
}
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
// moving with the intercept so tracking a swimming shark adds no steady lag.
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
    state.yaw = T.MathUtils.lerp(from.yaw, heading, t);
    state.pitch = T.MathUtils.lerp(from.pitch, next.pitch, t);
    state.speed = T.MathUtils.lerp(from.speed, next.speed, t);
    state.load = T.MathUtils.lerp(from.load, next.load, t);
    return state;
  }
  return { reset, step, state };
}

export function bubbles(
  sharks: Shark[],
  pivot: T.Vector3,
  doc: MapDocument,
  height: Height,
  onDeath?: (shark: Shark, time: number) => void,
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
    kills: 0,
    damage: 0,
    surfaced: 0,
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
    }),
  );
  const mark = new T.Vector3(),
    goal = new T.Vector3(),
    point = new T.Vector3();
  const centres = sharks.map(() => new T.Vector3());
  let ceiling = 0;
  let previousTarget: Shark | number | undefined;
  const forward = new T.Vector3(),
    up = new T.Vector3();
  const waveTicks = WATER_HZ * waveSeconds;
  let spawning = true,
    walker: Crowd["targets"][number] | undefined,
    walkerId = 0;
  let tick = 0,
    aimedShark: Shark | undefined,
    phase = 0;
  function reset() {
    tick = 0;
    moveTo(selected.level * WATER_HZ);
    drive.reset();
    previousTarget = undefined;
    phase = 0;
    aimedShark = undefined;
    walker = undefined;
    spawning = true;
    stats.splashHits =
      stats.groundShots =
      stats.groundHits =
      stats.groundKills =
        0;

    stats.shots = stats.hits = stats.kills = stats.damage = stats.surfaced = 0;
    resetSchool(sharks);
    for (const b of pool) {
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
  function track(time: number, crowd?: Crowd) {
    spawning = tick % (waveTicks * 2) < waveTicks;
    ceiling = 0;
    const zone = crowd?.zone;
    const waves = zone?.fronts(time, 1 / WATER_HZ);
    if (zone?.stats.sharks) spaceSchool(sharks, time, 1 / WATER_HZ);
    const rangeSq = attackRangeTiles("bubble_shotgun", tier.level) ** 2;
    let best = Infinity,
      choice: Shark | undefined;
    for (let i = 0; i < sharks.length; i++) {
      const e = sharks[i];
      const pass = lap(e, time);
      // A stun delays the next pass. Skip only
      // entries during the pause, never reset a surviving shark mid-route.
      if (e.lap !== pass) {
        if (e.hp && crowd?.citadel && crowd.zone) {
          swim(e, time, 0, point);
          crowd.citadel.strike(
            e.lane,
            "razoreel",
            time,
            point.x,
            point.z,
            e.mutation,
          );
        }
        e.lap = pass;
        e.hp = spawning ? e.mutation.hp.razoreel : 0;
        e.hit = -Infinity;
      }
      if (!e.hp) continue;
      swim(e, time, 0.5, centres[i]);
      if (zone && waves?.length) {
        pushShark(
          e,
          zone,
          waves,
          time,
          1 / WATER_HZ,
          centres[i],
          1 / gridZ,
          height,
        );
        if (!e.hp) {
          onDeath?.(e, time);
          continue;
        }
      }
      ceiling = Math.max(ceiling, centres[i].y + sharkBounds(e));
      if (distanceSq(centres[i]) > rangeSq || lap(e, time + lead) !== pass)
        continue;
      swim(e, time + lead, 0.32, mark);
      // Prefer the open bend, but consider the full radius on every tick.
      const score =
        (mark.x - pivot.x - 1.52) ** 2 + (mark.z - pivot.z - 1.13) ** 2;
      if (score < best && visible(centres[i])) {
        best = score;
        choice = e;
        goal.copy(mark);
      }
    }
    aimedShark = choice;
    if (choice) {
      walker = undefined;
      fire(time, lead);
      return;
    }
    // Scan the crowd only when a ground target needs replacing.
    if (
      !walker ||
      !walker.hp ||
      !walker.grounded ||
      walker.id !== walkerId ||
      distanceSq(walker) > rangeSq ||
      !visible(walker)
    ) {
      walker = undefined;
      if (!crowd) return;
      best = rangeSq;
      for (const t of crowd.targets) {
        if (!t.hp || !t.grounded) continue;
        const d = distanceSq(t);
        if (d <= best && visible(t)) {
          walker = t;
          best = d;
        }
      }
      walkerId = walker?.id ?? 0;
    }
    if (!walker) return;
    const flight = 0.3;
    const travel =
      Math.max(0, flight - Math.max(0, walker.daze.until - time)) *
      walker.speed;
    const x = walker.x + walker.guide.dx * travel;
    const z = walker.z + walker.guide.dz * travel;
    goal.set(x, height(x, z) + walker.elevation + walker.radius * 0.62, z);
    fire(time, flight);
  }
  function fire(time: number, flight: number) {
    const { barrels, burst } = tier;
    const { scale } = pose;
    const s = firingSolution(pivot, goal, scale, flight);
    const shotDistance = goal.distanceTo(pivot);
    const target = aimedShark ?? walkerId;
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
      scale * (aimedShark ? 0.65 : 1) * Math.min(1, 1.6 / shotDistance);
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
    }
  }
  function step(crowd?: Crowd) {
    const time = ++tick / WATER_HZ;
    // One second per upgrade. Reversing direction retraces the same stroke.
    moveTo(gearTick + Math.sign(selected.level * WATER_HZ - gearTick));
    crowd?.advance(time);
    track(time, crowd);
    if (!walker && !aimedShark) {
      drive.step(
        { yaw: aim.yaw, pitch: aim.pitch, speed: 0, load: 0 },
        previousTarget !== undefined,
      );
      previousTarget = undefined;
    }
    for (const b of pool) {
      if (!b.active) continue;
      const age = time - b.born;
      trajectory(b, age, b.position);
      // A low shot sheds its downward speed at the seabed and floats
      // back up from contact. Horizontal drag continues uninterrupted.
      const p = b.position;
      if (p.y < pivot.y || b.lift < Infinity) {
        const floor = height(p.x, p.z) + bubbleRadius + 0.001;
        if (b.lift === Infinity && p.y <= floor) b.lift = age;
        if (b.lift < Infinity) {
          const u = age - b.lift;
          p.y = floor + rise * (u - advanceFactor(u));
        }
      }
      if (b.ground && crowd) {
        if (
          p.y < pivot.y - 0.48 &&
          (b.lift < Infinity
            ? age > b.lift
            : rise + (b.velocity.y - rise) * Math.exp(-drag * age) > 0)
        ) {
          const victim = crowd.nearestWorld(p.x, p.z, 0.16);
          if (
            victim?.grounded &&
            (victim.x - p.x) ** 2 +
              (victim.z - p.z) ** 2 +
              (height(victim.x, victim.z) +
                victim.elevation +
                victim.radius * 0.62 -
                p.y) **
                2 <=
              (victim.radius + bubbleRadius) ** 2
          ) {
            // Just over two body widths also covers a row of three
            // when the first contact is at one end of the row.
            b.splash = victim.radius * 4.6;
            p.set(
              victim.x,
              height(victim.x, victim.z) +
                victim.elevation +
                victim.radius * 0.62,
              victim.z,
            );
            const { damage, kills } = crowd.bubbleHit(victim, b.splash);
            stats.hits++;
            stats.groundHits++;
            stats.splashHits += damage - 1;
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
      // rather than an oversized sphere around the shark's centre.
      if (
        b.ground ||
        b.position.y > ceiling ||
        rise + (b.velocity.y - rise) * Math.exp(-drag * age) <= 0
      )
        continue;
      for (let i = 0; i < sharks.length; i++) {
        const e = sharks[i];
        if (
          !e.hp ||
          centres[i].distanceToSquared(b.position) > sharkBounds(e) ** 2
        )
          continue;
        if (sharkContact(e, time, b.position)) {
          e.hp--;
          e.hit = time;
          stats.hits++;
          stats.damage++;
          if (!e.hp) {
            stats.kills++;
            onDeath?.(e, time);
          }
          b.active = false;
          b.ended = time;
          break;
        }
      }
    }
  }
  function targetKind() {
    if (walker?.hp && walker.id === walkerId) return "Stoneclaw";
    if (aimedShark?.hp) return sharkNames[aimedShark.mutation.level - 1];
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
