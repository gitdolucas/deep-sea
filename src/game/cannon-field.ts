import { CANNON_FIELD } from "./combat-balance.js";
import { sightHeightAt } from "./defense-coverage.js";
import { terrainBlocksSegment } from "./map-terrain.js";
import type { TerrainRegion } from "./map-types.js";
import { tileDistanceSq } from "./spatial.js";
import type { DefenseLevel, GridPos } from "./types.js";

export type CannonFieldCover = { from: GridPos; height: number; terrain: readonly TerrainRegion[] };

export type CannonBlast = { gx: number; gz: number; level: DefenseLevel; height?: number; cover?: CannonFieldCover };

export type CannonFieldState = {
  center: GridPos;
  level: DefenseLevel;
  ageSec: number;
  height?: number;
  cover?: CannonFieldCover;
};

export function cannonFieldRemaining(field: CannonFieldState): number {
  return CANNON_FIELD[field.level].durationSec - field.ageSec;
}

function exposedToBlast(position: GridPos, cover: CannonFieldCover): boolean {
  return !terrainBlocksSegment(cover.terrain, cover.from, cover.height, position, sightHeightAt(cover.terrain, position));
}

export function isInCannonField(position: GridPos, center: GridPos, level: DefenseLevel, cover?: CannonFieldCover): boolean {
  return tileDistanceSq(position, center) <= CANNON_FIELD[level].radiusTiles ** 2 &&
    (!cover || exposedToBlast(position, cover));
}

/** First exposed point inside the blast radius along a path segment. */
export function cannonFieldEntry(from: GridPos, to: GridPos, field: CannonFieldState): number | undefined {
  const cover = field.cover;
  if (isInCannonField(from, field.center, field.level, cover)) return 0;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const fx = from[0] - field.center[0];
  const fz = from[1] - field.center[1];
  const a = dx * dx + dz * dz;
  if (a === 0) return undefined;
  const b = fx * dx + fz * dz;
  const c = fx * fx + fz * fz - CANNON_FIELD[field.level].radiusTiles ** 2;
  const discriminant = b * b - a * c;
  if (discriminant < 0) return;
  const root = Math.sqrt(discriminant);
  const entry = Math.max(0, (-b - root) / a);
  const exit = Math.min(1, (-b + root) / a);
  if (entry > exit) return;
  if (!cover) return entry;

  // An enemy can turn past the edge of an obstruction while already inside the radius.
  const steps = Math.max(1, Math.ceil(Math.sqrt(a) * (exit - entry) / 0.1));
  for (let i = 0; i <= steps; i++) {
    const t = entry + (exit - entry) * i / steps;
    if (exposedToBlast([from[0] + dx * t, from[1] + dz * t], cover)) return t;
  }
}
