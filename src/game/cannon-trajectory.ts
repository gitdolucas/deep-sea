import { CANNON_ARC_GRAVITY, CANNON_LAUNCH_ANGLE_RAD, CANNON_MUZZLE } from "./combat-balance.js";
import { terrainHeightAt, terrainImpactFraction } from "./map-terrain.js";
import type { TerrainRegion } from "./map-types.js";
import type { DefenseLevel, GridPos } from "./types.js";

const LAUNCH_SLOPE = Math.tan(CANNON_LAUNCH_ANGLE_RAD);
const CONTACT_MARGIN = 0.0001;

export type CannonTerrainImpact = {
  center: GridPos;
  height: number;
  timeSec: number;
  /** Just outside the face that stopped the shot, used for the blast's line of sight. */
  approach: GridPos;
  approachHeight: number;
};

export type CannonTrajectory = {
  launch: GridPos;
  landing: GridPos;
  launchHeight: number;
  landingHeight: number;
  launchSpeedY: number;
  flightSec: number;
  terrainImpact?: CannonTerrainImpact;
};

export function estimateCannonFlightSec(from: GridPos, to: GridPos, level: DefenseLevel): number {
  const { forward, height } = CANNON_MUZZLE[level];
  const travel = Math.max(0, Math.hypot(to[0] - from[0], to[1] - from[1]) - forward);
  return Math.sqrt(2 * (height + travel * LAUNCH_SLOPE) / CANNON_ARC_GRAVITY);
}

export function cannonHeightAt(shot: CannonTrajectory, seconds: number): number {
  return shot.launchHeight + seconds * (shot.launchSpeedY - 0.5 * CANNON_ARC_GRAVITY * seconds);
}

function pointBetween(from: GridPos, to: GridPos, fraction: number): GridPos {
  return [from[0] + (to[0] - from[0]) * fraction, from[1] + (to[1] - from[1]) * fraction];
}

export function planCannonTrajectory(
  origin: GridPos,
  landing: GridPos,
  level: DefenseLevel,
  terrain?: readonly TerrainRegion[],
): CannonTrajectory {
  const { height, forward } = CANNON_MUZZLE[level];
  const distance = Math.hypot(landing[0] - origin[0], landing[1] - origin[1]);
  const launch = pointBetween(origin, landing, distance ? Math.min(forward / distance, 1) : 0);
  const launchFloor = terrainHeightAt(terrain, origin);
  const landingHeight = terrainHeightAt(terrain, landing);
  const launchHeight = launchFloor + height;
  const flatSpeedY = LAUNCH_SLOPE * Math.max(0, distance - forward) / estimateCannonFlightSec(origin, landing, level);
  const flightSec = (flatSpeedY + Math.sqrt(flatSpeedY ** 2 + 2 * CANNON_ARC_GRAVITY * height)) / CANNON_ARC_GRAVITY;
  // Shift the vertical velocity to meet the destination's terrain at the usual travel time.
  const launchSpeedY = flatSpeedY + (landingHeight - launchFloor) / flightSec;
  const shot: CannonTrajectory = { launch, landing, launchHeight, landingHeight, launchSpeedY, flightSec };
  if (!terrain?.length) return shot;

  const muzzleContact = terrainImpactFraction(terrain, origin, launchHeight, launch, launchHeight);
  if (muzzleContact !== undefined) {
    shot.terrainImpact = {
      center: pointBetween(origin, launch, muzzleContact), height: launchHeight, timeSec: 0,
      approach: pointBetween(origin, launch, Math.max(0, muzzleContact - CONTACT_MARGIN)), approachHeight: launchHeight,
    };
    return shot;
  }

  const contact = terrainImpactFraction(
    terrain, launch, launchHeight, landing, landingHeight, 0.5 * CANNON_ARC_GRAVITY * flightSec ** 2,
  );
  if (contact !== undefined && contact < 1 - 1e-8) {
    const approach = Math.max(0, contact - CONTACT_MARGIN);
    shot.terrainImpact = {
      center: pointBetween(launch, landing, contact),
      height: cannonHeightAt(shot, contact * flightSec),
      timeSec: contact * flightSec,
      approach: pointBetween(launch, landing, approach),
      approachHeight: cannonHeightAt(shot, approach * flightSec),
    };
  }
  return shot;
}
