import { ENEMY_ENTRANCE_SECONDS } from "../game/enemy-stats.js";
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
  { type: "lost_toys", position: [7, 0, 16], rotation: 95, scale: 0.78, size: 2 },
  { type: "old_bicycles", position: [10, 0, 9], rotation: 18, scale: 0.88, size: 2 },
  { type: "black_garbage_bags", position: [2, 0, 10], rotation: 204, scale: 0.82, size: 2 },
  { type: "discarded_bottles", position: [0, 0, 9], rotation: 325, scale: 0.82, size: 2 },
  { type: "metal_trash_cans", position: [1, 0, 12], rotation: 167, scale: 0.82, size: 2 },
  { type: "buried_shipping_container", position: [9, 0, 4], rotation: 154, scale: 1, size: 3 },
] as const satisfies readonly DecorationDefinition[];

const stagedCells = decorationCellKeys(loreDecorations);
for (const { position } of PROMO_MAP.defenses) stagedCells.add(gridCellKey(...position));

const bossSpawnId = PROMO_MAP.waves[0]?.groups.find(({ enemyType }) => enemyType === "abyssal_colossus")?.spawnId;
export const LORE_LEFT_PATH_ID = PROMO_MAP.spawnPoints[0]!.pathIds[0]!;

const FIRST_STONECLAW_DELAY = 2.15;
// Delay is measured at combat entry. Add the clip length to time when emergence begins.
const FIRST_RAZOREEL_DELAY = FIRST_STONECLAW_DELAY + .3 + ENEMY_ENTRANCE_SECONDS.razoreel;

function stageWaveGroup(group: WaveGroupDefinition): WaveGroupDefinition[] {
  if (group.enemyType === "abyssal_colossus") {
    return [{ ...group, delay: .45, speedMultiplier: .85, hpMultiplier: 1.8 }];
  }

  if (group.enemyType !== "stoneclaw" && group.enemyType !== "razoreel") return [group];
  const staged = group.enemyType === "stoneclaw" ? { ...group, speedMultiplier: 1.85 } : group;
  if (group.spawnId !== bossSpawnId) {
    // Keep the opposite front in combat while the camera crosses the board.
    const stoneclaw = group.enemyType === "stoneclaw";
    return [{
      ...staged,
      delay: stoneclaw ? group.delay + .85 : Math.min(group.delay, 1.7),
      interval: stoneclaw ? .55 : 2.3,
      hpMultiplier: group.hpMultiplier * 1.55,
    }];
  }

  // The two featured mobs get separate turns in the left shaft before the rest of the wave.
  const delay = group.enemyType === "stoneclaw" ? FIRST_STONECLAW_DELAY : FIRST_RAZOREEL_DELAY;
  const lead = { ...staged, delay, count: 1, hpMultiplier: group.enemyType === "razoreel" ? 7 : staged.hpMultiplier };
  if (group.count === 1) return [lead];
  const gap = group.enemyType === "stoneclaw" ? .34 : .12;
  return [lead, {
    ...staged,
    delay: FIRST_RAZOREEL_DELAY + gap + ENEMY_ENTRANCE_SECONDS[group.enemyType],
    count: group.count - 1,
  }];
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
    groups: wave.groups.flatMap(stageWaveGroup),
  })),
};
