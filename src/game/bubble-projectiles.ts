import {
  BUBBLE_BURST_DIRECT_DAMAGE,
  BUBBLE_PROJECTILE_SPEED,
  BUBBLE_SPLASH_L3,
  DIRECT_DAMAGE,
  attackRangeTiles,
} from "./combat-balance.js";
import { damageAfterArmorEffective } from "./combat-damage.js";
import { sightHeightAt } from "./defense-coverage.js";
import { terrainBlocksSegment, terrainImpactFraction } from "./map-terrain.js";
import type { TerrainRegion } from "./map-types.js";
import type { EnemyController } from "./enemy-controller.js";
import type { EconomyController } from "./economy-controller.js";
import type { KillShellPop } from "./kill-shell-pop.js";
import { distanceSqPointToSegment, tileDistanceSq } from "./spatial.js";
import type { BubbleColumnFxEvent } from "./bubble-column-fx-events.js";
import type { DefenseLevel, GridPos } from "./types.js";

/** Per docs/defenses/bubble-shotgun.md — L1 3, L2 5, L3 7 bubbles. */
const BUBBLE_COUNT: Record<DefenseLevel, number> = { 1: 3, 2: 5, 3: 7 };

/** Half cone width (rad) for spread about aim; wider at higher tiers. */
const BUBBLE_SPREAD_HALF_RAD: Record<DefenseLevel, number> = {
  1: 0.35,
  2: 0.45,
  3: 0.55,
};

function spreadAnglesForLevel(level: DefenseLevel): number[] {
  const n = BUBBLE_COUNT[level];
  const half = BUBBLE_SPREAD_HALF_RAD[level];
  if (n <= 1) return [0];
  return Array.from({ length: n }, (_, i) => -half + (2 * half * i) / (n - 1));
}

type BubbleTerrainFlight = {
  terrain: readonly TerrainRegion[];
  originHeight: number;
  risePerTile: number;
  impactTravel?: number;
};

export type BubbleProjectileState = {
  /** Matches the muzzle event's seed for render-only attachment to the firing nozzle. */
  volleyId?: number;
  /** Shared by the pellets of one volley, including pellets that arrive on later ticks. */
  readonly guardedRazoreels: WeakSet<EnemyController>;
  readonly origin: GridPos;
  readonly flight?: BubbleTerrainFlight;
  gx: number;
  gz: number;
  vgx: number;
  vgz: number;
  directDamage: number;
  /** Preserve half-point damage for the balanced sequential burst. */
  directDamagePrecision?: "floor" | "exact";
  splash: number;
  traveled: number;
  maxTravel: number;
};

/** One frame of impact feedback for render. */
export type BubblePopFx = {
  gx: number;
  gz: number;
  /** Exact impact height above the map datum for a terrain hit. */
  height?: number;
  /** True when the projectile carried L3 splash. */
  splash: boolean;
};

/** Enemies can be skipped in one dt if we only test the endpoint; segment tests + forgiving radius. */
const HIT_RADIUS = 0.55;
const HIT_RAD_SQ = HIT_RADIUS * HIT_RADIUS;
const SPLASH_RAD_SQ = 1.01;
/** Grid-space extent for impact column axis along projectile velocity. */
const IMPACT_COLUMN_VEL_TILES = 0.4;
const TERRAIN_CONTACT_OFFSET = 0.0001;

export function spawnBubbleVolley(
  towerPos: GridPos,
  aim: GridPos,
  level: DefenseLevel,
  volleyId?: number,
  terrain?: readonly TerrainRegion[],
): BubbleProjectileState[] {
  const dx = aim[0] - towerPos[0];
  const dz = aim[1] - towerPos[1];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const spreads = spreadAnglesForLevel(level);
  const guardedRazoreels = new WeakSet<EnemyController>();
  const originHeight = terrain?.length ? sightHeightAt(terrain, towerPos) : 0;
  const risePerTile = terrain?.length ? (sightHeightAt(terrain, aim) - originHeight) / len : 0;
  return spreads.map(s => createBubble(
    towerPos, ux * Math.cos(s) - uz * Math.sin(s), ux * Math.sin(s) + uz * Math.cos(s),
    level, volleyId, guardedRazoreels, terrain, originHeight, risePerTile,
  ));
}

