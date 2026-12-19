import { tr } from "../i18n/runtime.js";
import { Vector3, type Camera } from "three";
import { countEnemyVariants, type EnemyVariantCount } from "../game/enemy-variant-counts.js";
import type { MapDocument, WaveDefinition } from "../game/map-types.js";
import type { WaveDirector } from "../game/wave-director.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";
import { setEnemyPortrait } from "./enemy-portraits.js";
import { closestForecastEdge, placeSpawnPopup, type ForecastPoint, type ForecastRect } from "./spawn-wave-layout.js";
import { hudSafeBounds } from "./hud-layout.js";
import "./spawn-wave-preview.css";

const SPAWN_PREVIEW_ANCHOR_Y = MAP_TILE_SURFACE_Y + 0.2;
const SVG_NS = "http://www.w3.org/2000/svg";
const CHIP_RADIUS = 6;
const TIP_HALF_WIDTH = 5;
const TIP_HEIGHT = 5;
const HUD_OBSTACLES = ".hud-vitals, .tutorial-objectives, .hud-armory-dock, .hud-utilities, " +
  "#spellPanel, #hudSettingsPanel, #placementDock, #placementMarker, .defense-cell-actions";

type SpawnChip = {
  spawnId: string;
  anchor: Vector3;
  firstDelay: number;
  card: HTMLElement;
  open: HTMLButtonElement;
  details: HTMLElement;
  frame: SVGPathElement;
  progress: SVGPathElement;
  outline: string;
};

