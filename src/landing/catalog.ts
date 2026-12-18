import { locale, tr } from "../i18n/runtime.js";
import { supplyName } from "../i18n/supplies.js";
import {
  FIRE_COOLDOWN_SEC,
  VIBRATION_SLOW,
  attackRangeTiles,
  auraRadiusTiles,
} from "../game/combat-balance.js";
import { primaryDamageFor } from "../game/damage-resolver.js";
import { ARMORY_DISPLAY_NAME } from "../i18n/armory.js";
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
import type { DefenseLevel, DefenseTypeKey } from "../game/types.js";
import { enemyPortraitSrc } from "../render/enemy-portraits.js";
import { previewEnemyTypes, type PreviewEnemyType } from "./preview-enemies.js";

import arcSpine from "../../assets/defenses/arc-spine/halo/arc-spine-halo-inventory.png";
import bubbleShotgun from "../../assets/defenses/bubble-shotgun/craca/bubble-shotgun-craca-inventory.png";
import currentCannon from "../../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-inventory.png";
import tideheartLaser from "../../assets/defenses/tideheart-laser/astrolabio/tideheart-laser-astrolabio-inventory.png";
import vibrationZone from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-inventory.png";

type Stat = readonly [label: string, value: string];

export type PreviewDefenseType = Exclude<DefenseTypeKey, "ink_veil">;

export type CatalogEntry = {
  name: string;
  enemyType?: PreviewEnemyType;
  defenseType?: PreviewDefenseType;
  supplyCard?: { id: SupplyCardId; instructions: string };
  role: string;
  image: string;
  description: string;
  stats: Stat[];
  tiers?: {
    headers: string[];
    rows: string[][];
  };
};

const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
const number = (value: number) => format.format(value);
const tiles = (value: number) => `${number(value)} ${value === 1 ? tr("tile", "casa") : tr("tiles", "casas")}`;
const percent = (value: number) => `${number(value * 100)}%`;
const shells = (value: number) => `${number(value)} ${value === 1 ? tr("shell", "concha") : tr("shells", "conchas")}`;
export const supplyCardMedia = `${import.meta.env.BASE_URL}assets/supply-cards/`;

const enemyCopy: Record<PreviewEnemyType, [role: string, description: string]> = {
  stoneclaw: [tr("Swarm", "Enxame"), tr("Rock-shelled crabs advance in groups. Hit several at once with bubbles or chain lightning.", "Caranguejos de casco rochoso avançam em grupos. Acerte vários de uma vez com bolhas ou raios em cadeia.")],
  razoreel: [tr("Fast attacker", "Atacante veloz"), tr("This fast eel crosses undefended stretches in seconds. Slow it down and concentrate your fire.", "Esta enguia veloz atravessa trechos desprotegidos em segundos. Reduza sua velocidade e concentre fogo.")],
  abyssal_colossus: [tr("Boss", "Chefe"), tr("A giant made of corrupted stone. Keep up steady fire before it reaches the Citadel.", "Um gigante feito de pedra corrompida. Mantenha fogo constante antes que chegue à Cidadela.")],
};

const enemies = previewEnemyTypes.map((type): CatalogEntry => {
  const [role, description] = enemyCopy[type];
  return {
    name: ENEMY_VARIANTS[type].standard.name,
    enemyType: type,
    role,
    description,
    image: enemyPortraitSrc(type, false),
    stats: [
      [tr("Health", "Vida"), `${number(ENEMY_BASE_MAX_HP[type] * ENEMY_GLOBAL_STRENGTH_MULT)} HP`],
      [tr("Speed", "Velocidade"), `${tiles(ENEMY_BASE_SPEED_TILES_PER_SEC[type])}/s`],
      [tr("Citadel damage", "Dano à Cidadela"), number(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT)],
      [tr("Citadel damage with armor", "Dano à Cidadela com armadura"), number(Math.floor(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT * ARMORED_ENEMY_LEAK_DAMAGE_MULT))],
      [tr("Damage reduction per hit", "Redução de dano por golpe"), number(ENEMY_ARMOR[type])],
      [tr("Spawn time", "Tempo de surgimento"), `${number(ENEMY_ENTRANCE_SECONDS[type])} s`],
    ],
  };
});

const defenseArt: Record<PreviewDefenseType, [image: string, role: string, description: string]> = {
  arc_spine: [arcSpine, tr("Chain lightning", "Raios em cadeia"), tr("Fires a lightning bolt that jumps between nearby enemies. Use it where enemies bunch up.", "Dispara um raio que salta entre inimigos próximos. Use onde os inimigos se agrupam.")],
  bubble_shotgun: [bubbleShotgun, tr("Bubble burst", "Rajada de bolhas"), tr("Fires a short-range burst of bubbles. At level 3, the bubbles also deal area damage.", "Dispara uma rajada de bolhas de curto alcance. No nível 3, as bolhas também causam dano em área.")],
  tideheart_laser: [tideheartLaser, tr("Continuous beam", "Raio contínuo"), tr("Keeps a beam on its target and grows stronger with consecutive hits. Each upgrade adds another beam.", "Mantém um raio no alvo e fica mais forte com acertos consecutivos. Cada melhoria adiciona outro raio.")],
  vibration_zone: [vibrationZone, tr("Area slow", "Lentidão em área"), tr("Slows enemies within its aura. At level 3, vibrations also deal damage over time.", "Reduz a velocidade de inimigos na aura. No nível 3, vibrações também causam dano ao longo do tempo.")],
  current_cannon: [currentCannon, tr("Area lift", "Elevação em área"), tr("Lobs a shot that creates a vortex on impact, lifting nearby enemies.", "Lança um projétil que cria um vórtice no impacto, erguendo inimigos próximos.")],
};

