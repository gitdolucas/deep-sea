import {
  DIRECT_DAMAGE,
  FIRE_COOLDOWN_SEC,
  INK_CITADEL_DAMAGE_MULT,
  VIBRATION_SLOW,
  attackRangeTiles,
  auraRadiusTiles,
} from "../game/combat-balance.js";
import { ARMORY_DISPLAY_NAME } from "../game/defense-armory-meta.js";
import { ARMORY_DEFENSE_ORDER, buildCostL1 } from "../game/defense-build-costs.js";
import { totalInvestedShells } from "../game/defense-economy.js";
import {
  ENEMY_ARMOR,
  ENEMY_BASE_MAX_HP,
  ENEMY_BASE_SPEED_TILES_PER_SEC,
  ENEMY_GLOBAL_STRENGTH_MULT,
  ENEMY_LEAK_DAMAGE,
} from "../game/enemy-stats.js";
import { ENEMY_VARIANTS } from "../game/enemy-variants.js";
import { AREA_SUPPLY_RADIUS_TILES, SUPPLY_CARDS, SUPPLY_CARD_IDS } from "../game/supply-cards.js";
import { ENEMY_TYPE_KEYS, type DefenseLevel, type DefenseTypeKey, type EnemyTypeKey } from "../game/types.js";
import { enemyPortraitSrc } from "../render/enemy-portraits.js";

import arcSpine from "../../assets/defenses/arc-spine/halo/arc-spine-halo-inventory.png";
import bubbleShotgun from "../../assets/defenses/bubble-shotgun/craca/bubble-shotgun-craca-inventory.png";
import currentCannon from "../../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-inventory.png";
import tideheartLaser from "../../assets/defenses/tideheart-laser/astrolabio/tideheart-laser-astrolabio-inventory.png";
import vibrationZone from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-inventory.png";
import inkVeil from "./ink-veil.png";

type Stat = readonly [label: string, value: string];

export type CatalogEntry = {
  name: string;
  role: string;
  image: string;
  pixelArt?: boolean;
  description: string;
  stats: Stat[];
  tiers?: {
    headers: string[];
    rows: string[][];
  };
};

const format = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const number = (value: number) => format.format(value);
const tiles = (value: number) => `${number(value)} ${value === 1 ? "célula" : "células"}`;
const percent = (value: number) => `${number(value * 100)}%`;
const shells = (value: number) => `${number(value)} conchas`;

const enemyCopy: Record<EnemyTypeKey, [role: string, description: string]> = {
  stoneclaw: ["Enxame", "Caranguejos de casco rochoso avançam em grupos. Acerte vários de uma vez com bolhas ou raios em cadeia."],
  razoreel: ["Ataque veloz", "Uma enguia veloz que atravessa trechos descobertos em segundos. Combine lentidão com fogo concentrado."],
  abyssal_colossus: ["Chefe", "Um gigante de pedra corrompida. Prepare fogo sustentado antes que ele alcance a Cidadela."],
  skeleton_corsair: ["Pirata", "Um morto-vivo da tripulação afundada. Posicione defesas onde ele permanecer mais tempo sob fogo."],
  abyssal_captain: ["Pirata", "O capitão ressurgiu do naufrágio. Avança devagar, mas chega com vida suficiente para atravessar defesas isoladas."],
};

const enemies = ENEMY_TYPE_KEYS.map((type): CatalogEntry => {
  const [role, description] = enemyCopy[type];
  return {
    name: ENEMY_VARIANTS[type].standard.name,
    role,
    description: `${description} A ficha mostra a variante padrão com multiplicadores de onda de 1×.`,
    image: enemyPortraitSrc(type, false),
    stats: [
      ["Vida", `${number(ENEMY_BASE_MAX_HP[type] * ENEMY_GLOBAL_STRENGTH_MULT)} PV`],
      ["Velocidade", `${tiles(ENEMY_BASE_SPEED_TILES_PER_SEC[type])}/s`],
      ["Dano à Cidadela", number(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT)],
      ["Redução de dano por acerto", number(ENEMY_ARMOR[type])],
    ],
  };
});

