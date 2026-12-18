import { tr } from "../i18n/runtime.js";
import { Vector3, type Camera } from "three";
import { ARMORY_DISPLAY_NAME } from "../i18n/armory.js";
import type { DefenseSnapshot, TargetMode } from "../game/types.js";
import type { MapDocument } from "../game/map-types.js";
import { TARGET_MODE_CYCLE_ORDER } from "../game/targeting-system.js";
import type { ForecastRect } from "./spawn-wave-layout.js";
import { hudSafeBounds, hudRectsOverlap, readHudRects, rectInsideHudBounds } from "./hud-layout.js";

function icon(paths: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const ACTION_OBSTACLES = ".hud-vitals, #hudRightRail, #hudUtilities, #spellPanel, #hudSettingsPanel, #placementDock, " +
  ".tutorial-objectives, .spawn-wave-chip:not([hidden]), .spawn-wave-manifest, .spawn-wave-manifest__panel";

const SELL_ICON = icon('<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>');
const UPGRADE_ICON = icon('<path d="M12 20V4m-6 6 6-6 6 6"/>');
const TARGET_MODE_UI: Record<TargetMode, { label: string; glyph: string }> = {
  first: { label: tr("First", "Primeiro"), glyph: icon('<path d="M3 12h13m-5-5 5 5-5 5m9-11v12"/>') },
  last: { label: tr("Last", "Último"), glyph: icon('<path d="M21 12H8m5-5-5 5 5 5M4 6v12"/>') },
  strongest: { label: tr("Strongest", "Mais forte"), glyph: icon('<path d="M5.5 13 12 20l6.5-7c6-6-1.5-12-6.5-6-5-6-12.5 0-6.5 6ZM9 12h6m-3-3v6"/>') },
  weakest: { label: tr("Weakest", "Mais fraco"), glyph: icon('<path d="M5.5 13 12 20l6.5-7c6-6-1.5-12-6.5-6-5-6-12.5 0-6.5 6ZM9 12h6"/>') },
  closest: { label: tr("Closest", "Mais próximo"), glyph: icon('<circle cx="12" cy="12" r="6"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/><circle cx="12" cy="12" r="1"/>') },
};

export const TARGET_PRIORITY_OPTIONS = TARGET_MODE_CYCLE_ORDER.map((mode) => TARGET_MODE_UI[mode].label).join(" · ");

export function usesTargetPriority(type: DefenseSnapshot["type"]): boolean {
  return type !== "ink_veil" && type !== "vibration_zone";
}

type DefenseCellActions = {
  select: (id: string) => void;
  upgrade: () => void;
  cycleTarget: () => void;
  sell: () => void;
  details: () => void;
};

type TowerActionCosts = {
  upgradeCost: number | null;
  upgradeLocked: boolean;
  upgradeBudgetReserve?: { wave: number; shells: number };
  shells: number;
  refund: number;
};

function actionCopy(label: string, sublabel?: HTMLElement): HTMLElement {
  const copy = document.createElement("span");
  copy.className = "defense-cell-action__copy";
  const name = document.createElement("span");
  name.textContent = label;
  copy.append(name);
  if (sublabel) {
    sublabel.className = "defense-cell-action__meta";
    copy.append(sublabel);
  }
  return copy;
}

export class DefenseCellUi {
  private readonly layer = document.createElement("div");
  private readonly actions = document.createElement("div");
  private readonly upgrade = document.createElement("button");
  private readonly target = document.createElement("button");
  private readonly sell = document.createElement("button");
  private readonly details = document.createElement("button");
  private readonly scene: HTMLElement | null;
  private readonly refundLabel = document.createElement("span");
  private readonly upgradeLabel = document.createElement("span");
  private readonly markers = new Map<string, HTMLButtonElement>();
  private readonly projected = new Vector3();
  private view?: DOMRect;
  private bounds?: ForecastRect;
  private blockers: ForecastRect[] = [];
  private targetMode: TargetMode | undefined;
  private tutorialUpgradeMarkerId: string | undefined;

  constructor(host: HTMLElement | null, _doc: MapDocument, private readonly handlers: DefenseCellActions) {
    this.scene = host?.closest<HTMLElement>("#gameScreen") ?? null;
    this.layer.className = "defense-cell-ui";
    this.layer.hidden = true;
    this.actions.className = "defense-cell-actions";
    this.actions.hidden = true;
    this.actions.setAttribute("role", "group");
    this.actions.setAttribute("aria-label", tr("Defense quick actions", "Ações rápidas da defesa"));

    for (const button of [this.upgrade, this.target, this.sell, this.details]) {
      button.type = "button";
      button.className = "defense-cell-action";
    }
    this.upgrade.classList.add("defense-cell-action--upgrade");
    this.upgrade.innerHTML = UPGRADE_ICON;
    this.upgrade.append(actionCopy(tr("Upgrade", "Melhorar"), this.upgradeLabel));
    this.sell.classList.add("defense-cell-action--sell");
    this.sell.innerHTML = SELL_ICON;
    this.sell.append(actionCopy(tr("Selling", "Venda"), this.refundLabel));
    this.details.innerHTML = `${icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>')}<span>${tr("Details", "Detalhes")}</span>`;
    this.details.setAttribute("aria-label", tr("Defense details", "Detalhes da defesa"));
    this.upgrade.addEventListener("click", handlers.upgrade);
    this.target.addEventListener("click", handlers.cycleTarget);
    this.sell.addEventListener("click", handlers.sell);
    this.details.addEventListener("click", handlers.details);
    this.actions.append(this.upgrade, this.target, this.sell, this.details);
    this.layer.appendChild(this.actions);
    host?.appendChild(this.layer);
  }

  get previewingUpgrade(): boolean {
    return !this.layer.hidden && !this.actions.hidden && this.upgrade.matches(":hover, :focus-visible");
  }

  get upgradeMarkerPreviewId(): string | undefined {
    if (this.layer.hidden) return;
    return this.layer.querySelector<HTMLButtonElement>(
      ".defense-upgrade-marker:not([hidden]):is(:hover, :focus-visible)",
    )?.dataset.defenseId;
  }

  setVisible(visible: boolean): void {
    this.layer.hidden = !visible;
    if (visible) {
      this.view = this.layer.getBoundingClientRect();
      this.bounds = hudSafeBounds(this.view);
      this.blockers = this.scene ? readHudRects(this.scene, ACTION_OBSTACLES, this.view) : [];
    }
  }

  setTutorialUpgradeHighlighted(highlighted: boolean): void {
    this.upgrade.classList.toggle("tutorial-upgrade-target", highlighted);
  }

  setTutorialUpgradeMarker(id: string | undefined): void {
    this.tutorialUpgradeMarkerId = id;
    for (const [markerId, marker] of this.markers) {
      marker.classList.toggle("tutorial-green-upgrade-target", markerId === id);
    }
  }

  getTutorialUpgradeMarker(id: string): HTMLElement | null {
    const marker = this.markers.get(id);
    return marker && !this.layer.hidden && !marker.hidden ? marker : null;
  }

  syncUpgradeMarker(
    snap: DefenseSnapshot,
    affordable: boolean,
    position: Vector3,
    topY: number,
    camera: Camera,
  ): void {
    const { id, type } = snap;
    let marker = this.markers.get(id);
    if (!affordable) {
      if (marker) this.setMarkerHidden(marker, true);
      return;
    }
    if (!marker) {
      marker = document.createElement("button");
      marker.type = "button";
      marker.className = "defense-upgrade-marker";
      marker.dataset.defenseId = id;
      marker.setAttribute("aria-label", tr(`${ARMORY_DISPLAY_NAME[type]} · Upgrade available`, `${ARMORY_DISPLAY_NAME[type]} · Melhoria disponível`));
      marker.innerHTML = `<span class="defense-upgrade-marker__glyph">${UPGRADE_ICON}</span>`;
      marker.addEventListener("click", () => this.handlers.select(id));
      this.layer.prepend(marker);
      this.markers.set(id, marker);
    }
    marker.classList.toggle("tutorial-green-upgrade-target", id === this.tutorialUpgradeMarkerId);
    this.setMarkerHidden(marker, !this.positionAt(marker, position, topY, camera));
  }

  private setMarkerHidden(marker: HTMLButtonElement, hidden: boolean): void {
    const hadFocus = marker === document.activeElement;
    marker.hidden = hidden;
    if (hidden && hadFocus) this.scene?.querySelector<HTMLElement>("#gameMount canvas")?.focus({ preventScroll: true });
  }

  removeUpgradeMarker(id: string): void {
    this.markers.get(id)?.remove();
    this.markers.delete(id);
  }

  syncActions(snap: DefenseSnapshot, costs: TowerActionCosts, position: Vector3, camera: Camera): void {
    const point = this.projected.copy(position).project(camera);
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) {
      this.hideActions();
      return;
    }

    const { upgradeCost: cost, upgradeLocked, upgradeBudgetReserve, shells, refund } = costs;
    this.actions.dataset.defenseId = snap.id;
    const upgradeLabel = cost === null ? tr("Max level", "Nível máximo") : upgradeBudgetReserve
      ? tr(`${upgradeBudgetReserve.shells} reserved · W${upgradeBudgetReserve.wave}`, `${upgradeBudgetReserve.shells} reservadas · O${upgradeBudgetReserve.wave}`)
      : tr(`L${snap.level + 1} · ${cost} shells`, `N${snap.level + 1} · ${cost} conchas`);
    const upgradeTitle = cost === null
      ? tr("Maximum level reached", "Nível máximo alcançado")
      : upgradeLocked
        ? tr(`Upgrade to level ${snap.level + 1} · Locked by tutorial objectives`, `Melhorar para nível ${snap.level + 1} · Bloqueado pelos objetivos do tutorial`)
        : upgradeBudgetReserve
          ? tr(`Upgrade to level ${snap.level + 1} · ${upgradeBudgetReserve.shells} shells reserved for wave ${upgradeBudgetReserve.wave}`, `Melhorar para nível ${snap.level + 1} · ${upgradeBudgetReserve.shells} conchas reservadas para a onda ${upgradeBudgetReserve.wave}`)
          : tr(`Upgrade to level ${snap.level + 1} · ${cost} shells${shells < cost ? ` · Need ${cost - shells} more` : ""}`, `Melhorar para nível ${snap.level + 1} · ${cost} conchas${shells < cost ? ` · Faltam ${cost - shells}` : ""}`);
    if (this.upgradeLabel.textContent !== upgradeLabel) this.upgradeLabel.textContent = upgradeLabel;
    if (this.upgrade.title !== upgradeTitle) {
      this.upgrade.title = upgradeTitle;
      this.upgrade.setAttribute("aria-label", upgradeTitle);
    }
    this.upgrade.disabled = cost === null || upgradeLocked || !!upgradeBudgetReserve || shells < cost;
    this.upgrade.classList.toggle("tutorial-upgrade-locked", upgradeLocked);

    const refundLabel = tr(`+${refund} shells`, `+${refund} conchas`);
    if (this.refundLabel.textContent !== refundLabel) {
      this.refundLabel.textContent = refundLabel;
      this.sell.setAttribute("aria-label", tr(`Selling · ${refundLabel} refund`, `Venda · reembolso de ${refundLabel}`));
    }

    this.target.hidden = !usesTargetPriority(snap.type);
    if (!this.target.hidden && this.targetMode !== snap.targetMode) {
      this.targetMode = snap.targetMode;
      const { glyph, label } = TARGET_MODE_UI[snap.targetMode];
      this.target.innerHTML = glyph;
      const priority = document.createElement("span");
      priority.textContent = label;
      this.target.append(actionCopy(tr("Targeting", "Alvo"), priority));
      this.target.title = tr(`Targeting: ${label} · Click to cycle`, `Alvo: ${label} · Clique para alternar`);
      this.target.setAttribute("aria-label", this.target.title);
    }

    this.actions.hidden = false;
    const view = this.view ?? this.layer.getBoundingClientRect();
    const x = (point.x + 1) * 0.5 * view.width;
    const y = (1 - point.y) * 0.5 * view.height;
    const bounds = this.bounds ?? hudSafeBounds(view);
    // Keep the actions under the defense; clamp only where the viewport would clip them.
    const width = this.actions.offsetWidth;
    const height = this.actions.offsetHeight;
    const panel = {
      left: Math.max(bounds.left, Math.min(bounds.left + bounds.width - width, x - width / 2)),
      top: Math.max(bounds.top, Math.min(bounds.top + bounds.height - height, y + 12)),
    };
    this.actions.style.left = `${panel.left}px`;
    this.actions.style.top = `${panel.top}px`;
  }

  hideActions(): void {
    const hadFocus = this.actions.contains(document.activeElement);
    this.actions.hidden = true;
    if (hadFocus) this.scene?.querySelector<HTMLElement>("#gameMount canvas")?.focus({ preventScroll: true });
  }

  focusDetailsButton(): void {
    if (!this.layer.hidden && !this.actions.hidden) this.details.focus({ preventScroll: true });
    else this.scene?.querySelector<HTMLElement>("#gameMount canvas")?.focus({ preventScroll: true });
  }

  dispose(): void {
    this.layer.remove();
    this.markers.clear();
  }

  private positionAt(el: HTMLElement, position: Vector3, y: number, camera: Camera): boolean {
    const p = this.projected.set(position.x, y, position.z).project(camera);
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) return false;
    if (this.view && this.bounds) {
      const centerX = (p.x + 1) * this.view.width / 2;
      const centerY = (1 - p.y) * this.view.height / 2 - 18;
      const rect = { left: centerX - 22, top: centerY - 22, width: 44, height: 44 };
      if (!rectInsideHudBounds(rect, this.bounds) || this.blockers.some((blocker) => hudRectsOverlap(rect, blocker))) return false;
    }
    el.style.setProperty("--cell-x", `${(p.x + 1) * 50}%`);
    el.style.setProperty("--cell-y", `${(1 - p.y) * 50}%`);
    return true;
  }
}
