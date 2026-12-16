import { ARMOR_TRIAL_MAP } from "./armor-trial-map.js";
import type { MapDocument } from "./map-types.js";

export const PIRATE_TRIAL_MAP: MapDocument = {
  ...ARMOR_TRIAL_MAP,
  id: "pirate-trial",
  name: "Piratas do Abismo",
  description: "Corsário e Capitão Abissal avançam por duas rotas até a citadela.",
  waves: [{
    wave: 1,
    prepTime: 8,
    isBoss: false,
    groups: [
      { enemyType: "skeleton_corsair", count: 1, spawnId: "west-spawn", pathId: "west-lane", interval: 1, delay: 0, hpMultiplier: 1, speedMultiplier: 1 },
      { enemyType: "abyssal_captain", count: 1, spawnId: "east-spawn", pathId: "east-lane", interval: 1, delay: 0, hpMultiplier: 1, speedMultiplier: 1 },
    ],
  }],
};
