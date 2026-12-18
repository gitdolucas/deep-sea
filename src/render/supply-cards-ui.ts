import type { GameSession } from "../game/game-session.js";
import { AREA_SUPPLY_RADIUS_TILES, SUPPLY_CARDS, SUPPLY_CARD_IDS, type AreaSupplyCardId, type SupplyCardId } from "../game/supply-cards.js";
import type { GridPos } from "../game/types.js";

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

  constructor(
    private readonly host: HTMLElement,
    private readonly session: GameSession,
    private readonly signal: AbortSignal,
    private readonly onAimChange: (active: boolean, keyboard?: boolean) => void,
  ) {
    this.trigger = host.querySelector<HTMLButtonElement>("#btnSpells")!;
    this.panel = host.querySelector<HTMLElement>("#spellPanel")!;
    this.choices = host.querySelector<HTMLElement>("#spellChoices")!;
    this.loadout = host.querySelector<HTMLElement>("#spellLoadout")!;
    this.cancel = host.querySelector<HTMLButtonElement>("#btnCancelSpellAim")!;
    this.availability = host.querySelector<HTMLElement>("#spellAvailability")!;
    this.status = host.querySelector<HTMLElement>("#supplyCardStatus")!;

    this.status.textContent = "";
    delete this.status.dataset.aim;
    delete this.host.dataset.spellState;
    this.setPanelOpen(false);
    this.cancel.hidden = true;
    this.loadout.hidden = true;

    for (const id of SUPPLY_CARD_IDS) {
      const card = SUPPLY_CARDS[id];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "hud-spells__choice";
      const title = document.createElement("strong");
      title.textContent = card.name;
      const price = document.createElement("span");
      price.className = "hud-spells__price";
      price.id = `spellPrice-${id}`;
      price.textContent = `${card.castCost} shells`;
      const effect = document.createElement("span");
      effect.className = "hud-spells__choice-effect";
      effect.id = `spellEffect-${id}`;
      effect.textContent = card.description;
      button.setAttribute("aria-label", id === "citadelRepair" ? "Use Citadel Repair" : `Aim ${card.name}`);
      button.setAttribute("aria-describedby", `${price.id} ${effect.id}`);
      button.append(title, price, effect);
      button.addEventListener("click", (event) => this.chooseSpell(id, event.detail === 0), { signal });
      this.buttons.set(id, button);
    }
    host.querySelector("#spellOptions")!.replaceChildren(...this.buttons.values());

    this.trigger.addEventListener("click", () => {
      if (this.panel.hidden) this.setPanelOpen(true);
      else this.dismiss();
    }, { signal });
    this.cancel.addEventListener("click", () => this.endAimAndFocus(), { signal });
    signal.addEventListener("abort", () => {
      this.dismiss();
      this.host.hidden = true;
    }, { once: true });
    this.sync();
  }

  get areaCard(): AreaSupplyCardId | null { return this.aiming; }

  sync(): void {
    const playing = this.playing();
    const spent = this.session.hasCastSpell();
    if (!playing && this.aiming) this.cancelAim();
    if (this.host.hidden === playing) this.host.hidden = !playing;
    const label = spent ? "Spell used" : "Spells";
    const triggerText = this.trigger.querySelector("span")!;
    if (triggerText.textContent !== label) triggerText.textContent = label;
    if (this.trigger.disabled !== spent) this.trigger.disabled = spent;

    const aiming = this.aiming !== null;
    this.choices.hidden = spent || aiming;
    this.loadout.hidden = !aiming;
    this.cancel.hidden = !aiming;
    if (spent) this.host.dataset.spellState = "spent";
    else if (aiming) this.host.dataset.spellState = "aiming";
    else delete this.host.dataset.spellState;

    for (const [id, button] of this.buttons) {
      const card = SUPPLY_CARDS[id];
      const shortfall = Math.max(0, card.castCost - this.session.economy.getShells());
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

  dismiss(restoreFocus = false): void {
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
    if (!this.session.economy.canAfford(SUPPLY_CARDS[card].castCost)) {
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
      this.status.textContent = restored ? `Restored ${restored} Citadel HP.` : "Repair unavailable.";
      this.sync();
      return;
    }
    const card = SUPPLY_CARDS[id];
    this.aiming = id;
    this.host.querySelector("#spellName")!.textContent = card.name;
    this.host.querySelector("#spellPrice")!.textContent = `${card.castCost} shells`;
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
    if (open) this.sync();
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
