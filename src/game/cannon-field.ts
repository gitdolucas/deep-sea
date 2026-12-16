import { CANNON_FIELD } from "./combat-balance.js";
import { tileDistanceSq } from "./spatial.js";
import type { DefenseLevel, GridPos } from "./types.js";

export type CannonBlast = { gx: number; gz: number; level: DefenseLevel };

export type CannonFieldState = {
  center: GridPos;
  level: DefenseLevel;
  ageSec: number;
};

export function cannonFieldRemaining(field: CannonFieldState): number {
  return CANNON_FIELD[field.level].durationSec - field.ageSec;
}

export function isInCannonField(position: GridPos, center: GridPos, level: DefenseLevel): boolean {
  return tileDistanceSq(position, center) <= CANNON_FIELD[level].radiusTiles ** 2;
}

/** First circle intersection along a non-empty path segment, as a fraction of its length. */
export function cannonFieldEntry(from: GridPos, to: GridPos, field: CannonFieldState): number | undefined {
  if (isInCannonField(from, field.center, field.level)) return 0;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const fx = from[0] - field.center[0];
  const fz = from[1] - field.center[1];
  const a = dx * dx + dz * dz;
  if (a === 0) return undefined;
  const b = fx * dx + fz * dz;
  const c = fx * fx + fz * fz - CANNON_FIELD[field.level].radiusTiles ** 2;
  const discriminant = b * b - a * c;
  if (b >= 0 || discriminant < 0) return undefined;
  const entry = (-b - Math.sqrt(discriminant)) / a;
  return entry <= 1 ? Math.max(0, entry) : undefined;
}
