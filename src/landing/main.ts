import { installLanguageSelector, translateStaticDocument, tr } from "../i18n/runtime.js";
import "../analytics.js";
import { catalog, supplyCardMedia, type CatalogEntry } from "./catalog.js";
import { enemyDossier } from "./enemy-dossier.js";

document.title = tr("Deep Abyss TD | Defend the Poseidon Citadel", "Deep Abyss TD | Defenda a Cidadela de Poseidon");
translateStaticDocument();
installLanguageSelector(document.querySelector<HTMLElement>(".site-header")!);

const catalogRoot = document.querySelector<HTMLElement>("#catalog")!;
const groupTemplate = document.querySelector<HTMLTemplateElement>("#catalog-group")!;
const tileTemplate = document.querySelector<HTMLTemplateElement>("#catalog-tile")!;
const detail = document.querySelector<HTMLDialogElement>("#detail")!;
const detailImage = document.querySelector<HTMLImageElement>("#detail-image")!;
const cardMedia = document.querySelector<HTMLElement>("#detail-card-media")!;
const cardMotion = document.querySelector<HTMLButtonElement>("#detail-card-motion")!;
const supplyPreview = document.querySelector<HTMLElement>("#supply-preview")!;
const enemyPreview = document.querySelector<HTMLElement>("#enemy-preview")!;
const defensePreview = document.querySelector<HTMLElement>("#defense-preview")!;
const detailRole = document.querySelector<HTMLElement>("#detail-role")!;
const detailTitle = document.querySelector<HTMLElement>("#detail-title")!;
const detailDescription = document.querySelector<HTMLElement>("#detail-description")!;
const detailStats = document.querySelector<HTMLElement>("#detail-stats")!;
const detailContent = document.querySelector<HTMLElement>(".detail__content")!;
let previewRequest: AbortController | undefined;

function stopPreview(): void {
  previewRequest?.abort();
  previewRequest = undefined;
  enemyPreview.classList.remove("enemy-preview--ready");
  enemyPreview.inert = true;
  enemyPreview.removeAttribute("tabindex");
  cardMedia.hidden = true;
  supplyPreview.hidden = true;
  detailImage.classList.remove("detail__image--fallback");
}

function showSupplyGif(entry: CatalogEntry, id: NonNullable<CatalogEntry["supplyCard"]>["id"]): void {
  const request = new AbortController();
  const { signal } = request;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  previewRequest = request;
  cardMedia.hidden = false;
  detailImage.alt = tr(`${entry.name} demonstration`, `Demonstração de ${entry.name}`);
  let playing = false;

  function setPlaying(active: boolean): void {
    playing = active;
    detailImage.src = active ? `${supplyCardMedia}${id}.gif` : entry.image;
    cardMotion.textContent = active ? tr("Pause GIF", "Pausar GIF") : tr("Play GIF", "Reproduzir GIF");
  }

  cardMotion.addEventListener("click", () => setPlaying(!playing), { signal });
  reduceMotion.addEventListener("change", ({ matches }) => {
    if (matches) setPlaying(false);
  }, { signal });
  signal.addEventListener("abort", () => setPlaying(false), { once: true });
  setPlaying(!reduceMotion.matches);
}

async function showSupplyCard(entry: CatalogEntry, { id }: NonNullable<CatalogEntry["supplyCard"]>): Promise<void> {
  const request = new AbortController();
  previewRequest = request;
  function fallback(): void {
    if (request.signal.aborted || !detail.open) return;
    stopPreview();
    showSupplyGif(entry, id);
  }
  try {
    const { mountSupplyPreview } = await import("./supply-preview.js");
    if (request.signal.aborted || !detail.open) return;
    detailImage.classList.add("detail__image--fallback");
    await mountSupplyPreview(supplyPreview, id, request.signal, fallback);
  } catch (error) {
    if (!request.signal.aborted) console.warn("Could not load the 3D supply card preview.", error);
    fallback();
  }
}

function supplyCardInstructions(instructions: string): HTMLElement {
  const section = document.createElement("section");
  section.className = "detail__card-usage";
  const heading = document.createElement("h3");
  heading.className = "detail__stats-title";
  heading.textContent = tr("How to use", "Como usar");
  const loadout = document.createElement("p");
  loadout.textContent = tr("Choose a card from your inventory during the mission briefing. Each successful use consumes the equipped card.", "Escolha uma carta no inventário durante a preparação da missão. Cada uso bem-sucedido consome a carta equipada.");
  const use = document.createElement("p");
  use.textContent = instructions;
  section.append(heading, loadout, use);
  return section;
}

detail.addEventListener("close", () => {
  if (!detail.open) {
    stopPreview();
    detailStats.replaceChildren();
  }
});

async function showEnemyPreview(enemyType: NonNullable<CatalogEntry["enemyType"]>): Promise<void> {
  const request = new AbortController();
  previewRequest = request;
  try {
    const { mountEnemyPreview } = await import("./enemy-preview.js");
    if (request.signal.aborted || !detail.open) return;
    const mounted = await mountEnemyPreview(enemyPreview, enemyType, request.signal, stopPreview);
    if (!mounted || request.signal.aborted || !detail.open) return;
    enemyPreview.classList.add("enemy-preview--ready");
    enemyPreview.inert = false;
    enemyPreview.tabIndex = 0;
    detailImage.classList.add("detail__image--fallback");
  } catch (error) {
    if (!request.signal.aborted) {
      stopPreview();
      console.warn("Could not load the 3D preview.", error);
    }
  }
}

