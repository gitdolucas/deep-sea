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
  ARMORED_ENEMY_LEAK_DAMAGE_MULT,
  ENEMY_ARMOR,
  ENEMY_BASE_MAX_HP,
  ENEMY_BASE_SPEED_TILES_PER_SEC,
  ENEMY_ENTRANCE_SECONDS,
  ENEMY_GLOBAL_STRENGTH_MULT,
  ENEMY_LEAK_DAMAGE,
} from "../game/enemy-stats.js";
import { ENEMY_VARIANTS } from "../game/enemy-variants.js";
import { AREA_SUPPLY_RADIUS_TILES, SUPPLY_CARDS, SUPPLY_CARD_IDS, type SupplyCardId } from "../game/supply-cards.js";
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
  enemyType?: EnemyTypeKey;
  defenseType?: DefenseTypeKey;
  supplyCard?: { id: SupplyCardId; instructions: string };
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
export const supplyCardMedia = `${import.meta.env.BASE_URL}assets/supply-cards/`;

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
    enemyType: type,
    role,
    description,
    image: enemyPortraitSrc(type, false),
    stats: [
      ["Vida", `${number(ENEMY_BASE_MAX_HP[type] * ENEMY_GLOBAL_STRENGTH_MULT)} PV`],
      ["Velocidade", `${tiles(ENEMY_BASE_SPEED_TILES_PER_SEC[type])}/s`],
      ["Dano à Cidadela", number(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT)],
      ["Dano à Cidadela com armadura", number(Math.floor(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT * ARMORED_ENEMY_LEAK_DAMAGE_MULT))],
      ["Redução de dano por acerto", number(ENEMY_ARMOR[type])],
      ["Tempo de entrada na onda", `${number(ENEMY_ENTRANCE_SECONDS[type])} s`],
    ],
  };
});

const defenseArt: Record<DefenseTypeKey, [image: string, role: string, description: string]> = {
  arc_spine: [arcSpine, "Raios em cadeia", "Dispara um raio que salta entre inimigos próximos. Use onde as ondas se concentram."],
  bubble_shotgun: [bubbleShotgun, "Rajada de bolhas", "Lança uma rajada de bolhas a curta distância. No nível 3, as bolhas também causam dano em área."],
  tideheart_laser: [tideheartLaser, "Feixe contínuo", "Mantém um feixe no alvo e ganha força com acertos sucessivos. Cada melhoria libera mais um feixe."],
  vibration_zone: [vibrationZone, "Lentidão em área", "Atrasa os inimigos na área da aura. No nível 3, as vibrações também causam dano ao longo do tempo."],
  current_cannon: [currentCannon, "Suspensão em área", "Dispara em arco. O impacto cria um vórtice que suspende inimigos próximos."],
  ink_veil: [inkVeil, "Suporte em área", "Espalha uma nuvem de tinta. Inimigos afetados causam menos dano à Cidadela."],
};

export const defenseLevels: readonly DefenseLevel[] = [1, 2, 3];
const defenses = [...ARMORY_DEFENSE_ORDER, "ink_veil" as const].map((type): CatalogEntry => {
  const [image, role, description] = defenseArt[type];
  const aura = type === "vibration_zone" || type === "ink_veil";
  const effectHeader = {
    arc_spine: "Dano inicial",
    bubble_shotgun: "Dano / bolha",
    tideheart_laser: "Dano / pulso",
    vibration_zone: "Lentidão",
    current_cannon: "Dano / impacto",
    ink_veil: "Redução à Cidadela",
  }[type];
  return {
    name: ARMORY_DISPLAY_NAME[type],
    defenseType: type,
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

const radius = tiles(AREA_SUPPLY_RADIUS_TILES);
const repairHp = SUPPLY_CARDS.citadelRepair.healHp;
const { seconds: freezeSeconds, groundSlow } = SUPPLY_CARDS.freeze;
const cardProfiles: Record<SupplyCardId, {
  role: string;
  target: string;
  description: string;
  instructions: string;
  stats: Stat[];
}> = {
  citadelRepair: {
    role: "Reparo",
    target: "Cidadela danificada",
    description: "Recupera vida da Cidadela durante a missão.",
    instructions: "Ative o reparo pelo botão da carta quando a Cidadela perder vida. A cura vai até o máximo de PV da Cidadela.",
    stats: [["Cura máxima", `${number(repairHp)} PV`], ["Ativação", "Instantânea"]],
  },
  armorBreak: {
    role: "Quebra de blindagem",
    target: "Inimigos blindados",
    description: "Quebra a blindagem dos inimigos na área escolhida.",
    instructions: "Ative a carta e confirme uma célula com inimigos blindados ao redor. A quebra ativa a fúria dos inimigos atingidos.",
    stats: [["Raio", radius], ["Blindagem removida", "100% da atual"]],
  },
  freeze: {
    role: "Congelamento",
    target: "Inimigos na área",
    description: "Imobiliza os inimigos atingidos e deixa gelo no chão.",
    instructions: "Confirme uma célula com inimigos ao redor. Quem já estiver na área congela. Quem entrar depois anda mais devagar enquanto estiver sobre o gelo.",
    stats: [["Raio", radius], ["Duração", `${number(freezeSeconds)} s`], ["Lentidão no gelo", percent(groundSlow)]],
  },
  defenseBoost: {
    role: "Melhoria em área",
    target: "Defesas de níveis 1 e 2",
    description: "Sobe o nível de todas as defesas elegíveis na área.",
    instructions: "Ative a carta e confirme uma célula perto das defesas que quer melhorar. Cada uma sobe um nível, até o nível 3, com a melhoria coberta pela carta.",
    stats: [["Raio", radius], ["Melhoria por defesa", "+1 nível"], ["Custo da melhoria em partida", "0 conchas"]],
  },
};

const cards = SUPPLY_CARD_IDS.map((id): CatalogEntry => {
  const { name, cost } = SUPPLY_CARDS[id];
  const { role, target, description, instructions, stats } = cardProfiles[id];
  return {
    name,
    supplyCard: { id, instructions },
    role,
    image: `${supplyCardMedia}${id}.jpg`,
    description,
    stats: [["Custo na loja", shells(cost)], ["Alvo", target], ...stats],
  };
});

export const catalog = [
  { id: "inimigos", title: "Inimigos", entries: enemies },
  { id: "defesas", title: "Defesas", entries: defenses },
  { id: "cartas", title: "Cartas", entries: cards },
];
