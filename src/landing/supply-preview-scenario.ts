import { ENEMY_ENTRANCE_SECONDS } from "../game/enemy-stats.js";
import type { MapDocument, PathDefinition, WaveGroupDefinition } from "../game/map-types.js";
import type { SupplyCardId } from "../game/supply-cards.js";
import { ENEMY_TYPE_KEYS, type GridPos } from "../game/types.js";

export const SUPPLY_PREVIEW_CENTER: GridPos = [4, 3];
export const SUPPLY_PREVIEW_ORBIT_RADIUS = 1.92;

export function supplyPreviewMap(card: SupplyCardId): MapDocument {
  const repair = card === "citadelRepair";
  const armor = card === "armorBreak";
  const hasMobs = armor || card === "freeze";
  const castle: GridPos = repair ? SUPPLY_PREVIEW_CENTER : [7, 5];
  const entry: GridPos = [0, 5];
  const route: PathDefinition = { id: "channel", waypoints: [entry, [2, 5], [2, 4], [6, 4], [6, 5], castle] };
  const groups: WaveGroupDefinition[] = hasMobs ? ENEMY_TYPE_KEYS.map((enemyType) => ({
    enemyType,
    armored: armor,
    spawnId: route.id,
    pathId: route.id,
    interval: 0,
    delay: 0,
    count: !armor && (enemyType === "stoneclaw" || enemyType === "razoreel" || enemyType === "skeleton_corsair") ? 2 : 1,
    hpMultiplier: 1,
    // Scripted movement keeps enemies on the interactive stage after spawning.
    speedMultiplier: 0,
  })) : [];
  return {
    id: `supply-preview-${card}`,
    name: "Teste da carta",
    difficulty: "normal",
    gridSize: [9, 7],
    castle: { position: castle, hp: 20, size: [1, 1] },
    spawnPoints: hasMobs ? [{ id: route.id, position: entry, pathIds: [route.id] }] : [],
    paths: repair ? [{ id: route.id, waypoints: [[0, 3], castle] }] : [route],
    waves: [{ wave: 1, prepTime: Number.MAX_SAFE_INTEGER, isBoss: false, groups }],
    defenses: card === "defenseBoost" ? [
      { id: "spine", type: "arc_spine", position: [3, 2], level: 1, targetMode: "first" },
      { id: "bubble", type: "bubble_shotgun", position: [5, 2], level: 2, targetMode: "first" },
      { id: "cannon", type: "current_cannon", position: [7, 2], level: 3, targetMode: "first" },
      { id: "laser", type: "tideheart_laser", position: [5, 5], level: 1, targetMode: "first" },
      { id: "vibration", type: "vibration_zone", position: [2, 6], level: 2, targetMode: "first" },
      { id: "ink", type: "ink_veil", position: [1, 1], level: 1, targetMode: "first" },
    ] : [],
    decorations: [
      { type: "coral_fan", position: [0, 0, 0], rotation: 42, scale: 0.95 },
      { type: "anemone", position: [0, 0, 6], rotation: 67, scale: 0.78 },
      { type: "kelp_cluster", position: [8, 0, 0], rotation: 315, scale: 0.8 },
      { type: "rock_small", position: [8, 0, 6], rotation: 23, scale: 0.7 },
    ],
  };
}

export function supplyPreviewLead(map: MapDocument): number {
  return Math.max(0, ...map.waves.flatMap(({ groups }) => groups.map(({ enemyType }) => ENEMY_ENTRANCE_SECONDS[enemyType])));
}
