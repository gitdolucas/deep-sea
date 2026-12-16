import type { WaveGroupDefinition } from "./map-types.js";
import { EnemyController } from "./enemy-controller.js";
import type { MapController } from "./map-controller.js";
import { enemySpawnStats } from "./enemy-variants.js";

/**
 * Builds `EnemyController` instances from wave group + map paths/spawns.
 */
export function spawnEnemyFromWaveGroup(
  group: WaveGroupDefinition,
  map: MapController,
  enemyId: string,
  entranceId?: string,
): EnemyController | null {
  const spawn = map.getSpawnPoint(group.spawnId);
  const waypoints = map.getPathWaypoints(group.pathId);
  if (!spawn || !waypoints || waypoints.length < 2) return null;

  const stats = enemySpawnStats(group);

  return new EnemyController({
    id: enemyId,
    entranceId,
    enemyType: group.enemyType,
    variant: group.variant,
    pathId: group.pathId,
    waypoints,
    pathProgress: 0,
    hp: stats.maxHp,
    ...stats,
  });
}
