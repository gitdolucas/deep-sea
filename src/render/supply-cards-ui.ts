import type { GameSession } from "../game/game-session.js";
import { AREA_SUPPLY_RADIUS_TILES, SUPPLY_CARDS, SUPPLY_CARD_IDS, type AreaSupplyCardId, type SupplyCardId } from "../game/supply-cards.js";
import { claimTutorialHint } from "./tutorial-seen-hints.js";
import type { GridPos } from "../game/types.js";

export const TUTORIAL_SPELL_USED_DELAY_MS = 3000;

export class SupplyCardsUi {
  private readonly trigger: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly choices: HTMLElement;
  private readonly loadout: HTMLElement;
  private readonly cancel: HTMLButtonElement;
  private readonly availability: HTMLElement;
  private readonly status: HTMLElement;
  private readonly buttons = new Map<SupplyCardId, HTMLButtonElement>();
  private aiming: AreaSupplyCardId | null = null;
  private aimPreview?: string;
  private readonly tutorialHint = document.createElement("p");
  private tutorialHintSeen = false;
  private tutorialGuidanceActive = false;
  private waitingForRepairDamage = false;
  private readonly tutorialChoiceHint = document.createElement("p");
  private readonly tutorialUsedHint = document.createElement("div");
  private tutorialUsedTimer: number | undefined;

  constructor(
    private readonly host: HTMLElement,
    private readonly session: GameSession,
    private readonly signal: AbortSignal,
    private readonly onAimChange: (active: boolean, keyboard?: boolean) => void,
    private readonly onTutorialSpellCast: () => void,
  ) {
    this.trigger = host.querySelector<HTMLButtonElement>("#btnSpells")!;
    this.panel = host.querySelector<HTMLElement>("#spellPanel")!;
    this.choices = host.querySelector<HTMLElement>("#spellChoices")!;
    this.loadout = host.querySelector<HTMLElement>("#spellLoadout")!;
    this.cancel = host.querySelector<HTMLButtonElement>("#btnCancelSpellAim")!;
    this.availability = host.querySelector<HTMLElement>("#spellAvailability")!;
    this.status = host.querySelector<HTMLElement>("#supplyCardStatus")!;
    host.querySelector<HTMLElement>(".hud-spells__limit")!.textContent = session.getTutorialSpell()
      ? "One free practice cast this mission" : "One cast per mission · pay with shells";
    if (session.getTutorialSpell()) {
      this.tutorialHint.className = "tutorial-spell-hint";
      this.tutorialHint.id = "tutorialSpellHint";
      this.tutorialHint.textContent = "Open Spells to try your free practice cast.";
      this.tutorialHint.hidden = true;
      host.append(this.tutorialHint);
      this.tutorialChoiceHint.className = "tutorial-spell-choice-hint";
      this.tutorialChoiceHint.hidden = true;
      this.tutorialUsedHint.className = "tutorial-spell-used-hint";
      this.tutorialUsedHint.setAttribute("role", "status");
      this.tutorialUsedHint.hidden = true;
      const usedText = document.createElement("p");
      usedText.textContent = "Spell used. Only one spell can be used per mission.";
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "Got it";
      close.addEventListener("click", () => { this.tutorialUsedHint.hidden = true; }, { signal });
      this.tutorialUsedHint.append(usedText, close);
      host.append(this.tutorialUsedHint);
    }

    this.status.textContent = "";
    delete this.status.dataset.aim;
    delete this.host.dataset.spellState;
    this.setPanelOpen(false);
    this.cancel.hidden = true;
    this.loadout.hidden = true;

    for (const id of this.session.getTutorialSpell() ? [this.session.getTutorialSpell()!] : SUPPLY_CARD_IDS) {
      const card = SUPPLY_CARDS[id];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "hud-spells__choice";
      const preview = document.createElement("picture");
      preview.className = "hud-spells__preview-frame";
      const animation = document.createElement("source");
      animation.type = "image/gif";
      animation.media = "(prefers-reduced-motion: no-preference)";
      animation.srcset = `${import.meta.env.BASE_URL}assets/supply-cards/${id}.gif`;
      const poster = document.createElement("img");
      poster.src = `${import.meta.env.BASE_URL}assets/supply-cards/${id}.jpg`;
      poster.alt = "";
      poster.setAttribute("aria-hidden", "true");
      preview.append(animation, poster);
      const title = document.createElement("strong");
      title.textContent = card.name;
      const price = document.createElement("span");
      price.className = "hud-spells__price";
      price.id = `spellPrice-${id}`;
      price.textContent = this.session.getTutorialSpell() ? "Free practice cast" : `${card.castCost} shells`;
      const effect = document.createElement("span");
      effect.className = "hud-spells__choice-effect";
      effect.id = `spellEffect-${id}`;
      effect.textContent = card.description;
      button.setAttribute("aria-label", id === "citadelRepair" ? "Use Citadel Repair" : `Aim ${card.name}`);
      button.setAttribute("aria-describedby", `${price.id} ${effect.id}`);
      button.append(preview, title, price, effect);
      button.addEventListener("click", (event) => this.chooseSpell(id, event.detail === 0), { signal });
      this.buttons.set(id, button);
    }
    const tutorialCard = session.getTutorialSpell();
    if (tutorialCard) this.tutorialChoiceHint.textContent = tutorialCard === "citadelRepair"
      ? "Use Citadel Repair after the Citadel takes damage."
      : `Select ${SUPPLY_CARDS[tutorialCard].name} to aim.`;
    host.querySelector("#spellOptions")!.replaceChildren(
      ...(tutorialCard ? [this.tutorialChoiceHint] : []), ...this.buttons.values(),
    );

    this.trigger.addEventListener("click", () => {
      if (this.panel.hidden) { this.tutorialHintSeen = true; this.setPanelOpen(true); }
      else this.dismiss();
    }, { signal });
    this.cancel.addEventListener("click", () => this.endAimAndFocus(), { signal });
    signal.addEventListener("abort", () => {
      this.dismiss();
      this.host.hidden = true;
      window.clearTimeout(this.tutorialUsedTimer);
      this.tutorialHint.remove();
      this.tutorialUsedHint.remove();
      this.trigger.removeAttribute("aria-describedby");
    }, { once: true });
    this.sync();
  }

