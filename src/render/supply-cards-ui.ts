import type { GameSession } from "../game/game-session.js";
import { AREA_SUPPLY_RADIUS_TILES, SUPPLY_CARDS, type AreaSupplyCardId, type SupplyCardId } from "../game/supply-cards.js";
import type { GridPos } from "../game/types.js";
import { CAMPAIGN_SUPPLIES_KEY, type CampaignSupplies } from "./campaign-supplies.js";

export class SupplyCardsUi {
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLElement;
  private pending = false;
  private spent = false;
  private aiming = false;
  private aimPreview?: string;

  constructor(
    private readonly host: HTMLElement,
    private readonly session: GameSession,
    private readonly supplies: CampaignSupplies,
    private readonly id: SupplyCardId,
    private readonly signal: AbortSignal,
    private readonly onAimChange: (active: boolean) => void,
  ) {
    this.button = host.querySelector<HTMLButtonElement>("#btnUseSupplyCard")!;
    this.status = host.querySelector<HTMLElement>("#supplyCardStatus")!;
    this.status.textContent = "";
    delete this.status.dataset.aim;
    const card = SUPPLY_CARDS[id];
    this.button.textContent = id === "citadelRepair" ? `Repair · +${SUPPLY_CARDS.citadelRepair.healHp} HP` : card.name;
    this.button.title = card.description;
    if (id === "citadelRepair") this.button.removeAttribute("aria-pressed");
    else this.button.setAttribute("aria-pressed", "false");
    this.button.addEventListener("click", () => {
      if (this.pending || this.spent || !this.playing()) return;
      if (id === "citadelRepair") void this.useRepair();
      else if (this.aiming) this.cancelAim();
      else this.aim();
    }, { signal });
    this.refreshStock();
    window.addEventListener("storage", ({ key }) => {
      if (key === CAMPAIGN_SUPPLIES_KEY || key === null) this.refreshStock();
    }, { signal });
    signal.addEventListener("abort", () => {
      this.cancelAim();
      this.host.hidden = true;
    }, { once: true });
  }

  get areaCard(): AreaSupplyCardId | null {
    return this.aiming && this.id !== "citadelRepair" ? this.id : null;
  }

  sync(): void {
    const playing = this.playing();
    if (!playing) {
      this.cancelAim();
      this.host.hidden = true;
    }
    const disabled = this.pending || !playing || (this.id === "citadelRepair" && !this.canRepair());
    if (this.button.disabled !== disabled) this.button.disabled = disabled;
  }

  cancelAim(): void {
    if (!this.aiming) return;
    this.aiming = false;
    this.button.setAttribute("aria-pressed", "false");
    this.status.textContent = "";
    this.aimPreview = undefined;
    delete this.status.dataset.aim;
    this.onAimChange(false);
  }

  showAimPreview(count: number | null, touch: boolean): void {
    if (!this.aiming || this.pending) return;
    const action = touch ? "Tap again to cast." : "Click to cast.";
    const text = count === null ? `Choose a tile · ${AREA_SUPPLY_RADIUS_TILES}-tile radius.` :
      count > 0 ? `${count} ${count === 1 ? "target" : "targets"} in range · ${action}` : this.emptyAreaMessage();
    if (text === this.aimPreview) return;
    this.aimPreview = text;
    this.status.dataset.aim = count === null ? "waiting" : count > 0 ? "valid" : "empty";
    this.status.textContent = text;
  }

  private emptyAreaMessage(): string {
    if (this.id === "defenseBoost") return "No upgradable defenses in range.";
    return this.id === "armorBreak" ? "No armored enemies in range." : "No enemies in range.";
  }

  async cast(center: GridPos): Promise<void> {
    const card = this.areaCard;
    if (!card || this.pending || this.spent || !this.playing()) return;
    if (!this.session.canUseAreaSupplyCard(card, center)) {
      this.showAimPreview(0, false);
      return;
    }
    this.pending = true;
    this.sync();
    let affected = 0;
    const used = await this.supplies.useCard(card, () => this.playing() && this.aiming &&
      this.session.canUseAreaSupplyCard(card, center), () => {
      affected = this.session.useAreaSupplyCard(card, center);
    });
    if (this.signal.aborted) return;
    this.pending = false;
    if (used) {
      this.spent = true;
      this.cancelAim();
      const enemies = affected === 1 ? "enemy" : "enemies";
      const defenses = affected === 1 ? "defense" : "defenses";
      this.status.textContent = card === "armorBreak" ? `Armor removed from ${affected} ${enemies}.` :
        card === "freeze" ? `Froze ${affected} ${enemies}.` : `Upgraded ${affected} ${defenses}.`;
    } else if (this.aiming) {
      this.status.textContent = used === null ? "Card use could not be saved." : "Target or card unavailable.";
    }
    this.refreshStock();
  }

  private aim(): void {
    this.aiming = true;
    this.button.setAttribute("aria-pressed", "true");
    this.showAimPreview(null, false);
    this.onAimChange(true);
  }

  private playing(): boolean {
    return !this.signal.aborted && this.session.getOutcome() === "playing";
  }

  private canRepair(): boolean {
    return this.playing() && this.session.canUseRepairSupplyCard();
  }

  private refreshStock(): void {
    const available = !this.spent && (this.supplies.getSnapshot()?.cards.get(this.id) ?? 0) > 0;
    if (!available) this.cancelAim();
    this.button.hidden = !available;
    this.host.hidden = !available && !this.status.textContent;
    this.sync();
  }

  private async useRepair(): Promise<void> {
    if (!this.canRepair()) return;
    this.pending = true;
    this.sync();
    let restored = 0;
    const used = await this.supplies.useCard("citadelRepair", () => this.canRepair(), () => {
      restored = this.session.useRepairSupplyCard();
    });
    if (this.signal.aborted) return;
    this.pending = false;
    this.spent = used === true;
    this.status.textContent = used ? `Restored ${restored} Citadel HP.` :
      used === null ? "Card use could not be saved." : "Card unavailable.";
    this.refreshStock();
  }
}
