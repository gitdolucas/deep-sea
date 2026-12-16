/** Render offsets for enemies suspended by the Pressure Nautilus field. */
export const DEFAULT_CANNON_LIFT_FX_TUNING = {
  peakWorldY: 0.81,
  twistAmpX: 0.10,
  twistAmpY: 0.24,
  twistAmpZ: 0.14,
  twistFreqX: 7.5,
  twistFreqY: 9,
  twistFreqZ: 11,
};

export const cannonLiftFxTuning = { ...DEFAULT_CANNON_LIFT_FX_TUNING };

export function getCannonLiftFxTuning() {
  return cannonLiftFxTuning;
}

export function resetCannonHitFxTuning(): void {
  Object.assign(cannonLiftFxTuning, DEFAULT_CANNON_LIFT_FX_TUNING);
}
