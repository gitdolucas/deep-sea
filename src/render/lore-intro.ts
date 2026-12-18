import { locale, tr } from "../i18n/runtime.js";
import { prepareLoreNarration } from "./lore-intro-narration.js";
import type { LorePlayback } from "./lore-intro-narration.js";
import { hasSeenLoreIntro, markLoreIntroSeen } from "./lore-intro-progress.js";
import { LORE_END, LORE_FADE_START, LORE_INTERTITLES } from "./lore-intro-timeline.js";
import "./lore-intro.css";

const LORE_PT = [
  "O veneno da superfície chegou aos nossos portões. Atrás deles, o Coração da Maré mantém vivo o último recife.",
  "A maré tóxica atravessou as fissuras. Expulsas de seus lares, as criaturas seguiram a corrente até nossas águas limpas.",
  "Erguemos cinco torres entre o enxame e a Cidadela. Se os portões caírem, o veneno chegará ao Coração da Maré.",
  "O Colosso liderou a investida. Atrás dele, a água fervilhava de dentes.",
  "Da superfície, o mar parece intacto. Aqui embaixo, o Coração da Maré ainda bate. Mantenha-o pulsando.",
];
const loreText = (index: number, english: string): string => locale === "pt-BR" ? LORE_PT[index] ?? english : english;

const TYPEWRITER_MS_PER_CHAR = 23;
const INTERTITLE_HOLD_MS = 2300;
const NARRATION_HOLD_MS = 700;
const WORD_REVEAL_MS = 110;

type LoreCue = (typeof LORE_INTERTITLES)[number];
type WordRange = { start: number; end: number };

/** Return true when the opening is shown, so the menu can wait for it to close. */
export function mountLoreIntro(menu: HTMLElement, onFinish: () => void): boolean {
  if (!["/play", "/play/", "/play/index.html"].includes(location.pathname)) return false;
  const params = new URLSearchParams(location.search);
  if (params.has("mapPlaytest") || params.has("customMap") ||
      ["playtest", "armor", "craca", "mapBuilderReturn"].some((key) => params.get(key) === "1")) return false;

  const replay = menu.querySelector<HTMLButtonElement>("#btnReplayLore");
  if (!replay) return false;
  replay.hidden = false;
  replay.addEventListener("click", () => showLoreIntro(replay, onFinish, true));
  if (hasSeenLoreIntro()) return false;
  showLoreIntro(menu, onFinish);
  return true;
}

