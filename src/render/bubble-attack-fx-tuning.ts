/** World-space size keeps the projectile silhouette independent of device pixel ratio. */
export const DEFAULT_BUBBLE_ATTACK_FX_TUNING = {
  radius: 0.19,
  splashScale: 1.24,
  tailLength: 0.48,
  bob: 0.055,
  bodyColor: "#279ebf",
  rimColor: "#b2efff",
  splashColor: "#43d6cc",
  splashRimColor: "#d4fff3",
  popDuration: 0.30,
  splashPopDuration: 0.38,
  popRadius: 0.43,
  splashPopRadius: 1.0,
};

export const bubbleAttackFxTuning = { ...DEFAULT_BUBBLE_ATTACK_FX_TUNING };

export function resetBubbleAttackFxTuning(): void {
  Object.assign(bubbleAttackFxTuning, DEFAULT_BUBBLE_ATTACK_FX_TUNING);
}

export function shouldMountBubbleAttackFxLeva(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("bubbleFx");
}
