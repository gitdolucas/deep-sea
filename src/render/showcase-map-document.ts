import type { MapDocument } from "../game/map-types.js";
import type { DefenseSnapshot } from "../game/types.js";

/**
 * Map JSON for the visual showcase (no gameplay): valid schema, path along z=0,
 * defenses on open sand, including all Tideheart Laser and Vibration Zone levels.
 */
export const SHOWCASE_MAP_DOCUMENT: MapDocument = (() => {
  const gw = 28;
  const gd = 20;
  const defenseColumns = [
    ["arc_spine", 2],
    ["bubble_shotgun", 5],
    ["vibration_zone", 8],
    ["current_cannon", 11],
    ["ink_veil", 14],
    ["tideheart_laser", 17],
  ] as const;
  const defenses: DefenseSnapshot[] = defenseColumns.map(([type, x]) => ({
    id: `showcase_${type}`,
    type,
    position: [x, type === "bubble_shotgun" ? 4 : 3],
    level: 1,
    targetMode: "closest",
  }));
  for (const level of [2, 3] as const) {
    defenses.push({
      id: `showcase_bubble_shotgun_l${level}`,
      type: "bubble_shotgun",
      position: [5, level * 3 + 1],
      level,
      targetMode: "closest",
    });
    defenses.push({
      id: `showcase_tideheart_laser_l${level}`,
      type: "tideheart_laser",
      position: [17, level * 3],
      level,
      targetMode: "closest",
    });
    defenses.push({
      id: `showcase_vibration_zone_l${level}`,
      type: "vibration_zone",
      position: [8, level * 3],
      level,
      targetMode: "closest",
    });
    defenses.push({
      id: `showcase_current_cannon_l${level}`,
      type: "current_cannon",
      position: [11, level * 3 + 1],
      level,
      targetMode: "closest",
    });
  }
  return {
    id: "visual_showcase",
    name: "Visual showcase",
    description: "Internal grid reference for art and VFX.",
    difficulty: "normal",
    startingShells: 999,
    gridSize: [gw, gd],
    castle: { position: [27, 0], hp: 23, size: [1, 1] },
    spawnPoints: [{ id: "s1", position: [0, 0], pathIds: ["p1"] }],
    paths: [
      {
        id: "p1",
        waypoints: [
          [0, 0],
          [27, 0],
        ],
      },
    ],
    defenses,
    waves: [
      {
        wave: 1,
        prepTime: 999,
        isBoss: false,
        groups: [
          {
            enemyType: "stoneclaw",
            count: 1,
            spawnId: "s1",
            pathId: "p1",
            interval: 99,
            delay: 0,
            hpMultiplier: 1,
            speedMultiplier: 1,
          },
        ],
      },
    ],
    decorations: [],
  };
})();
