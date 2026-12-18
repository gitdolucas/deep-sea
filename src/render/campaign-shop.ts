import { supplyName, supplyDescription } from "../i18n/supplies.js";
import { locale, tr } from "../i18n/runtime.js";
import { SUPPLY_CARD_IDS, SUPPLY_CARDS, type SupplyCardId } from "../game/supply-cards.js";
import { CAMPAIGN_SUPPLIES_KEY, type CampaignSupplies } from "./campaign-supplies.js";
import "./campaign-shop.css";

const format = new Intl.NumberFormat(locale);
const previewBase = `${import.meta.env.BASE_URL}assets/supply-cards/`;

type ShopCard = {
  preview: HTMLButtonElement;
  image: HTMLImageElement;
};

export class CampaignShop {
  private readonly dialog = document.querySelector<HTMLDialogElement>("#campaignShop")!;
  private readonly trigger = document.querySelector<HTMLButtonElement>("#btnCampaignShop")!;
  private readonly cards = new Map<SupplyCardId, ShopCard>();
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly supplies: CampaignSupplies) {
    const template = this.dialog.querySelector<HTMLTemplateElement>("#campaignShopCardTemplate")!;
    const catalog = this.dialog.querySelector("#campaignShopCards")!;
    for (const id of SUPPLY_CARD_IDS) {
      const card = SUPPLY_CARDS[id];
      const article = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      article.dataset.cardId = id;
      article.querySelector(".campaign-shop__card-mark")!.textContent = card.mark;
      article.querySelector("h3")!.textContent = supplyName(id);
      article.querySelector("[data-card-effect]")!.textContent = supplyDescription(id);
      article.querySelector("[data-cast-price]")!.textContent = tr(`${card.castCost} shells per cast`, `${card.castCost} conchas por uso`);
      const preview = article.querySelector<HTMLButtonElement>(".campaign-shop__preview")!;
      const image = preview.querySelector("img")!;
      preview.setAttribute("aria-label", tr(`Animate ${card.name} preview`, `Animar prévia de ${article.querySelector("h3")!.textContent}`));
      preview.addEventListener("click", () => this.setPreview(id, preview.getAttribute("aria-pressed") !== "true"));
      this.cards.set(id, { preview, image });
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
    this.trigger.setAttribute("aria-label", state ? tr(`Shop, ${display} saved shells`, `Loja, ${display} conchas guardadas`) : tr("Shop", "Loja"));
    this.dialog.querySelector("#campaignShopBalance")!.textContent = display;
  }
}