/** One sequential bubble at the simulated turret pitch, sharing terrain collision with the spread. */
export function spawnBubbleShot(
  towerPos: GridPos,
  aim: GridPos,
  level: DefenseLevel,
  volleyId: number,
  guardedRazoreels: WeakSet<EnemyController>,
  terrain?: readonly TerrainRegion[],
  pitchRad?: number,
): BubbleProjectileState {
  const dx = aim[0] - towerPos[0], dz = aim[1] - towerPos[1];
  const len = Math.hypot(dx, dz) || 1;
  const originHeight = terrain?.length ? sightHeightAt(terrain, towerPos) : 0;
  const risePerTile = terrain?.length
    ? (pitchRad === undefined ? (sightHeightAt(terrain, aim) - originHeight) / len : Math.tan(pitchRad))
    : 0;
  const shot = createBubble(towerPos, dx / len, dz / len, level, volleyId, guardedRazoreels, terrain, originHeight, risePerTile);
  shot.directDamage = BUBBLE_BURST_DIRECT_DAMAGE[level];
  shot.directDamagePrecision = "exact";
  return shot;
}

function createBubble(
  origin: GridPos, vgx: number, vgz: number, level: DefenseLevel, volleyId: number | undefined,
  guardedRazoreels: WeakSet<EnemyController>, terrain: readonly TerrainRegion[] | undefined,
  originHeight: number, risePerTile: number,
): BubbleProjectileState {
  const maxTravel = attackRangeTiles("bubble_shotgun", level);
  let flight: BubbleTerrainFlight | undefined;
  if (terrain?.length) {
    const impact = terrainImpactFraction(
      terrain, origin, originHeight, [origin[0] + vgx * maxTravel, origin[1] + vgz * maxTravel],
      originHeight + risePerTile * maxTravel,
    );
    flight = { terrain, originHeight, risePerTile, impactTravel: impact === undefined ? undefined : impact * maxTravel };
  }
  return {
    volleyId, guardedRazoreels, origin, flight, gx: origin[0], gz: origin[1], vgx, vgz,
    directDamage: DIRECT_DAMAGE.bubble_shotgun[level], splash: level === 3 ? BUBBLE_SPLASH_L3 : 0,
    traveled: 0, maxTravel,
  };
}

/** One straight burst bubble, with its own balanced direct damage and unchanged flight/splash. */
export function spawnBubbleShot(
  towerPos: GridPos,
  aim: GridPos,
  level: DefenseLevel,
  volleyId: number,
  guardedRazoreels: WeakSet<EnemyController>,
): BubbleProjectileState {
  const dx = aim[0] - towerPos[0];
  const dz = aim[1] - towerPos[1];
  const len = Math.hypot(dx, dz) || 1;
  const bubble = createBubble(towerPos, dx / len, dz / len, level, volleyId, guardedRazoreels);
  bubble.directDamage = BUBBLE_BURST_DIRECT_DAMAGE[level];
  bubble.directDamagePrecision = "exact";
  return bubble;
}

function createBubble(
  origin: GridPos,
  vgx: number,
  vgz: number,
  level: DefenseLevel,
  volleyId: number | undefined,
  guardedRazoreels: WeakSet<EnemyController>,
): BubbleProjectileState {
  return {
    volleyId,
    guardedRazoreels,
    origin,
    gx: origin[0],
    gz: origin[1],
    vgx,
    vgz,
    directDamage: DIRECT_DAMAGE.bubble_shotgun[level],
    splash: level === 3 ? BUBBLE_SPLASH_L3 : 0,
    traveled: 0,
    maxTravel: attackRangeTiles("bubble_shotgun", level),
  };
}