type DefenseType = NonNullable<CatalogEntry["defenseType"]>;

async function showDefensePreview(
  host: HTMLElement,
  type: DefenseType,
  pointerArea: HTMLElement,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const { mountDefensePreview } = await import("./defense-preview.js");
    await mountDefensePreview(host, type, pointerArea, signal);
  } catch (error) {
    if (!signal?.aborted) console.warn("Could not load the defense preview.", error);
  }
}

const defenseCards = new Map<Element, { host: HTMLElement; type: DefenseType }>();
const defenseCardObserver = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const preview = defenseCards.get(target);
    if (!isIntersecting || !preview) continue;
    defenseCardObserver.unobserve(target);
    defenseCards.delete(target);
    void showDefensePreview(preview.host, preview.type, target as HTMLElement);
  }
}, { rootMargin: "120px" });

function statList(stats: CatalogEntry["stats"]): HTMLDListElement {
  const list = document.createElement("dl");
  list.className = "detail__facts";
  for (const [label, value] of stats) {
    const fact = document.createElement("div");
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    definition.textContent = value;
    fact.append(term, definition);
    list.append(fact);
  }
  return list;
}

function tierTable({ headers, rows }: NonNullable<CatalogEntry["tiers"]>): HTMLTableElement {
  const table = document.createElement("table");
  table.className = "detail__tiers";
  table.createCaption().textContent = tr("Stats by level", "Estatísticas por nível");
  const headerRow = table.createTHead().insertRow();
  for (const label of headers) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    headerRow.append(cell);
  }
  const body = table.createTBody();
  for (const [level, ...values] of rows) {
    const row = body.insertRow();
    const label = document.createElement("th");
    label.scope = "row";
    label.textContent = level;
    row.append(label);
    for (const value of values) {
      row.insertCell().textContent = value;
    }
  }
  return table;
}

function openDetail(entry: CatalogEntry, category: string, trigger: HTMLButtonElement): void {
  stopPreview();
  detail.dataset.category = category;
  detailImage.src = entry.image;
  detailImage.alt = "";
  detailRole.textContent = entry.role;
  detailTitle.textContent = entry.name;
  detailDescription.textContent = entry.description;

  const title = document.createElement("h3");
  title.className = "detail__stats-title";
  title.textContent = tr("Stats", "Estatísticas");
  detailStats.replaceChildren(title, statList(entry.stats));
  if (entry.tiers) detailStats.append(tierTable(entry.tiers));
  if (entry.supplyCard) detailStats.append(supplyCardInstructions(entry.supplyCard.instructions));
  if (entry.enemyType) {
    const base = document.createElement("p");
    base.className = "enemy-dossier__base";
    base.textContent = tr("Standard variant with 1× wave multipliers.", "Variante padrão com multiplicadores de onda de 1×.");
    title.after(base);
    detailStats.append(...enemyDossier(entry.enemyType, entry.image));
    detailContent.tabIndex = 0;
  } else {
    detailContent.removeAttribute("tabindex");
  }

  trigger.focus({ preventScroll: true });
  detail.showModal();
  detail.scrollTop = 0;
  detailContent.scrollTop = 0;
  if (entry.supplyCard) void showSupplyCard(entry, entry.supplyCard);
  if (entry.enemyType) void showEnemyPreview(entry.enemyType);
  if (entry.defenseType) {
    previewRequest = new AbortController();
    void showDefensePreview(defensePreview, entry.defenseType, defensePreview, previewRequest.signal);
  }
}

for (const { id, title, entries } of catalog) {
  const group = groupTemplate.content.cloneNode(true) as DocumentFragment;
  const section = group.querySelector("section")!;
  const heading = group.querySelector("h3")!;
  const grid = group.querySelector("ul")!;
  section.id = id;
  section.dataset.category = id;
  section.setAttribute("aria-labelledby", `${id}-title`);
  heading.id = `${id}-title`;
  heading.textContent = title;

  for (const entry of entries) {
    const tile = tileTemplate.content.cloneNode(true) as DocumentFragment;
    const button = tile.querySelector("button")!;
    const image = tile.querySelector("img")!;
    image.src = entry.image;
    const name = tile.querySelector<HTMLElement>(".catalog-tile__name")!;
    name.textContent = entry.name;
    if (entry.defenseType) {
      const frame = document.createElement("div");
      frame.className = button.className;
      const art = button.querySelector<HTMLElement>(".catalog-tile__art")!;
      const attack = document.createElement("button");
      attack.className = `${art.className} defense-card__attack`;
      attack.type = "button";
      attack.title = tr("Test attack", "Testar ataque");
      attack.setAttribute("aria-label", tr("Test attack", "Testar ataque"));
      name.id = `defense-name-${entry.defenseType}`;
      attack.setAttribute("aria-describedby", name.id);
      const host = document.createElement("span");
      host.className = "defense-preview";
      host.setAttribute("aria-hidden", "true");
      attack.append(image, host);
      art.remove();
      button.replaceWith(frame);
      button.className = "defense-card__details";
      frame.append(attack, button);
      attack.addEventListener("click", () => {
        if (!host.classList.contains("defense-preview--ready")) openDetail(entry, id, attack);
      });
      defenseCards.set(attack, { host, type: entry.defenseType });
      defenseCardObserver.observe(attack);
    }
    tile.querySelector(".catalog-tile__role")!.textContent = entry.role;
    button.addEventListener("click", () => openDetail(entry, id, button));
    grid.append(tile);
  }
  catalogRoot.append(group);
}
