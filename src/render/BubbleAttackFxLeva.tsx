import { button, folder, Leva, useControls } from "leva";
import { useReducer } from "react";
import { bubbleAttackFxTuning, resetBubbleAttackFxTuning } from "./bubble-attack-fx-tuning.js";
import { bubbleColumnFxTuning, resetBubbleColumnFxTuning } from "./bubble-column-fx-tuning.js";
import { bubbleColumnLevaFolders } from "./bubble-column-fx-leva.js";

export function bubbleAttackFxLevaSchema(onRemount: () => void) {
  const t = bubbleAttackFxTuning;
  return {
    "Reset bubble FX": button(() => {
      resetBubbleAttackFxTuning();
      resetBubbleColumnFxTuning();
      onRemount();
    }),
    "Copy bubble presets": button(() => {
      const json = JSON.stringify({ flightAndPop: t, plumes: bubbleColumnFxTuning }, null, 2);
      void navigator.clipboard.writeText(json).catch(error => console.warn("Could not copy bubble presets", error));
    }),
    "Bubble flight": folder({
      flightRadius: { label: "Radius", value: t.radius, min: 0.05, max: 0.4, step: 0.005,
        onChange: (value: number) => { t.radius = value; } },
      flightSplashScale: { label: "L3 size multiplier", value: t.splashScale, min: 1, max: 1.6, step: 0.01,
        onChange: (value: number) => { t.splashScale = value; } },
      flightTailLength: { label: "Tail length", value: t.tailLength, min: 0.08, max: 1, step: 0.01,
        onChange: (value: number) => { t.tailLength = value; } },
      flightBob: { label: "Bob", value: t.bob, min: 0, max: 0.2, step: 0.005,
        onChange: (value: number) => { t.bob = value; } },
      bubbleBodyColor: { label: "Body", value: t.bodyColor,
        onChange: (value: string) => { t.bodyColor = value; } },
      bubbleRimColor: { label: "Rim", value: t.rimColor,
        onChange: (value: string) => { t.rimColor = value; } },
      bubbleSplashColor: { label: "L3 body", value: t.splashColor,
        onChange: (value: string) => { t.splashColor = value; } },
      bubbleSplashRimColor: { label: "L3 rim", value: t.splashRimColor,
        onChange: (value: string) => { t.splashRimColor = value; } },
    }, { collapsed: true }),
    "Pop rings": folder({
      popDuration: { label: "Pop duration", value: t.popDuration, min: 0.1, max: 1, step: 0.01,
        onChange: (value: number) => { t.popDuration = value; } },
      popRadius: { label: "Pop radius", value: t.popRadius, min: 0.15, max: 0.75, step: 0.01,
        onChange: (value: number) => { t.popRadius = value; } },
      splashPopDuration: { label: "Splash duration", value: t.splashPopDuration, min: 0.1, max: 1, step: 0.01,
        onChange: (value: number) => { t.splashPopDuration = value; } },
      splashPopRadius: { label: "Splash radius", value: t.splashPopRadius, min: 0.5, max: 1.5, step: 0.01,
        onChange: (value: number) => { t.splashPopRadius = value; } },
    }, { collapsed: true }),
    "Bubble plumes": folder(bubbleColumnLevaFolders(), { collapsed: true }),
  };
}

function BubbleAttackFxLevaPanel({ onRemount }: { onRemount: () => void }) {
  useControls("Bubble Machine Gun FX", () => bubbleAttackFxLevaSchema(onRemount), [onRemount]);
  return null;
}

export function BubbleAttackFxLevaRoot() {
  const [panelKey, bumpPanel] = useReducer((key: number) => key + 1, 0);
  return (
    <>
      <Leva
        collapsed={false}
        titleBar={{ drag: true, filter: false }}
        hideCopyButton
        theme={{ sizes: { rootWidth: "320px" } }}
      />
      <BubbleAttackFxLevaPanel key={panelKey} onRemount={bumpPanel} />
    </>
  );
}
