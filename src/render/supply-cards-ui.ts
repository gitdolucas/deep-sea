import type { GameSession } from "../game/game-session.js";
import { AREA_SUPPLY_RADIUS_TILES, SUPPLY_CARDS, SUPPLY_CARD_IDS, type AreaSupplyCardId, type SupplyCardId } from "../game/supply-cards.js";
import type { GridPos } from "../game/types.js";

export class SupplyCardsUi {
  private readonly toggle: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly status: HTMLElement;
  private readonly buttons = new Map<SupplyCardId, HTMLButtonElement>();
  private aiming: AreaSupplyCardId | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly session: GameSession,
    signal: AbortSignal,
    private readonly onAimChange: (active: boolean) => void,
  ) {
    this.toggle = host.querySelector<HTMLButtonElement>("#btnSpells")!;
    this.panel = host.querySelector<HTMLElement>("#spellChoices")!;
    this.status = host.querySelector<HTMLElement>("#supplyCardStatus")!;
    this.status.textContent = "";
    delete this.status.dataset.aim;

    for (const id of SUPPLY_CARD_IDS) {
      const card = SUPPLY_CARDS[id];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "supply-cards__use";
      const name = document.createElement("strong");
      name.textContent = card.name;
      const price = document.createElement("span");
      price.className = "supply-cards__price";
      price.textContent = `${card.castCost} shells`;
      const effect = document.createElement("span");
      effect.className = "supply-cards__effect";
      effect.textContent = card.description;
      effect.id = `spellEffect-${id}`;
      button.setAttribute("aria-label", `${card.name}, ${card.castCost} shells`);
      button.setAttribute("aria-describedby", effect.id);
      button.append(name, price, effect);
      button.addEventListener("click", () => this.chooseSpell(id), { signal });
      this.buttons.set(id, button);
    }
    this.panel.replaceChildren(...this.buttons.values());
    this.toggle.addEventListener("click", () => {
      if (this.aiming) this.dismiss();
      else this.setPanelOpen(this.panel.hidden);
    }, { signal });
    window.addEventListener("pointerdown", (event) => {
      if (!this.panel.hidden && event.target instanceof Node && !this.host.contains(event.target)) {
        this.setPanelOpen(false);
      }
    }, { signal });
    signal.addEventListener("abort", () => {
      this.dismiss();
      this.host.hidden = true;
    }, { once: true });
    this.sync();
  }

  get areaCard(): AreaSupplyCardId | null {
    return this.aiming;
  }

  sync(): void {
    const playing = this.session.getOutcome() === "playing";
    if (this.host.hidden === playing) this.host.hidden = !playing;
    if (!playing) {
      if (this.aiming) this.cancelAim();
      if (!this.panel.hidden) this.setPanelOpen(false);
      return;
    }

    const spent = this.session.hasCastSpell();
    if (this.toggle.disabled !== spent) this.toggle.disabled = spent;
    const label = spent ? "Spell used" : this.aiming ? `Cancel ${SUPPLY_CARDS[this.aiming].name}` : "Spells";
    if (this.toggle.textContent !== label) this.toggle.textContent = label;
    if (this.panel.hidden) return;
    for (const [id, button] of this.buttons) {
      const disabled = !this.session.economy.canAfford(SUPPLY_CARDS[id].castCost) ||
        (id === "citadelRepair" && !this.session.canUseRepairSupplyCard());
      if (button.disabled !== disabled) button.disabled = disabled;
    }
  }

  dismiss(): boolean {
    if (this.aiming) {
      this.cancelAim();
      this.sync();
      return true;
    }
    if (this.panel.hidden) return false;
    this.setPanelOpen(false, true);
    return true;
  }

  private setPanelOpen(open: boolean, restoreFocus = false): void {
    this.panel.hidden = !open;
    this.toggle.setAttribute("aria-expanded", String(open));
    if (restoreFocus) this.toggle.focus({ preventScroll: true });
    if (open) this.sync();
  }

  private cancelAim(): void {
    this.aiming = null;
    this.status.textContent = "";
    delete this.status.dataset.aim;
    this.onAimChange(false);
  }

  showAimPreview(count: number | null, touch: boolean): void {
    if (!this.aiming) return;
    const action = touch ? "Tap again to cast." : "Click to cast.";
    const text = count === null ? `Choose a tile · ${AREA_SUPPLY_RADIUS_TILES}-tile radius.` :
      count > 0 ? `${count} ${count === 1 ? "target" : "targets"} in range · ${action}` : this.emptyAreaMessage();
    if (text === this.status.textContent) return;
    this.status.dataset.aim = count === null ? "waiting" : count > 0 ? "valid" : "empty";
    this.status.textContent = text;
  }

  private emptyAreaMessage(): string {
    if (this.aiming === "defenseBoost") return "No upgradable defenses in range.";
    return this.aiming === "armorBreak" ? "No armored enemies in range." : "No enemies in range.";
  }

  cast(center: GridPos): void {
    const card = this.aiming;
    if (!card) return;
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

  private chooseSpell(id: SupplyCardId): void {
    if (this.buttons.get(id)?.disabled) return;
    this.setPanelOpen(false, true);
    if (id === "citadelRepair") {
      const restored = this.session.tryCastSpell(id);
      this.status.textContent = restored ? `Restored ${restored} Citadel HP.` : "Repair unavailable.";
    } else {
      this.aiming = id;
      this.showAimPreview(null, false);
      this.onAimChange(true);
    }
    this.sync();
  }
}
