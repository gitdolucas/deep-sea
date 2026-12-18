import { tr } from "../i18n/runtime.js";
import { resetTutorialHints } from "./tutorial-seen-hints.js";
import { resetTutorialLessons } from "./tutorial-levels.js";

/** The player-facing HUD panel is lazy mounted, independently of developer Leva panels. */
export class HudSettings {
  private readonly trigger = document.querySelector<HTMLButtonElement>("#btnHudSettings");
  private readonly panel = document.getElementById("hudSettingsPanel");
  private readonly dismiss = document.querySelector<HTMLButtonElement>("#hudSettingsDismiss");
  private readonly host = document.getElementById("hudSettingsLeva");
  private unmount?: () => void;
  private loading = false;
  private disposed = false;

  constructor(signal: AbortSignal, tutorial = false) {
    const replay = document.querySelector<HTMLButtonElement>("#hudTutorialTipsReset");
    const result = document.getElementById("hudTutorialTipsResetStatus");
    if (replay) {
      replay.hidden = !tutorial;
      replay.addEventListener("click", () => {
        resetTutorialHints();
        resetTutorialLessons();
        if (result) result.textContent = tr("Tips restored. Replay a mission to see its lessons again.", "Dicas restauradas. Repita uma missão para rever as lições.");
      }, { signal });
    }
    if (result) result.textContent = "";
    this.trigger?.addEventListener("click", () => this.open ? this.close(true) : this.show(), { signal });
    this.dismiss?.addEventListener("click", () => this.close(true), { signal });
    signal.addEventListener("abort", () => this.dispose(), { once: true });
  }

  get open(): boolean { return Boolean(this.panel && !this.panel.hidden); }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && Boolean(this.panel?.contains(target));
  }

  private show(): void {
    if (!this.panel || !this.host || this.disposed) return;
    this.panel.hidden = false;
    this.trigger?.setAttribute("aria-expanded", "true");
    this.dismiss?.focus({ preventScroll: true });
    if (this.unmount || this.loading) return;
    const host = this.host;
    this.loading = true;
    host.textContent = tr("Loading settings…", "Carregando configurações…");
    void import("./mount-hud-settings-leva.js").then(({ mountHudSettingsLeva }) => {
      if (!this.disposed) this.unmount = mountHudSettingsLeva(host);
    }).catch(() => {
      if (!this.disposed) host.textContent = tr("Could not load settings. Close and try again.", "Não foi possível carregar as configurações. Feche e tente novamente.");
    }).finally(() => { this.loading = false; });
  }

  close(restoreFocus = false): boolean {
    if (!this.open) return false;
    this.panel!.hidden = true;
    this.trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.trigger?.focus({ preventScroll: true });
    return true;
  }

  private dispose(): void {
    this.disposed = true;
    this.close();
    this.unmount?.();
    this.host?.replaceChildren();
    this.unmount = undefined;
  }
}
