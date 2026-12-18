import { tr } from "../i18n/runtime.js";
import { button, LevaPanel, useControls, useCreateStore } from "leva";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  getHudPreferences, HUD_SCALE_MAX, HUD_SCALE_MIN, HUD_SCALE_STEP,
  resetHudPreferences, setHudPreferences, subscribeHudPreferences,
  type HudMotion, type HudNoise,
} from "./hud-preferences.js";

function HudSettingsControls() {
  const store = useCreateStore();
  const [, set] = useControls(() => {
    const initial = getHudPreferences();
    return {
      scale: { label: tr("HUD scale (%)", "Escala da interface (%)"), value: initial.scale, min: HUD_SCALE_MIN, max: HUD_SCALE_MAX, step: HUD_SCALE_STEP,
        onChange: (scale: number, _path: string, { fromPanel }: { fromPanel: boolean }) => {
          if (fromPanel) setHudPreferences({ scale });
        } },
      noise: { label: tr("Visual detail", "Detalhe visual"), value: initial.noise,
        options: { [tr("Minimal", "Mínimo")]: "minimal", [tr("Balanced", "Equilibrado")]: "balanced", [tr("Detailed", "Detalhado")]: "detailed" },
        onChange: (noise: HudNoise, _path: string, { fromPanel }: { fromPanel: boolean }) => {
          if (fromPanel) setHudPreferences({ noise });
        } },
      motion: { label: tr("HUD motion", "Movimento da interface"), value: initial.motion,
        options: { [tr("System", "Sistema")]: "system", [tr("Reduced", "Reduzido")]: "reduced", [tr("Full", "Completo")]: "full" },
        onChange: (motion: HudMotion, _path: string, { fromPanel }: { fromPanel: boolean }) => {
          if (fromPanel) setHudPreferences({ motion });
        } },
      [tr("Reset defaults", "Restaurar padrões")]: button(resetHudPreferences),
    };
  }, { store });
  useEffect(() => subscribeHudPreferences((value) => set(value as unknown as Parameters<typeof set>[0])), [set]);
  return <LevaPanel store={store} fill flat titleBar={false} hideCopyButton
    theme={{
      colors: { elevation1: "#131e1f", elevation2: "#23302f", elevation3: "#344442", accent1: "#769e91", accent2: "#abd5c6", accent3: "#c6e3d7", highlight1: "#aebdb8", highlight2: "#c8d4cf", highlight3: "#e5ebe8" },
      fonts: { sans: '"Space Grotesk", "Ubuntu Sans", sans-serif', mono: '"IBM Plex Mono", monospace' },
      fontSizes: { root: "14px" }, sizes: { rowHeight: "44px", controlWidth: "135px" },
      space: { rowGap: "4px", colGap: "8px" },
    }} />;
}

export function mountHudSettingsLeva(host: HTMLElement): () => void {
  const root = createRoot(host);
  root.render(<HudSettingsControls />);
  return () => root.unmount();
}
