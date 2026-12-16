import { CANNON_ARC_GRAVITY } from "./combat-balance.js";
import { cannonHeightAt, estimateCannonFlightSec, planCannonTrajectory, type CannonTrajectory } from "./cannon-trajectory.js";
import type { TerrainRegion } from "./map-types.js";
import { applyCurrentCannonImpactAt } from "./damage-resolver.js";
import type { CombatResolveContext, TowerAttackResult } from "./damage-resolver.js";
import type { EnemyController } from "./enemy-controller.js";
import type { DefenseLevel, DefenseSnapshot, GridPos } from "./types.js";

export type CannonProjectileState = CannonTrajectory & {
  gx: number;
  gz: number;
  height: number;
  vgx: number;
  vgz: number;
  verticalSpeed: number;
  defenseId: string;
  level: DefenseLevel;
  origin: GridPos;
  traveled: number;
  timeAlive: number;
  flightLengthProgress: number;
};

export function aimCannonAt(from: GridPos, enemy: EnemyController, level: DefenseLevel): GridPos {
  const estimate = estimateCannonFlightSec(from, enemy.getGridPosition(), level);
  const lead = enemy.getPredictedGridPosition(estimate);
  return enemy.getPredictedGridPosition(estimateCannonFlightSec(from, lead, level));
}

export function spawnCannonProjectile(
  towerPos: GridPos,
  landing: GridPos,
  level: DefenseLevel,
  defenseId: string,
  terrain?: readonly TerrainRegion[],
): CannonProjectileState {
  const trajectory = planCannonTrajectory(towerPos, landing, level, terrain);
  const { launch, launchHeight, launchSpeedY, flightSec } = trajectory;
  return {
    ...trajectory,
    gx: launch[0],
    gz: launch[1],
    height: launchHeight,
    vgx: (landing[0] - launch[0]) / flightSec,
    vgz: (landing[1] - launch[1]) / flightSec,
    verticalSpeed: launchSpeedY,
    defenseId,
    level,
    origin: towerPos,
    traveled: 0,
    timeAlive: 0,
    flightLengthProgress: 0,
  };
}

/** Sample the parabola using seconds since launch, including the exact floor contact. */
export function sampleCannonFlight(projectile: CannonProjectileState, ageSec: number): void {
  const impact = projectile.terrainImpact;
  const endSec = impact?.timeSec ?? projectile.flightSec;
  const age = Math.min(endSec, Math.max(0, ageSec));
  const arrived = age === endSec;
  const t = age / projectile.flightSec;
  const [startX, startZ] = projectile.launch;
  const [endX, endZ] = projectile.landing;
  projectile.timeAlive = age;
  projectile.flightLengthProgress = arrived ? 1 : t;
  projectile.gx = arrived ? (impact?.center[0] ?? endX) : startX + (endX - startX) * t;
  projectile.gz = arrived ? (impact?.center[1] ?? endZ) : startZ + (endZ - startZ) * t;
  projectile.height = arrived ? (impact?.height ?? projectile.landingHeight) : cannonHeightAt(projectile, age);
  projectile.verticalSpeed = projectile.launchSpeedY - CANNON_ARC_GRAVITY * age;
  projectile.traveled = Math.hypot(projectile.gx - startX, projectile.gz - startZ);
}

export function simulateCannonProjectiles(
  projectiles: CannonProjectileState[],
  dt: number,
  ctx: CombatResolveContext,
  getDefense: (defenseId: string) => DefenseSnapshot | undefined,
  onImpact: (result: TowerAttackResult) => void,
): void {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]!;

    sampleCannonFlight(p, p.timeAlive + dt);
    if (p.flightLengthProgress < 1) continue;
    projectiles.splice(i, 1);
    const snap = getDefense(p.defenseId);
    if (snap?.type === "current_cannon") {
      onImpact(applyCurrentCannonImpactAt(ctx, { ...snap, level: p.level }, p.terrainImpact?.center ?? p.landing, undefined, p.terrainImpact));
    }
  }
}
