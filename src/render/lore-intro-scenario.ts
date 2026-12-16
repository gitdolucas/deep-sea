import type { MapDocument, WaveGroupDefinition } from "../game/map-types.js";
import { PROMO_MAP } from "./promo-scenario.js";
import { LORE_WAVE_START } from "./lore-intro-timeline.js";

function stageWaveGroup(group: WaveGroupDefinition): WaveGroupDefinition {
  if (group.enemyType === "abyssal_colossus") {
    return { ...group, delay: .45, speedMultiplier: 3.7, hpMultiplier: 1.8 };
  }
  if (group.enemyType === "stoneclaw") {
    return { ...group, delay: group.delay + .85, speedMultiplier: 1.85 };
  }
  return { ...group, delay: Math.min(group.delay, 1.7) };
}

export const LORE_MAP: MapDocument = {
  ...PROMO_MAP,
  id: "siege_meridian_lore",
  decorations: PROMO_MAP.decorations.filter(({ position: [x, , z] }) =>
    !PROMO_MAP.defenses.some(({ position }) => position[0] === Math.trunc(x) && position[1] === Math.trunc(z)),
  ),
  paths: PROMO_MAP.paths.filter((path) =>
    PROMO_MAP.spawnPoints.some((spawn) => spawn.pathIds.includes(path.id)),
  ),
  waves: PROMO_MAP.waves.map((wave) => ({
    ...wave,
    prepTime: LORE_WAVE_START,
    groups: wave.groups.map(stageWaveGroup),
  })),
};