const defenseArt: Record<DefenseTypeKey, [image: string, role: string, description: string]> = {
  arc_spine: [arcSpine, "Raios em cadeia", "Dispara um raio que salta entre inimigos próximos. Use onde as ondas se concentram."],
  bubble_shotgun: [bubbleShotgun, "Rajada de bolhas", "Lança uma rajada de bolhas a curta distância. No nível 3, as bolhas também causam dano em área."],
  tideheart_laser: [tideheartLaser, "Feixe contínuo", "Concentra dano em um alvo. O feixe ganha força com acertos sucessivos."],
  vibration_zone: [vibrationZone, "Lentidão em área", "Atrasa os inimigos na área da aura. No nível 3, as vibrações também causam dano ao longo do tempo."],
  current_cannon: [currentCannon, "Suspensão em área", "Dispara em arco. O impacto cria um vórtice que suspende inimigos próximos."],
  ink_veil: [inkVeil, "Suporte em área", "Espalha uma nuvem de tinta. Inimigos afetados causam menos dano à Cidadela."],
};

const defenseLevels: readonly DefenseLevel[] = [1, 2, 3];
const defenses = [...ARMORY_DEFENSE_ORDER, "ink_veil" as const].map((type): CatalogEntry => {
  const [image, role, description] = defenseArt[type];
  const aura = type === "vibration_zone" || type === "ink_veil";
  const effectHeader = {
    arc_spine: "Dano / raio",
    bubble_shotgun: "Dano / bolha",
    tideheart_laser: "Dano / pulso",
    vibration_zone: "Lentidão",
    current_cannon: "Dano / impacto",
    ink_veil: "Redução à Cidadela",
  }[type];
  return {
    name: ARMORY_DISPLAY_NAME[type],
    role,
    image,
    pixelArt: type === "ink_veil",
    description,
    stats: [["Construção", shells(buildCostL1(type))]],
    tiers: {
      headers: ["Nível", "Alcance", effectHeader, aura ? "Investimento total" : "Intervalo"],
      rows: defenseLevels.map((level) => [
        number(level),
        tiles(aura ? auraRadiusTiles(type, level) : attackRangeTiles(type, level)),
        type === "vibration_zone" ? percent(VIBRATION_SLOW[level])
          : type === "ink_veil" ? percent(1 - INK_CITADEL_DAMAGE_MULT[level])
          : number(DIRECT_DAMAGE[type][level]),
        aura ? shells(totalInvestedShells(type, level)) : `${number(FIRE_COOLDOWN_SEC[type][level])} s`,
      ]),
    },
  };
});

const cards = SUPPLY_CARD_IDS.map((id): CatalogEntry => {
  const { name, cost } = SUPPLY_CARDS[id];
  const { healHp } = SUPPLY_CARDS.citadelRepair;
  const { seconds, groundSlow } = SUPPLY_CARDS.freeze;
  const radius = tiles(AREA_SUPPLY_RADIUS_TILES);
  const [role, target, description] = {
    citadelRepair: ["Reparo", "Cidadela", `Recupera até ${healHp} pontos de vida da Cidadela.`],
    armorBreak: ["Quebra de blindagem", "Área do tabuleiro", `Remove a blindagem dos inimigos em um raio de ${radius}.`],
    freeze: ["Congelamento", "Área do tabuleiro", `Congela inimigos em um raio de ${radius} por ${seconds} s. O gelo reduz em ${percent(groundSlow)} a velocidade de quem entra na área.`],
    defenseBoost: ["Melhoria em área", "Área do tabuleiro", `Aumenta em um nível as defesas em um raio de ${radius}, até o nível 3.`],
  }[id];
  return {
    name,
    role,
    image: `/assets/supply-cards/${id}.jpg`,
    description,
    stats: [["Custo na loja", shells(cost)], ["Alvo", target]],
  };
});

export const catalog = [
  { id: "inimigos", title: "Inimigos", entries: enemies },
  { id: "defesas", title: "Defesas", entries: defenses },
  { id: "cartas", title: "Cartas", entries: cards },
];
