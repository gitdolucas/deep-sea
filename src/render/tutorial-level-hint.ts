import { tr } from "../i18n/runtime.js";
import { Vector3, type Camera } from "three";
import "./tutorial-level-hint.css";

/** A non-blocking visual ring and dismissible explanation for the real level marker. */
export class TutorialLevelHint {
  private readonly ring = document.createElement("div");
  private readonly card = document.createElement("div");
  private readonly projected = new Vector3();
  private open = false;
  private focused = false;

  constructor(host: HTMLElement, onDismiss: () => void) {
    this.ring.className = "tutorial-level-ring";
    this.ring.setAttribute("aria-hidden", "true");
    this.ring.hidden = true;
    this.card.className = "tutorial-level-hint";
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-labelledby", "tutorialLevelHintTitle");
    this.card.setAttribute("aria-describedby", "tutorialLevelHintDescription");
    this.card.hidden = true;
    const title = document.createElement("strong");
    title.id = "tutorialLevelHintTitle";
    title.textContent = tr("Defense level", "Nível da defesa");
    const description = document.createElement("p");
    description.id = "tutorialLevelHintDescription";
    description.textContent = tr("Two lights mean level 2. Check this marker to see a defense's level.", "Duas luzes indicam nível 2. Confira este marcador para ver o nível da defesa.");
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = tr("Got it", "Entendi");
    dismiss.addEventListener("click", () => { this.close(); onDismiss(); });
    this.card.append(title, description, dismiss);
    host.append(this.ring, this.card);
  }

  get active(): boolean { return this.open; }

  show(): void {
    this.open = true;
    this.focused = false;
  }

  update(world: Vector3 | undefined, camera: Camera, visible: boolean): void {
    if (!this.open || !visible || !world) {
      this.ring.hidden = true;
      this.card.hidden = true;
      return;
    }
    const p = this.projected.copy(world).project(camera);
    if (Math.abs(p.x) >= 1 || Math.abs(p.y) >= 1 || Math.abs(p.z) >= 1) {
      this.ring.hidden = true;
      this.card.hidden = true;
      return;
    }
    const x = (p.x + 1) * window.innerWidth / 2;
    const y = (1 - p.y) * window.innerHeight / 2;
    this.ring.hidden = false;
    this.ring.style.left = `${x}px`;
    this.ring.style.top = `${y}px`;
    this.card.hidden = false;
    if (!this.focused) {
      this.card.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
      this.focused = true;
    }
    const box = this.card.getBoundingClientRect();
    const gap = 30;
    const above = y >= box.height + gap + 8;
    const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, x - box.width / 2));
    const top = above ? y - box.height - gap : Math.min(window.innerHeight - box.height - 8, y + gap);
    this.card.style.left = `${left}px`;
    this.card.style.top = `${Math.max(8, top)}px`;
    this.card.style.setProperty("--level-hint-arrow-x", `${Math.max(11, Math.min(box.width - 11, x - left))}px`);
    this.card.dataset.side = above ? "above" : "below";
  }

  close(): void {
    this.open = false;
    this.ring.hidden = true;
    this.card.hidden = true;
  }

  dispose(): void { this.ring.remove(); this.card.remove(); }
}
