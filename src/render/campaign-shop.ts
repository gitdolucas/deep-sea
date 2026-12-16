import { SUPPLY_CARD_IDS, SUPPLY_CARDS, type SupplyCardId } from "../game/supply-cards.js";
import { CAMPAIGN_SUPPLIES_KEY, type CampaignSupplies } from "./campaign-supplies.js";
import "./campaign-shop.css";

const lowestPrice = Math.min(...SUPPLY_CARD_IDS.map((id) => SUPPLY_CARDS[id].cost));
const format = new Intl.NumberFormat("en-US");
const previewBase = `${import.meta.env.BASE_URL}assets/supply-cards/`;

type ShopCard = {
  buy: HTMLButtonElement;
  owned: HTMLElement;
  preview: HTMLButtonElement;
  image: HTMLImageElement;
};

export class CampaignShop {
  private readonly dialog = document.querySelector<HTMLDialogElement>("#campaignShop")!;
  private readonly trigger = document.querySelector<HTMLButtonElement>("#btnCampaignShop")!;
  private readonly status = this.dialog.querySelector<HTMLElement>("#campaignShopStatus")!;
  private readonly cards = new Map<SupplyCardId, ShopCard>();
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private buying = false;

  constructor(private readonly supplies: CampaignSupplies) {
    const template = this.dialog.querySelector<HTMLTemplateElement>("#campaignShopCardTemplate")!;
    const catalog = this.dialog.querySelector("#campaignShopCards")!;
    for (const id of SUPPLY_CARD_IDS) {
      const card = SUPPLY_CARDS[id];
      const article = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      article.dataset.cardId = id;
      article.querySelector(".campaign-shop__card-mark")!.textContent = card.mark;
      article.querySelector("h3")!.textContent = card.name;
      article.querySelector("[data-card-effect]")!.textContent = card.description;
      const owned = article.querySelector<HTMLElement>("[data-card-owned]")!;
      const buy = article.querySelector<HTMLButtonElement>(".campaign-shop__buy")!;
      const preview = article.querySelector<HTMLButtonElement>(".campaign-shop__preview")!;
      const image = preview.querySelector("img")!;
      buy.textContent = `Buy · ${card.cost} shells`;
      buy.setAttribute("aria-label", `Buy ${card.name} for ${card.cost} shells`);
      buy.addEventListener("click", () => void this.buyCard(id, buy));
      preview.setAttribute("aria-label", `Animate ${card.name} preview`);
      preview.addEventListener("click", () => this.setPreview(id, preview.getAttribute("aria-pressed") !== "true"));
      this.cards.set(id, { buy, owned, preview, image });
      this.setPreview(id, false);
      catalog.append(article);
    }
    this.trigger.addEventListener("click", () => this.open());
    this.dialog.addEventListener("close", () => {
      for (const id of this.cards.keys()) this.setPreview(id, false);
      this.trigger.focus({ preventScroll: true });
    });
    this.reduceMotion.addEventListener("change", ({ matches }) => {
      if (matches) for (const id of this.cards.keys()) this.setPreview(id, false);
    });
    window.addEventListener("storage", ({ key }) => {
      if (key === CAMPAIGN_SUPPLIES_KEY || key === null) this.refresh();
    });
    this.refresh();
  }

  open(): void {
    this.status.textContent = "";
    this.refresh();
    this.dialog.showModal();
    if (!this.reduceMotion.matches) for (const id of this.cards.keys()) this.setPreview(id, true);
  }

  private setPreview(id: SupplyCardId, playing: boolean): void {
    const { preview, image } = this.cards.get(id)!;
    preview.setAttribute("aria-pressed", String(playing));
    image.src = `${previewBase}${id}.${playing ? "gif" : "jpg"}`;
  }

  refresh(): void {
    const state = this.supplies.getSnapshot();
    const balance = state?.balance ?? 0;
    const display = state ? format.format(balance) : "–";
    this.trigger.querySelector("#campaignShopMenuBalance")!.textContent = display;
    this.trigger.setAttribute("aria-label", state ? `Shop, ${display} saved shells` : "Shop");
    this.dialog.querySelector("#campaignShopBalance")!.textContent = display;
    this.dialog.querySelector("#campaignShopHint")!.textContent = !state ? "Shop storage unavailable." :
      balance < lowestPrice ? `Need ${format.format(lowestPrice - balance)} more shells to buy a card.` : "";
    for (const [id, { buy, owned }] of this.cards) {
      owned.textContent = `${state?.cards.get(id) ?? 0} owned`;
      buy.setAttribute("aria-disabled", String(this.buying || !state || balance < SUPPLY_CARDS[id].cost));
    }
  }

  private async buyCard(id: SupplyCardId, button: HTMLButtonElement): Promise<void> {
    if (button.getAttribute("aria-disabled") === "true") return;
    this.buying = true;
    this.refresh();
    const result = await this.supplies.buyCard(id);
    this.buying = false;
    this.refresh();
    this.status.textContent = result === "bought" ? `${SUPPLY_CARDS[id].name} added to your cards.` :
      result === "insufficient" ? "Need more shells." : "Purchase could not be saved.";
  }
}
