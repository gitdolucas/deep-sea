import {
  DIRECT_DAMAGE,
  FIRE_COOLDOWN_SEC,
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

type Stat = readonly [label: string, value: string];

export type PreviewDefenseType = Exclude<DefenseTypeKey, "ink_veil">;

export type CatalogEntry = {
  name: string;
  enemyType?: EnemyTypeKey;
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

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const number = (value: number) => format.format(value);
const tiles = (value: number) => `${number(value)} ${value === 1 ? "tile" : "tiles"}`;
const percent = (value: number) => `${number(value * 100)}%`;
const shells = (value: number) => `${number(value)} ${value === 1 ? "shell" : "shells"}`;
export const supplyCardMedia = `${import.meta.env.BASE_URL}assets/supply-cards/`;

const enemyCopy: Record<EnemyTypeKey, [role: string, description: string]> = {
  stoneclaw: ["Swarm", "Rock-shelled crabs advance in groups. Hit several at once with bubbles or chain lightning."],
  razoreel: ["Fast attacker", "This fast eel crosses undefended stretches in seconds. Slow it down and concentrate your fire."],
  abyssal_colossus: ["Boss", "A giant made of corrupted stone. Keep up steady fire before it reaches the Citadel."],
  skeleton_corsair: ["Pirate", "An undead member of the sunken crew. Place defenses where it will stay in range the longest."],
  abyssal_captain: ["Pirate", "The captain rose from the wreck. It moves slowly and has enough health to withstand isolated defenses."],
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
      ["Health", `${number(ENEMY_BASE_MAX_HP[type] * ENEMY_GLOBAL_STRENGTH_MULT)} HP`],
      ["Speed", `${tiles(ENEMY_BASE_SPEED_TILES_PER_SEC[type])}/s`],
      ["Citadel damage", number(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT)],
      ["Citadel damage with armor", number(Math.floor(ENEMY_LEAK_DAMAGE[type] * ENEMY_GLOBAL_STRENGTH_MULT * ARMORED_ENEMY_LEAK_DAMAGE_MULT))],
      ["Damage reduction per hit", number(ENEMY_ARMOR[type])],
      ["Spawn time", `${number(ENEMY_ENTRANCE_SECONDS[type])} s`],
    ],
  };
});

const defenseArt: Record<PreviewDefenseType, [image: string, role: string, description: string]> = {
  arc_spine: [arcSpine, "Chain lightning", "Fires a lightning bolt that jumps between nearby enemies. Use it where enemies bunch up."],
  bubble_shotgun: [bubbleShotgun, "Bubble burst", "Fires a short-range burst of bubbles. At level 3, the bubbles also deal area damage."],
  tideheart_laser: [tideheartLaser, "Continuous beam", "Keeps a beam on its target and grows stronger with consecutive hits. Each upgrade adds another beam."],
  vibration_zone: [vibrationZone, "Area slow", "Slows enemies within its aura. At level 3, vibrations also deal damage over time."],
  current_cannon: [currentCannon, "Area lift", "Lobs a shot that creates a vortex on impact, lifting nearby enemies."],
};

export const defenseLevels: readonly DefenseLevel[] = [1, 2, 3];
const previewDefenseOrder = ARMORY_DEFENSE_ORDER.filter((type) => type !== "ink_veil");
const defenses = previewDefenseOrder.map((type): CatalogEntry => {
  const [image, role, description] = defenseArt[type];
  const aura = type === "vibration_zone";
  const effectHeader = {
    arc_spine: "Initial damage",
    bubble_shotgun: "Damage per bubble",
    tideheart_laser: "Damage per pulse",
    vibration_zone: "Slow",
    current_cannon: "Damage per impact",
  }[type];
  return {
    name: ARMORY_DISPLAY_NAME[type],
    defenseType: type,
    role,
    image,
    description,
    stats: [["Build cost", shells(buildCostL1(type))]],
    tiers: {
      headers: ["Level", "Range", effectHeader, aura ? "Total cost" : "Cooldown"],
      rows: defenseLevels.map((level) => [
        number(level),
        tiles(aura ? auraRadiusTiles(type, level) : attackRangeTiles(type, level)),
        aura ? percent(VIBRATION_SLOW[level]) : number(DIRECT_DAMAGE[type][level]),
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
    role: "Repair",
    target: "Damaged Citadel",
    description: "Restores Citadel health during a mission.",
    instructions: "Use the card when the Citadel is damaged. It can heal the Citadel up to its maximum HP.",
    stats: [["Maximum healing", `${number(repairHp)} HP`], ["Activation", "Instant"]],
  },
  armorBreak: {
    role: "Armor break",
    target: "Armored enemies",
    description: "Breaks enemy armor in the targeted area.",
    instructions: "Use the card and confirm a tile near armored enemies. Enemies become enraged when their armor breaks.",
    stats: [["Radius", radius], ["Armor removed", "100% of remaining armor"]],
  },
  freeze: {
    role: "Freeze",
    target: "Enemies in the area",
    description: "Freezes enemies in place and leaves ice on the ground.",
    instructions: "Confirm a tile near enemies to freeze them. Enemies that enter later move more slowly while on the ice.",
    stats: [["Radius", radius], ["Duration", `${number(freezeSeconds)} s`], ["Slow on ice", percent(groundSlow)]],
  },
  defenseBoost: {
    role: "Area upgrade",
    target: "Level 1 and 2 defenses",
    description: "Upgrades all eligible defenses in the targeted area.",
    instructions: "Use the card and confirm a tile near the defenses you want to upgrade. Each gains one level, up to level 3, at no shell cost.",
    stats: [["Radius", radius], ["Upgrade per defense", "+1 level"], ["Upgrade cost during the mission", "0 shells"]],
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
    stats: [["Shop price", shells(cost)], ["Target", target], ...stats],
  };
});

export const catalog = [
  { id: "inimigos", title: "Enemies", entries: enemies },
  { id: "defesas", title: "Defenses", entries: defenses },
  { id: "cartas", title: "Supply Cards", entries: cards },
];
