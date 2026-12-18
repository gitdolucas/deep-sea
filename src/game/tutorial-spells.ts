import type { SupplyCardId } from "./supply-cards.js";

/** One free, optional practice cast per tutorial mission. */
export const TUTORIAL_SPELLS: Readonly<Record<string, { card: SupplyCardId; wave: number; description: string }>> = {
  tutorial_01_first_spark: { card: "freeze", wave: 1, description: "Freeze stops enemies and leaves slowing ice. Open Spells to try one free cast on this group." },
  tutorial_03_bubble_narrows: { card: "armorBreak", wave: 3, description: "Armor Break strips armor from enemies in an area. Open Spells to try one free cast on this armored group." },
  tutorial_05_tideheart_reach: { card: "defenseBoost", wave: 3, description: "Defense Boost upgrades defenses in an area. Open Spells to try one free cast on the marked defense." },
  tutorial_06_citadel_crossroads: { card: "citadelRepair", wave: 2, description: "Citadel Repair restores health after enemies damage the Citadel. Open Spells to use one free repair when needed." },
};
