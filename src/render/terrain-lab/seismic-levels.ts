import { auraRadiusTiles, VIBRATION_PULSE } from "../../game/combat-balance.js";
import type { DefenseLevel } from "../../game/types.js";

function tier(level: DefenseLevel, power: number, neon: number) {
  return {
    level,
    power,
    neon,
    radius: auraRadiusTiles("vibration_zone", level),
  };
}
export const pressLevels = [
  tier(1, 0.36, 0x32baff),
  tier(2, 0.66, 0xffde32),
  tier(3, 1, 0xff3522),
];
export type PressLevel = (typeof pressLevels)[number];
export const fullPress = pressLevels[2];

// Travel one detent per second, even if the operator reverses mid-stroke.
// The hydraulic pressure for a pulse is sampled once, at hammer contact.
export function pressDrive() {
  let target = fullPress,
    engaged = target,
    from: number = target.level,
    since = 0;
  let fired = -1,
    emitted = target;
  function reset(level = target) {
    target = engaged = emitted = level;
    from = level.level;
    since = 0;
    fired = -1;
  }
  function stage(time: number) {
    const travel = Math.max(0, time - since);
    return from + Math.max(-travel, Math.min(travel, target.level - from));
  }
  function active(time: number) {
    // Keep the last fully engaged level between two detents. A reversal
    // must not unlock a level that the moving assembly never reached.
    const s = stage(time);
    return pressLevels[
      Math.min(
        Math.ceil(s - 1e-9),
        Math.max(engaged.level, Math.floor(s + 1e-9)),
      ) - 1
    ];
  }
  function wave(time: number) {
    const { cycleSec, stompSec } = VIBRATION_PULSE;
    const cycle = Math.floor(time / cycleSec);
    const strike = cycle * cycleSec + stompSec;
    if (time < strike) return active(time);
    if (fired !== cycle) {
      fired = cycle;
      emitted = active(strike);
    }
    return emitted;
  }
  function select(next: PressLevel, time: number) {
    if (next === target) return;
    wave(time);
    engaged = active(time);
    from = stage(time);
    since = time;
    target = next;
  }
  return {
    stage,
    active,
    select,
    wave,
    reset,
  };
}
