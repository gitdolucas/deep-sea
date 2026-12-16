import { ENEMY_BASE_SPEED_TILES_PER_SEC, ENEMY_ENTRANCE_SECONDS } from "../game/enemy-stats.js";
import { ENEMY_VARIANT_KEYS, ENEMY_VARIANTS, enemySpawnStats } from "../game/enemy-variants.js";
import type { EnemyTypeKey } from "../game/types.js";

const media = import.meta.glob<string>("../../docs/enemies/media/*/*.{gif,webp}", {
  eager: true,
  query: "?url",
  import: "default",
});

const clips = {
  idle: "Idle",
  walk: "Walk",
  swim: "Swim",
  float: "Float",
  spawn: "Spawn",
  enraged: "Enraged",
  death: "Defeat",
} as const;
type Clip = keyof typeof clips;

const durations: Record<EnemyTypeKey, Partial<Record<Exclude<Clip, "spawn">, number>>> = {
  stoneclaw: { idle: 2.5, walk: 1, float: 1.75, enraged: 0.75, death: 1.167 },
  razoreel: { idle: 2.5, swim: 1.25, float: 2, enraged: 0.833, death: 1.25 },
  abyssal_colossus: { idle: 2.5, walk: 1.5, float: 2.5, enraged: 1, death: 2 },
  skeleton_corsair: { idle: 2.333, walk: 1.083, enraged: 1, death: 1.583 },
  abyssal_captain: { idle: 2.333, walk: 1.25, enraged: 1, death: 1.583 },
};
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

function asset(type: EnemyTypeKey, file: string): string | undefined {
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

function variantTable(type: EnemyTypeKey): HTMLTableElement {
  const table = document.createElement("table");
  table.className = "detail__tiers enemy-dossier__variants";
  table.createCaption().textContent = "Stats with 1× wave multipliers.";
  const header = table.createTHead().insertRow();
  for (const title of ["Variant", "Health", "Armor", "Tiles/s", "Scale"]) {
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

function armorSection(type: EnemyTypeKey): HTMLElement {
  const root = section("Armor");
  const text = document.createElement("p");
  text.textContent = "Armor absorbs damage before health. The hit that breaks the armor deals any leftover damage to the enemy and enrages it.";
  root.append(text);
  const gallery = document.createElement("div");
  gallery.className = "enemy-dossier__armor";
  for (const [file, label] of [["unarmored.webp", "Unarmored"], ["armored.webp", "Armored"]]) {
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

function animationSection(type: EnemyTypeKey, poster: string): HTMLElement {
  const root = section("Animations");
  const controls = document.createElement("div");
  controls.className = "enemy-dossier__controls";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Enemy animation");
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
    image.alt = url ? `${ENEMY_VARIANTS[type].standard.name} — ${clips[clip]}` : "Static enemy image";
    toggle.textContent = playing ? "Pause GIF" : "Play GIF";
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

export function enemyDossier(type: EnemyTypeKey, poster: string): HTMLElement[] {
  const variants = section("Variants");
  variants.append(variantTable(type));
  return [variants, armorSection(type), animationSection(type, poster)];
}
