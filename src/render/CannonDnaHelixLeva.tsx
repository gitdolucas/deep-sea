import { button, folder, Leva, useControls } from "leva";
import { useReducer } from "react";
import type { DefenseLevel } from "../game/types.js";
import { cannonLiftFxTuning, resetCannonHitFxTuning } from "../game/cannon-hit-fx-tuning.js";
import { cannonDnaHelixTuning, resetCannonDnaHelixTuning } from "./cannon-dna-helix-tuning.js";

function visualSlider(
  key: keyof Omit<typeof cannonDnaHelixTuning, "showTrajectory" | "previewLevel">,
  min: number,
  max: number,
  step = 0.01,
) {
  return {
    value: cannonDnaHelixTuning[key], min, max, step,
    onChange(value: number) { cannonDnaHelixTuning[key] = value; },
  };
}

export function cannonDnaHelixLevaSchema(onRemount: () => void, showcase = false) {
  return {
    ...(showcase ? {
      "Preview level": {
        value: cannonDnaHelixTuning.previewLevel,
        options: { L1: 1, L2: 2, L3: 3 },
        onChange(value: DefenseLevel) { cannonDnaHelixTuning.previewLevel = value; },
      },
    } : {}),
    "Reset Nautilus FX": button(() => {
      resetCannonDnaHelixTuning();
      resetCannonHitFxTuning();
      onRemount();
    }),
    "Copy Nautilus FX": button(() => {
      const json = JSON.stringify({ ...cannonDnaHelixTuning, lift: cannonLiftFxTuning }, null, 2);
      void navigator.clipboard.writeText(json).catch(() => {});
    }),
    Projectile: folder({
      "Helix length": visualSlider("helixLengthTiles", 0.4, 3),
      "Helix radius": visualSlider("helixRadiusTiles", 0.04, 0.26),
      "Helix pitch": visualSlider("helixPitchTiles", 0.20, 0.80),
      "Helix spin": visualSlider("helixSpinRadSec", 0, 20, 0.1),
      "Trajectory guide": {
        value: cannonDnaHelixTuning.showTrajectory,
        onChange(value: boolean) { cannonDnaHelixTuning.showTrajectory = value; },
      },
    }),
    Impact: folder({
      "Particle spread": visualSlider("particleSpreadScale", 0.25, 2),
      "Particle size": visualSlider("particleSizeScale", 0.25, 2.5),
      "Orbit speed": visualSlider("orbitSpeedScale", 0, 2.5),
      "Funnel height": visualSlider("vortexHeightTiles", 0.20, 1.30),
      "Funnel width": visualSlider("vortexWidthScale", 0.25, 1.2),
    }),
    Suspension: folder({
      "Enemy lift height": {
        value: cannonLiftFxTuning.peakWorldY, min: 0.15, max: 1.6, step: 0.02,
        onChange(value: number) { cannonLiftFxTuning.peakWorldY = value; },
      },
    }),
  };
}

function CannonDnaHelixLevaPanel({ revision, onRemount }: { revision: number; onRemount: () => void }) {
  useControls("Pressure Nautilus FX", () => cannonDnaHelixLevaSchema(onRemount), [revision]);
  return null;
}

export function CannonDnaHelixLevaRoot() {
  const [revision, onRemount] = useReducer((value: number) => value + 1, 0);
  return <>
    <Leva collapsed />
    <CannonDnaHelixLevaPanel revision={revision} onRemount={onRemount} />
  </>;
}
