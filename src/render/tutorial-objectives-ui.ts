import { tr } from "../i18n/runtime.js";
import { Vector3, type Camera } from "three";
import { ARMORY_DISPLAY_NAME } from "../i18n/armory.js";
import type { TutorialObjective, TutorialObjectives } from "../game/tutorial-objectives.js";
import type { DefenseTypeKey } from "../game/types.js";
import { claimTutorialHint } from "./tutorial-seen-hints.js";
import { mountDefenseInventoryThumb } from "./entity-sprite-dom.js";
import "./tutorial-objectives.css";

const THUMB_SIZE = 36;

function objectiveLabel(objective: TutorialObjective): string {
  const name = ARMORY_DISPLAY_NAME[objective.defense];
  return objective.action === "build" ? tr(`Build ${name}`, `Construa ${name}`) : tr(`Upgrade ${name} to L${objective.level}`, `Melhore ${name} para N${objective.level}`);
}

type GuideState = {
  due: boolean;
  slow: boolean;
  hasTower: boolean;
  placing: boolean;
  rotationRequired: boolean;
  placingOther: boolean;
  armoryExpanded: boolean;
  selected: boolean;
  upgradeMarker: HTMLElement | null;
  coveredShells: number;
  reserve?: { wave: number; shells: number };
};

export class TutorialObjectivesUi {
  private readonly panel = document.createElement("section");
  private readonly progress = document.createElement("span");
  private readonly steps = document.createElement("ol");
  private readonly rows = new Map<TutorialObjective, HTMLLIElement>();
  private readonly current = document.createElement("div");
  private readonly image = document.createElement("span");
  private readonly title = document.createElement("strong");
  private readonly hint = document.createElement("p");
  private readonly creditHint = document.createElement("p");
  private readonly rangeHint = document.createElement("p");
  private readonly rotateHint = document.getElementById("tutorialRotateHint");
  private readonly rotateButton = document.getElementById("rotateMapCamera");
  private readonly armory = document.getElementById("hudRightRail");
  private armoryTarget: HTMLButtonElement | null = null;
  private readonly marker = document.createElement("button");
  private readonly callout = document.createElement("div");
  private calloutTarget: HTMLElement | null = null;
  private calloutIsUpgrade = false;
  private guideSuppressed = false;
  private calloutKey: string | undefined;
  private shownKey: string | undefined;
  private shownObjective: TutorialObjective | undefined;
  private showCalloutText = true;
  private readonly projected = new Vector3();
  private lastObjective: TutorialObjective | undefined;

  constructor(
    private readonly tutorial: TutorialObjectives,
    selectTarget: () => void,
  ) {
    this.panel.id = "tutorialObjectives";
    this.panel.className = "tutorial-objectives";
    this.panel.setAttribute("aria-label", tr("Tutorial objectives", "Objetivos do tutorial"));
    this.panel.hidden = true;

    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.append(tr("Objectives", "Objetivos"), this.progress);
    details.append(summary, this.steps);
    for (const objective of tutorial.objectives) {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = objectiveLabel(objective);
      const deadline = document.createElement("small");
      deadline.textContent = tr(`Wave ${objective.wave}`, `Onda ${objective.wave}`);
      row.append(label, deadline);
      this.steps.append(row);
      this.rows.set(objective, row);
    }

    this.current.className = "tutorial-objectives__current";
    this.image.className = "tutorial-objectives__image";
    this.image.setAttribute("aria-hidden", "true");
    const copy = document.createElement("div");
    copy.setAttribute("aria-live", "polite");
    this.rangeHint.hidden = true;
    this.creditHint.hidden = true;
    copy.append(this.title, this.hint, this.creditHint, this.rangeHint);
    this.current.append(this.image, copy);
    this.panel.append(details, this.current);
    document.getElementById("hudMissionRail")?.append(this.panel);

    this.marker.type = "button";
    this.marker.id = "tutorialTarget";
    this.marker.className = "tutorial-target";
    this.marker.hidden = true;
    this.marker.addEventListener("click", selectTarget);
    document.getElementById("gameHud")?.append(this.marker);
    this.callout.className = "tutorial-guide-callout";
    this.callout.setAttribute("aria-hidden", "true");
    this.callout.hidden = true;
    document.getElementById("gameHud")?.append(this.callout);
  }