type Forecast = {
  chip: SpawnChip;
  anchor: ForecastPoint | undefined;
  remaining: number | undefined;
  width: number;
  height: number;
  card?: ForecastRect;
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, className: string, text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

/** Point the original outlined callout toward the portal, whichever side the layout finds. */
function chipOutline(card: ForecastRect, anchor: ForecastPoint, edge: ForecastPoint): string {
  const left = 1, top = 1, right = card.width - 1, bottom = card.height - 1;
  const radius = CHIP_RADIUS;
  const dx = anchor.x - edge.x, dy = anchor.y - edge.y;
  const side = Math.abs(dx) > Math.abs(dy)
    ? dx > 0 ? "right" : "left"
    : dy > 0 ? "bottom" : "top";
  const x = Math.max(left + radius + TIP_HALF_WIDTH, Math.min(right - radius - TIP_HALF_WIDTH, edge.x - card.left));
  const y = Math.max(top + radius + TIP_HALF_WIDTH, Math.min(bottom - radius - TIP_HALF_WIDTH, edge.y - card.top));
  const path = [
    `M ${left + radius} ${top}`,
    side === "top" ? `H ${x - TIP_HALF_WIDTH} L ${x} ${top - TIP_HEIGHT} L ${x + TIP_HALF_WIDTH} ${top}` : "",
    `H ${right - radius} Q ${right} ${top} ${right} ${top + radius}`,
    side === "right" ? `V ${y - TIP_HALF_WIDTH} L ${right + TIP_HEIGHT} ${y} L ${right} ${y + TIP_HALF_WIDTH}` : "",
    `V ${bottom - radius} Q ${right} ${bottom} ${right - radius} ${bottom}`,
    side === "bottom" ? `H ${x + TIP_HALF_WIDTH} L ${x} ${bottom + TIP_HEIGHT} L ${x - TIP_HALF_WIDTH} ${bottom}` : "",
    `H ${left + radius} Q ${left} ${bottom} ${left} ${bottom - radius}`,
    side === "left" ? `V ${y + TIP_HALF_WIDTH} L ${left - TIP_HEIGHT} ${y} L ${left} ${y - TIP_HALF_WIDTH}` : "",
    `V ${top + radius} Q ${left} ${top} ${left + radius} ${top} Z`,
  ].join(" ");
  return path;
}

function buildRoster(variants: EnemyVariantCount[], label: string, detailed = false): HTMLUListElement {
  const list = element("ul", "spawn-wave-chip__list");
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", label);
  for (const { type, armored, variant, count } of variants) {
    const row = element("li", "spawn-wave-chip__row");
    const portrait = element("img", "spawn-wave-chip__portrait");
    const name = setEnemyPortrait(portrait, type, armored, variant);
    const enemy = armored ? tr(`Armored ${name}`, `${name} blindado`) : name;
    portrait.alt = detailed ? "" : enemy;
    portrait.decoding = "async";
    row.title = enemy;
    row.append(portrait);
    if (armored) {
      const shield = element("span", "spawn-wave-chip__shield");
      shield.setAttribute("aria-hidden", "true");
      row.append(shield);
    }
    if (detailed) row.append(element("span", "spawn-wave-chip__enemy", enemy));
    row.append(element("span", "spawn-wave-chip__count", `×${count}`));
    list.append(row);
  }
  return list;
}

export class SpawnWavePreview {
  private readonly layer = element("div", "spawn-wave-preview");
  private readonly manifest = element("aside", "spawn-wave-manifest");
  private readonly more = element("button", "spawn-wave-manifest__trigger", tr("Next wave", "Próxima onda"));
  private readonly panel = element("section", "spawn-wave-manifest__panel");
  private readonly list = element("div", "spawn-wave-manifest__list");
  private readonly close = element("button", "spawn-wave-manifest__close", "×");
  private readonly projected = new Vector3();
  private readonly hud: HTMLElement | null;
  private chips: SpawnChip[] = [];
  private wave: WaveDefinition | undefined;
  private selected: SpawnChip | undefined;
  private opener: HTMLButtonElement | undefined;
  private focusAfterLayout: HTMLButtonElement | undefined;

  constructor(
    private readonly host: HTMLElement,
    private readonly doc: MapDocument,
    private readonly director: Pick<WaveDirector, "getPhase" | "getFirstSpawnDelayRemaining">,
    private readonly spawnAnchor = (x: number, z: number) => worldFromGrid(x, z, doc, SPAWN_PREVIEW_ANCHOR_Y),
  ) {
    this.hud = host.closest("#gameScreen")?.querySelector<HTMLElement>("#gameHud") ?? null;
    this.layer.hidden = true;
    host.append(this.layer);

    this.manifest.hidden = true;
    this.more.type = "button";
    this.more.setAttribute("aria-controls", "spawnWaveDetails");
    this.more.setAttribute("aria-expanded", "false");
    this.more.addEventListener("click", () => {
      if (this.panel.hidden) this.openDetails();
      else this.closeDetails(true);
    });
    this.panel.id = "spawnWaveDetails";
    this.panel.hidden = true;
    this.panel.setAttribute("aria-label", tr("Next wave details", "Detalhes da próxima onda"));
    this.close.type = "button";
    this.close.setAttribute("aria-label", tr("Close wave forecast", "Fechar previsão da onda"));
    this.close.addEventListener("click", () => this.closeDetails(true));
    const heading = element("div", "spawn-wave-manifest__heading");
    heading.append(element("h2", "spawn-wave-manifest__title", tr("Next wave", "Próxima onda")), this.close);
    this.panel.append(heading, this.list);
    this.manifest.append(this.more, this.panel);
    (this.hud?.querySelector("#hudMissionRail") ?? host).append(this.manifest);
  }

  sync(wave: WaveDefinition | undefined, prepRemaining: number, camera: Camera, targeting: boolean): void {
    if (!wave) {
      this.layer.hidden = true;
      this.manifest.hidden = true;
      this.closeDetails(false);
      return;
    }

    if (this.wave !== wave) this.buildChips(wave);
    this.layer.classList.toggle("spawn-wave-preview--targeting", targeting);
    for (const { open } of this.chips) {
      if (open.disabled !== targeting) open.disabled = targeting;
    }
    if (this.layer.hidden) this.layer.hidden = false;
    const view = this.host.getBoundingClientRect();
    const bounds = hudSafeBounds(view);
    if (!this.panel.hidden) {
      const panelTop = this.more.getBoundingClientRect().bottom + 5;
      this.panel.style.setProperty("--forecast-panel-height", `${Math.max(44, view.top + bounds.top + bounds.height - panelTop)}px`);
    }
    const blockers = this.readHudRects(view);
    const preparing = this.director.getPhase() === "prep";

    camera.updateMatrixWorld();
    const forecasts = this.chips.map((chip): Forecast => {
      const p = this.projected.copy(chip.anchor).project(camera);
      const visible = Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1;
      const anchor = visible ? { x: (p.x + 1) * view.width / 2, y: (1 - p.y) * view.height / 2 } : undefined;
      const remaining = preparing
        ? prepRemaining + chip.firstDelay
        : this.director.getFirstSpawnDelayRemaining(chip.spawnId);
      return { chip, anchor, remaining, width: chip.card.offsetWidth, height: chip.card.offsetHeight };
    });

    const obstacles = [...blockers];
    let pending = 0;
    let unplaced = 0;
    for (const forecast of forecasts) {
      const { anchor, remaining, width, height } = forecast;
      if (remaining === undefined) continue;
      pending++;
      const otherPortals = forecasts.flatMap((other) =>
        other !== forecast && other.anchor && other.remaining !== undefined
          ? [{ left: other.anchor.x - 6, top: other.anchor.y - 6, width: 12, height: 12 }] : [],
      );
      forecast.card = anchor && placeSpawnPopup(anchor, width, height, bounds, [...obstacles, ...otherPortals]);
      if (forecast.card) obstacles.push(forecast.card);
      else unplaced++;
    }

    if (!pending) this.closeDetails(false);
    const inspected = forecasts.find(({ chip }) => chip === this.selected);
    if (inspected && inspected.remaining === undefined) {
      this.selected?.open.setAttribute("aria-expanded", "false");
      this.selected = undefined;
    }
    const focusWasOnChip = forecasts.some(({ chip, card }) => !card && chip.open === document.activeElement);
    for (const forecast of forecasts) this.showForecast(forecast, wave.prepTime);
    this.manifest.hidden = unplaced === 0 && this.panel.hidden;
    const label = unplaced > 0
      ? tr(`Next wave details, ${unplaced} ${unplaced === 1 ? "portal" : "portals"} without a map preview`, `Detalhes da próxima onda, ${unplaced} ${unplaced === 1 ? "portal sem prévia" : "portais sem prévia"} no mapa`)
      : tr("Next wave details", "Detalhes da próxima onda");
    if (this.more.getAttribute("aria-label") !== label) this.more.setAttribute("aria-label", label);
    const focus = this.focusAfterLayout;
    this.focusAfterLayout = undefined;
    if (focus?.isConnected && !focus.disabled && !focus.closest("[hidden]")) {
      focus.focus({ preventScroll: true });
    } else if ((focus || focusWasOnChip) && !this.manifest.hidden) {
      this.more.focus({ preventScroll: true });
    } else if (focus) {
      const visible = forecasts.find(({ card, chip }) => card && !chip.open.disabled);
      visible?.chip.open.focus({ preventScroll: true });
    }
  }

  private readHudRects(view: DOMRect): ForecastRect[] {
    const nodes = Array.from(this.hud?.querySelectorAll<HTMLElement>(HUD_OBSTACLES) ?? []);
    if (!this.manifest.hidden) nodes.push(this.panel.hidden ? this.more : this.manifest, this.panel);
    return nodes.flatMap((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return width > 0 && height > 0
        ? [{ left: left - view.left, top: top - view.top, width, height }]
        : [];
    });
  }

  private showForecast({ chip, card, anchor, remaining }: Forecast, prepTime: number): void {
    const onBoard = card !== undefined && anchor !== undefined && remaining !== undefined;
    if (chip.card.hidden === onBoard) chip.card.hidden = !onBoard;
    const hideDetails = remaining === undefined || Boolean(this.selected && chip !== this.selected);
    if (chip.details.hidden !== hideDetails) chip.details.hidden = hideDetails;
    if (!onBoard) return;

    chip.card.style.left = `${card.left}px`;
    chip.card.style.top = `${card.top}px`;
    const duration = prepTime + chip.firstDelay;
    const fraction = duration > 0 ? 1 - Math.min(1, remaining / duration) : 1;
    chip.card.style.setProperty("--spawn-progress", String(fraction));
    const edge = closestForecastEdge(anchor, card);
    const outline = chipOutline(card, anchor, edge);
    if (chip.outline !== outline) {
      chip.outline = outline;
      chip.frame.setAttribute("d", outline);
      chip.progress.setAttribute("d", outline);
    }
  }

  private buildChips(wave: WaveDefinition): void {
    this.closeDetails(false);
    this.wave = wave;
    this.chips = [];
    this.layer.replaceChildren();
    this.list.replaceChildren();

    this.doc.spawnPoints.forEach(({ id, position }, index) => {
      const groups = wave.groups.filter((group) => group.spawnId === id);
      if (!groups.length) return;
      const label = tr(`Spawn ${index + 1}`, `Origem ${index + 1}`);
      const marker = index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
      const variants = countEnemyVariants(groups);
      const card = element("article", "spawn-wave-chip");
      card.dataset.spawnId = id;
      card.style.setProperty("--spawn-columns", String(Math.min(3, Math.ceil(variants.length / 3))));
      const open = element("button", "spawn-wave-chip__open");
      open.type = "button";
      open.setAttribute("aria-label", tr(`Inspect next wave at spawn ${index + 1}, portal ${marker}`, `Inspecionar próxima onda na origem ${index + 1}, portal ${marker}`));
      open.setAttribute("aria-controls", this.panel.id);
      open.setAttribute("aria-expanded", "false");
      open.append(element("span", "spawn-wave-chip__spawn", marker));
      const outline = document.createElementNS(SVG_NS, "svg");
      outline.classList.add("spawn-wave-chip__outline");
      outline.setAttribute("aria-hidden", "true");
      const defs = document.createElementNS(SVG_NS, "defs");
      const gradient = document.createElementNS(SVG_NS, "linearGradient");
      gradient.id = `spawn-forecast-glass-${index}`;
      gradient.setAttribute("x1", "0%");
      gradient.setAttribute("y1", "0%");
      gradient.setAttribute("x2", "100%");
      gradient.setAttribute("y2", "100%");
      for (const [offset, color] of [["0%", "var(--hud-glass-light)"], ["78%", "var(--hud-glass-dark)"]]) {
        const stop = document.createElementNS(SVG_NS, "stop");
        stop.setAttribute("offset", offset);
        stop.style.stopColor = color;
        gradient.append(stop);
      }
      defs.append(gradient);
      const frame = document.createElementNS(SVG_NS, "path");
      frame.classList.add("spawn-wave-chip__frame");
      frame.setAttribute("fill", `url(#${gradient.id})`);
      const progress = document.createElementNS(SVG_NS, "path");
      progress.classList.add("spawn-wave-chip__progress");
      progress.setAttribute("pathLength", "1");
      outline.append(defs, frame, progress);
      card.append(outline, open, buildRoster(variants, tr(`Next wave at spawn ${index + 1}`, `Próxima onda na origem ${index + 1}`)));

      const details = element("section", "spawn-wave-manifest__spawn");
      details.dataset.spawnId = id;
      details.append(element("h3", "spawn-wave-manifest__spawn-name", `${marker} · ${label}`), buildRoster(variants, `${label} roster`, true));
      const chip: SpawnChip = {
        spawnId: id,
        anchor: this.spawnAnchor(...position),
        firstDelay: Math.min(...groups.map(({ delay }) => delay)),
        card, open, details, frame, progress, outline: "",
      };
      open.addEventListener("click", () => {
        if (!this.panel.hidden && this.selected === chip) this.closeDetails(true);
        else this.openDetails(chip);
      });
      card.addEventListener("click", (event) => {
        if (!(event.target instanceof Node) || !open.contains(event.target)) open.click();
      });
      this.chips.push(chip);
      this.layer.append(card);
      this.list.append(details);
    });
  }

  handleEscape(): boolean {
    if (this.panel.hidden) return false;
    this.closeDetails(true);
    return true;
  }

  private openDetails(chip?: SpawnChip): void {
    this.selected?.open.setAttribute("aria-expanded", "false");
    this.selected = chip;
    this.opener = chip?.open ?? this.more;
    chip?.open.setAttribute("aria-expanded", "true");
    this.manifest.hidden = false;
    this.panel.hidden = false;
    this.more.setAttribute("aria-expanded", "true");
    this.close.focus({ preventScroll: true });
  }

  private closeDetails(restoreFocus: boolean): void {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    this.more.setAttribute("aria-expanded", "false");
    this.selected?.open.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.focusAfterLayout = this.opener;
    this.selected = undefined;
    this.opener = undefined;
  }

  dispose(): void {
    this.layer.remove();
    this.manifest.remove();
  }
}
