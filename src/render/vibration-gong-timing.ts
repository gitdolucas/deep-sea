import { VIBRATION_PULSE } from "../game/combat-balance.js";
import { VIBRATION_GONG_MOTION } from "./constants.js";

/** Frames 36 and 55 of the authored 30 fps gong idle. */
export const VIBRATION_GONG_STOMP_SEC = VIBRATION_PULSE.stompSec;
export const VIBRATION_GONG_IDLE_SEC = 55 / 30;
export const VIBRATION_GONG_FIRST_APEX_SEC = 30 / 30;

export const VIBRATION_GONG_ECHO_APEX_SEC = VIBRATION_GONG_STOMP_SEC +
  VIBRATION_PULSE.echoDelaySec / 2;

/** Sample the authored first hit, then a shorter rebound that lands on the echo. */
export function sampleVibrationGongPose(elapsedSec: number): {
  authoredSec: number; authoredLiftScale: number; reboundLift: number;
} {
  const phase = elapsedSec % VIBRATION_PULSE.cycleSec;
  const echoStomp = VIBRATION_GONG_STOMP_SEC + VIBRATION_PULSE.echoDelaySec;
  const motion = VIBRATION_GONG_MOTION;
  if (phase < VIBRATION_GONG_STOMP_SEC) {
    return { authoredSec: phase, authoredLiftScale: 1, reboundLift: 0 };
  }
  if (phase < echoStomp) {
    const t = (phase - VIBRATION_GONG_STOMP_SEC) / VIBRATION_PULSE.echoDelaySec;
    // The first impact launches the disc into a ballistic rebound; gravity brings it back down.
    const height = 4 * t * (1 - t);
    return { authoredSec: VIBRATION_GONG_STOMP_SEC, authoredLiftScale: 0, reboundLift: motion.echoLift * height };
  }
  return {
    authoredSec: Math.min(VIBRATION_GONG_IDLE_SEC, VIBRATION_GONG_STOMP_SEC + phase - echoStomp),
    authoredLiftScale: motion.settleScale,
    reboundLift: 0,
  };
}