  get isSpellInteractionActive(): boolean {
    return !this.panel.hidden || this.aiming !== null || this.tutorialUsedTimer !== undefined || (this.tutorialUsedHint.isConnected && !this.tutorialUsedHint.hidden);
  }
  /** A pending spell guide takes precedence over defense and wave guidance. */
  get hasTutorialSpellPriority(): boolean {
    if (!this.session.getTutorialSpell() || !this.playing()) return false;
    if (this.isSpellInteractionActive) return true;
    if (!this.session.isTutorialSpellUnlocked() || this.session.hasCastSpell()) return false;
    return (!this.tutorialHintSeen && this.panel.hidden) ||
      (this.waitingForRepairDamage && this.session.canUseRepairSupplyCard());
  }
  get isTutorialSpellGuidanceVisible(): boolean { return this.tutorialGuidanceActive && !this.panel.hidden; }
  get areaCard(): AreaSupplyCardId | null { return this.aiming; }
  get tutorialAreaCard(): AreaSupplyCardId | null { return this.tutorialGuidanceActive ? this.aiming : null; }

  startTutorialSpellGuide(): void {
    if (!this.session.getTutorialSpell() || !this.playing() || this.session.hasCastSpell()) return;
    this.tutorialGuidanceActive = true;
    if (this.session.getTutorialSpell() !== "citadelRepair") {
      this.tutorialChoiceHint.classList.toggle("tutorial-spell-hint--arrow-only", !claimTutorialHint("spell-select"));
    }
    this.tutorialHintSeen = true;
    // Introduce the spell even in a perfect run, but never open a disabled repair card.
    if (this.session.getTutorialSpell() === "citadelRepair" && !this.session.canUseRepairSupplyCard()) {
      this.waitingForRepairDamage = true;
      return;
    }
    this.setPanelOpen(true);
    const focusChoice = () => {
      if (!this.playing() || this.panel.hidden) return;
      const choice = this.buttons.get(this.session.getTutorialSpell()!);
      (choice && !choice.disabled ? choice : this.trigger).focus({ preventScroll: true });
    };
    const lesson = document.querySelector<HTMLDialogElement>(".tutorial-spell-lesson[open]");
    if (lesson) lesson.addEventListener("close", focusChoice, { once: true, signal: this.signal });
    else focusChoice();
  }

