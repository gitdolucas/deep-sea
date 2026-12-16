import { Vector3, type Camera } from "three";
import { ARMORY_DISPLAY_NAME } from "../game/defense-armory-meta.js";
import type { TutorialObjective, TutorialObjectives } from "../game/tutorial-objectives.js";
import type { DefenseTypeKey } from "../game/types.js";
import { mountDefenseInventoryThumb } from "./entity-sprite-dom.js";
import "./tutorial-objectives.css";

const THUMB_SIZE = 36;

function objectiveLabel(objective: TutorialObjective): string {
  const name = ARMORY_DISPLAY_NAME[objective.defense];
  return objective.action === "build" ? `Build ${name}` : `Upgrade ${name} to L${objective.level}`;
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
  coveredShells: number;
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
  private readonly rangeHint = document.createElement("p");
  private readonly rotateHint = document.getElementById("tutorialRotateHint");
  private readonly rotateButton = document.getElementById("rotateMapCamera");
  private readonly armory = document.getElementById("hudRightRail");
  private armoryTarget: HTMLButtonElement | null = null;
  private readonly marker = document.createElement("button");
  private readonly projected = new Vector3();
  private lastObjective: TutorialObjective | undefined;

  constructor(
    private readonly tutorial: TutorialObjectives,
    selectTarget: () => void,
  ) {
    this.panel.id = "tutorialObjectives";
    this.panel.className = "tutorial-objectives";
    this.panel.setAttribute("aria-label", "Tutorial objectives");
    this.panel.hidden = true;

    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.append("Objectives", this.progress);
    details.append(summary, this.steps);
    for (const objective of tutorial.objectives) {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = objectiveLabel(objective);
      const deadline = document.createElement("small");
      deadline.textContent = `Wave ${objective.wave}`;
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
    copy.append(this.title, this.hint, this.rangeHint);
    this.current.append(this.image, copy);
    this.panel.append(details, this.current);
    document.getElementById("hudMissionRail")?.append(this.panel);

    this.marker.type = "button";
    this.marker.id = "tutorialTarget";
    this.marker.className = "tutorial-target";
    this.marker.hidden = true;
    this.marker.addEventListener("click", selectTarget);
    document.getElementById("gameHud")?.append(this.marker);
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
        ? `Rebuild ${ARMORY_DISPLAY_NAME[objective.defense]}`
        : objectiveLabel(objective)
      : "Objectives complete";
    if (this.title.textContent !== title) this.title.textContent = title;
    let hint = "";
    if (objective && state) {
      const action = !state.due ? `Prepare for wave ${objective.wave}`
        : state.hasTower ? state.selected ? "Use the highlighted upgrade button" : "Select the marked defense"
        : state.rotationRequired ? "Rotate 90° to reveal the marked tile"
        : state.placing ? "Build on the marked tile"
        : state.placingOther ? "Cancel placement to select the highlighted tower"
        : state.armoryExpanded ? "Select the highlighted tower in the armory"
        : "Open Defenses and select the highlighted tower";
      const credit = state.coveredShells > 0 ? ` · Tutorial covers ${state.coveredShells} shells` : "";
      const status = state.slow ? " · Slow motion" : "";
      hint = action + credit + status;
      this.marker.disabled = state.rotationRequired || (!state.hasTower && !state.placing);
      const markerLabel = state.hasTower ? `Select marked ${ARMORY_DISPLAY_NAME[objective.defense]}`
        : `Build ${ARMORY_DISPLAY_NAME[objective.defense]} on marked tile`;
      if (this.marker.getAttribute("aria-label") !== markerLabel) this.marker.setAttribute("aria-label", markerLabel);
      this.marker.dataset.action = state.hasTower ? "upgrade" : "build";
    }
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    this.hint.hidden = !hint;
  }

  setRangeHint(hint: string): void {
    if (this.rangeHint.textContent !== hint) this.rangeHint.textContent = hint;
    this.rangeHint.hidden = !hint;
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
    if (!this.armory?.classList.contains("hud-right-rail--armory-collapsed")) {
      this.armoryTarget?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  positionTarget(world: Vector3 | undefined, camera: Camera): void {
    if (!world) {
      this.marker.hidden = true;
      return;
    }
    const p = this.projected.copy(world).project(camera);
    this.marker.hidden = Math.abs(p.x) >= 1 || Math.abs(p.y) >= 1 || Math.abs(p.z) >= 1;
    if (!this.marker.hidden) {
      this.marker.style.left = `${(p.x + 1) * 50}%`;
      this.marker.style.top = `${(1 - p.y) * 50}%`;
    }
  }

  dispose(): void {
    this.highlightArmory(undefined);
    this.setRotateHint(false);
    this.panel.remove();
    this.marker.remove();
  }
}
