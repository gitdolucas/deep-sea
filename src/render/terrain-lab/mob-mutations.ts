import {
  ENEMY_BASE_MAX_HP,
  ENEMY_GLOBAL_STRENGTH_MULT,
  ENEMY_LEAK_DAMAGE,
} from "../../game/enemy-stats.js";

export const CRAB_SIZE = 1.3;
export const CRAB_SPEED = 0.14 * 1.5;

export type Species = "stoneclaw" | "razoreel";

// The mixed siege keeps the original size and health budget of the small
// swimmers (two per campaign eel). Every doubling also doubles leak damage.
function mutation(
  level: 1 | 2 | 3,
  speed: number,
  weave: number,
  frequency: number,
) {
  const size = 2 ** (level - 1);
  const strength = size * ENEMY_GLOBAL_STRENGTH_MULT;
  return {
    level,
    size,
    speed,
    weave,
    frequency,
    swimHeight: 0.57 + (size - 1) * 0.26,
    hp: {
      stoneclaw: ENEMY_BASE_MAX_HP.stoneclaw * strength,
      razoreel: (ENEMY_BASE_MAX_HP.razoreel * strength) / 2,
    },
    damage: {
      stoneclaw: ENEMY_LEAK_DAMAGE.stoneclaw * strength,
      razoreel: ENEMY_LEAK_DAMAGE.razoreel * strength,
    },
  };
}

export const mutations = [
  mutation(1, 1, 0.105, 4.6),
  mutation(2, 0.72, 0.062, 2.7),
  mutation(3, 0.48, 0.025, 1.5),
] as const;
export type Mutation = (typeof mutations)[number];
