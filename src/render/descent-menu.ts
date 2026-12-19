import { locale, tr } from "../i18n/runtime.js";
import type { MapDocument } from "../game/map-types.js";
import type { EnemyStatRange } from "../game/enemy-variant-counts.js";
import type { LevelEntry } from "./levels.js";
import { tutorialProgress } from "./tutorial-levels.js";
import { loadClearedMissions } from "./campaign-progress.js";
import { buildMapSvg, createMapLens, elevationColor, svgEl } from "./descent-map.js";
import { setEnemyPortrait } from "./enemy-portraits.js";
import {
  DESCENT_ZONES,
  depthAtMissionIndex,
  formatDepth,
  mapPreviewGeometry,
  missionDepths,
  previewRelief,
  summarizeMission,
  zoneForDepth,
  type MapPreviewGeometry,
  type MissionDepth,
} from "./descent-data.js";

/**
 * "The Descent" — campaign mission select.
 *
 * Missions sit on one winding coral trail that the player scrolls down. Picking one
 * blooms a bioluminescent cloud from its porthole, the porthole becomes a lens that
 * shows the map, the cloud parts into a briefing, and Dive hands off to the game
 * (whose own board intro then plays under the dissolving cloud).
 *
 * Phases live on `data-phase` of the menu root so CSS can style each one:
 * trail → cloud → brief → descending → reveal → (hidden) → trail.
 */

type Phase = "trail" | "cloud" | "brief" | "descending" | "reveal";

export interface DescentMenuOptions {
  root: HTMLElement;
  levels: readonly LevelEntry[];
  /** Shallow training trail. */
  tutorial?: boolean;
  /** Unlock each mission after the previous win. */
  sequential: boolean;
  /** Number of depth zones reached by this trail. */
  zones?: number;
  prerequisite?: { href: string; label: string; message: string };
  /** Prepare the mission behind the cloud. Resolve `true` once it can be revealed. */
  onDive: (doc: MapDocument) => Promise<boolean>;
  /** Start the board intro on the first visible frame of the reveal. */
  onReveal?: () => void;
  /** Called after the menu finished dissolving and is hidden. */
  onHidden?: () => void;
}

/** Horizontal node positions along the trail, % of track width (wide / narrow layouts). */
const TRAIL_X = [32, 54, 68, 52, 30, 19, 36, 57, 70, 54, 32, 21, 37, 59, 70, 52, 36];
const narrowX = (x: number): number => Math.round(4 + (x - 19) * 0.38);
/** Nodes this far right put their label on the left on mid-size screens. */
const FAR_SIDE_X = 57;

const DIFFICULTY_LABEL: Record<MapDocument["difficulty"], string> = {
  normal: "Normal",
  hard: tr("Hard", "Difícil"),
  nightmare: tr("Nightmare", "Pesadelo"),
};

const enemyStatFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

function formatEnemyStat([min, max]: EnemyStatRange): string {
  const low = enemyStatFormat.format(min);
  const high = enemyStatFormat.format(max);
  return low === high ? low : `${low}–${high}`;
}

const PUFF_COLORS = ["0,212,255", "136,83,255"];
const PUFF_SIZES = [520, 420, 600, 380, 480, 560];
const PUFF_COUNT = 16;
/** Puffs and the flying lens are laid out at these base sizes and scaled with transforms. */
const PUFF_BASE = 192;
const LENS_BASE = 560;

const CLOUD_TO_BRIEF_MS = 480;
const LENS_FLIGHT_MS = 420;
const DIVE_COVER_MS = 425;
const REVEAL_MS = 660;
const TRAIL_TITLE_MS = 1800;
const TRAIL_FIRST_MAP_MS = 220;
const TRAIL_MAP_STAGGER_MS = 85;
const TRAIL_DIVE_BASE_MS = 680;
const TRAIL_DIVE_MAX_MS = 1650;
const VICTORY_CELEBRATION_MS = 1000;

