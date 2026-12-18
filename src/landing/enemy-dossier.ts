import { locale, tr } from "../i18n/runtime.js";
import { ENEMY_BASE_SPEED_TILES_PER_SEC, ENEMY_ENTRANCE_SECONDS } from "../game/enemy-stats.js";
import { ENEMY_VARIANT_KEYS, ENEMY_VARIANTS, enemySpawnStats } from "../game/enemy-variants.js";
import type { PreviewEnemyType } from "./preview-enemies.js";

const media = import.meta.glob<string>("../../docs/enemies/media/{stoneclaw,razoreel,abyssal-colossus}/*.{gif,webp}", {
  eager: true,
  query: "?url",
  import: "default",
});

const clips = {
  idle: tr("Idle", "Parado"),
  walk: tr("Walk", "Andar"),
  swim: tr("Swim", "Nadar"),
  float: tr("Float", "Flutuar"),
  spawn: tr("Spawn", "Surgir"),
  enraged: tr("Enraged", "Enfurecido"),
  death: tr("Defeat", "Derrota"),
} as const;
type Clip = keyof typeof clips;

const durations: Record<PreviewEnemyType, Partial<Record<Exclude<Clip, "spawn">, number>>> = {
  stoneclaw: { idle: 2.5, walk: 1, float: 1.75, enraged: 0.75, death: 1.167 },
  razoreel: { idle: 2.5, swim: 1.25, float: 2, enraged: 0.833, death: 1.25 },
  abyssal_colossus: { idle: 2.5, walk: 1.5, float: 2.5, enraged: 1, death: 2 },
};
const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });

function asset(type: PreviewEnemyType, file: string): string | undefined {
  return media[`../../docs/enemies/media/${type.replaceAll("_", "-")}/${file}`];
}

function section(title: string): HTMLElement {
  const root = document.createElement("section");
  root.className = "enemy-dossier__section";
  const heading = document.createElement("h3");
  heading.className = "detail__stats-title";
  heading.textContent = title;
  root.append(heading);
  return root;
}

function variantTable(type: PreviewEnemyType): HTMLTableElement {
  const table = document.createElement("table");
  table.className = "detail__tiers enemy-dossier__variants";
  table.createCaption().textContent = tr("Stats with 1× wave multipliers.", "Estatísticas com multiplicadores de onda de 1×.");
  const header = table.createTHead().insertRow();
  for (const title of [tr("Variant", "Variante"), tr("Health", "Vida"), tr("Armor", "Armadura"), tr("Tiles/s", "Casas/s"), tr("Scale", "Escala")]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = title;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const variant of ENEMY_VARIANT_KEYS) {
    const profile = ENEMY_VARIANTS[type][variant];
    const stats = enemySpawnStats({ enemyType: type, variant, hpMultiplier: 1, speedMultiplier: 1 });
    const row = body.insertRow();
    const name = document.createElement("th");
    name.scope = "row";
    if (profile.skin) {
      const swatch = document.createElement("span");
      swatch.className = "enemy-dossier__swatch";
      swatch.style.backgroundColor = profile.skin.color;
      swatch.setAttribute("aria-hidden", "true");
      name.append(swatch);
    }
    name.append(profile.name);
    row.append(name);
    for (const value of [
      `${number.format(stats.maxHp)} HP`,
      `${number.format(stats.maxArmorHp)} HP`,
      number.format(ENEMY_BASE_SPEED_TILES_PER_SEC[type] * stats.speedMultiplier),
      `${number.format(profile.visualScale ?? 1)}×`,
    ]) row.insertCell().textContent = value;
  }
  return table;
}

function armorSection(type: PreviewEnemyType): HTMLElement {
  const root = section(tr("Armor", "Armadura"));
  const text = document.createElement("p");
  text.textContent = tr("Armor absorbs damage before health. The hit that breaks the armor deals any leftover damage to the enemy and enrages it.", "A armadura absorve dano antes da vida. O golpe que quebra a armadura aplica o dano restante ao inimigo e o enfurece.");
  root.append(text);
  const gallery = document.createElement("div");
  gallery.className = "enemy-dossier__armor";
  for (const [file, label] of [["unarmored.webp", tr("Unarmored", "Sem armadura")], ["armored.webp", tr("Armored", "Blindado")]]) {
    const url = asset(type, file);
    if (!url) continue;
    const figure = document.createElement("figure");
    const image = document.createElement("img");
    image.src = url;
    image.loading = "lazy";
    image.alt = `${label} ${ENEMY_VARIANTS[type].standard.name}`;
    const caption = document.createElement("figcaption");
    caption.textContent = label;
    figure.append(image, caption);
    gallery.append(figure);
  }
  root.append(gallery);
  return root;
}

function animationSection(type: PreviewEnemyType, poster: string): HTMLElement {
  const root = section(tr("Animations", "Animações"));
  const controls = document.createElement("div");
  controls.className = "enemy-dossier__controls";
  const select = document.createElement("select");
  select.setAttribute("aria-label", tr("Enemy animation", "Animação do inimigo"));
  for (const [clip, label] of Object.entries(clips)) {
    if (asset(type, `${clip}.gif`)) select.add(new Option(label, clip));
  }
  select.value = type === "razoreel" ? "swim" : "walk";
  const toggle = document.createElement("button");
  toggle.type = "button";
  controls.append(select, toggle);

  const figure = document.createElement("figure");
  figure.className = "enemy-dossier__clip";
  const image = document.createElement("img");
  image.loading = "lazy";
  const caption = document.createElement("figcaption");
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;

  function refresh(): void {
    const clip = select.value as Clip;
    const duration = clip === "spawn" ? ENEMY_ENTRANCE_SECONDS[type] : durations[type][clip];
    const url = playing ? asset(type, `${clip}.gif`) : undefined;
    image.src = url ?? asset(type, "unarmored.webp") ?? poster;
    image.alt = url ? `${ENEMY_VARIANTS[type].standard.name} — ${clips[clip]}` : tr("Static enemy image", "Imagem estática do inimigo");
    toggle.textContent = playing ? tr("Pause GIF", "Pausar GIF") : tr("Play GIF", "Reproduzir GIF");
    caption.textContent = duration === undefined ? clips[clip] : `${clips[clip]} · ${number.format(duration)} s`;
  }

  select.addEventListener("change", refresh);
  toggle.addEventListener("click", () => {
    playing = !playing;
    refresh();
  });
  refresh();
  figure.append(image, caption);
  root.append(controls, figure);
  return root;
}

export function enemyDossier(type: PreviewEnemyType, poster: string): HTMLElement[] {
  const variants = section(tr("Variants", "Variantes"));
  variants.append(variantTable(type));
  return [variants, armorSection(type), animationSection(type, poster)];
}
