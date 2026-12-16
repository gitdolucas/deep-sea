import type { DefenseLevel } from "../game/types.js";

/** Visual controls shared by the Pressure Nautilus gallery and in-game debug panel. */
export const DEFAULT_CANNON_DNA_HELIX_TUNING = {
  helixLengthTiles: 1.3,
  helixRadiusTiles: 0.118,
  helixPitchTiles: 0.44,
  helixSpinRadSec: 9.5,
  orbitSpeedScale: 1,
  vortexHeightTiles: 0.64,
  vortexWidthScale: 1,
  particleSpreadScale: 1,
  particleSizeScale: 1,
  showTrajectory: false,
  previewLevel: 2 as DefenseLevel,
};

export const cannonDnaHelixTuning = { ...DEFAULT_CANNON_DNA_HELIX_TUNING };

export function resetCannonDnaHelixTuning(): void {
  Object.assign(cannonDnaHelixTuning, DEFAULT_CANNON_DNA_HELIX_TUNING);
}

/** Opt-in debug panel: ?cannonDna=1. */
export function shouldMountCannonDnaHelixLeva(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("cannonDna");
}
