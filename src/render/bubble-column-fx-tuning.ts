export type BubblePlumeKind = "spawn" | "muzzle" | "impact" | "impactSplash";

export const MAX_PLUME_PARTICLES = 10;

export const DEFAULT_BUBBLE_COLUMN_FX_TUNING = {
  spawn: { particleCount: 7, duration: 0.72, length: 0.28, rise: 0.84, radius: 0.075, opacity: 0.56 },
  muzzle: { particleCount: 5, duration: 0.24, length: 0.44, rise: 0.16, radius: 0.087, opacity: 0.83 },
  impact: { particleCount: 6, duration: 0.33, length: 0.30, rise: 0.30, radius: 0.096, opacity: 0.91 },
  impactSplash: { particleCount: 10, duration: 0.42, length: 0.50, rise: 0.47, radius: 0.102, opacity: 0.95 },
} satisfies Record<BubblePlumeKind, {
  particleCount: number;
  duration: number;
  length: number;
  rise: number;
  radius: number;
  opacity: number;
}>;

export const bubbleColumnFxTuning = {
  spawn: { ...DEFAULT_BUBBLE_COLUMN_FX_TUNING.spawn },
  muzzle: { ...DEFAULT_BUBBLE_COLUMN_FX_TUNING.muzzle },
  impact: { ...DEFAULT_BUBBLE_COLUMN_FX_TUNING.impact },
  impactSplash: { ...DEFAULT_BUBBLE_COLUMN_FX_TUNING.impactSplash },
};

export function resetBubbleColumnFxTuning(): void {
  for (const key of Object.keys(bubbleColumnFxTuning) as BubblePlumeKind[]) {
    Object.assign(bubbleColumnFxTuning[key], DEFAULT_BUBBLE_COLUMN_FX_TUNING[key]);
  }
}
