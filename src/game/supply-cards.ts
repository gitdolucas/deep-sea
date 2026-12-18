import { tileDistanceSq } from "./spatial.js";
import type { GridPos } from "./types.js";

export const AREA_SUPPLY_RADIUS_TILES = 2;
const REPAIR_HP = 5;
const FREEZE_SECONDS = 3;
const FROZEN_GROUND_SLOW = 0.5;
export const FROZEN_GROUND_STEP_SEC = 1 / 30;

// Campaign inventory uses cost. Match casts use castCost.
export const SUPPLY_CARDS = {
  citadelRepair: {
    name: "Citadel Repair",
    cost: 400,
    castCost: 60,
    mark: "+",
    healHp: REPAIR_HP,
    description: `Restore up to ${REPAIR_HP} Citadel HP.`,
  },
  armorBreak: {
    name: "Armor Break",
    cost: 500,
    castCost: 80,
    mark: "◇",
    description: `Remove enemy armor within ${AREA_SUPPLY_RADIUS_TILES} tiles.`,
  },
  freeze: {
    name: "Freeze",
    cost: 450,
    castCost: 65,
    mark: "❄",
    seconds: FREEZE_SECONDS,
    groundSlow: FROZEN_GROUND_SLOW,
    description: `Freeze enemies within ${AREA_SUPPLY_RADIUS_TILES} tiles for ${FREEZE_SECONDS}s. Ice slows newcomers by ${FROZEN_GROUND_SLOW * 100}%.`,
  },
  defenseBoost: {
    name: "Defense Boost",
    cost: 750,
    castCost: 160,
    mark: "↑",
    description: `Raise defenses within ${AREA_SUPPLY_RADIUS_TILES} tiles by one level, up to level 3.`,
  },
} as const;

export type SupplyCardId = keyof typeof SUPPLY_CARDS;
export type AreaSupplyCardId = Exclude<SupplyCardId, "citadelRepair">;
export const SUPPLY_CARD_IDS = Object.keys(SUPPLY_CARDS) as SupplyCardId[];

export type FrozenGround = { center: GridPos; remainingSec: number };

export function isInSupplyArea(center: GridPos, position: GridPos): boolean {
  return tileDistanceSq(center, position) <= AREA_SUPPLY_RADIUS_TILES ** 2;
}

export type SupplyCardImpact =
  | { card: AreaSupplyCardId; center: GridPos; targetIds: readonly string[] }
  | { card: "citadelRepair"; before: number; after: number };
