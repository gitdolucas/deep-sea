import type { SupplyCardId } from "./supply-cards.js";

/** One free, optional practice cast per tutorial mission. */
export const TUTORIAL_SPELLS: Readonly<Record<string, { card: SupplyCardId; wave: number; description: string }>> = {
  tutorial_01_first_spark: { card: "freeze", wave: 1, description: "Freeze stops enemies and leaves slowing ice. Continue to select your free cast." },
  tutorial_03_bubble_narrows: { card: "armorBreak", wave: 3, description: "Armor Break strips armor from enemies in an area. Continue to select your free cast." },
  tutorial_05_tideheart_reach: { card: "defenseBoost", wave: 5, description: "Defense Boost upgrades defenses in an area. Continue to select your free cast." },
  tutorial_06_citadel_crossroads: { card: "citadelRepair", wave: 2, description: "Citadel Repair restores health after damage. Continue; your free repair will be ready when needed." },
};