  sync(objective: TutorialObjective | undefined, state: GuideState | undefined, visible: boolean): void {
    this.panel.hidden = !visible;
    const count = this.tutorial.objectives.length;
    const progress = `${count - this.tutorial.remaining} / ${count}`;
    if (this.progress.textContent !== progress) {
      this.progress.textContent = progress;
      for (const [step, row] of this.rows) {
        row.dataset.state = this.tutorial.isDone(step) ? "done" : step === this.tutorial.next ? "next" : "pending";
        if (step === this.tutorial.next) row.setAttribute("aria-current", "step");
        else row.removeAttribute("aria-current");
      }
    }
    if (objective !== this.lastObjective) {
      this.lastObjective = objective;
      if (objective) mountDefenseInventoryThumb(this.image, objective.defense, THUMB_SIZE);
      else this.image.replaceChildren();
    }
    this.image.hidden = !objective;
    this.current.classList.toggle("tutorial-objectives__current--done", !objective);
    const title = objective && state
      ? objective.action === "upgrade" && state.due && !state.hasTower
        ? tr(`Rebuild ${ARMORY_DISPLAY_NAME[objective.defense]}`, `Reconstrua ${ARMORY_DISPLAY_NAME[objective.defense]}`)
        : objectiveLabel(objective)
      : tr("Objectives complete", "Objetivos concluídos");
    if (this.title.textContent !== title) this.title.textContent = title;
    let hint = "";
    if (objective && state) {
      const action = !state.due ? tr(`Prepare for wave ${objective.wave}`, `Prepare-se para a onda ${objective.wave}`)
        : state.hasTower ? state.selected
          ? tr(`Upgrade ${ARMORY_DISPLAY_NAME[objective.defense]} to level ${objective.action === "upgrade" ? objective.level : 2}.`, `Melhore ${ARMORY_DISPLAY_NAME[objective.defense]} para o nível ${objective.action === "upgrade" ? objective.level : 2}.`)
          : tr("Select the marked defense to upgrade it", "Selecione a defesa marcada para melhorá-la")
        : state.rotationRequired ? tr("Rotate 90° to reveal the marked tile", "Gire 90° para revelar a casa marcada")
        : state.placing ? tr("Build on the marked tile", "Construa na casa marcada")
        : state.placingOther ? tr("Cancel placement to select the highlighted tower", "Cancele o posicionamento para selecionar a torre destacada")
        : state.armoryExpanded ? tr("Select the highlighted tower in the armory", "Selecione a torre destacada no arsenal")
        : tr("Open Defenses and select the highlighted tower", "Abra Defesas e selecione a torre destacada");
      const reserve = state.reserve?.shells ? tr(` · ${state.reserve.shells} reserved for wave ${state.reserve.wave}`, ` · ${state.reserve.shells} reservadas para a onda ${state.reserve.wave}`) : "";
      const credit = state.coveredShells > 0 ? tr(` · Tutorial covers ${state.coveredShells} shells${reserve}`, ` · Tutorial cobre ${state.coveredShells} conchas${reserve}`) : "";
      this.creditHint.textContent = credit ? credit.slice(3) : "";
      const status = state.slow ? tr(" · Slow motion", " · Câmera lenta") : "";
      hint = action + credit + status;
      this.marker.disabled = state.rotationRequired || (!state.hasTower && !state.placing);
      const markerLabel = state.hasTower ? tr(`Select marked ${ARMORY_DISPLAY_NAME[objective.defense]}`, `Selecione ${ARMORY_DISPLAY_NAME[objective.defense]} marcado`)
        : tr(`Build ${ARMORY_DISPLAY_NAME[objective.defense]} on marked tile`, `Construa ${ARMORY_DISPLAY_NAME[objective.defense]} na casa marcada`);
      if (this.marker.getAttribute("aria-label") !== markerLabel) this.marker.setAttribute("aria-label", markerLabel);
      this.marker.dataset.action = state.hasTower ? "upgrade" : "build";
    }
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    this.hint.hidden = !hint;
    this.updateCalloutText();
    this.calloutIsUpgrade = objective?.action === "upgrade" && !!state?.hasTower;
    this.calloutKey = !visible || !objective || !state?.due || state.rotationRequired || state.placing ? undefined
      : state.hasTower ? state.selected ? "upgrade-button" : "select-upgrade"
      : state.placingOther ? "cancel-placement"
      : state.armoryExpanded ? "select-defense" : "open-defenses";
    this.calloutTarget = !visible || !objective || !state?.due || state.rotationRequired ? null
      : state.hasTower ? state.selected
        ? [...document.querySelectorAll<HTMLElement>(".tutorial-upgrade-target")].find((el) => el.getClientRects().length > 0) ?? null
        : state.upgradeMarker ?? this.marker
      : state.placing ? null
      : state.placingOther ? document.getElementById("invCancel")
      : state.armoryExpanded ? this.armoryTarget : document.getElementById("btnDefensesToggle");
    this.positionCallout();
  }

