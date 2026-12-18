import type { MapDocument } from "./map-types.js";
import type { GridPos } from "./types.js";

const castle: GridPos = [6, 1];
const lanes = [
  { x: 2, level: 1, delay: 0 },
  { x: 6, level: 2, delay: 0.28 },
  { x: 10, level: 3, delay: 0.56 },
] as const;

export const CRACA_DEMO_MAP: MapDocument = {
  id: "craca-demo",
  name: "Bubble Machine Gun L1–L3",
  difficulty: "normal",
  gridSize: [13, 9],
  castle: { position: castle, hp: 43, size: [1, 1] },
  spawnPoints: lanes.map(({ x, level }) => ({
    id: `craca-spawn-${level}`,
    position: [x, 8],
    pathIds: [`craca-path-${level}`],
  })),
  paths: lanes.map(({ x, level }) => ({
    id: `craca-path-${level}`,
    waypoints: x === castle[0] ? [[x, 8], castle] : [[x, 8], [x, 1], castle],
  })),
  defenses: lanes.map(({ x, level }) => ({
    id: `craca-l${level}`,
    type: "bubble_shotgun",
    position: [x + 1, 5],
    level,
    targetMode: "closest",
  })),
  waves: [{
    wave: 1,
    prepTime: 1.5,
    isBoss: false,
    groups: lanes.map(({ level, delay }) => ({
      enemyType: "stoneclaw",
      count: 7,
      spawnId: `craca-spawn-${level}`,
      pathId: `craca-path-${level}`,
      interval: 1.7,
      delay,
      hpMultiplier: 1.3 + level * 0.55,
      speedMultiplier: 1.65,
    })),
  }],
  decorations: [
    { type: "coral_reef", position: [0, 0, 6], rotation: 35, scale: 0.97, size: 2 },
    { type: "sunken_barrel_cluster", position: [11, 0, 2], rotation: 215, scale: 0.94, size: 2 },
  ],
};
