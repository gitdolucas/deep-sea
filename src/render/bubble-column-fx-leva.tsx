import { folder } from "leva";
import { bubbleColumnFxTuning, MAX_PLUME_PARTICLES, type BubblePlumeKind } from "./bubble-column-fx-tuning.js";

function presetFolder(kind: BubblePlumeKind) {
  const preset = bubbleColumnFxTuning[kind];
  return folder({
    [`${kind}ParticleCount`]: { label: "Particles", value: preset.particleCount, min: 1, max: MAX_PLUME_PARTICLES, step: 1,
      onChange: (value: number) => { preset.particleCount = value; } },
    [`${kind}Duration`]: { label: "Duration", value: preset.duration, min: 0.1, max: 2, step: 0.01,
      onChange: (value: number) => { preset.duration = value; } },
    [`${kind}Length`]: { label: "Spread", value: preset.length, min: 0, max: 1.5, step: 0.01,
      onChange: (value: number) => { preset.length = value; } },
    [`${kind}Rise`]: { label: "Rise", value: preset.rise, min: 0, max: 2, step: 0.01,
      onChange: (value: number) => { preset.rise = value; } },
    [`${kind}Radius`]: { label: "Bubble radius", value: preset.radius, min: 0.02, max: 0.25, step: 0.005,
      onChange: (value: number) => { preset.radius = value; } },
    [`${kind}Opacity`]: { label: "Opacity", value: preset.opacity, min: 0, max: 1, step: 0.01,
      onChange: (value: number) => { preset.opacity = value; } },
  }, { collapsed: true });
}

export function bubbleColumnLevaFolders() {
  return {
    Spawn: presetFolder("spawn"),
    Muzzle: presetFolder("muzzle"),
    Impact: presetFolder("impact"),
    Splash: presetFolder("impactSplash"),
  };
}
