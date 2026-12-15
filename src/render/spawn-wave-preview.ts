import { Vector3, type Camera } from "three";
import { countEnemyVariants, type EnemyVariantCount } from "../game/enemy-variant-counts.js";
import type { MapDocument, WaveDefinition } from "../game/map-types.js";
import type { WaveDirector } from "../game/wave-director.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";
import { setEnemyPortrait } from "./enemy-portraits.js";
import "./spawn-wave-preview.css";

const SPAWN_PREVIEW_ANCHOR_Y = MAP_TILE_SURFACE_Y + 0.2;
const SVG_NS = "http://www.w3.org/2000/svg";
const CORNER_RADIUS = 6;
const TIP_HALF_WIDTH = 5;
const TIP_HEIGHT = 6;

type SpawnChip = {
  spawnId: string;
  anchor: Vector3;
  firstDelay: number;
  frame: SVGPathElement;
  progress: SVGPathElement;
};

/** Trace clockwise from top center, including both sides of the spawn pointer. */
function chipOutline(width: number, height: number): string {
  const left = 1;
  const top = 1;
  const right = width - 1;
  const bottom = height - 1;
  const center = width / 2;
  const radius = CORNER_RADIUS;
  return [
    `M ${center} ${top} H ${right - radius}`,
    `Q ${right} ${top} ${right} ${top + radius}`,
    `V ${bottom - radius} Q ${right} ${bottom} ${right - radius} ${bottom}`,
    `H ${center + TIP_HALF_WIDTH} L ${center} ${bottom + TIP_HEIGHT} L ${center - TIP_HALF_WIDTH} ${bottom}`,
    `H ${left + radius} Q ${left} ${bottom} ${left} ${bottom - radius}`,
    `V ${top + radius} Q ${left} ${top} ${left + radius} ${top} Z`,
  ].join(" ");
}

function buildEnemyRow({ type, armored, variant, count }: EnemyVariantCount): HTMLLIElement {
  const row = document.createElement("li");
  row.className = "spawn-wave-chip__row";

  const portrait = document.createElement("img");
  const name = setEnemyPortrait(portrait, type, armored, variant);
  portrait.alt = armored ? `Armored ${name}` : name;
  row.title = portrait.alt;
  portrait.decoding = "async";
  row.appendChild(portrait);

  if (armored) {
    const shield = document.createElement("span");
    shield.className = "spawn-wave-chip__shield";
    shield.setAttribute("aria-hidden", "true");
    row.appendChild(shield);
  }

  const quantity = document.createElement("span");
  quantity.className = "spawn-wave-chip__count";
  quantity.textContent = `×${count}`;
  row.appendChild(quantity);
  return row;
}

export class SpawnWavePreview {
  private readonly layer = document.createElement("div");
  private readonly projected = new Vector3();
  private readonly spawns: { id: string; anchor: Vector3 }[];
  private readonly chips = new Map<HTMLElement, SpawnChip>();
  private readonly chipSizes = new ResizeObserver((entries) => {
    for (const { target, contentRect: { width, height } } of entries) {
      const chip = this.chips.get(target as HTMLElement);
      if (!chip || width === 0 || height === 0) continue;
      const outline = chipOutline(width, height);
      chip.frame.setAttribute("d", outline);
      chip.progress.setAttribute("d", outline);
    }
  });
  private wave: WaveDefinition | undefined;

  constructor(host: HTMLElement, doc: MapDocument, private readonly director: WaveDirector) {
    this.spawns = doc.spawnPoints.map(({ id, position: [x, z] }) => ({
      id,
      anchor: worldFromGrid(x, z, doc, SPAWN_PREVIEW_ANCHOR_Y),
    }));
    this.layer.className = "spawn-wave-preview";
    this.layer.hidden = true;
    host.appendChild(this.layer);
  }

  sync(wave: WaveDefinition | undefined, prepRemaining: number, camera: Camera): void {
    if (!wave) {
      this.layer.hidden = true;
      return;
    }

    if (this.wave !== wave) this.buildChips(wave);
    const preparing = this.director.getPhase() === "prep";

    camera.updateMatrixWorld();
    let anyVisible = false;
    for (const [chip, { spawnId, anchor, firstDelay }] of this.chips) {
      const remaining = preparing
        ? prepRemaining + firstDelay
        : this.director.getFirstSpawnDelayRemaining(spawnId);
      const p = this.projected.copy(anchor).project(camera);
      if (remaining === undefined || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) {
        chip.hidden = true;
        continue;
      }

      const duration = wave.prepTime + firstDelay;
      const remainingFraction = duration > 0 ? Math.min(1, remaining / duration) : 0;
      chip.style.setProperty("--spawn-first-mob-remaining", String(remainingFraction));
      chip.style.left = `${(p.x + 1) * 50}%`;
      chip.style.top = `${(1 - p.y) * 50}%`;
      chip.hidden = false;
      anyVisible = true;
    }
    this.layer.hidden = !anyVisible;
  }

  private buildChips(wave: WaveDefinition): void {
    this.wave = wave;
    this.chipSizes.disconnect();
    this.chips.clear();
    this.layer.replaceChildren();

    this.spawns.forEach(({ id, anchor }, index) => {
      const groups = wave.groups.filter((group) => group.spawnId === id);
      if (groups.length === 0) return;
      const variants = countEnemyVariants(groups);
      const firstDelay = Math.min(...groups.map((group) => group.delay));

      const element = document.createElement("div");
      element.className = "spawn-wave-chip";
      element.dataset.spawnId = id;
      const list = document.createElement("ul");
      list.className = "spawn-wave-chip__list";
      list.setAttribute("role", "list");
      list.setAttribute("aria-label", `Next wave at spawn ${index + 1}`);
      list.append(...variants.map(buildEnemyRow));

      const outline = document.createElementNS(SVG_NS, "svg");
      outline.classList.add("spawn-wave-chip__outline");
      outline.setAttribute("aria-hidden", "true");
      const frame = document.createElementNS(SVG_NS, "path");
      frame.classList.add("spawn-wave-chip__frame");
      const progress = document.createElementNS(SVG_NS, "path");
      progress.classList.add("spawn-wave-chip__progress");
      progress.setAttribute("pathLength", "1");
      outline.append(frame, progress);

      element.append(outline, list);
      this.layer.appendChild(element);
      this.chips.set(element, { spawnId: id, anchor, firstDelay, frame, progress });
      this.chipSizes.observe(element);
    });
  }

  dispose(): void {
    this.chipSizes.disconnect();
    this.layer.remove();
  }
}