export const defenseLevels: readonly DefenseLevel[] = [1, 2, 3];
const previewDefenseOrder = ARMORY_DEFENSE_ORDER.filter((type) => type !== "ink_veil");
const defenses = previewDefenseOrder.map((type): CatalogEntry => {
  const [image, role, description] = defenseArt[type];
  const aura = type === "vibration_zone";
  const effectHeader = {
    arc_spine: tr("Initial damage", "Dano inicial"),
    bubble_shotgun: tr("Damage per bubble", "Dano por bolha"),
    tideheart_laser: tr("Damage per pulse", "Dano por pulso"),
    vibration_zone: tr("Slow", "Lentidão"),
    current_cannon: tr("Damage per impact", "Dano por impacto"),
  }[type];
  return {
    name: ARMORY_DISPLAY_NAME[type],
    defenseType: type,
    role,
    image,
    description,
    stats: [[tr("Build cost", "Custo de construção"), shells(buildCostL1(type))]],
    tiers: {
      headers: [tr("Level", "Nível"), tr("Range", "Alcance"), effectHeader, aura ? tr("Total cost", "Custo total") : tr("Cooldown", "Recarga")],
      rows: defenseLevels.map((level) => [
        number(level),
        tiles(aura ? auraRadiusTiles(type, level) : attackRangeTiles(type, level)),
        aura ? percent(VIBRATION_SLOW[level]) : number(primaryDamageFor(type, level)),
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
    role: tr("Repair", "Reparo"),
    target: tr("Damaged Citadel", "Cidadela danificada"),
    description: tr("Restores Citadel health during a mission.", "Restaura a vida da Cidadela durante uma missão."),
    instructions: tr("Use the card when the Citadel is damaged. It can heal the Citadel up to its maximum HP.", "Use a carta quando a Cidadela estiver danificada. Ela pode restaurar até o máximo de vida."),
    stats: [[tr("Maximum healing", "Cura máxima"), `${number(repairHp)} HP`], [tr("Activation", "Ativação"), tr("Instant", "Instantânea")]],
  },
  armorBreak: {
    role: tr("Armor break", "Quebra de armadura"),
    target: tr("Armored enemies", "Inimigos blindados"),
    description: tr("Breaks enemy armor in the targeted area.", "Quebra a armadura dos inimigos na área selecionada."),
    instructions: tr("Use the card and confirm a tile near armored enemies. Enemies become enraged when their armor breaks.", "Use a carta e confirme uma casa perto de inimigos blindados. Eles ficam enfurecidos quando a armadura quebra."),
    stats: [[tr("Radius", "Raio"), radius], [tr("Armor removed", "Armadura removida"), tr("100% of remaining armor", "100% da armadura restante")]],
  },
  freeze: {
    role: tr("Freeze", "Congelamento"),
    target: tr("Enemies in the area", "Inimigos na área"),
    description: tr("Freezes enemies in place and leaves ice on the ground.", "Congela inimigos e deixa gelo no chão."),
    instructions: tr("Confirm a tile near enemies to freeze them. Enemies that enter later move more slowly while on the ice.", "Confirme uma casa perto dos inimigos para congelá-los. Inimigos que chegarem depois se movem mais devagar sobre o gelo."),
    stats: [[tr("Radius", "Raio"), radius], [tr("Duration", "Duração"), `${number(freezeSeconds)} s`], [tr("Slow on ice", "Lentidão no gelo"), percent(groundSlow)]],
  },
  defenseBoost: {
    role: tr("Area upgrade", "Melhoria em área"),
    target: tr("Level 1 and 2 defenses", "Defesas de níveis 1 e 2"),
    description: tr("Upgrades all eligible defenses in the targeted area.", "Melhora todas as defesas elegíveis na área selecionada."),
    instructions: tr("Use the card and confirm a tile near the defenses you want to upgrade. Each gains one level, up to level 3, at no shell cost.", "Use a carta e confirme uma casa perto das defesas que deseja melhorar. Cada uma ganha um nível, até o nível 3, sem custo em conchas."),
    stats: [[tr("Radius", "Raio"), radius], [tr("Upgrade per defense", "Melhoria por defesa"), tr("+1 level", "+1 nível")], [tr("Upgrade cost during the mission", "Custo da melhoria na missão"), tr("0 shells", "0 conchas")]],
  },
};

const cards = SUPPLY_CARD_IDS.map((id): CatalogEntry => {
  const { name, cost } = SUPPLY_CARDS[id];
  const { role, target, description, instructions, stats } = cardProfiles[id];
  return {
    name: supplyName(id),
    supplyCard: { id, instructions },
    role,
    image: `${supplyCardMedia}${id}.jpg`,
    description,
    stats: [[tr("Shop price", "Preço na loja"), shells(cost)], [tr("Target", "Alvo"), target], ...stats],
  };
});

export const catalog = [
  { id: "inimigos", title: tr("Enemies", "Inimigos"), entries: enemies },
  { id: "defesas", title: tr("Defenses", "Defesas"), entries: defenses },
  { id: "cartas", title: tr("Supply Cards", "Cartas de suprimento"), entries: cards },
];
