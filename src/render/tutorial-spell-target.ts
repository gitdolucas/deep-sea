import { tr } from "../i18n/runtime.js";
import { supplyName } from "../i18n/supplies.js";
import { Vector3, type Camera } from "three";
import { SUPPLY_CARDS, type AreaSupplyCardId } from "../game/supply-cards.js";
import type { MapDocument } from "../game/map-types.js";
import type { GridPos } from "../game/types.js";
import { claimTutorialHint } from "./tutorial-seen-hints.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";

/** A non-intercepting, screen-space marker following a currently valid spell target. */
export class TutorialSpellTarget {
  private readonly marker = document.createElement("div");
  private readonly hint = document.createElement("span");
  private readonly status = document.createElement("p");
  private readonly projected = new Vector3();
  private hintShown = false;

  constructor(host: HTMLElement, private readonly doc: MapDocument) {
    this.marker.className = "tutorial-spell-target";
    this.marker.setAttribute("aria-hidden", "true");
    this.marker.hidden = true;
    this.hint.className = "tutorial-spell-target__hint";
    this.marker.append(this.hint);
    this.status.id = "tutorialSpellTargetStatus";
    this.status.className = "sr-only";
    this.status.setAttribute("role", "status");
    host.append(this.marker, this.status);
  }

  screenPosition(position: GridPos, camera: Camera): readonly [number, number] | undefined {
    const p = this.projected.copy(worldFromGrid(...position, this.doc, MAP_TILE_SURFACE_Y)).project(camera);
    if (Math.abs(p.x) >= 1 || Math.abs(p.y) >= 1 || Math.abs(p.z) >= 1) return;
    return [(p.x + 1) * window.innerWidth / 2, (1 - p.y) * window.innerHeight / 2];
  }

  update(position: GridPos | undefined, card: AreaSupplyCardId | undefined, camera: Camera, announce = false): void {
    if (!position || !card) { this.marker.hidden = true; this.status.textContent = ""; return; }
    const status = announce ? tr(`Suggested tile: column ${position[0] + 1}, row ${position[1] + 1}. Use arrow keys and Enter to cast.`, `Casa sugerida: coluna ${position[0] + 1}, linha ${position[1] + 1}. Use as setas e Enter para lançar.`) : "";
    if (this.status.textContent !== status) this.status.textContent = status;
    const screen = this.screenPosition(position, camera);
    if (!screen) { this.marker.hidden = true; return; }
    if (!this.hintShown) {
      this.hintShown = true;
      this.hint.classList.toggle("tutorial-spell-hint--arrow-only", !claimTutorialHint("spell-target"));
    }
    this.marker.hidden = false;
    this.marker.dataset.gridX = String(position[0]);
    this.marker.dataset.gridZ = String(position[1]);
    const text = tr(`Target this tile to cast ${SUPPLY_CARDS[card].name}.`, `Mire nesta casa para lançar ${supplyName(card)}.`);
    if (this.hint.textContent !== text) this.hint.textContent = text;
    const [x, y] = screen;
    this.marker.style.left = `${x}px`;
    this.marker.style.top = `${y}px`;
    const width = this.hint.getBoundingClientRect().width;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, x - width / 2));
    this.hint.style.left = `${left - x + 22}px`;
    this.hint.style.setProperty("--target-arrow-x", `${Math.max(11, Math.min(width - 11, x - left))}px`);
  }

  dispose(): void { this.marker.remove(); this.status.remove(); }
}