function collectKills(
  enemies: Map<string, EnemyController>,
  economy: EconomyController,
  onKillShell?: (pop: KillShellPop, enemy: EnemyController) => void,
): void {
  for (const e of [...enemies.values()]) {
    if (!e.isAlive()) {
      const pos = e.getGridPosition();
      const shells = economy.earnKillReward();
      onKillShell?.({ gx: pos[0], gz: pos[1], shells }, e);
      enemies.delete(e.id);
    }
  }
}

/** Distance along the current step to first contact with a target's hit sphere. */
function targetContactDistance(
  p: BubbleProjectileState, flight: BubbleTerrainFlight, from: GridPos, height: number,
  target: GridPos, targetHeight: number,
): number | undefined {
  const dx = from[0] - target[0];
  const dz = from[1] - target[1];
  const dy = height - targetHeight;
  const c = dx * dx + dz * dz + dy * dy - HIT_RAD_SQ;
  if (c <= 0) return 0;
  const a = p.vgx * p.vgx + p.vgz * p.vgz + flight.risePerTile ** 2;
  const b = dx * p.vgx + dz * p.vgz + dy * flight.risePerTile;
  const discriminant = b * b - a * c;
  if (b >= 0 || discriminant < 0) return;
  return (-b - Math.sqrt(discriminant)) / a;
}

function findBubbleTarget(
  p: BubbleProjectileState,
  from: GridPos,
  traveledBefore: number,
  enemies: ReadonlyMap<string, EnemyController>,
): EnemyController | undefined {
  const rangeSq = p.maxTravel * p.maxTravel;
  const flight = p.flight;
  const stepLength = p.traveled - traveledBefore;
  let closestDistance = Infinity;
  let closest: EnemyController | undefined;
  for (const enemy of enemies.values()) {
    if (!enemy.isAlive()) continue;
    const target = enemy.getGridPosition();
    if (tileDistanceSq(p.origin, target) > rangeSq) continue;
    if (!flight) {
      if (distanceSqPointToSegment(...target, ...from, p.gx, p.gz) <= HIT_RAD_SQ) return enemy;
      continue;
    }
    const originHeight = flight.originHeight + flight.risePerTile * traveledBefore;
    const targetHeight = sightHeightAt(flight.terrain, target);
    const distance = targetContactDistance(p, flight, from, originHeight, target, targetHeight);
    if (distance === undefined || distance > stepLength || distance >= closestDistance) continue;
    if (p.traveled === flight.impactTravel && distance >= stepLength) continue;
    const contact: GridPos = [from[0] + p.vgx * distance, from[1] + p.vgz * distance];
    if (terrainBlocksSegment(
      flight.terrain, contact, originHeight + flight.risePerTile * distance, target, targetHeight,
    )) continue;
    if (flight.risePerTile === 0 && originHeight === targetHeight) {
      // A pair of overlapping hit spheres can straddle a solid rock edge.
      const contactBuffer = 2 * HIT_RADIUS;
      const nearRock = flight.terrain.some(({ position: [x, z], size: [w, d], rock }) => rock &&
        contact[0] + contactBuffer >= x - 0.5 && contact[0] - contactBuffer < x + w - 0.5 &&
        contact[1] + contactBuffer >= z - 0.5 && contact[1] - contactBuffer < z + d - 0.5);
      if (!nearRock) return enemy;
    }
    closestDistance = distance;
    closest = enemy;
  }
  return closest;
}

