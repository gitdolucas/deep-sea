import { attackRangeTiles, auraRadiusTiles } from "./combat-balance.js";
import { terrainBlocksSegment, terrainHeightAt } from "./map-terrain.js";
import type { TerrainRegion } from "./map-types.js";
import { tileDistanceSq } from "./spatial.js";
import { vibrationTerrainInRange } from "./vibration-pulses.js";
import type { DefenseLevel, DefenseTypeKey, GridPos } from "./types.js";

export const SIGHT_HEIGHT = 0.6;

export function usesTerrainLineOfSight(type: DefenseTypeKey): boolean {
  return type === "tideheart_laser" || type === "bubble_shotgun" || type === "arc_spine";
}

export function sightHeightAt(terrain: readonly TerrainRegion[], position: GridPos): number {
  return terrainHeightAt(terrain, position) + SIGHT_HEIGHT;
}

export function terrainBlocksSight(
  terrain: readonly TerrainRegion[] | undefined, from: GridPos, to: GridPos,
): boolean {
  if (!terrain?.length) return false;
  return terrainBlocksSegment(terrain, from, sightHeightAt(terrain, from), to, sightHeightAt(terrain, to));
}

export type DefenseCoverage = "covered" | "blocked" | "out-of-range";

export function defenseEngagementRadius(type: DefenseTypeKey, level: DefenseLevel): number {
  return type === "vibration_zone" || type === "ink_veil"
    ? auraRadiusTiles(type, level)
    : attackRangeTiles(type, level);
}

/** Checks the initial target; splash, chains and aim direction are resolved separately. */
export function defenseCoverageAt(
  type: DefenseTypeKey,
  from: GridPos,
  to: GridPos,
  radius: number,
  terrain?: readonly TerrainRegion[],
): DefenseCoverage {
  if (tileDistanceSq(from, to) > radius * radius) return "out-of-range";
  if (type === "vibration_zone" && !vibrationTerrainInRange(terrain, from, to)) return "blocked";
  if (usesTerrainLineOfSight(type) && terrainBlocksSight(terrain, from, to)) return "blocked";
  return "covered";
}
