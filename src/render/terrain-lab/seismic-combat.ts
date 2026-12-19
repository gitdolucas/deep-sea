import { VIBRATION_PULSE } from "../../game/combat-balance.js";
import type { MapDocument } from "../../game/map-types.js";
import type { DefenseSnapshot } from "../../game/types.js";
import {
  vibrationWaveContact,
  vibrationWavesInTick,
  type VibrationWave,
} from "../../game/vibration-pulses.js";
import { foot, radius } from "./seismic-bed.js";
import { pressDrive } from "./seismic-levels.js";

export type SeismicFront = VibrationWave & { power: number };
export function dazeState() {
  return {
    pulse: -1,
    start: -Infinity,
    launch: -Infinity,
    until: -Infinity,
    flight: 0,
    power: 0,
  };
}
export type Daze = ReturnType<typeof dazeState>;
export function airHeight(d: Daze, time: number) {
  const age = time - d.launch;
  if (age <= 0 || age >= d.flight) return 0;
  const t = age / d.flight;
  return d.power * (d.pulse % 2 === 0 ? 0.25 : 0.14) * 4 * t * (1 - t);
}
export function stunWeight(d: Daze, time: number) {
  if (time <= d.start || time >= d.until + 0.24) return 0;
  const t = Math.min(
    1,
    (time - d.start) / 0.12,
    (d.until + 0.24 - time) / 0.24,
  );
  return t * t * (3 - 2 * t);
}

export function seismicCombat(doc: MapDocument, site: typeof foot = foot) {
  const drive = pressDrive();
  const scale = doc.gridSize[1] / doc.gridSize[0];
  const towers: DefenseSnapshot[] = [
    {
      id: "press",
      type: "vibration_zone",
      level: 3,
      position: site,
      targetMode: "first",
    },
  ];
  const from: [number, number] = [0, 0],
    to: [number, number] = [0, 0];
  const stats = { walkers: 0, eels: 0, damage: 0, kills: 0 };
  function reset() {
    drive.reset();
    stats.walkers = stats.eels = stats.damage = stats.kills = 0;
  }
  function fronts(time: number, dt: number) {
    const { level, power } = drive.wave(time);
    towers[0].level = level;
    return vibrationWavesInTick(towers, time - dt, dt, doc.terrain).map(
      (wave) => ({ ...wave, power }),
    );
  }
  function hit(
    target: { id: number; daze: Daze; hp: number },
    kind: "walkers" | "eels",
    waves: SeismicFront[],
    time: number,
    dt: number,
    x0: number,
    z0: number,
    x: number,
    z: number,
  ) {
    if (
      !target.hp ||
      Math.abs(x - site[0]) > radius + 0.2 ||
      Math.abs(z * scale - site[1]) > radius + 0.2
    )
      return false;
    const d = target.daze;
    from[0] = x0;
    from[1] = z0 * scale;
    to[0] = x;
    to[1] = z * scale;
    for (const wave of waves) {
      const pulse = wave.cycle * 2 + wave.echo;
      if (d.pulse >= pulse) continue;
      const contact = vibrationWaveContact(wave, from, to, 0, dt);
      if (contact === undefined) continue;
      const at = time - dt + contact;
      if (d.until <= at) d.start = at;
      d.pulse = pulse;
      d.launch = at;
      d.power = wave.power;
      d.flight = (wave.echo ? 0.3 : 0.42) * Math.sqrt(d.power);
      // Stun spans both rings. Even an outer-rim hit must allow a landing.
      // One deterministic extra second at most, shared by both fronts.
      const stagger = (target.id * 0.61803398875 + wave.cycle * 0.41421356) % 1;
      // Keep the same wake time on echo, including during a return turn.
      d.until =
        time -
        dt +
        wave.startSec +
        (1 - wave.echo) * VIBRATION_PULSE.echoDelaySec +
        VIBRATION_PULSE.travelSec +
        0.34 +
        stagger;
      // The demo uses direct HP in place of a separate armour pool.
      const dealt = Math.min(target.hp, wave.armorDamage);
      target.hp -= dealt;
      stats[kind]++;
      stats.damage += dealt;
      if (!target.hp) stats.kills++;
      return true;
    }
    return false;
  }
  return { site, drive, fronts, hit, stats, reset };
}
