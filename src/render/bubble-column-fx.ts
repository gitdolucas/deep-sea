import type { BubbleColumnFxEvent } from "../game/bubble-column-fx-events.js";
import { bubbleColumnFxTuning, MAX_PLUME_PARTICLES } from "./bubble-column-fx-tuning.js";

const VARIANTS = ["spawn", "muzzle", "impact", "impactSplash"] as const;

/** Indices set both visual tint and admission priority in the shared plume batch. */
export function getBubbleColumnRenderConfig(event: BubbleColumnFxEvent) {
  const variant = event.preset === "bubble_shotgun_impact"
    ? (event.splash ? 3 : 2)
    : (event.axis === "world_up" ? 0 : 1);
  const preset = bubbleColumnFxTuning[VARIANTS[variant]];
  const intensity = Math.max(0, event.intensity ?? 1);
  return {
    variant,
    particleCount: Math.min(MAX_PLUME_PARTICLES, Math.round(preset.particleCount * intensity)),
    length: preset.length * intensity,
    rise: preset.rise * intensity,
    radius: preset.radius * Math.sqrt(intensity),
    opacity: preset.opacity,
    duration: Math.max(0.01, preset.duration * (event.durationScale ?? 1)),
  };
}
