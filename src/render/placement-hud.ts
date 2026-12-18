import { tr } from "../i18n/runtime.js";
import { Vector3, type Camera } from "three";
import type { DefensePlacementBlockReason } from "../game/game-session.js";
import { ARMORY_CARD_PERK, ARMORY_DISPLAY_NAME } from "../i18n/armory.js";
import { defenseEngagementRadius } from "../game/defense-coverage.js";
import type { DefenseTypeKey } from "../game/types.js";
import { hudRectsOverlap, hudSafeBounds, readHudRects, rectInsideHudBounds } from "./hud-layout.js";

export const PLACEMENT_BLOCK_TEXT: Record<DefensePlacementBlockReason, string> = {
  outside: tr("Outside the board", "Fora do tabuleiro"),
  route: tr("Enemy route", "Rota inimiga"),
  decoration: tr("Decoration occupies this tile", "Uma decoração ocupa esta casa"),
  citadel: tr("Citadel occupies this tile", "A Cidadela ocupa esta casa"),
  slope: tr("Sloped terrain", "Terreno inclinado"),
  occupied: tr("A defense occupies this tile", "Uma defesa ocupa esta casa"),
  unavailable: tr("Unavailable in this mission", "Indisponível nesta missão"),
  tutorial: tr("Build on the marked tile", "Construa na casa marcada"),
  ended: tr("Match ended", "Partida encerrada"),
};

export type PlacementFeedback = {
  state: "ready" | "valid" | "blocked";
  text: string;
};

/** A dock and a projected label share the same placement feedback. */
export class PlacementHud {
  private readonly name: HTMLElement;
  private readonly perk: HTMLElement;
  private readonly range: HTMLElement;
  private readonly cost: HTMLElement;
  private readonly credit: HTMLElement;
  private readonly status: HTMLElement;
  private readonly markerText: HTMLElement;
  private readonly projected = new Vector3();
  private type: DefenseTypeKey | null = null;

  constructor(private readonly dock: HTMLElement, private readonly marker: HTMLElement) {
    this.name = dock.querySelector("#placementName")!;
    this.perk = dock.querySelector("#placementPerk")!;
    this.range = dock.querySelector("#placementRange")!;
    this.cost = dock.querySelector("#placementCost")!;
    this.credit = dock.querySelector("#placementShellSummary")!;
    this.status = dock.querySelector("#placementStatus")!;
    this.markerText = marker.querySelector(".placement-feedback__text")!;
  }

  hide(): void {
    this.dock.hidden = true;
    this.marker.hidden = true;
  }

  sync(
    type: DefenseTypeKey,
    cost: number,
    credit: number,
    feedback: PlacementFeedback,
    anchor: Vector3 | null,
    camera: Camera,
    reserve?: { wave: number; shells: number },
  ): void {
    this.dock.hidden = false;
    if (this.type !== type) {
      this.type = type;
      this.name.textContent = `${ARMORY_DISPLAY_NAME[type]} · L1`;
      this.perk.textContent = ARMORY_CARD_PERK[type];
      const label = type === "ink_veil" || type === "vibration_zone" ? "Aura" : tr("Range", "Alcance");
      this.range.textContent = tr(`${label} ${defenseEngagementRadius(type, 1)} tiles`, `${label} ${defenseEngagementRadius(type, 1)} casas`);
    }
    const price = tr(`${cost} shells`, `${cost} conchas`);
    if (this.cost.textContent !== price) this.cost.textContent = price;
    this.credit.hidden = credit <= 0;
    const reserveNote = reserve?.shells ? tr(` ${reserve.shells} reserved for wave ${reserve.wave}.`, ` ${reserve.shells} reservadas para a onda ${reserve.wave}.`) : "";
    const creditNote = credit > 0 ? tr(`Tutorial covers ${credit} shells on the marked tile.${reserveNote}`, `Tutorial cobre ${credit} conchas na casa marcada.${reserveNote}`) : "";
    if (this.credit.textContent !== creditNote) this.credit.textContent = creditNote;

    if (this.dock.dataset.placementState !== feedback.state) this.dock.dataset.placementState = feedback.state;
    if (this.status.textContent !== feedback.text) this.status.textContent = feedback.text;
    if (!anchor) {
      this.marker.hidden = true;
      return;
    }

    this.marker.hidden = false;
    if (this.marker.dataset.placementState !== feedback.state) this.marker.dataset.placementState = feedback.state;
    if (this.markerText.textContent !== feedback.text) this.markerText.textContent = feedback.text;
    this.marker.hidden = !this.positionMarker(anchor, camera);
  }

  private positionMarker(anchor: Vector3, camera: Camera): boolean {
    const { x, y, z } = this.projected.copy(anchor).project(camera);
    if (Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1) return false;

    const view = this.dock.parentElement!.getBoundingClientRect();
    const screenX = (1 + x) * view.width / 2;
    const screenY = (1 - y) * view.height / 2;
    const bounds = hudSafeBounds(view);
    const blockers = readHudRects(document, ".hud-vitals, #hudRightRail, #hudUtilities, #spellPanel, #hudSettingsPanel, #placementDock, " +
      ".tutorial-objectives, .spawn-wave-manifest, .spawn-wave-manifest__panel, .spawn-wave-chip:not([hidden])", view);
    this.marker.style.setProperty("--placement-x", `${screenX}px`);
    this.marker.style.setProperty("--placement-y", `${screenY}px`);
    for (const side of x > 0 ? ["left", "right"] : ["right", "left"]) {
      this.marker.dataset.side = side;
      const { left, top, width, height } = this.marker.getBoundingClientRect();
      const rect = { left: left - view.left, top: top - view.top, width, height };
      if (rectInsideHudBounds(rect, bounds) && !blockers.some((blocker) => hudRectsOverlap(rect, blocker))) return true;
    }
    return false;
  }
}
