import * as T from "three";
import { GUN, gunTiers, type GunTier } from "./bubble-gun.js";
import { EEL_HP, lap, swim, type Eel } from "./razor-school.js";

// Habitat motes reach y=6 + .22 of drift. Leave a clear column above.
export const SURFACE_Y = 9;
const maxBurst = gunTiers[2].burst;
const firingTicks = 48,
  pauseTicks = 4;
export const WATER_HZ = 60;
const drag = 3.1,
  rise = 2.2,
  lead = 0.55;
const advanceFactor = (t: number) => -Math.expm1(-drag * t) / drag;
export const bubbleRadius = 0.032;
type Flight = { origin: T.Vector3; velocity: T.Vector3 };
// Closed form for dv/dt = drag * (terminal velocity - v).
export function trajectory(b: Flight, age: number, out: T.Vector3) {
  const f = advanceFactor(age);
  out.copy(b.origin).addScaledVector(b.velocity, f);
  out.y += rise * (age - f);
  return out;
}
function firingSolution(pivot: T.Vector3, target: T.Vector3, scale: number) {
  const f = advanceFactor(lead);
  const x = target.x - pivot.x,
    z = target.z - pivot.z;
  const up = target.y - pivot.y - rise * (lead - f);
  const d = Math.hypot(x, z, up);
  // Aim down the centre of the six bores.
  return {
    yaw: Math.atan2(x, z),
    pitch: -Math.atan2(up, Math.hypot(x, z)),
    speed: (d - GUN.muzzle * scale) / f,
  };
}

