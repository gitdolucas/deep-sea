import { button, folder, Leva, useControls } from "leva";
import { useReducer } from "react";
import { resetBubbleAttackFxTuning } from "./bubble-attack-fx-tuning.js";
import { bubbleAttackFxLevaSchema } from "./BubbleAttackFxLeva.js";
import { resetBubbleColumnFxTuning } from "./bubble-column-fx-tuning.js";
import { cannonDnaHelixLevaSchema } from "./CannonDnaHelixLeva.js";
import { resetCannonHitFxTuning } from "../game/cannon-hit-fx-tuning.js";
import { resetCannonDnaHelixTuning } from "./cannon-dna-helix-tuning.js";
import { getVisualShowcaseRuntime } from "./visual-showcase-runtime.js";
import {
  getShowcaseFxLoopSeconds,
  resetShowcaseFxLoopSeconds,
  setShowcaseFxLoopSeconds,
} from "./visual-showcase-tuning.js";
import { inkVeilLevaSchema } from "./InkVeilLeva.js";
import { resetInkVeilTuning } from "./ink-veil-tuning.js";
import { resetStoneclawStunTuning, stoneclawStunTuning } from "./stoneclaw-stun-tuning.js";

/** Matches defaults in `seabed-overlay.ts` createSeabedOverlay. */
const DEFAULT_SEABED_TILING = 0.095;
const DEFAULT_SEABED_OPACITY = 0.24;

const DEFAULT_SHOWCASE_FX_TICK = 0.18;

function scrubAndSeabedFolder(onRemount: () => void) {
  const rt = getVisualShowcaseRuntime();
  const seabed = rt?.getSeabedMaterial();
  return folder({
    fxTick: {
      value: rt?.getFxTick() ?? DEFAULT_SHOWCASE_FX_TICK,
      min: 0,
      max: 1,
      step: 0.001,
      onChange: (v: number) => {
        const a = getVisualShowcaseRuntime();
        if (!a) return;
        a.setFxTick(Math.max(0, Math.min(1, v)));
        a.syncFxTickToDom();
      },
    },
    virtualLoopSec: {
      value: getShowcaseFxLoopSeconds(),
      min: 0.25,
      max: 120,
      step: 0.25,
      label: "Virtual sec at tick 1",
      onChange: (v: number) => {
        setShowcaseFxLoopSeconds(v);
      },
    },
    "Reset scrub + loop": button(() => {
      resetShowcaseFxLoopSeconds();
      const a = getVisualShowcaseRuntime();
      if (a) {
        a.setFxTick(DEFAULT_SHOWCASE_FX_TICK);
        a.syncFxTickToDom();
      }
      onRemount();
    }),
    Seabed: folder({
      uTiling: {
        value: (seabed?.uniforms.uTiling?.value as number) ?? DEFAULT_SEABED_TILING,
        min: 0.01,
        max: 0.5,
        step: 0.005,
        label: "Caustic tiling",
        onChange: (v: number) => {
          const m = getVisualShowcaseRuntime()?.getSeabedMaterial();
          if (m) (m.uniforms.uTiling as { value: number }).value = v;
        },
      },
      uOpacity: {
        value: (seabed?.uniforms.uOpacity?.value as number) ?? DEFAULT_SEABED_OPACITY,
        min: 0,
        max: 1,
        step: 0.02,
        label: "Layer opacity",
        onChange: (v: number) => {
          const m = getVisualShowcaseRuntime()?.getSeabedMaterial();
          if (m) (m.uniforms.uOpacity as { value: number }).value = v;
        },
      },
      "Reset seabed": button(() => {
        const m = getVisualShowcaseRuntime()?.getSeabedMaterial();
        if (m) {
          (m.uniforms.uTiling as { value: number }).value = DEFAULT_SEABED_TILING;
          (m.uniforms.uOpacity as { value: number }).value = DEFAULT_SEABED_OPACITY;
        }
        onRemount();
      }),
    }),
  });
}

