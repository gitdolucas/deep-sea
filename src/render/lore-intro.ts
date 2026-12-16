import { hasSeenLoreIntro, markLoreIntroSeen } from "./lore-intro-progress.js";
import { LORE_CAPTIONS, LORE_END, LORE_FADE_START } from "./lore-intro-timeline.js";
import "./lore-intro.css";

export function mountLoreIntro(menu: HTMLElement): void {
  if (!["/play", "/play/", "/play/index.html"].includes(location.pathname)) return;
  const params = new URLSearchParams(location.search);
  if (params.has("mapPlaytest") || params.has("customMap") ||
      ["playtest", "armor", "craca", "mapBuilderReturn"].some((key) => params.get(key) === "1")) return;

  const replay = menu.querySelector<HTMLButtonElement>("#btnReplayLore");
  if (!replay) return;
  replay.hidden = false;
  replay.addEventListener("click", () => showLoreIntro(replay));
  if (!hasSeenLoreIntro()) showLoreIntro(menu);
}

function showLoreIntro(returnFocus: HTMLElement): void {
  const dialog = document.createElement("dialog");
  dialog.className = "lore-intro";
  dialog.lang = "pt-BR";
  dialog.setAttribute("aria-label", "Abertura de Deep Abyss");
  dialog.innerHTML = `
    <div class="lore-intro__scene" aria-hidden="true"></div>
    <div class="lore-intro__mist" aria-hidden="true"></div>
    <div class="lore-intro__grade" aria-hidden="true"></div>
    <p class="lore-intro__loading" role="status">Carregando abertura…</p>
    <div class="lore-intro__caption" aria-live="polite" aria-atomic="true"></div>
    <button class="lore-intro__skip" type="button" autofocus>Pular abertura</button>
    <div class="lore-intro__fade" aria-hidden="true"></div>`;

  const mount = dialog.querySelector<HTMLElement>(".lore-intro__scene")!;
  const mist = dialog.querySelector<HTMLElement>(".lore-intro__mist")!;
  const loading = dialog.querySelector<HTMLElement>(".lore-intro__loading")!;
  const caption = dialog.querySelector<HTMLElement>(".lore-intro__caption")!;
  const skip = dialog.querySelector<HTMLButtonElement>(".lore-intro__skip")!;
  const fade = dialog.querySelector<HTMLElement>(".lore-intro__fade")!;
  const controller = new AbortController();
  const { signal } = controller;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let dispose: (() => void) | undefined;
  let closing = false;
  let activeCaption: (typeof LORE_CAPTIONS)[number] | undefined;

  function finish(): void {
    if (signal.aborted) return;
    markLoreIntroSeen();
    controller.abort();
    dispose?.();
    dialog.remove();
    returnFocus.focus({ preventScroll: true });
  }

  function skipIntro(): void {
    if (closing) return;
    closing = true;
    finish();
  }

  function showTranscript(): void {
    dispose?.();
    dispose = undefined;
    dialog.dataset.beat = "transcript";
    caption.setAttribute("aria-live", "off");
    caption.replaceChildren(...LORE_CAPTIONS.map(({ text }) => {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      return paragraph;
    }));
    caption.style.opacity = "1";
    fade.style.opacity = "0";
    loading.hidden = true;
    skip.textContent = "Ir para o menu";
  }

  skip.addEventListener("click", skipIntro, { signal });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    skipIntro();
  }, { signal });
  document.body.append(dialog);
  dialog.showModal();
  if (reducedMotion.matches) {
    showTranscript();
    return;
  }

  reducedMotion.addEventListener("change", ({ matches }) => {
    if (matches && !closing) showTranscript();
  }, { signal });

  void import("./lore-intro-scene.js").then(async ({ playLoreScene }) => {
    if (signal.aborted || dialog.dataset.beat === "transcript") return;
    const cleanup = await playLoreScene(mount, signal, (time, beat) => {
      loading.hidden = true;
      dialog.dataset.beat = beat;
      const cue = LORE_CAPTIONS.find(({ start, end }) => time >= start && time < end);
      if (cue !== activeCaption) {
        activeCaption = cue;
        caption.textContent = cue?.text ?? "";
      }
      mist.style.opacity = String(Math.max(0, 1 - time / 5.4));
      caption.style.opacity = String(cue ? Math.min(1, (time - cue.start) / .55, (cue.end - time) / .55) : 0);
      fade.style.opacity = String(Math.max(0, (time - LORE_FADE_START) / (LORE_END - LORE_FADE_START)));
    }, finish, showTranscript);
    if (signal.aborted || dialog.dataset.beat === "transcript") cleanup?.();
    else dispose = cleanup;
  }).catch((error: unknown) => {
    if (signal.aborted) return;
    console.warn("[deep-sea] Cinematic unavailable.", error);
    showTranscript();
  });
}