  private showTutorialSpellUsed(): void {
    if (!this.session.getTutorialSpell()) return;
    this.onTutorialSpellCast();
    this.tutorialGuidanceActive = false;
    this.setPanelOpen(false);
    if (this.session.map.id !== "tutorial_01_first_spark") return;
    window.clearTimeout(this.tutorialUsedTimer);
    this.tutorialUsedTimer = window.setTimeout(() => {
      this.tutorialUsedTimer = undefined;
      if (!this.playing()) return;
      this.tutorialUsedHint.hidden = false;
    }, TUTORIAL_SPELL_USED_DELAY_MS);
  }

  sync(): void {
    const playing = this.playing() && (!this.session.tutorial || this.session.isTutorialSpellUnlocked());
    const spent = this.session.hasCastSpell();
    if (this.waitingForRepairDamage && playing && this.session.canUseRepairSupplyCard()) {
      this.waitingForRepairDamage = false;
      this.tutorialHintSeen = false;
      this.tutorialHint.textContent = "The Citadel is damaged. Open Spells to repair it.";
    }
    if (!playing && this.aiming) this.cancelAim();
    if (this.host.hidden === playing) this.host.hidden = !playing;
    const showHint = !!this.session.getTutorialSpell() && playing && !spent && !this.tutorialHintSeen && this.panel.hidden;
    this.tutorialHint.hidden = !showHint;
    if (showHint) this.trigger.setAttribute("aria-describedby", this.tutorialHint.id);
    else this.trigger.removeAttribute("aria-describedby");
    const label = spent ? "Spell used" : "Spells";
    const triggerText = this.trigger.querySelector("span")!;
    if (triggerText.textContent !== label) triggerText.textContent = label;
    if (this.trigger.disabled !== spent) this.trigger.disabled = spent;

    const aiming = this.aiming !== null;
    this.choices.hidden = spent || aiming;
    this.loadout.hidden = !aiming;
    this.cancel.hidden = !aiming;
    this.tutorialChoiceHint.hidden = !this.tutorialGuidanceActive || this.panel.hidden || spent || aiming;
    for (const [id, button] of this.buttons) {
      button.classList.toggle("tutorial-spell-choice-target", this.tutorialGuidanceActive && !this.panel.hidden && !spent && !aiming && id === this.session.getTutorialSpell());
    }
    if (spent) this.host.dataset.spellState = "spent";
    else if (aiming) this.host.dataset.spellState = "aiming";
    else delete this.host.dataset.spellState;

    for (const [id, button] of this.buttons) {
      const card = SUPPLY_CARDS[id];
      const shortfall = Math.max(0, this.session.getSpellCastCost(id) - this.session.economy.getShells());
      const blocked = id === "citadelRepair" && !this.session.canUseRepairSupplyCard();
      const disabled = !playing || spent || shortfall > 0 || blocked;
      if (button.disabled !== disabled) button.disabled = disabled;
      const reason = blocked ? "Citadel is at full health." :
        shortfall > 0 ? `Need ${shortfall} more shells.` : "";
      const effect = button.querySelector(".hud-spells__choice-effect")!;
      const description = reason ? `${card.description} ${reason}` : card.description;
      if (effect.textContent !== description) effect.textContent = description;
    }
    const reason = spent ? "Spell used this mission." : "";
    if (this.availability.textContent !== reason) this.availability.textContent = reason;
  }

  handleEscape(): boolean {
    if (this.panel.hidden) return false;
    if (this.aiming) this.endAimAndFocus();
    else this.dismiss(true);
    return true;
  }