function VisualShowcaseLevaPanel({ onRemount }: { onRemount: () => void }) {
  useControls(
    "Visual showcase (all tuners)",
    () => ({
      "Scrub & seabed": scrubAndSeabedFolder(onRemount),
      Master: folder({
        "Reset ALL FX + scrub + seabed": button(() => {
          resetBubbleAttackFxTuning();
          resetBubbleColumnFxTuning();
          resetCannonDnaHelixTuning();
          resetCannonHitFxTuning();
          resetInkVeilTuning();
          resetShowcaseFxLoopSeconds();
          const m = getVisualShowcaseRuntime()?.getSeabedMaterial();
          if (m) {
            (m.uniforms.uTiling as { value: number }).value = DEFAULT_SEABED_TILING;
            (m.uniforms.uOpacity as { value: number }).value = DEFAULT_SEABED_OPACITY;
          }
          const a = getVisualShowcaseRuntime();
          if (a) {
            a.setFxTick(DEFAULT_SHOWCASE_FX_TICK);
            a.syncFxTickToDom();
          }
          onRemount();
        }),
      }),
      "Bubble Shotgun FX": folder(bubbleAttackFxLevaSchema(onRemount)),
      "Pressure Nautilus FX": folder(
        cannonDnaHelixLevaSchema(onRemount, true),
      ),
      "Ink Veil aura": folder(inkVeilLevaSchema(onRemount)),
    }),
    [onRemount],
  );
  return null;
}

function stoneclawStunSlider(key: keyof typeof stoneclawStunTuning, label: string, min: number, max: number, step: number) {
  return {
    value: stoneclawStunTuning[key], label, min, max, step,
    pad: Math.ceil(-Math.log10(step)),
    onChange(value: number) { stoneclawStunTuning[key] = value; },
  };
}

function StoneclawStunLevaPanel() {
  const [, set] = useControls("Stoneclaw stun", () => ({
    liftTiles: stoneclawStunSlider("liftTiles", "Lift (tiles)", 0, 0.6, 0.005),
    bobTiles: stoneclawStunSlider("bobTiles", "Bob (tiles)", 0, 0.15, 0.001),
    bobHz: stoneclawStunSlider("bobHz", "Bob rate (Hz)", 0, 15, 0.1),
    lateralTiles: stoneclawStunSlider("lateralTiles", "Drift (tiles)", 0, 0.5, 0.005),
    lateralHz: stoneclawStunSlider("lateralHz", "Drift rate (Hz)", 0, 15, 0.1),
    shakeHz: stoneclawStunSlider("shakeHz", "Shake rate (Hz)", 0, 15, 0.1),
    pitchDegrees: stoneclawStunSlider("pitchDegrees", "Pitch (°)", 0, 25, 0.05),
    rollDegrees: stoneclawStunSlider("rollDegrees", "Roll (°)", 0, 25, 0.05),
    "Reset values": button(() => {
      resetStoneclawStunTuning();
      set(stoneclawStunTuning);
    }),
    "Copy values": button(() => {
      void navigator.clipboard.writeText(JSON.stringify(stoneclawStunTuning, null, 2)).catch(() => {});
    }),
  }), []);
  return null;
}

export function VisualShowcaseLevaRoot({ focusVibrationZone = false }: { focusVibrationZone?: boolean }) {
  const [panelKey, bumpPanel] = useReducer((k: number) => k + 1, 0);
  const position = focusVibrationZone && window.innerWidth < 1000
    ? { x: 0, y: Math.max(0, window.innerHeight - 400) }
    : undefined;
  return (
    <>
      <Leva
        collapsed={false}
        titleBar={{ drag: true, filter: !focusVibrationZone, position }}
        hideCopyButton
        theme={{
          sizes: {
            rootWidth: focusVibrationZone ? "min(320px, 96vw)" : "min(440px, 96vw)",
            ...(focusVibrationZone ? { numberInputMinWidth: "54px" } : {}),
          },
        }}
      />
      {focusVibrationZone
        ? <StoneclawStunLevaPanel />
        : <VisualShowcaseLevaPanel key={panelKey} onRemount={bumpPanel} />}
    </>
  );
}