function showLoreIntro(returnFocus: HTMLElement, onFinish: () => void, replaying = false): void {
  const dialog = document.createElement("dialog");
  dialog.className = "lore-intro";
  dialog.setAttribute("aria-label", tr("Deep Abyss intro", "Introdução de Deep Abyss"));
  dialog.innerHTML = `
    <div class="lore-intro__scene" aria-hidden="true"></div>
    <div class="lore-intro__mist" aria-hidden="true"></div>
    <div class="lore-intro__grade" aria-hidden="true"></div>
    <p class="lore-intro__loading" role="status" hidden>${tr("Loading intro…", "Carregando introdução…")}</p>
    <div class="lore-intro__entry" hidden>
      <img class="lore-intro__cover" alt="Deep Abyss TD" width="1600" height="840" />
      <p class="lore-intro__entry-title" aria-hidden="true">Deep<br />Abyss <span>TD</span></p>
      <div class="lore-intro__entry-action">
        <button class="lore-intro__begin" type="button" aria-describedby="lore-intro-entry-hint">
          ${tr("Begin descent", "Iniciar descida")} <span aria-hidden="true">↓</span>
        </button>
        <p id="lore-intro-entry-hint">${tr("Opening plays with sound", "A abertura contém áudio em inglês")}</p>
      </div>
    </div>
    <div class="lore-intro__intertitle" hidden>
      <p class="lore-intro__copy" aria-hidden="true"><span class="lore-intro__typed"><span></span><mark></mark><span></span></span><span class="lore-intro__remaining"></span></p>
      <div class="lore-intro__transcript" hidden></div>
    </div>
    <p class="lore-intro__announcement" role="status" aria-atomic="true"></p>
    <button class="lore-intro__button lore-intro__skip" type="button" autofocus>${tr("Skip intro", "Pular introdução")}</button>
    <div class="lore-intro__fade" aria-hidden="true"></div>`;

  const mount = dialog.querySelector<HTMLElement>(".lore-intro__scene")!;
  const mist = dialog.querySelector<HTMLElement>(".lore-intro__mist")!;
  const loading = dialog.querySelector<HTMLElement>(".lore-intro__loading")!;
  const entry = dialog.querySelector<HTMLElement>(".lore-intro__entry")!;
  const start = dialog.querySelector<HTMLButtonElement>(".lore-intro__begin")!;
  const intertitle = dialog.querySelector<HTMLElement>(".lore-intro__intertitle")!;
  const typed = dialog.querySelector<HTMLElement>(".lore-intro__typed")!;
  const [before, highlight, after] = typed.children;
  const remaining = dialog.querySelector<HTMLElement>(".lore-intro__remaining")!;
  const transcript = dialog.querySelector<HTMLElement>(".lore-intro__transcript")!;
  const announcement = dialog.querySelector<HTMLElement>(".lore-intro__announcement")!;
  const skip = dialog.querySelector<HTMLButtonElement>(".lore-intro__skip")!;
  const fade = dialog.querySelector<HTMLElement>(".lore-intro__fade")!;
  const controller = new AbortController();
  const { signal } = controller;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let dispose: (() => void) | undefined;
  let endIntertitle: (() => void) | undefined;
  let narration: ReturnType<typeof prepareLoreNarration>;
  let nextCue = 0;

  function finish(): void {
    if (signal.aborted) return;
    markLoreIntroSeen();
    controller.abort();
    endIntertitle?.();
    narration?.close();
    dispose?.();
    dialog.remove();
    returnFocus.focus({ preventScroll: true });
    onFinish();
  }

  function showIntertitle({ text: english, clip, words }: LoreCue, cueIndex: number): Promise<void> {
    const text = loreText(cueIndex, english);
    const ranges = Array.from(text.matchAll(/\S+/g), (match): WordRange => ({
      start: match.index,
      end: match.index + match[0].length,
    }));
    const card = new AbortController();
    before.textContent = "";
    highlight.textContent = "";
    after.textContent = "";
    remaining.textContent = text;
    announcement.textContent = "";
    intertitle.hidden = false;

    return new Promise((resolve) => {
      let started: number | undefined;
      let shown = 0;
      let active: WordRange | undefined;
      let playback: LorePlayback | undefined;
      let hold = 0;
      let frame = 0;

      function dismiss(): void {
        card.abort();
        cancelAnimationFrame(frame);
        window.clearTimeout(hold);
        playback?.stop();
        endIntertitle = undefined;
        intertitle.hidden = true;
        resolve();
      }

      function reveal(count: number, word?: WordRange): void {
        if (count === shown && word === active) return;
        const start = word?.start ?? count;
        const end = word?.end ?? count;
        before.textContent = text.slice(0, start);
        highlight.textContent = text.slice(start, end);
        after.textContent = text.slice(end, count);
        remaining.textContent = text.slice(count);
        shown = count;
        active = word;
      }

      function type(now: number): void {
        started ??= now;
        reveal(Math.min(text.length, Math.floor((now - started) / TYPEWRITER_MS_PER_CHAR)));
        if (shown < text.length) frame = requestAnimationFrame(type);
        else hold = window.setTimeout(dismiss, INTERTITLE_HOLD_MS);
      }

      function preview(range: WordRange, timeUntilWord: number): number {
        const progress = Math.max(0, 1 - timeUntilWord / WORD_REVEAL_MS);
        return range.start + Math.floor((range.end - range.start) * progress);
      }

      function sync(voice: LorePlayback): void {
        const elapsed = voice.elapsedMs();
        if (locale === "pt-BR") {
          reveal(text.length);
          if (elapsed < voice.durationMs) frame = requestAnimationFrame(() => sync(voice));
          else hold = window.setTimeout(dismiss, NARRATION_HOLD_MS);
          return;
        }
        const index = words.findIndex(([, end]) => elapsed < end);
        const range = ranges[index];
        if (!range) reveal(text.length);
        else {
          const untilWord = words[index]![0] - elapsed;
          if (untilWord > 0) reveal(preview(range, untilWord));
          else {
            const next = ranges[index + 1];
            const count = next ? preview(next, words[index + 1]![0] - elapsed) : range.end;
            reveal(count, range);
          }
        }

        if (elapsed < voice.durationMs) frame = requestAnimationFrame(() => sync(voice));
        else hold = window.setTimeout(dismiss, NARRATION_HOLD_MS);
      }

      endIntertitle = dismiss;
      void Promise.resolve(narration?.play(clip, card.signal)).catch(() => undefined).then((voice) => {
        if (card.signal.aborted) {
          voice?.stop();
          return;
        }
        playback = voice;
        if (voice) frame = requestAnimationFrame(() => sync(voice));
        else {
          announcement.textContent = text;
          frame = requestAnimationFrame(type);
        }
      });
    });
  }

  function showTranscript(): void {
    if (signal.aborted || !transcript.hidden) return;
    endIntertitle?.();
    narration?.close();
    narration = undefined;
    dispose?.();
    dispose = undefined;
    dialog.dataset.beat = "transcript";
    announcement.textContent = "";
    transcript.replaceChildren(...LORE_INTERTITLES.map(({ text }, index) => {
      const paragraph = document.createElement("p");
      paragraph.textContent = loreText(index, text);
      return paragraph;
    }));
    transcript.hidden = false;
    intertitle.hidden = false;
    intertitle.tabIndex = 0;
    loading.hidden = true;
    skip.textContent = tr("Go to menu", "Ir ao menu");
    skip.focus();
  }

  skip.addEventListener("click", finish, { signal });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    finish();
  }, { signal });
  document.body.append(dialog);
  dialog.showModal();
  function begin(): void {
    entry.hidden = true;
    if (reducedMotion.matches) {
      showTranscript();
      return;
    }
    loading.hidden = false;
    skip.focus({ preventScroll: true });

    reducedMotion.addEventListener("change", ({ matches }) => {
      if (matches) showTranscript();
    }, { signal });

    try {
      narration = prepareLoreNarration(LORE_INTERTITLES.map(({ clip }) => clip));
    } catch {
      // Text and the cinematic remain available without audio output.
    }

    void import("./lore-intro-scene.js").then(async ({ playLoreScene }) => {
      if (signal.aborted || dialog.dataset.beat === "transcript") return;
      const cleanup = await playLoreScene(mount, signal, (time, beat) => {
        loading.hidden = true;
        dialog.dataset.beat = beat;
        mist.style.opacity = String(Math.max(0, 1 - time / 5.4));
        fade.style.opacity = String(Math.max(0, (time - LORE_FADE_START) / (LORE_END - LORE_FADE_START)));
        const cue = LORE_INTERTITLES[nextCue];
        if (cue && time >= cue.time) {
          nextCue++;
          return showIntertitle(cue, nextCue - 1);
        }
      }, finish, showTranscript);
      if (signal.aborted || dialog.dataset.beat === "transcript") cleanup?.();
      else dispose = cleanup;
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      console.warn("[deep-sea] Cinematic unavailable.", error);
      showTranscript();
    });
  }

  if (replaying) begin();
  else {
    const cover = entry.querySelector("img")!;
    cover.sizes = "max(100vw, 190.48dvh)";
    cover.srcset = [
      "/assets/splash/deep-abyss-entry-800.webp 800w",
      "/assets/splash/deep-abyss-entry-1600.webp 1600w",
      "/assets/splash/deep-abyss-entry-3840.webp 3840w",
    ].join(", ");
    cover.src = "/assets/splash/deep-abyss-entry-1600.webp";
    if (reducedMotion.matches) dialog.querySelector("#lore-intro-entry-hint")!.textContent = tr("Read the opening story", "Ler a história inicial");
    entry.hidden = false;
    start.addEventListener("click", begin, { once: true, signal });
    start.focus({ preventScroll: true });
  }
}
