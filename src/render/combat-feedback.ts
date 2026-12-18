import { tr } from "../i18n/runtime.js";
import { Vector3, type Camera } from "three";
import type { TowerHitRecord } from "../game/damage-resolver.js";
import type { KillShellPop } from "../game/kill-shell-pop.js";
import type { MapDocument } from "../game/map-types.js";
import { worldFromGrid } from "./board.js";
import { hudRectsOverlap, hudSafeBounds, readHudRects, rectInsideHudBounds } from "./hud-layout.js";

import { DAMAGE_POP_DURATION_SEC, SHELL_EARN_POP_DURATION_SEC } from "./constants.js";
import { getHudPreferences, isHudMotionReduced } from "./hud-preferences.js";

const OBSTACLES = ".hud-vitals, #hudRightRail, #hudUtilities, #spellPanel, #placementDock, " +
  ".tutorial-objectives, .spawn-wave-chip, .spawn-wave-manifest__panel, .defense-cell-actions, " +
  "#defenseDetailDrawer .defense-detail-drawer__inner, .supply-card-pop, " +
  ".defense-upgrade-marker__glyph, .placement-marker, #boardKeyboardCursor, #hudSettingsPanel";
const damageFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, useGrouping: false });

type CombatLabel = {
  kind: "damage" | "shells";
  amount: number;
  anchor: Vector3;
  started: number;
  duration: number;
  element?: HTMLDivElement;
  offsetY?: number;
};

/** Presentation only. Repeated hits share one short-lived label per enemy; nearby rewards share a tile. */
export class CombatFeedback {
  private readonly labels = new Map<string, CombatLabel>();
  private readonly point = new Vector3();

  constructor(private readonly layer: HTMLElement, private readonly doc: MapDocument) {}

  damage(hit: TowerHitRecord, now: number): void {
    this.record(`damage:${hit.enemyId}`, "damage", hit.damage, hit.position[0], hit.position[1], now);
  }

  reward(pop: KillShellPop, now: number): void {
    this.record(`shells:${Math.round(pop.gx)},${Math.round(pop.gz)}`, "shells", pop.shells, pop.gx, pop.gz, now);
  }

  private record(key: string, kind: CombatLabel["kind"], amount: number, gx: number, gz: number, now: number): void {
    if (amount <= 0) return;
    const anchor = worldFromGrid(gx, gz, this.doc, kind === "damage" ? 0.8 : 1.12);
    const previous = this.labels.get(key);
    if (previous && now < previous.started + previous.duration) {
      previous.amount += amount;
      previous.anchor.copy(anchor);
      return;
    }
    previous?.element?.remove();
    this.labels.set(key, { kind, amount, anchor, started: now, duration: kind === "damage" ? DAMAGE_POP_DURATION_SEC : SHELL_EARN_POP_DURATION_SEC });
  }

  update(camera: Camera, now: number, suppressDamage: boolean): void {
    for (const [key, label] of this.labels) {
      if (now >= label.started + label.duration) {
        label.element?.remove();
        this.labels.delete(key);
      }
    }
    if (!this.labels.size) return;

    const view = this.layer.getBoundingClientRect();
    const bounds = hudSafeBounds(view);
    const occupied = readHudRects(document, OBSTACLES, view);
    const narrow = bounds.width <= 600 || bounds.height <= 480;
    const { noise, scale } = getHudPreferences();
    const damageLimit = noise === "minimal" ? 0 : noise === "detailed" ? (narrow ? 8 : 16) : (narrow ? 5 : 10);
    const shellLimit = noise === "minimal" ? (narrow ? 1 : 2) : noise === "detailed" ? (narrow ? 4 : 8) : (narrow ? 3 : 5);
    const labelScale = Math.max(1, scale / 100);
    const height = 24 * labelScale;
    const reducedMotion = isHudMotionReduced();
    let damageCount = 0;
    let shellCount = 0;
    camera.updateMatrixWorld();
    // Rewards win collisions; visible groups of the same kind keep their place while they accumulate.
    const ordered = [...this.labels.values()].sort((a, b) =>
      Number(b.kind === "shells") - Number(a.kind === "shells") ||
      Number(!!b.element) - Number(!!a.element) || b.amount - a.amount);
    for (const label of ordered) {
      const shell = label.kind === "shells";
      if (shell ? shellCount >= shellLimit : suppressDamage || damageCount >= damageLimit) {
        label.element?.remove();
        label.element = undefined;
        continue;
      }
      const progress = (now - label.started) / label.duration;
      const text = shell ? `+${label.amount}` : damageFormat.format(label.amount);
      const p = this.point.copy(label.anchor).project(camera);
      const x = (p.x + 1) * view.width / 2;
      const y = (1 - p.y) * view.height / 2 - (reducedMotion ? 0 : progress * 14);
      const width = Math.max(30, text.length * 9 + (shell ? 30 : 16)) * labelScale;
      // A modest vertical offset keeps feedback near its source while clearing tower controls.
      const offsets = [label.offsetY ?? 0, 0, -20 * labelScale, -34 * labelScale];
      const rect = offsets.map((offset) => ({ left: x - width / 2, top: y + offset - height, width, height }))
        .find((candidate) => rectInsideHudBounds(candidate, bounds) &&
          !occupied.some((other) => hudRectsOverlap(candidate, other)));
      if (!rect || Math.abs(p.z) > 1) {
        label.element?.remove();
        label.element = undefined;
        continue;
      }
      occupied.push(rect);
      label.offsetY = rect.top + rect.height - y;
      if (shell) shellCount++;
      else damageCount++;
      const element = label.element ??= this.createLabel(shell);
      element.classList.toggle("armor", !shell && label.amount <= 1);
      const value = shell ? element.querySelector(".shell-earn-pop__value")! : element;
      if (value.textContent !== text) value.textContent = text;
      if (shell) element.setAttribute("aria-label", tr(`Earned ${label.amount} shells`, `Ganhou ${label.amount} conchas`));
      element.style.left = `${x}px`;
      element.style.top = `${rect.top + rect.height}px`;
      element.style.opacity = String(reducedMotion ? 1 : Math.min(1, (1 - progress) * 4));
    }
  }

  private createLabel(shell: boolean): HTMLDivElement {
    const element = document.createElement("div");
    element.className = shell ? "shell-earn-pop" : "damage-pop";
    if (shell) {
      const icon = document.createElement("img");
      icon.className = "shell-earn-pop__icon";
      icon.src = `${import.meta.env.BASE_URL}icons/shell.svg`;
      icon.alt = "";
      const value = document.createElement("span");
      value.className = "shell-earn-pop__value";
      element.append(icon, value);
    }
    this.layer.append(element);
    return element;
  }

  dispose(): void {
    for (const label of this.labels.values()) label.element?.remove();
    this.labels.clear();
  }
}
