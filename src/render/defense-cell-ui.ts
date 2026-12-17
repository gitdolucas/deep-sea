import { Vector3, type Camera } from "three";
import { ARMORY_DISPLAY_NAME } from "../game/defense-armory-meta.js";
import type { DefenseSnapshot, TargetMode } from "../game/types.js";

function icon(paths: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const UPGRADE_ICON = icon('<path d="M12 20V4m-6 6 6-6 6 6"/>');
const TARGET_MODE_UI: Record<TargetMode, { label: string; glyph: string }> = {
  first: { label: "First", glyph: icon('<path d="M3 12h13m-5-5 5 5-5 5m9-11v12"/>') },
  last: { label: "Last", glyph: icon('<path d="M21 12H8m5-5-5 5 5 5M4 6v12"/>') },
  strongest: { label: "Strongest", glyph: icon('<path d="M5.5 13 12 20l6.5-7c6-6-1.5-12-6.5-6-5-6-12.5 0-6.5 6ZM9 12h6m-3-3v6"/>') },
  weakest: { label: "Weakest", glyph: icon('<path d="M5.5 13 12 20l6.5-7c6-6-1.5-12-6.5-6-5-6-12.5 0-6.5 6ZM9 12h6"/>') },
  closest: { label: "Closest", glyph: icon('<circle cx="12" cy="12" r="6"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/><circle cx="12" cy="12" r="1"/>') },
};

export function usesTargetPriority(type: DefenseSnapshot["type"]): boolean {
  return type !== "ink_veil" && type !== "vibration_zone";
}

type DefenseCellActions = {
  select: (id: string) => void;
  upgrade: () => void;
  cycleTarget: () => void;
  details: () => void;
};

export class DefenseCellUi {
  private readonly layer = document.createElement("div");
  private readonly actions = document.createElement("div");
  private readonly upgrade = document.createElement("button");
  private readonly target = document.createElement("button");
  private readonly details = document.createElement("button");
  private readonly upgradeLabel = document.createElement("span");
  private readonly costLabel = document.createElement("span");
  private readonly markers = new Map<string, HTMLButtonElement>();
  private readonly projected = new Vector3();
  private targetMode: TargetMode | undefined;

  constructor(host: HTMLElement | null, private readonly handlers: DefenseCellActions) {
    this.layer.className = "defense-cell-ui";
    this.layer.hidden = true;
    this.actions.className = "defense-cell-actions";
    this.actions.hidden = true;
    this.actions.setAttribute("role", "group");
    this.actions.setAttribute("aria-label", "Defense quick actions");

    for (const button of [this.upgrade, this.target, this.details]) {
      button.type = "button";
      button.className = "defense-cell-action";
    }
    this.upgrade.classList.add("defense-cell-action--upgrade");
    this.upgrade.innerHTML = UPGRADE_ICON;
    this.costLabel.className = "defense-cell-action__cost";
    this.upgrade.append(this.upgradeLabel, this.costLabel);
    this.details.innerHTML = `${icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>')}<span>Details</span>`;
    this.details.setAttribute("aria-label", "Defense details");
    this.upgrade.addEventListener("click", handlers.upgrade);
    this.target.addEventListener("click", handlers.cycleTarget);
    this.details.addEventListener("click", handlers.details);
    this.actions.append(this.upgrade, this.target, this.details);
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
  }

  setTutorialUpgradeHighlighted(highlighted: boolean): void {
    this.upgrade.classList.toggle("tutorial-upgrade-target", highlighted);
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
      if (marker) marker.hidden = true;
      return;
    }
    if (!marker) {
      marker = document.createElement("button");
      marker.type = "button";
      marker.className = "defense-upgrade-marker";
      marker.dataset.defenseId = id;
      marker.setAttribute("aria-label", `${ARMORY_DISPLAY_NAME[type]} · Upgrade available`);
      marker.innerHTML = `<span class="defense-upgrade-marker__glyph">${UPGRADE_ICON}</span>`;
      marker.addEventListener("click", () => this.handlers.select(id));
      this.layer.prepend(marker);
      this.markers.set(id, marker);
    }
    marker.hidden = !this.positionAt(marker, position, topY, camera);
  }

  removeUpgradeMarker(id: string): void {
    this.markers.get(id)?.remove();
    this.markers.delete(id);
  }

  syncActions(
    snap: DefenseSnapshot,
    cost: number | null,
    shells: number,
    position: Vector3,
    camera: Camera,
    upgradeLocked: boolean,
  ): void {
    this.actions.hidden = !this.positionAt(this.actions, position, position.y, camera);
    this.actions.dataset.defenseId = snap.id;
    if (this.actions.hidden) return;

    const upgradeLabel = cost === null ? "Max level" : `To L${snap.level + 1}`;
    const costLabel = cost === null ? "" : String(cost);
    const upgradeTitle = cost === null
      ? "Maximum level reached"
      : upgradeLocked
        ? `Upgrade to level ${snap.level + 1} · Locked by tutorial objectives`
        : `Upgrade to level ${snap.level + 1} · ${cost} shells${shells < cost ? ` · Need ${cost - shells} more` : ""}`;
    if (this.upgradeLabel.textContent !== upgradeLabel) this.upgradeLabel.textContent = upgradeLabel;
    if (this.costLabel.textContent !== costLabel) this.costLabel.textContent = costLabel;
    if (this.upgrade.title !== upgradeTitle) {
      this.upgrade.title = upgradeTitle;
      this.upgrade.setAttribute("aria-label", upgradeTitle);
    }
    this.costLabel.hidden = cost === null;
    this.upgrade.disabled = cost === null || upgradeLocked || shells < cost;
    this.upgrade.classList.toggle("tutorial-upgrade-locked", upgradeLocked);

    this.target.hidden = !usesTargetPriority(snap.type);
    if (!this.target.hidden && this.targetMode !== snap.targetMode) {
      this.targetMode = snap.targetMode;
      const { glyph, label } = TARGET_MODE_UI[snap.targetMode];
      this.target.innerHTML = `${glyph}<span>${label}</span>`;
      this.target.title = `Targeting: ${label} · Click to cycle`;
      this.target.setAttribute("aria-label", this.target.title);
    }
  }

  hideActions(): void {
    this.actions.hidden = true;
  }

  focusDetailsButton(): void {
    if (!this.layer.hidden && !this.actions.hidden) this.details.focus();
  }

  dispose(): void {
    this.layer.remove();
    this.markers.clear();
  }

  private positionAt(el: HTMLElement, position: Vector3, y: number, camera: Camera): boolean {
    const p = this.projected.set(position.x, y, position.z).project(camera);
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) return false;
    el.style.setProperty("--cell-x", `${(p.x + 1) * 50}%`);
    el.style.setProperty("--cell-y", `${(1 - p.y) * 50}%`);
    return true;
  }
}
