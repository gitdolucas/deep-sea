import type { DefenseTypeKey } from "./types.js";

/** L1 placement costs in shells. */
export const DEFENSE_BUILD_COST_L1: Record<DefenseTypeKey, number> = {
  arc_spine: 25,
  tideheart_laser: 32,
  bubble_shotgun: 32,
  vibration_zone: 35,
  current_cannon: 50,
  ink_veil: 27,
};

/** Defenses offered in the armory, in keyboard shortcut order. */
export const ARMORY_DEFENSE_ORDER: readonly DefenseTypeKey[] = [
  "arc_spine",
  "bubble_shotgun",
  "tideheart_laser",
  "vibration_zone",
  "current_cannon",
];

export function buildCostL1(type: DefenseTypeKey): number {
  return DEFENSE_BUILD_COST_L1[type];
}
