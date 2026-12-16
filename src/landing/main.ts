import { catalog, type CatalogEntry } from "./catalog.js";

const catalogRoot = document.querySelector<HTMLElement>("#catalog")!;
const groupTemplate = document.querySelector<HTMLTemplateElement>("#catalog-group")!;
const tileTemplate = document.querySelector<HTMLTemplateElement>("#catalog-tile")!;
const detail = document.querySelector<HTMLDialogElement>("#detail")!;
const detailImage = document.querySelector<HTMLImageElement>("#detail-image")!;
const detailRole = document.querySelector<HTMLElement>("#detail-role")!;
const detailTitle = document.querySelector<HTMLElement>("#detail-title")!;
const detailDescription = document.querySelector<HTMLElement>("#detail-description")!;
const detailStats = document.querySelector<HTMLElement>("#detail-stats")!;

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
  table.createCaption().textContent = "Atributos por nível";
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
  detail.dataset.category = category;
  detailImage.src = entry.image;
  detailImage.classList.toggle("pixel-art", entry.pixelArt === true);
  detailRole.textContent = entry.role;
  detailTitle.textContent = entry.name;
  detailDescription.textContent = entry.description;

  const title = document.createElement("h3");
  title.className = "detail__stats-title";
  title.textContent = "Ficha técnica";
  detailStats.replaceChildren(title, statList(entry.stats));
  if (entry.tiers) detailStats.append(tierTable(entry.tiers));

  trigger.focus({ preventScroll: true });
  detail.scrollTop = 0;
  detail.showModal();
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
    image.classList.toggle("pixel-art", entry.pixelArt === true);
    tile.querySelector(".catalog-tile__name")!.textContent = entry.name;
    tile.querySelector(".catalog-tile__role")!.textContent = entry.role;
    button.addEventListener("click", () => openDetail(entry, id, button));
    grid.append(tile);
  }
  catalogRoot.append(group);
}