type PuffLayout = "origin" | "bloom" | "edge" | "out";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function lensRing(): SVGSVGElement {
  const svg = svgEl("svg", { viewBox: "0 0 100 100", "aria-hidden": "true", focusable: "false" });
  svg.classList.add("descent-lens__ring");
  svg.append(
    svgEl("circle", {
      cx: 50, cy: 50, r: 47, fill: "none", stroke: "#00d4ff",
      "stroke-opacity": 0.4, "stroke-width": 0.35, "stroke-dasharray": "0.5 2.5",
    }),
    svgEl("circle", {
      cx: 50, cy: 50, r: 49.2, fill: "none", stroke: "#00d4ff",
      "stroke-opacity": 0.22, "stroke-width": 0.25,
    }),
  );
  return svg;
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const afterPaint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

export class DescentMenu {
  private readonly root: HTMLElement;
  private readonly levels: readonly LevelEntry[];
  private readonly tutorial: boolean;
  private readonly sequential: boolean;
  private readonly prerequisite?: DescentMenuOptions["prerequisite"];
  private readonly onDive: DescentMenuOptions["onDive"];
  private readonly onReveal?: () => void;
  private readonly onHidden?: () => void;

  private readonly depths: MissionDepth[];
  private readonly geos: MapPreviewGeometry[];

  private readonly scrollEl: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly chrome: HTMLElement;
  private readonly track: HTMLElement;
  private readonly nodesList: HTMLElement;
  private readonly pathSvg: SVGSVGElement;
  private readonly pathAll: SVGPathElement;
  private readonly pathCoral: SVGPathElement;
  private readonly pathGlow: SVGPathElement;
  private readonly pathDone: SVGPathElement;
  private readonly pathPulse: SVGPathElement;
  private readonly cloud: HTMLElement;
  private readonly lens: HTMLElement;
  private readonly lensSlot: HTMLElement;
  private readonly mapLens: ReturnType<typeof createMapLens>;
  private flyingMap?: ReturnType<typeof buildMapSvg>;
  private readonly brief: HTMLDialogElement;
  private readonly briefScroll: HTMLElement;
  private readonly status: HTMLElement;
  private readonly victory: HTMLElement;
  private readonly depthLabels: NodeListOf<HTMLElement>;
  private readonly zoneLabel: HTMLElement;
  private readonly skipLink = document.querySelector<HTMLElement>("#skipToContent");
  private readonly btnDive: HTMLButtonElement;
  private readonly btnQuick: HTMLButtonElement;

  private readonly nodeItems: HTMLDivElement[] = [];
  private readonly nodeButtons: HTMLButtonElement[] = [];
  private readonly zoneBands: { el: HTMLElement; index: number }[] = [];
  private readonly puffs: HTMLElement[] = [];

  private phase: Phase = "trail";
  private selected = 0;
  private nextIndex = -1;
  private cleared = new Set<string>();
  private centers: { x: number; y: number }[] = [];
  private origin = { x: 0, y: 0, d: 132 };
  private returnFocus: HTMLElement | null = null;
  private timers: number[] = [];
  private transitionId = 0;
  private scrollRaf = 0;
  private arrivalRaf = 0;
  private revealedMaps = 0;
  private displayedDepth = -1;
  private readonly resizeObserver: ResizeObserver | null;

  constructor(opts: DescentMenuOptions) {
    this.root = opts.root;
    this.levels = opts.levels;
    this.tutorial = opts.tutorial ?? false;
    this.sequential = opts.sequential;
    this.prerequisite = opts.prerequisite;
    this.onDive = opts.onDive;
    this.onReveal = opts.onReveal;
    this.onHidden = opts.onHidden;
    this.depths = missionDepths(this.levels.length, opts.zones);
    this.geos = this.levels.map((l) => mapPreviewGeometry(l.document));

    const q = <T extends Element>(sel: string): T => {
      const found = this.root.querySelector<T>(sel);
      if (!found) throw new Error(`DescentMenu: missing ${sel}`);
      return found;
    };
    this.scrollEl = q("#descentScroll");
    this.toolbar = q(".descent__toolbar");
    this.chrome = q(".descent__chrome");
    this.track = q("#descentTrack");
    this.nodesList = q("#descentNodes");
    this.pathSvg = q("#descentPath");
    this.pathAll = q(".descent__path-all");
    this.pathCoral = q(".descent__path-coral");
    this.pathGlow = q(".descent__path-glow");
    this.pathDone = q(".descent__path-done");
    this.pathPulse = q(".descent__path-pulse");
    this.cloud = q("#descentCloud");
    this.lens = q("#descentFlyingLens");
    this.lensSlot = q("#descentLensSlot");
    this.mapLens = createMapLens(this.lensSlot);
    this.brief = q("#descentBrief");
    this.briefScroll = q(".descent__brief-scroll");
    this.status = q("#descentStatus");
    this.victory = q("#descentVictory");
    this.depthLabels = this.root.querySelectorAll<HTMLElement>("[data-descent-depth]");
    this.zoneLabel = q("#descentZone");
    this.btnDive = q("#btnPlay");
    this.btnQuick = q("#btnQuickDive");

    this.buildTrail();
    this.buildCloud();
    this.bindEvents();
    this.resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => this.layoutTrail());
    this.resizeObserver?.observe(this.track);
    this.refreshProgress();
    this.setPhase("trail");
  }

  /* ——— Public API ——— */

  show(clearedMissionId?: string, animate = true, afterVictory?: () => void): void {
    this.clearTimers();
    this.root.classList.add("visible");
    this.brief.close();
    this.btnDive.disabled = false;
    this.setStatus("");
    this.setPhase("trail");
    this.resetVisuals();
    const wonIndex = this.levels.findIndex((level) => level.id === clearedMissionId);
    if (wonIndex >= 0) this.cleared.add(this.levels[wonIndex]!.id);
    this.refreshProgress();
    this.root.focus({ preventScroll: true });
    this.present(wonIndex, animate, afterVictory);
  }

  transitionToTrail(href: string): void {
    if (this.reduceMotion()) {
      window.location.assign(href);
      return;
    }
    this.root.dataset.trailTransition = "hard";
    this.later(1100, () => window.location.assign(href));
  }

  hide(): void {
    cancelAnimationFrame(this.arrivalRaf);
    this.arrivalRaf = 0;
    this.clearTimers();
    this.brief.close();
    this.setPhase("trail");
    this.resetVisuals();
    this.root.classList.remove("visible");
  }

  isVisible(): boolean {
    return this.root.classList.contains("visible");
  }

  openMission(id: string): void {
    const index = this.levels.findIndex((level) => level.id === id);
    if (index < 0) return;
    this.finishPresentation();
    this.scrollToMission(index);
    void this.open(index, this.nodeButtons[index]!);
  }

  present(wonIndex = -1, animate = true, afterVictory?: () => void): void {
    if (!this.isVisible() || this.phase !== "trail") return;
    cancelAnimationFrame(this.arrivalRaf);
    this.layoutTrail();
    const target = this.prerequisite ? 0 : this.quickIndex();
    const settle = (): void => {
      this.scrollToMission(target);
      this.updateDepth();
      this.root.dataset.arrival = "ready";
      if (wonIndex >= 0) {
        this.celebrateVictory(wonIndex, target);
        if (afterVictory) this.later(VICTORY_CELEBRATION_MS, afterVictory);
      } else if (document.activeElement === this.root && !this.btnQuick.hidden) {
        this.btnQuick.focus({ preventScroll: true });
      }
    };
    if (!animate || this.reduceMotion() || target < 0) {
      this.finishPresentation();
      settle();
      return;
    }

    this.root.dataset.arrival = "intro";
    this.track.style.setProperty("--revealed-depth", "0px");
    this.revealedMaps = 0;
    for (const item of this.nodeItems) item.classList.remove("is-revealed");
    this.scrollEl.scrollTop = 0;
    this.updateDepth();

    const duration = Math.min(TRAIL_DIVE_MAX_MS, TRAIL_DIVE_BASE_MS + target * TRAIL_MAP_STAGGER_MS);
    const revealTime = (index: number): number => index <= target
      ? TRAIL_FIRST_MAP_MS + index * (duration - TRAIL_FIRST_MAP_MS) / (target + 1)
      : duration + (index - target) * TRAIL_MAP_STAGGER_MS;
    let start: number | undefined;
    let landed = false;
    const frame = (now: number): void => {
      start ??= now;
      const elapsed = now - start - TRAIL_TITLE_MS;
      if (elapsed >= 0) {
        while (this.revealedMaps < this.nodeItems.length && elapsed >= revealTime(this.revealedMaps)) {
          this.revealMap(this.revealedMaps++);
        }
        if (!landed) {
          if (this.root.dataset.arrival === "intro") this.root.dataset.arrival = "diving";
          const progress = Math.min(1, elapsed / duration);
          const eased = progress * progress * (3 - 2 * progress);
          this.scrollEl.scrollTop = this.missionScrollTop(target) * eased;
          if (progress === 1) {
            landed = true;
            settle();
          }
        }
      }
      if (landed && this.revealedMaps === this.nodeItems.length) this.finishPresentation();
      else this.arrivalRaf = requestAnimationFrame(frame);
    };
    this.arrivalRaf = requestAnimationFrame(frame);
  }

  /* ——— Build ——— */

  private buildTrail(): void {
    const count = this.levels.length;
    this.track.style.setProperty("--count", String(count));
    let prevZone = -1;
    this.levels.forEach((level, i) => {
      const doc = level.document;
      const depth = this.depths[i]!;
      if (depth.zoneIndex !== prevZone && i > 0) {
        const zone = DESCENT_ZONES[depth.zoneIndex]!;
        const band = el("div", "descent__zone");
        band.dataset.zone = zone.id;
        band.setAttribute("aria-hidden", "true");
        band.append(
          el("span", "descent__eyebrow", tr(`Zone ${zone.numeral} · ${formatDepth(zone.startDepth)}`, `Zona ${zone.numeral} · ${formatDepth(zone.startDepth)}`)),
          el("span", "descent__zone-name", zone.name),
        );
        this.track.insertBefore(band, this.nodesList);
        this.zoneBands.push({ el: band, index: i });
      }
      prevZone = depth.zoneIndex;

      const x = TRAIL_X[i % TRAIL_X.length]!;
      const num = String(i + 1).padStart(2, "0");
      const item = el("div", "descent-node-item");
      item.style.setProperty("--i", String(i));
      item.style.setProperty("--x", String(x));
      item.style.setProperty("--xn", String(narrowX(x)));
      item.dataset.difficulty = doc.difficulty;
      item.dataset.side = x >= FAR_SIDE_X ? "far" : "near";

      const btn = el("button", "descent-node");
      btn.type = "button";
      btn.setAttribute("aria-haspopup", "dialog");
      btn.dataset.index = String(i);
      const port = el("span", "descent-node__port");
      const badge = el("span", "descent-node__badge");
      const check = svgEl("svg", {
        width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
        "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round",
        "aria-hidden": "true", focusable: "false",
      });
      check.append(svgEl("path", { d: "M5 12.5l4.5 4.5L19 7.5" }));
      badge.append(check);
      btn.append(el("span", "descent-node__pulse"), port, el("span", "descent-node__num", num), badge);

      const label = el("div", "descent-node__label");
      label.setAttribute("aria-hidden", "true");
      const meta = el("span", "descent-node__meta");
      meta.append(
        document.createTextNode(
          `${doc.waves.length} ${doc.waves.length === 1 ? "wave" : "waves"} · `,
        ),
        el("span", "descent-node__difficulty", DIFFICULTY_LABEL[doc.difficulty]),
      );
      label.append(
        el("span", "descent__eyebrow", tr(`Mission ${num} · ${formatDepth(depth.depth)}`, `Missão ${num} · ${formatDepth(depth.depth)}`)),
        el("span", "descent-node__name", level.name),
        meta,
        el("span", "descent-node__lock"),
      );
      item.append(btn, label);
      this.nodesList.append(item);
      this.nodeItems.push(item);
      this.nodeButtons.push(btn);
    });
  }

  private revealMap(index: number): void {
    const item = this.nodeItems[index]!;
    const port = item.querySelector(".descent-node__port")!;
    if (!port.firstChild) port.append(buildMapSvg(this.geos[index]!, "mini").svg);
    item.classList.add("is-revealed");
    const center = this.centers[index];
    if (center) this.track.style.setProperty("--revealed-depth", `${center.y + item.offsetHeight / 2}px`);
  }

  private finishPresentation(): void {
    cancelAnimationFrame(this.arrivalRaf);
    this.arrivalRaf = 0;
    while (this.revealedMaps < this.nodeItems.length) this.revealMap(this.revealedMaps++);
    this.track.style.removeProperty("--revealed-depth");
    this.root.dataset.arrival = "ready";
  }

  private buildCloud(): void {
    for (let k = 0; k < PUFF_COUNT; k++) {
      const puff = el("span", "descent__puff");
      const c = PUFF_COLORS[k % PUFF_COLORS.length]!;
      puff.style.backgroundImage = `radial-gradient(circle, rgba(${c},0.5), rgba(${c},0.19) 37%, rgba(${c},0) 70%)`;
      this.cloud.append(puff);
      this.puffs.push(puff);
    }
    this.cloud.classList.add("is-still");
    this.layoutPuffs("origin");
    this.lens.append(lensRing());
    this.lensSlot.append(lensRing());
  }

  private bindEvents(): void {
    this.nodesList.addEventListener("click", (ev) => {
      const btn = (ev.target as Element | null)?.closest<HTMLButtonElement>(".descent-node");
      if (!btn) return;
      void this.open(Number(btn.dataset.index), btn);
    });
    this.btnQuick.addEventListener("click", () => {
      if (this.phase !== "trail") return;
      if (this.prerequisite) {
        window.location.assign(this.prerequisite.href);
        return;
      }
      const index = this.quickIndex();
      this.scrollToMission(index);
      void this.open(index, this.btnQuick);
    });
    this.btnDive.addEventListener("click", () => void this.dive());
    this.root.querySelector("#descentBriefClose")?.addEventListener("click", () => this.closeBrief());
    this.root.querySelector("#descentBriefBack")?.addEventListener("click", () => this.closeBrief());
    this.root.addEventListener("keydown", (ev) => {
      if (this.arrivalRaf && ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(ev.key)) {
        this.finishPresentation();
      }
      if (ev.key === "Escape" && (this.phase === "brief" || this.phase === "cloud")) {
        ev.preventDefault();
        this.closeBrief();
      }
      if (ev.key !== "Tab" || this.phase === "trail") return;
      if (this.phase !== "brief") {
        ev.preventDefault();
        return;
      }
      const buttons = [...this.brief.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const edge = ev.shiftKey ? buttons[0] : buttons.at(-1);
      if (document.activeElement === edge) {
        ev.preventDefault();
        (ev.shiftKey ? buttons.at(-1) : buttons[0])?.focus({ preventScroll: true });
      }
    });
    this.briefScroll.addEventListener("scroll", () => {
      if (this.phase === "brief" && this.lensSlot.classList.contains("is-pending")) this.landLens();
    }, { passive: true });
    const interruptArrival = (): void => {
      if (this.arrivalRaf && this.root.dataset.arrival !== "ready") this.finishPresentation();
    };
    this.scrollEl.addEventListener("wheel", interruptArrival, { passive: true });
    this.scrollEl.addEventListener("touchstart", interruptArrival, { passive: true });
    this.scrollEl.addEventListener("focusin", interruptArrival);
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", ({ matches }) => {
      if (matches && this.arrivalRaf) {
        this.finishPresentation();
        this.scrollToMission(this.prerequisite ? 0 : this.quickIndex());
      }
    });
    this.scrollEl.addEventListener(
      "scroll",
      () => {
        if (this.scrollRaf) return;
        this.scrollRaf = window.requestAnimationFrame(() => {
          this.scrollRaf = 0;
          this.updateDepth();
        });
      },
      { passive: true },
    );
    window.addEventListener("resize", () => {
      if (!this.isVisible()) return;
      if (this.phase === "brief") this.landLens();
      if (this.phase === "cloud" || this.phase === "descending") this.layoutPuffs("bloom");
    });
  }

  /* ——— Trail state & layout ——— */

  private refreshProgress(): void {
    const saved = this.tutorial ? tutorialProgress(loadClearedMissions()) : loadClearedMissions();
    for (const { id } of this.levels) {
      if (saved.has(id)) this.cleared.add(id);
    }
    this.nextIndex = this.levels.findIndex((l) => !this.cleared.has(l.id));
    const clearedCount = this.cleared.size;
    const campaignLocked = this.prerequisite !== undefined;
    const target = this.quickIndex();

    this.levels.forEach((level, i) => {
      const item = this.nodeItems[i]!;
      const button = this.nodeButtons[i]!;
      const isCleared = this.cleared.has(level.id);
      const isNext = !campaignLocked && i === this.nextIndex && !isCleared;
      const locked = campaignLocked || (this.sequential && !isCleared && !isNext);
      const lockMessage = this.prerequisite?.message ??
        (locked ? tr(`Clear ${this.levels[i - 1]!.name} to unlock.`, `Conclua ${this.levels[i - 1]!.name} para desbloquear.`) : "");
      item.classList.toggle("is-cleared", isCleared);
      item.classList.toggle("is-next", isNext);
      item.classList.toggle("is-locked", locked);
      const current = !campaignLocked && i === target;
      item.classList.toggle("is-current", current);
      if (current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
      button.disabled = locked;
      const lockLabel = item.querySelector(".descent-node__lock");
      if (lockLabel) lockLabel.textContent = lockMessage;
      const doc = level.document;
      const state = locked ? tr("locked", "bloqueada") : isCleared ? tr("cleared", "concluída") : isNext ? tr("next up", "próxima") : tr("not yet cleared", "não concluída");
      button.setAttribute(
        "aria-label",
        tr(`Mission ${i + 1}: ${level.name}. ${formatDepth(this.depths[i]!.depth)}. ${doc.waves.length} ${doc.waves.length === 1 ? "wave" : "waves"}, ${DIFFICULTY_LABEL[doc.difficulty]}, ${state}. ${locked ? lockMessage : "Open briefing."}`, `Missão ${i + 1}: ${level.name}. ${formatDepth(this.depths[i]!.depth)}. ${doc.waves.length} ${doc.waves.length === 1 ? "onda" : "ondas"}, ${DIFFICULTY_LABEL[doc.difficulty]}, ${state}. ${locked ? lockMessage : "Abrir detalhes."}`),
      );
    });

    const progress = this.root.querySelector("#descentProgress");
    if (progress) progress.textContent = tr(`${clearedCount} / ${this.levels.length} cleared`, `${clearedCount} / ${this.levels.length} concluídas`);

    const next = this.levels[target];
    const verb = clearedCount === this.levels.length ? tr("Replay", "Repetir") : tr("Continue", "Continuar");
    const targetLabel = this.prerequisite?.label ?? (next ? `${String(target + 1).padStart(2, "0")} · ${next.name}` : "");
    this.btnQuick.querySelector(".descent__quick-verb")!.textContent = campaignLocked ? tr("Go to", "Ir para") : verb;
    this.btnQuick.querySelector(".descent__quick-target")!.textContent = targetLabel;
    this.btnQuick.hidden = !campaignLocked && !next;
    if (campaignLocked) this.btnQuick.removeAttribute("aria-haspopup");
    else this.btnQuick.setAttribute("aria-haspopup", "dialog");
    this.layoutTrail();
  }

  private layoutTrail(): void {
    const w = this.track.clientWidth;
    const h = this.track.clientHeight;
    if (!w || !h) return;
    this.centers = this.nodeItems.map((item) => ({
      x: item.offsetLeft + item.offsetWidth / 2,
      y: item.offsetTop + item.offsetHeight / 2,
    }));
    if (this.centers.length === 0) return;
    this.pathSvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    this.pathSvg.setAttribute("width", String(w));
    this.pathSvg.setAttribute("height", String(h));

    const pull = (a: { y: number }, b: { y: number }): number => (b.y - a.y) * 0.5;
    const seg = (a: { x: number; y: number }, b: { x: number; y: number }): string => {
      const p = pull(a, b);
      return ` C ${a.x} ${a.y + p}, ${b.x} ${b.y - p}, ${b.x} ${b.y}`;
    };
    const first = this.centers[0]!;
    let all = `M ${first.x} ${first.y}`;
    let coral = "";
    for (let i = 1; i < this.centers.length; i++) {
      const a = this.centers[i - 1]!;
      const b = this.centers[i]!;
      all += seg(a, b);
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      const side = i % 2 === 0 ? -1 : 1;
      coral += ` M${x} ${y} q${side * 17} -6 ${side * 25} -23`;
      coral += ` M${x + side * 15} ${y - 10} q${side * 13} 0 ${side * 21} -6`;
    }
    const last = this.centers[this.centers.length - 1]!;
    all += seg(last, { x: w / 2, y: h });
    const end = this.nextIndex === -1 ? this.centers.length - 1 : this.nextIndex;
    let done = "";
    if (end > 0) {
      done = `M ${first.x} ${first.y}`;
      for (let i = 1; i <= end; i++) done += seg(this.centers[i - 1]!, this.centers[i]!);
      const a = this.centers[end - 1]!;
      this.pathPulse.setAttribute("d", `M ${a.x} ${a.y}${seg(a, this.centers[end]!)}`);
    }
    if (end <= 0) this.pathPulse.removeAttribute("d");
    this.pathAll.setAttribute("d", all);
    this.pathCoral.setAttribute("d", coral);
    this.pathGlow.setAttribute("d", done);
    this.pathDone.setAttribute("d", done);

    for (const band of this.zoneBands) {
      const a = this.centers[band.index - 1];
      const b = this.centers[band.index];
      if (a && b) band.el.style.top = `${Math.round((a.y + b.y) / 2)}px`;
    }
  }

  private quickIndex(): number {
    return this.nextIndex === -1 ? this.levels.length - 1 : this.nextIndex;
  }

  private missionScrollTop(index: number): number {
    const center = this.centers[index];
    if (!center) return 0;
    return this.track.offsetTop + center.y - this.scrollEl.clientHeight / 2;
  }

  private scrollToMission(index: number): void {
    this.scrollEl.scrollTop = this.missionScrollTop(index);
  }

  private celebrateVictory(index: number, target: number): void {
    const won = this.levels[index]!;
    const next = this.levels[this.nextIndex];
    this.victory.textContent = next
      ? tr(`${won.name} cleared · Next: ${next.name}`, `${won.name} concluída · Próxima: ${next.name}`)
      : tr(`${won.name} cleared · ${this.tutorial ? "Tutorial" : "Campaign"} complete`, `${won.name} concluída · ${this.tutorial ? "Tutorial concluído" : "Campanha concluída"}`);
    this.victory.classList.add("is-on");
    this.later(4200, () => this.victory.classList.remove("is-on"));
    if (document.activeElement === this.root) {
      this.nodeButtons[target]?.focus({ preventScroll: true });
    }
    this.nodeItems[index]!.classList.add("is-celebrating");
    if (this.nextIndex === index + 1 || (this.nextIndex < 0 && index === this.levels.length - 1)) {
      this.pathPulse.classList.add("is-celebrating");
    }
    this.later(VICTORY_CELEBRATION_MS, () => {
      this.nodeItems[index]!.classList.remove("is-celebrating");
      this.pathPulse.classList.remove("is-celebrating");
    });
  }

  private updateDepth(): void {
    const top = this.scrollEl.scrollTop;
    const viewH = this.scrollEl.clientHeight;
    const yc = top + viewH / 2 - this.track.offsetTop;
    let f = 0;
    const cs = this.centers;
    if (cs.length > 1) {
      if (yc <= cs[0]!.y) f = (yc - cs[0]!.y) / Math.max(1, cs[0]!.y);
      else {
        let i = 0;
        while (i < cs.length - 2 && yc > cs[i + 1]!.y) i++;
        f = i + (yc - cs[i]!.y) / Math.max(1, cs[i + 1]!.y - cs[i]!.y);
      }
    }
    const depth = depthAtMissionIndex(this.depths, f);
    const zone = zoneForDepth(depth);
    if (this.displayedDepth !== depth) {
      this.displayedDepth = depth;
      const label = formatDepth(depth);
      for (const node of this.depthLabels) node.textContent = label;
    }
    if (this.root.dataset.zone !== zone.id) {
      this.zoneLabel.textContent = zone.name;
      this.root.dataset.zone = zone.id;
    }
    const deepest = this.depths.at(-1)?.depth ?? 1;
    this.root.style.setProperty("--descent-progress", String(depth / deepest));
  }

  /* ——— Cloud, lens, briefing ——— */

  private reduceMotion(): boolean {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  }

  private setPhase(phase: Phase): void {
    if (phase !== "brief") this.mapLens.stop();
    this.phase = phase;
    this.root.dataset.phase = phase;
    const busy = phase !== "trail";
    this.scrollEl.inert = busy;
    this.toolbar.inert = busy;
    this.chrome.inert = busy;
    if (this.skipLink) this.skipLink.inert = busy;
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
    this.status.classList.toggle("is-on", text !== "");
  }

  private clearTimers(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
    delete this.root.dataset.trailTransition;
    this.transitionId++;
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private resetVisuals(): void {
    this.cloud.classList.add("is-still");
    this.lens.classList.add("is-still");
    this.lensSlot.classList.remove("is-pending");
    this.layoutPuffs("origin");
    this.lens.style.opacity = "0";
  }

  private viewport(): { w: number; h: number } {
    return { w: this.root.clientWidth || window.innerWidth, h: this.root.clientHeight || window.innerHeight };
  }

  private layoutPuffs(layout: PuffLayout): void {
    const { w, h } = this.viewport();
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.max(0.48, Math.min(w / 1440, h / 900));
    this.puffs.forEach((puff, k) => {
      const a = (k / PUFF_COUNT) * Math.PI * 2 + (k % 3) * 0.35;
      const base = PUFF_SIZES[k % PUFF_SIZES.length]! * scale;
      let x = this.origin.x;
      let y = this.origin.y;
      let size = 0;
      let opacity = 0;
      if (layout === "bloom") {
        x = cx + Math.cos(a) * (0.09 + 0.044 * (k % 4)) * w;
        y = cy + Math.sin(a) * (0.12 + 0.055 * (k % 4)) * h;
        size = base;
        opacity = 1;
      } else if (layout === "edge") {
        x = cx + Math.cos(a) * (0.55 + 0.042 * (k % 3)) * w;
        y = cy + Math.sin(a) * (0.59 + 0.044 * (k % 3)) * h;
        size = base * 1.15;
        opacity = 0.5;
      } else if (layout === "out") {
        x = cx + Math.cos(a) * 0.95 * w;
        y = cy + Math.sin(a) * 1.05 * h;
        size = base * 1.4;
        opacity = 0;
      }
      puff.style.transform = `translate3d(${(x - PUFF_BASE / 2).toFixed(1)}px, ${(y - PUFF_BASE / 2).toFixed(1)}px, 0) scale(${(size / PUFF_BASE).toFixed(3)})`;
      puff.style.opacity = String(opacity);
    });
  }

  private placeLens(cx: number, cy: number, d: number, opacity: number): void {
    this.lens.style.transform = `translate3d(${(cx - LENS_BASE / 2).toFixed(1)}px, ${(cy - LENS_BASE / 2).toFixed(1)}px, 0) scale(${(d / LENS_BASE).toFixed(4)})`;
    this.lens.style.opacity = String(opacity);
  }

  private slotRect(): { x: number; y: number; d: number } {
    return this.lensRect(this.lensSlot);
  }

  private lensRect(element: HTMLElement): { x: number; y: number; d: number } {
    const r = element.getBoundingClientRect();
    const root = this.root.getBoundingClientRect();
    return { x: r.left - root.left + r.width / 2, y: r.top - root.top + r.height / 2, d: r.width };
  }

  private setLensMap(index: number): void {
    const geo = this.geos[index]!;
    const relief = previewRelief(geo.terrain);
    this.flyingMap?.svg.remove();
    this.flyingMap = buildMapSvg(geo, "lens", relief);
    this.lens.append(this.flyingMap.svg);
    this.mapLens.show(geo, relief);
    const scale = this.brief.querySelector("#descentElevation")!;
    scale.replaceChildren(...(relief.cells.length ? relief.levels : []).map((height) => {
      const item = el("li", "", height === 0 ? "0" : height > 0 ? `↑ +${height}` : `↓ −${-height}`);
      item.style.setProperty("--swatch", elevationColor(height));
      return item;
    }));
  }

  private fillBrief(index: number): void {
    const level = this.levels[index]!;
    const doc = level.document;
    const info = summarizeMission(doc);
    const depth = this.depths[index]!;
    const zone = DESCENT_ZONES[depth.zoneIndex]!;
    const num = String(index + 1).padStart(2, "0");
    const set = (sel: string, text: string): void => {
      const node = this.brief.querySelector(sel);
      if (node) node.textContent = text;
    };
    set("#descentBriefKicker", tr(`Mission ${num} · ${zone.name} · ${formatDepth(depth.depth)}`, `Missão ${num} · ${zone.name} · ${formatDepth(depth.depth)}`));
    set("#descentBriefTitle", level.name);
    set("#descentBriefDesc", this.tutorial || doc.difficulty !== "nightmare" ? doc.description ?? "" : "");
    set("#descentBriefError", "");
    this.brief.dataset.difficulty = doc.difficulty;

    const chips = this.brief.querySelector("#descentBriefChips");
    chips?.replaceChildren(
      el("li", "descent__chip descent__chip--difficulty", DIFFICULTY_LABEL[doc.difficulty]),
      el("li", "descent__chip", tr(`${info.spawnCount} ${info.spawnCount === 1 ? "spawn trench" : "spawn trenches"}`, `${info.spawnCount} ${info.spawnCount === 1 ? "fossa de origem" : "fossas de origem"}`)),
      el("li", "descent__chip", tr(`${info.pathCount} ${info.pathCount === 1 ? "coral path" : "coral paths"}`, `${info.pathCount} ${info.pathCount === 1 ? "caminho de coral" : "caminhos de coral"}`)),
    );

    const stats = this.brief.querySelector("#descentBriefStats");
    const stat = (label: string, value: string, mod?: string): HTMLElement => {
      const box = el("div", mod ? `descent__stat ${mod}` : "descent__stat");
      box.append(el("dt", "descent__eyebrow", label), el("dd", "descent__stat-value", value));
      return box;
    };
    stats?.replaceChildren(
      stat(tr("Waves", "Ondas"), String(info.waves)),
      stat(tr("Boss waves", "Ondas de chefes"), String(info.bossWaves)),
      stat(tr("Shells", "Conchas"), String(info.startingShells), "descent__stat--shells"),
      stat(tr("Citadel HP", "Vida da Cidadela"), String(info.citadelHp)),
    );

    const threats = this.brief.querySelector("#descentBriefThreats");
    threats?.replaceChildren(
      ...info.threats.map((t) => {
        const li = el("li", "descent__threat");
        const img = el("img");
        const name = setEnemyPortrait(img, t.type, t.armored, t.variant);
        img.alt = "";
        img.decoding = "async";
        const heading = el("div", "descent__threat-heading");
        heading.append(el("span", "descent__threat-name", name));
        const details = el("div", "descent__threat-details");
        details.append(el("span", "descent__threat-count", `×${t.count}`));
        if (t.armored) {
          li.classList.add("descent__threat--armored");
          details.append(el("span", "descent__threat-armor", tr("Armored", "Blindado")));
        }
        heading.append(details);
        const identity = el("div", "descent__threat-identity");
        identity.append(img, heading);
        const durability = el("div", "descent__threat-durability");
        durability.setAttribute("aria-hidden", "true");
        const maximum = t.hp[1] + t.shield[1];
        durability.style.setProperty("--hp-share", `${maximum > 0 ? t.hp[1] / maximum * 100 : 0}%`);
        durability.append(el("span", "descent__threat-health"), el("span", "descent__threat-shield"));
        const stats = el("dl", "descent__threat-stats");
        for (const [label, value] of [
          ["HP", formatEnemyStat(t.hp)],
          [tr("Shield", "Escudo"), formatEnemyStat(t.shield)],
          [tr("Speed", "Velocidade"), tr(`${formatEnemyStat(t.speed)} tiles/s`, `${formatEnemyStat(t.speed)} casas/s`)],
        ] as const) {
          const pair = el("div", "descent__threat-stat");
          pair.append(el("dt", "", label), el("dd", "", value));
          stats.append(pair);
        }
        li.append(identity, durability, stats);
        return li;
      }),
    );

    const isCleared = this.cleared.has(level.id);
    const label = this.btnDive.querySelector(".descent__dive-label");
    if (label) label.textContent = isCleared ? tr("Dive again", "Mergulhar novamente") : tr("Dive", "Mergulhar");
  }

  private async open(index: number, returnFocus: HTMLElement): Promise<void> {
    if (this.phase !== "trail" || !this.levels[index] || this.nodeButtons[index]?.disabled) return;
    this.finishPresentation();
    this.clearTimers();
    const transition = this.transitionId;
    this.victory.classList.remove("is-on");
    this.victory.textContent = "";
    this.root.querySelectorAll(".is-celebrating").forEach((node) => node.classList.remove("is-celebrating"));
    this.selected = index;
    this.returnFocus = returnFocus;
    this.fillBrief(index);
    this.setLensMap(index);
    this.origin = this.lensRect(this.nodeButtons[index]!);

    this.setPhase("cloud");
    if (this.reduceMotion()) {
      this.showBrief();
      return;
    }
    this.layoutPuffs("origin");
    this.placeLens(this.origin.x, this.origin.y, this.origin.d, 1);
    this.setStatus(tr(`Mapping ${this.levels[index]!.name}…`, `Mapeando ${this.levels[index]!.name}…`));
    this.status.focus({ preventScroll: true });

    await afterPaint();
    if (transition !== this.transitionId) return;
    this.cloud.classList.remove("is-still");
    this.lens.classList.remove("is-still");
    const { w, h } = this.viewport();
    this.layoutPuffs("bloom");
    this.placeLens(w / 2, h / 2, Math.min(360, Math.min(w, h) * 0.42), 1);
    this.later(CLOUD_TO_BRIEF_MS, () => this.showBrief());
  }

  private showBrief(): void {
    this.setPhase("brief");
    this.setStatus("");
    this.brief.inert = false;
    if (!this.brief.open) this.brief.show();
    this.briefScroll.scrollTop = 0;
    this.btnDive.disabled = false;
    this.btnDive.focus({ preventScroll: true });
    if (this.reduceMotion()) {
      this.landLens();
      return;
    }
    this.lensSlot.classList.add("is-pending");
    this.layoutPuffs("edge");
    const s = this.slotRect();
    this.placeLens(s.x, s.y, s.d, 1);
    this.later(LENS_FLIGHT_MS, () => {
      if (this.phase === "brief") this.landLens();
    });
  }

  /** The flying lens hands over to the static one inside the briefing (which scrolls with it). */
  private landLens(): void {
    this.lensSlot.classList.remove("is-pending");
    this.lens.classList.add("is-still");
    this.lens.style.opacity = "0";
  }

  private closeBrief(): void {
    if (this.phase !== "brief" && this.phase !== "cloud") return;
    this.clearTimers();
    this.brief.close();
    this.setStatus("");
    this.resetVisuals();
    this.setPhase("trail");
    this.returnFocus?.focus();
  }

  private async dive(): Promise<void> {
    if (this.phase !== "brief") return;
    this.clearTimers();
    const transition = this.transitionId;
    const level = this.levels[this.selected]!;
    const reduce = this.reduceMotion();
    this.btnDive.disabled = true;

    // Hand the map back from the briefing to the flying lens and gather the cloud.
    if (!reduce) {
      this.flyingMap?.project(this.mapLens.projection());
      const anchor = this.lensSlot.classList.contains("is-pending") ? this.lens : this.lensSlot;
      const s = this.lensRect(anchor);
      this.lens.classList.add("is-still");
      this.placeLens(s.x, s.y, s.d, 1);
      this.lensSlot.classList.add("is-pending");
    }
    this.brief.inert = true;
    this.setPhase("descending");
    this.setStatus(tr(`Descending into ${level.name}…`, `Descendo para ${level.name}…`));
    this.status.focus({ preventScroll: true });
    await afterPaint();
    if (transition !== this.transitionId) return;
    if (!reduce) {
      this.lens.classList.remove("is-still");
      const { w, h } = this.viewport();
      this.placeLens(w / 2, h / 2, Math.min(420, Math.min(w, h) * 0.5), 1);
      this.layoutPuffs("bloom");
      await wait(DIVE_COVER_MS);
      if (transition !== this.transitionId) return;
    }
    this.brief.close();

    let started = false;
    try {
      started = await this.onDive(level.document);
    } catch (err) {
      console.error(err);
    }
    if (transition !== this.transitionId) return;
    if (!started) {
      this.resetVisuals();
      this.setPhase("brief");
      this.setStatus("");
      this.brief.inert = false;
      this.brief.show();
      this.btnDive.disabled = false;
      this.btnDive.focus({ preventScroll: true });
      const error = this.brief.querySelector("#descentBriefError");
      if (error) error.textContent = tr("Unable to load this mission. Try Dive again.", "Não foi possível carregar esta missão. Tente mergulhar novamente.");
      return;
    }
    this.reveal();
  }

  /** Dissolve the cloud over the running game, then hide the menu. */
  private reveal(): void {
    this.setPhase("reveal");
    this.setStatus("");
    const finish = (): void => {
      this.hide();
      this.btnDive.disabled = false;
      this.onHidden?.();
    };
    this.onReveal?.();
    if (this.reduceMotion()) {
      finish();
      return;
    }
    const { w, h } = this.viewport();
    this.layoutPuffs("out");
    this.placeLens(w / 2, h / 2, Math.min(420, Math.min(w, h) * 0.5) * 4, 0);
    this.later(REVEAL_MS, finish);
  }
}
