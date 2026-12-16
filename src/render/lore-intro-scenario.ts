import { decorationCellKeys, decorationCells, isLargeDecorationType } from "../game/map-decorations.js";
import type { DecorationDefinition, MapDocument, WaveGroupDefinition } from "../game/map-types.js";
import { gridCellKey } from "../game/path-cells.js";
import { PROMO_MAP } from "./promo-scenario.js";
import { LORE_WAVE_START } from "./lore-intro-timeline.js";

const loreDecorations = [
  // West of the gates, framed as the camera rises and again during the defense flyby.
  { type: "shipwreck", position: [3, 0, 15], rotation: 305, scale: 0.97, size: 3 },
  { type: "plane_wreck", position: [5, 0, 10], rotation: 72, scale: 0.94, size: 3 },
  { type: "coral_reef", position: [8, 0, 14], rotation: 120, scale: 0.92, size: 2 },
  // Beyond the left route, behind the first Colossus.
  { type: "sunken_barrel_cluster", position: [1, 0, 5], rotation: 235, scale: 1, size: 3 },
] as const satisfies readonly DecorationDefinition[];

const stagedCells = decorationCellKeys(loreDecorations);
for (const { position } of PROMO_MAP.defenses) stagedCells.add(gridCellKey(...position));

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
  decorations: [
    ...PROMO_MAP.decorations.filter((decoration) =>
      !isLargeDecorationType(decoration.type) &&
      decorationCells(decoration).every((cell) => !stagedCells.has(gridCellKey(...cell)))),
    ...loreDecorations,
  ],
  paths: PROMO_MAP.paths.filter((path) =>
    PROMO_MAP.spawnPoints.some((spawn) => spawn.pathIds.includes(path.id)),
  ),
  waves: PROMO_MAP.waves.map((wave) => ({
    ...wave,
    prepTime: LORE_WAVE_START,
    groups: wave.groups.map(stageWaveGroup),
  })),
};
