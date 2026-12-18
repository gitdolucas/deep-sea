import { tr } from "../i18n/runtime.js";
import "./tutorial-level-hint.css";

/** A dismissible explanation anchored to the actual Citadel health HUD. */
export class TutorialCitadelHint {
  private readonly card = document.createElement("div");
  private open = false;
  private focused = false;

  constructor(host: HTMLElement, private readonly target: HTMLElement, onDismiss: () => void) {
    this.card.className = "tutorial-level-hint tutorial-citadel-hint";
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-labelledby", "tutorialCitadelHintTitle");
    this.card.setAttribute("aria-describedby", "tutorialCitadelHintDescription");
    this.card.dataset.side = "below";
    this.card.hidden = true;
    const title = document.createElement("strong");
    title.id = "tutorialCitadelHintTitle";
    title.textContent = tr("Citadel health", "Vida da Cidadela");
    const description = document.createElement("p");
    description.id = "tutorialCitadelHintDescription";
    description.textContent = tr("Enemies that reach the Citadel damage it. Watch its health here and keep it above zero.", "Inimigos que chegam à Cidadela causam dano. Acompanhe a vida aqui e mantenha-a acima de zero.");
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = tr("Got it", "Entendi");
    dismiss.addEventListener("click", () => { this.close(); onDismiss(); });
    this.card.append(title, description, dismiss);
    host.append(this.card);
  }

  get active(): boolean { return this.open; }

  show(): void { this.open = true; this.focused = false; }

  update(visible: boolean): void {
    const show = this.open && visible && this.target.getClientRects().length > 0;
    this.card.hidden = !show;
    this.target.classList.toggle("tutorial-citadel-health-target", show);
    if (!show) {
      if (this.open) this.focused = false;
      return;
    }
    const target = this.target.getBoundingClientRect();
    const card = this.card.getBoundingClientRect();
    const x = target.left + target.width / 2;
    const left = Math.max(8, Math.min(window.innerWidth - card.width - 8, x - card.width / 2));
    this.card.style.left = `${left}px`;
    this.card.style.top = `${target.bottom + 24}px`;
    this.card.style.setProperty("--level-hint-arrow-x", `${Math.max(11, Math.min(card.width - 11, x - left))}px`);
    if (!this.focused) {
      this.card.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
      this.focused = true;
    }
  }

  close(): void {
    this.open = false;
    this.card.hidden = true;
    this.target.classList.remove("tutorial-citadel-health-target");
  }

  dispose(): void { this.close(); this.card.remove(); }
}
