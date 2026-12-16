import { ENEMY_ENTRANCE_SECONDS } from "../game/enemy-stats.js";
import type { MapDocument, PathDefinition, WaveGroupDefinition } from "../game/map-types.js";
import type { SupplyCardId } from "../game/supply-cards.js";
import type { GridPos } from "../game/types.js";

export const SUPPLY_PREVIEW_TILE: GridPos = [2, 1];

export function supplyPreviewMap(card: SupplyCardId): MapDocument {
  const repair = card === "citadelRepair";
  const boost = card === "defenseBoost";
  const castle: GridPos = repair ? [3, 2] : [6, 2];
  const paths: PathDefinition[] = [
    { id: "north", waypoints: [[1, 1], [5, 1], [5, 2], castle] },
    { id: "south", waypoints: [[2, 3], [5, 3], [5, 2], castle] },
    { id: "center", waypoints: [[0, 2], castle] },
  ];
  const groups: WaveGroupDefinition[] = paths.map((path, i) => ({
    enemyType: i === 1 ? "razoreel" : "stoneclaw",
    armored: card === "armorBreak",
    spawnId: path.id,
    pathId: path.id,
    interval: 0,
    delay: 0,
    count: 1,
    hpMultiplier: 1,
    speedMultiplier: i === 1 ? 0.45 : 0.65,
  }));
  return {
    id: `supply-preview-${card}`,
    name: "Teste da carta",
    difficulty: "normal",
    gridSize: [7, 5],
    castle: { position: castle, hp: 20, size: [1, 1] },
    spawnPoints: repair || boost ? [] : paths.map((path) => ({
      id: path.id, position: path.waypoints[0]!, pathIds: [path.id],
    })),
    paths: repair
      ? [{ id: "repair", waypoints: [[1, 2], castle] }]
      : boost ? [{ id: "boost", waypoints: [[0, 2], castle] }] : paths,
    waves: [{ wave: 1, prepTime: 120, isBoss: false, groups: repair || boost ? [] : groups }],
    defenses: boost ? [
      { id: "spine", type: "arc_spine", position: [1, 1], level: 1, targetMode: "first" },
      { id: "bubble", type: "bubble_shotgun", position: [3, 1], level: 2, targetMode: "first" },
      { id: "cannon", type: "current_cannon", position: [3, 3], level: 3, targetMode: "first" },
    ] : [],
    decorations: [
      { type: "coral_fan", position: [0, 0, 0], rotation: 42, scale: 0.95 },
      { type: "anemone", position: [4, 0, 4], rotation: 67, scale: 0.78 },
      { type: "kelp_cluster", position: [5, 0, 0], rotation: 315, scale: 0.8 },
      { type: "rock_small", position: [0, 0, 4], rotation: 23, scale: 0.7 },
    ],
  };
}

export function supplyPreviewLead(map: MapDocument): number {
  return Math.max(0, ...map.waves.flatMap(({ groups }) => groups.map(({ enemyType }) => ENEMY_ENTRANCE_SECONDS[enemyType])));
}
