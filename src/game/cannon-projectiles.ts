import {
  CANNON_ARC_GRAVITY,
  CANNON_LAUNCH_ANGLE_RAD,
  CANNON_MUZZLE,
} from "./combat-balance.js";
import { applyCurrentCannonImpactAt } from "./damage-resolver.js";
import type { CombatResolveContext, TowerAttackResult } from "./damage-resolver.js";
import type { EnemyController } from "./enemy-controller.js";
import type { DefenseLevel, DefenseSnapshot, GridPos } from "./types.js";

export type CannonProjectileState = {
  gx: number;
  gz: number;
  height: number;
  vgx: number;
  vgz: number;
  verticalSpeed: number;
  defenseId: string;
  level: DefenseLevel;
  origin: GridPos;
  launch: GridPos;
  landing: GridPos;
  launchSpeedY: number;
  flightSec: number;
  traveled: number;
  timeAlive: number;
  flightLengthProgress: number;
};

const LAUNCH_SLOPE = Math.tan(CANNON_LAUNCH_ANGLE_RAD);

function horizontalTravel(from: GridPos, to: GridPos, level: DefenseLevel): number {
  return Math.max(0, Math.hypot(to[0] - from[0], to[1] - from[1]) - CANNON_MUZZLE[level].forward);
}

function estimateFlightSec(distance: number, height: number): number {
  // The upward launch slope is fixed by the model. Adjust flight speed for the landing distance.
  return Math.sqrt(2 * (height + distance * LAUNCH_SLOPE) / CANNON_ARC_GRAVITY);
}

export function aimCannonAt(from: GridPos, enemy: EnemyController, level: DefenseLevel): GridPos {
  const height = CANNON_MUZZLE[level].height;
  const initialAim = enemy.getGridPosition();
  const estimate = estimateFlightSec(horizontalTravel(from, initialAim, level), height);
  const lead = enemy.getPredictedGridPosition(estimate);
  return enemy.getPredictedGridPosition(estimateFlightSec(horizontalTravel(from, lead, level), height));
}

export function spawnCannonProjectile(
  towerPos: GridPos,
  landing: GridPos,
  level: DefenseLevel,
  defenseId: string,
): CannonProjectileState {
  const dx = landing[0] - towerPos[0];
  const dz = landing[1] - towerPos[1];
  const distance = Math.hypot(dx, dz);
  const { forward, height } = CANNON_MUZZLE[level];
  const offset = distance > 0 ? Math.min(forward / distance, 1) : 0;
  const launch: GridPos = [towerPos[0] + dx * offset, towerPos[1] + dz * offset];
  const flightDistance = horizontalTravel(towerPos, landing, level);
  const nominalTime = estimateFlightSec(flightDistance, height);
  const launchSpeedY = LAUNCH_SLOPE * flightDistance / nominalTime;
  // Positive root of h(t) = height + vy*t - g*t²/2 (quadratic formula).
  const flightSec = (launchSpeedY + Math.sqrt(launchSpeedY ** 2 + 2 * CANNON_ARC_GRAVITY * height))
    / CANNON_ARC_GRAVITY;

  return {
    gx: launch[0],
    gz: launch[1],
    height,
    vgx: (landing[0] - launch[0]) / flightSec,
    vgz: (landing[1] - launch[1]) / flightSec,
    verticalSpeed: launchSpeedY,
    defenseId,
    level,
    origin: towerPos,
    launch,
    landing,
    launchSpeedY,
    flightSec,
    traveled: 0,
    timeAlive: 0,
    flightLengthProgress: 0,
  };
}

/** Sample the parabola using seconds since launch, including the exact floor contact. */
export function sampleCannonFlight(projectile: CannonProjectileState, ageSec: number): void {
  const age = Math.min(projectile.flightSec, Math.max(0, ageSec));
  const t = age / projectile.flightSec;
  const [startX, startZ] = projectile.launch;
  const [endX, endZ] = projectile.landing;
  projectile.timeAlive = age;
  projectile.flightLengthProgress = t;
  projectile.gx = startX + (endX - startX) * t;
  projectile.gz = startZ + (endZ - startZ) * t;
  projectile.height = t === 1 ? 0 : CANNON_MUZZLE[projectile.level].height
    + age * (projectile.launchSpeedY - 0.5 * CANNON_ARC_GRAVITY * age);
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
      onImpact(applyCurrentCannonImpactAt(ctx, { ...snap, level: p.level }, p.landing));
    }
  }
}