  dismiss(restoreFocus = false, preserveTutorialGuide = false): void {
    if (preserveTutorialGuide && this.tutorialGuidanceActive && !this.session.hasCastSpell() && !this.waitingForRepairDamage) {
      this.tutorialHintSeen = false;
    }
    const focusInside = this.panel.contains(document.activeElement);
    this.cancelAim();
    this.setPanelOpen(false);
    if ((restoreFocus || focusInside) && this.playing() && !this.trigger.disabled) this.trigger.focus({ preventScroll: true });
  }

  showAimPreview(count: number | null, touch: boolean, keyboard = false): void {
    if (!this.aiming) return;
    const action = keyboard ? "Enter to cast." : touch ? "Tap again to cast." : "Click to cast.";
    const text = count === null ? `Choose a tile · ${AREA_SUPPLY_RADIUS_TILES}-tile radius.` :
      count > 0 ? `${count} ${count === 1 ? "target" : "targets"} in range · ${action}` : this.emptyAreaMessage();
    if (text === this.aimPreview) return;
    this.aimPreview = text;
    this.status.dataset.aim = count === null ? "waiting" : count > 0 ? "valid" : "empty";
    this.status.textContent = text;
  }

  private emptyAreaMessage(): string {
    if (this.aiming === "defenseBoost") return "No upgradable defenses in range.";
    return this.aiming === "armorBreak" ? "No armored enemies in range." : "No enemies in range.";
  }

  cast(center: GridPos): void {
    const card = this.aiming;
    if (!card || !this.playing()) return;
    if (!this.session.economy.canAfford(this.session.getSpellCastCost(card))) {
      this.cancelAim();
      this.status.textContent = "Not enough shells.";
      this.sync();
      return;
    }
    const affected = this.session.tryCastSpell(card, center);
    if (!affected) {
      this.showAimPreview(0, false);
      return;
    }
    this.cancelAim();
    this.showTutorialSpellUsed();
    const enemies = affected === 1 ? "enemy" : "enemies";
    const defenses = affected === 1 ? "defense" : "defenses";
    this.status.textContent = card === "armorBreak" ? `Armor removed from ${affected} ${enemies}.` :
      card === "freeze" ? `Froze ${affected} ${enemies}.` : `Upgraded ${affected} ${defenses}.`;
    this.sync();
  }

  private chooseSpell(id: SupplyCardId, keyboard: boolean): void {
    if (this.buttons.get(id)?.disabled || !this.playing()) return;
    if (id === "citadelRepair") {
      const restored = this.session.tryCastSpell(id);
      if (restored) this.showTutorialSpellUsed();
      this.status.textContent = restored ? `Restored ${restored} Citadel HP.` : "Repair unavailable.";
      this.sync();
      return;
    }
    const card = SUPPLY_CARDS[id];
    this.aiming = id;
    this.host.querySelector("#spellName")!.textContent = card.name;
    this.host.querySelector("#spellPrice")!.textContent = this.session.getTutorialSpell() ? "Free practice cast" : `${card.castCost} shells`;
    this.host.querySelector("#spellEffect")!.textContent = card.description;
    this.showAimPreview(null, false, keyboard);
    this.onAimChange(true, keyboard);
    this.sync();
    this.panel.scrollTop = 0;
    if (!keyboard) this.cancel.focus({ preventScroll: true });
  }

  private setPanelOpen(open: boolean): void {
    this.panel.hidden = !open;
    this.trigger.setAttribute("aria-expanded", String(open));
    if (open) { this.tutorialHint.hidden = true; this.trigger.removeAttribute("aria-describedby"); }
    this.sync();
  }

  private cancelAim(): void {
    if (!this.aiming) return;
    this.aiming = null;
    this.status.textContent = "";
    this.aimPreview = undefined;
    delete this.status.dataset.aim;
    this.onAimChange(false);
  }

  private endAimAndFocus(): void {
    const card = this.aiming;
    this.cancelAim();
    this.sync();
    const button = card ? this.buttons.get(card) : undefined;
    (button && !button.disabled ? button : this.trigger).focus();
  }

  private playing(): boolean {
    return !this.signal.aborted && this.session.getOutcome() === "playing";
  }
}