function emitBubbleImpact(
  p: BubbleProjectileState, from: GridPos, height: number | undefined,
  pops?: BubblePopFx[], columns?: BubbleColumnFxEvent[],
): void {
  const [gx, gz] = from;
  const elevated = height === undefined ? {} : { height };
  const splash = p.splash > 0;
  const direction = (height === undefined ? 1 : -1) * IMPACT_COLUMN_VEL_TILES / (Math.hypot(p.vgx, p.vgz) || 1);
  pops?.push({ gx, gz, splash, ...elevated });
  columns?.push({
    preset: "bubble_shotgun_impact",
    seed: (Math.imul(gx | 0, 73856093) ^ Math.imul(gz | 0, 19349663) ^
      Math.imul(Math.floor(p.traveled * 1000) | 0, 50331653)) >>> 0,
    from,
    to: [gx + p.vgx * direction, gz + p.vgz * direction],
    axis: "segment",
    splash,
    ...elevated,
  });
}

function applyBubbleSplash(
  p: BubbleProjectileState, position: GridPos, directHit: EnemyController | undefined,
  enemies: ReadonlyMap<string, EnemyController>,
): void {
  if (p.splash <= 0) return;
  const flight = p.flight;
  // For terrain impact, start the splash test just outside the solid face.
  const travel = Math.max(0, p.traveled - TERRAIN_CONTACT_OFFSET);
  const start: GridPos = directHit ? position : [p.origin[0] + p.vgx * travel, p.origin[1] + p.vgz * travel];
  const height = flight
    ? (directHit ? sightHeightAt(flight.terrain, position) : flight.originHeight + flight.risePerTile * travel)
    : 0;
  for (const enemy of enemies.values()) {
    if (!enemy.isAlive() || enemy === directHit) continue;
    const target = enemy.getGridPosition();
    const horizontalSq = tileDistanceSq(position, target);
    if (horizontalSq > SPLASH_RAD_SQ) continue;
    if (flight) {
      const targetHeight = sightHeightAt(flight.terrain, target);
      if (horizontalSq + (targetHeight - height) ** 2 > SPLASH_RAD_SQ ||
          terrainBlocksSegment(flight.terrain, start, height, target, targetHeight)) continue;
    }
    enemy.applyDamage(damageAfterArmorEffective(enemy, p.splash));
  }
}

export function tickBubbleProjectiles(
  projectiles: BubbleProjectileState[],
  dt: number,
  enemies: Map<string, EnemyController>,
  economy: EconomyController,
  popFxOut?: BubblePopFx[],
  columnFxOut?: BubbleColumnFxEvent[],
  onKillShell?: (pop: KillShellPop, enemy: EnemyController) => void,
): void {
  const step = BUBBLE_PROJECTILE_SPEED * dt;
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]!;
    const from: GridPos = [p.gx, p.gz];
    const traveledBefore = p.traveled;
    const flight = p.flight;
    p.traveled = Math.min(p.traveled + step, p.maxTravel, flight?.impactTravel ?? Infinity);
    p.gx = p.origin[0] + p.vgx * p.traveled;
    p.gz = p.origin[1] + p.vgz * p.traveled;
    const target = findBubbleTarget(p, from, traveledBefore, enemies);
    const hitTerrain = flight !== undefined && p.traveled === flight.impactTravel;
    if (target || hitTerrain) {
      const position: GridPos = target?.getGridPosition() ?? [p.gx, p.gz];
      const height = !target && flight ? flight.originHeight + flight.risePerTile * p.traveled : undefined;
      emitBubbleImpact(p, position, height, popFxOut, columnFxOut);
      if (target && !p.guardedRazoreels.has(target)) {
        // A Razoreel's plates absorb the rest of the volley that struck intact armor.
        if (target.enemyType === "razoreel" && target.armorHp > 0) p.guardedRazoreels.add(target);
        target.applyDamage(damageAfterArmorEffective(target, p.directDamage, p.directDamagePrecision));
      }
      applyBubbleSplash(p, position, target, enemies);
      collectKills(enemies, economy, onKillShell);
      projectiles.splice(i, 1);
    } else if (p.traveled >= p.maxTravel) {
      projectiles.splice(i, 1);
    }
  }
}