  setGuideSuppressed(suppressed: boolean): void {
    if (this.guideSuppressed === suppressed) return;
    this.guideSuppressed = suppressed;
    this.positionCallout();
  }

  setRangeHint(hint: string): void {
    if (this.rangeHint.textContent !== hint) this.rangeHint.textContent = hint;
    this.rangeHint.hidden = !hint;
    this.updateCalloutText();
  }

  setRotateHint(visible: boolean): void {
    if (!this.rotateHint || this.rotateHint.hidden === !visible) return;
    this.rotateHint.hidden = !visible;
    this.rotateButton?.classList.toggle("tutorial-rotate-target", visible);
    if (visible) this.rotateButton?.setAttribute("aria-describedby", this.rotateHint.id);
    else this.rotateButton?.removeAttribute("aria-describedby");
  }

  highlightArmory(type: DefenseTypeKey | undefined): void {
    if (this.armoryTarget?.dataset.defense === type) return;
    this.armoryTarget?.classList.remove("tutorial-armory-target");
    this.armoryTarget = type
      ? this.armory?.querySelector<HTMLButtonElement>(`#defenseInventoryGrid [data-defense="${type}"]`) ?? null
      : null;
    this.armoryTarget?.classList.add("tutorial-armory-target");
    this.armory?.classList.toggle("tutorial-armory-guided", this.armoryTarget !== null);
    this.revealArmoryTarget();
  }

  revealArmoryTarget(): void {
    if (!this.armory?.classList.contains("hud-armory-dock--collapsed")) {
      this.armoryTarget?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  private updateCalloutText(): void {
    const text = [this.hint.textContent, this.rangeHint.hidden ? "" : this.rangeHint.textContent].filter(Boolean).join(" ");
    if (this.callout.textContent !== text) this.callout.textContent = text;
  }

  private positionCallout(): void {
    const target = this.calloutTarget;
    if (this.guideSuppressed || !target || target.hidden || !target.getClientRects().length) {
      this.callout.hidden = true;
      this.hint.hidden = !this.hint.textContent;
      this.hint.classList.remove("sr-only");
      this.creditHint.hidden = true;
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
      this.callout.hidden = true;
      this.hint.hidden = !this.hint.textContent;
      this.hint.classList.remove("sr-only");
      this.creditHint.hidden = true;
      return;
    }
    const key = this.calloutKey && (this.calloutIsUpgrade || this.rangeHint.hidden ? this.calloutKey : `${this.calloutKey}:${this.rangeHint.textContent}`);
    if (key && (this.shownKey !== key || this.shownObjective !== this.lastObjective)) {
      this.shownKey = key;
      this.shownObjective = this.lastObjective;
      this.showCalloutText = claimTutorialHint(key);
    }
    this.callout.classList.toggle("tutorial-guide-callout--arrow-only", !this.showCalloutText);
    this.callout.hidden = false;
    this.hint.classList.add("sr-only");
    this.creditHint.hidden = this.showCalloutText || !this.creditHint.textContent;
    const box = this.callout.getBoundingClientRect();
    const gap = 20;
    const above = rect.top >= box.height + gap + 8;
    const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, rect.left + rect.width / 2 - box.width / 2));
    const top = above ? rect.top - box.height - gap : Math.min(window.innerHeight - box.height - 8, rect.bottom + gap);
    this.callout.style.left = `${left}px`;
    this.callout.style.top = `${Math.max(8, top)}px`;
    this.callout.style.setProperty("--tutorial-arrow-x", `${Math.max(11, Math.min(box.width - 11, rect.left + rect.width / 2 - left))}px`);
    this.callout.dataset.side = above ? "above" : "below";
  }

  positionTarget(world: Vector3 | undefined, camera: Camera): void {
    if (!world) {
      this.marker.hidden = true;
      this.positionCallout();
      return;
    }
    const p = this.projected.copy(world).project(camera);
    this.marker.hidden = Math.abs(p.x) >= 1 || Math.abs(p.y) >= 1 || Math.abs(p.z) >= 1;
    if (!this.marker.hidden) {
      this.marker.style.left = `${(p.x + 1) * 50}%`;
      this.marker.style.top = `${(1 - p.y) * 50}%`;
    }
    this.positionCallout();
  }

  dispose(): void {
    this.highlightArmory(undefined);
    this.setRotateHint(false);
    this.panel.remove();
    this.marker.remove();
    this.callout.remove();
  }
}
