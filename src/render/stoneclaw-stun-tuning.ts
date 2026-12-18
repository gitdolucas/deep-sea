export const DEFAULT_STONECLAW_STUN_TUNING = {
  liftTiles: 0.065,
  bobTiles: 0.024,
  bobHz: 7.6,
  lateralTiles: 0.09,
  lateralHz: 2.2,
  shakeHz: 5.5,
  pitchDegrees: 8.65,
  rollDegrees: 4.3,
};

export const stoneclawStunTuning = { ...DEFAULT_STONECLAW_STUN_TUNING };

export function resetStoneclawStunTuning(): void {
  Object.assign(stoneclawStunTuning, DEFAULT_STONECLAW_STUN_TUNING);
}