export function bubbles(eels: Eel[], pivot: T.Vector3) {
  let tier: GunTier = gunTiers[2];
  const aim = { yaw: 0.92, pitch: 0.42, spin: 0 };
  const stats = { shots: 0, hits: 0, kills: 0, damage: 0, surfaced: 0 };
  // Six seconds at full cadence, including surface ripples.
  const pool = Array.from(
    {
      length: Math.ceil((6 * WATER_HZ) / (firingTicks + pauseTicks)) * maxBurst,
    },
    () => ({
      origin: new T.Vector3(),
      velocity: new T.Vector3(),
      position: new T.Vector3(),
      born: -Infinity,
      ended: -Infinity,
      active: false,
      surface: false,
    }),
  );
  const mark = new T.Vector3(),
    goal = new T.Vector3(),
    point = new T.Vector3();
  const centres = eels.map(() => new T.Vector3());
  let ceiling = 0;
  const forward = new T.Vector3(),
    up = new T.Vector3();
  let tick = 0,
    lock: Eel | undefined,
    phase = 0;
  function reset() {
    tick = 0;
    phase = 0;
    lock = undefined;

    Object.assign(aim, { yaw: 0.92, pitch: 0.42, spin: 0 });
    stats.shots = stats.hits = stats.kills = stats.damage = stats.surfaced = 0;
    for (const e of eels) {
      e.hp = EEL_HP;
      e.lap = 0;
      e.hit = -Infinity;
    }
    for (const b of pool) {
      b.active = false;
      b.born = b.ended = -Infinity;
    }
  }
  function track(time: number) {
    ceiling = 0;
    // Lower tiers follow the same eel farther around the bend to finish a kill.
    const sustained = tier.level < 3;
    const focusBonus = sustained ? 5 : 2;
    let best = Infinity,
      choice: Eel | undefined;
    for (let i = 0; i < eels.length; i++) {
      const e = eels[i];
      const pass = lap(e, time);
      if (e.lap !== pass) {
        e.lap = pass;
        e.hp = EEL_HP;
        e.hit = -Infinity;
      }
      if (!e.hp) continue;
      swim(e, time, 0.5, centres[i]);
      ceiling = Math.max(ceiling, centres[i].y + 0.46);
      if (lap(e, time + lead) !== pass) continue;
      swim(e, time + lead, 0.32, mark);
      // Select the clear firing sector facing the bend, away from the coil.
      const x = mark.x - pivot.x,
        z = mark.z - pivot.z;
      if (
        z < 0.79 ||
        z > (sustained ? 2.2 : 1.65) ||
        x < -0.22 ||
        x > 2.28 ||
        mark.y < pivot.y - 0.38
      )
        continue;
      const score =
        (x - 1.52) ** 2 + (z - 1.13) ** 2 - (e === lock ? focusBonus : 0);
      if (score < best) {
        best = score;
        choice = e;
        goal.copy(mark);
      }
    }
    lock = choice;
    if (!choice) return;
    const { barrels, burst, scale } = tier;
    const s = firingSolution(pivot, goal, scale);
    aim.yaw += T.MathUtils.clamp(s.yaw - aim.yaw, -0.094, 0.094);
    aim.pitch += T.MathUtils.clamp(s.pitch - aim.pitch, -0.046, 0.046);
    // Hold the trigger during large pitch corrections so the next
    // round's higher pressure cannot drive it into the seabed.
    if (Math.abs(s.pitch - aim.pitch) > 0.035) return;
    const index = phase;
    phase = (phase + 1) % (firingTicks + pauseTicks);
    aim.spin = (phase * 2 * Math.PI) / (firingTicks + pauseTicks);
    if (index >= firingTicks) return;
    const count =
      Math.floor(((index + 1) * burst) / firingTicks) -
      Math.floor((index * burst) / firingTicks);
    const sin = Math.sin(aim.yaw),
      cos = Math.cos(aim.yaw);
    const cp = Math.cos(aim.pitch),
      sp = Math.sin(aim.pitch);
    forward.set(sin * cp, -sp, cos * cp);
    up.set(sin * sp, cp, cos * sp);
    for (let j = 0; j < count; j++) {
      const b = pool[stats.shots % pool.length];
      const angle =
        aim.spin +
        (((index + Math.floor((j * barrels) / count)) % barrels) *
          2 *
          Math.PI) /
          barrels;
      const side = -GUN.bore * scale * Math.sin(angle);
      b.origin
        .copy(pivot)
        .addScaledVector(forward, GUN.muzzle * scale)
        .addScaledVector(up, GUN.bore * scale * Math.cos(angle));
      b.origin.x += cos * side;
      b.origin.z -= sin * side;
      // Independent pressure and dispersion per bore, no homing.
      const yaw = aim.yaw + 0.06 * scale * Math.sin(stats.shots * 4.61);
      const pitch = aim.pitch + 0.039 * scale * Math.cos(stats.shots * 2.33);
      const speed =
        s.speed * (1 + 0.045 * scale * Math.sin(stats.shots * 1.73));
      b.velocity
        .set(
          Math.sin(yaw) * Math.cos(pitch),
          -Math.sin(pitch),
          Math.cos(yaw) * Math.cos(pitch),
        )
        .multiplyScalar(speed);
      b.born = time;
      b.active = true;
      b.surface = false;
      b.ended = -Infinity;
      stats.shots++;
    }
  }
  function step() {
    const time = ++tick / WATER_HZ;
    track(time);
    for (const b of pool) {
      if (!b.active) continue;
      const age = time - b.born;
      trajectory(b, age, b.position);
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
      if (
        b.position.y > ceiling ||
        rise + (b.velocity.y - rise) * Math.exp(-drag * age) <= 0
      )
        continue;
      for (let i = 0; i < eels.length; i++) {
        const e = eels[i];
        if (!e.hp || centres[i].distanceToSquared(b.position) > 0.46 ** 2)
          continue;
        for (let j = 0; j < 7; j++) {
          const u = (j + 0.5) / 7;
          swim(e, time, u, point);
          if (
            point.distanceToSquared(b.position) >
            (bubbleRadius + 0.05 * (1 - 0.75 * u)) ** 2
          )
            continue;
          e.hp--;
          e.hit = time;
          stats.hits++;
          stats.damage++;
          if (!e.hp) stats.kills++;
          b.active = false;
          b.ended = time;
          break;
        }
        if (!b.active) break;
      }
    }
  }
  function advance(time: number) {
    const end = Math.floor(time * WATER_HZ + 1e-8);
    if (end < tick) reset();
    while (tick < end) step();
  }
  return {
    reset,
    get target() {
      return lock && lock.hp > 0 ? goal : undefined;
    },
    get tier() {
      return tier;
    },
    select(next: GunTier) {
      tier = next;
    },
    advance,
    pool,
    stats,
    aim,
  };
}
export type BubbleFire = ReturnType<typeof bubbles>;
