import { DefenseController } from "./defense-controller.js";
import { EnemyController } from "./enemy-controller.js";
import { TargetingSystem, type TargetingContext } from "./targeting-system.js";
import type { BubbleAttackMode } from "./bubble-burst.js";
import type { EconomyController } from "./economy-controller.js";
import {
  BUBBLE_BURST_DIRECT_DAMAGE,
  CANNON_FIELD,
  DIRECT_DAMAGE,
  FIRE_COOLDOWN_SEC,
  CANNON_SPLASH_DAMAGE_FRAC,
  attackRangeTiles,
} from "./combat-balance.js";
import { isInCannonField, type CannonBlast } from "./cannon-field.js";
import { planCannonTrajectory, type CannonTerrainImpact } from "./cannon-trajectory.js";
import { terrainHeightAt } from "./map-terrain.js";
import { damageAfterArmorEffective } from "./combat-damage.js";
import type { KillShellPop } from "./kill-shell-pop.js";
import type {
  DefenseLevel,
  DefenseSnapshot,
  DefenseTypeKey,
  GridPos,
} from "./types.js";

/** Per-hop multiplier after primary (docs/prd-mvp.md + combat.md §4). */
export const CHAIN_DAMAGE_FALLOFF = 0.8;

export { KILL_SHELL_REWARD } from "./economy-controller.js";

export { attackRangeTiles, auraRadiusTiles } from "./combat-balance.js";

export function primaryDamageFor(
  type: DefenseTypeKey,
  level: DefenseLevel,
  bubbleAttackMode: BubbleAttackMode = "sweep",
): number {
  return type === "bubble_shotgun" && bubbleAttackMode === "sweep"
    ? BUBBLE_BURST_DIRECT_DAMAGE[level]
    : DIRECT_DAMAGE[type][level];
}

export function fireIntervalFor(
  type: DefenseTypeKey,
  level: DefenseLevel,
): number {
  return FIRE_COOLDOWN_SEC[type][level];
}

export type TowerHitRecord = {
  enemyId: string;
  damage: number;
  position: GridPos;
};
export type TowerAttackResult = {
  defenseId: string;
  hits: TowerHitRecord[];
  /** Latest Tideheart volley for the live beams. All damage ticks remain in hits. */
  tideheartBeamHits?: TowerHitRecord[];
  /** When false, skip Arc Spine-style chain lightning between tower and hits. */
  chainLightningVfx?: boolean;
  /** Exact landing point and fired tier of the Pressure Nautilus shell. */
  cannonBlast?: CannonBlast;
};

export type CombatResolveContext = {
  enemies: Map<string, EnemyController>;
  economy: EconomyController;
  targeting: TargetingContext;
  /** When enemies die during this collect pass, attribute kill credit to this defense (HUD pops). */
  onDefensePop?: (defenseId: string, count: number) => void;
  /** One callback per enemy killed, with the shells credited for that kill. */
  onKillShell?: (pop: KillShellPop, enemy: EnemyController) => void;
};

function chainRawDamage(primaryRaw: number, chainIndex: number): number {
  if (chainIndex <= 0) return primaryRaw;
  return Math.floor(primaryRaw * CHAIN_DAMAGE_FALLOFF ** chainIndex);
}

function collectKills(
  ctx: CombatResolveContext,
  creditDefenseId: string | undefined,
): void {
  let n = 0;
  for (const e of [...ctx.enemies.values()]) {
    if (!e.isAlive()) {
      n++;
      const pos = e.getGridPosition();
      const shells = ctx.economy.earnKillReward();
      ctx.onKillShell?.(
        { gx: pos[0], gz: pos[1], shells },
        e,
      );
      ctx.enemies.delete(e.id);
    }
  }
  if (n > 0 && creditDefenseId && ctx.onDefensePop) {
    ctx.onDefensePop(creditDefenseId, n);
  }
}

/**
 * Arc Spine chain attack (hitscan + chain falloff). L3 applies burn on primary hits only (handled here).
 */
export function resolveArcSpineAttack(
  ctx: CombatResolveContext,
  snap: DefenseSnapshot,
): TowerAttackResult | null {
  const alive = [...ctx.enemies.values()].filter((e) => e.isAlive());
  if (alive.length === 0) return null;

  const defense = new DefenseController(snap);
  const range = attackRangeTiles(snap.type, snap.level);
  const target = TargetingSystem.selectTarget(
    defense,
    alive,
    snap.targetMode,
    { maxAttackRangeTiles: range },
    ctx.targeting,
  );
  if (!target) return null;

  const primaryRaw = DIRECT_DAMAGE.arc_spine[snap.level];
  const hits: TowerHitRecord[] = [];
  const refs = alive.map((e) => ({
    id: e.id,
    position: e.getGridPosition(),
    alive: true as boolean,
  }));
  const ids = defense.computeArcChainHits(target.id, refs, ctx.targeting.terrain);

  ids.forEach((id, index) => {
    const e = ctx.enemies.get(id);
    if (!e?.isAlive()) return;
    const raw = chainRawDamage(primaryRaw, index);
    const dealt = damageAfterArmorEffective(e, raw);
    e.applyDamage(dealt);
    if (snap.level === 3 && index === 0) e.refreshArcBurn();
    hits.push({
      enemyId: id,
      damage: dealt,
      position: [...e.getGridPosition()] as GridPos,
    });
  });

  collectKills(ctx, snap.id);
  return { defenseId: snap.id, hits, chainLightningVfx: true };
}

/**
 * Current Cannon impact: damage and suspension inside the landing radius.
 */
export function applyCurrentCannonImpact(
  ctx: CombatResolveContext,
  snap: DefenseSnapshot,
  primaryEnemyId: string,
): TowerAttackResult | null {
  const primary = ctx.enemies.get(primaryEnemyId);
  if (!primary?.isAlive()) return null;

  return applyCurrentCannonImpactAt(ctx, snap, primary.getGridPosition(), primary);
}

/** Resolve an impact at the landing point, even when the original target has moved or died. */
export function applyCurrentCannonImpactAt(
  ctx: CombatResolveContext,
  snap: DefenseSnapshot,
  impact: GridPos,
  primary?: EnemyController,
  terrainImpact?: CannonTerrainImpact,
): TowerAttackResult {
  const terrain = ctx.targeting.terrain;
  const cover = terrain?.length ? {
    terrain, from: terrainImpact?.approach ?? impact,
    height: terrainImpact?.approachHeight ?? terrainHeightAt(terrain, impact) + 0.02,
  } : undefined;
  const gx = Math.round(impact[0]);
  const gz = Math.round(impact[1]);
  const raw = DIRECT_DAMAGE.current_cannon[snap.level];
  const splashRaw = Math.floor(raw * CANNON_SPLASH_DAMAGE_FRAC);
  const hits: TowerHitRecord[] = [];

  function hit(enemy: EnemyController, position: GridPos, rawDamage: number): void {
    const damage = damageAfterArmorEffective(enemy, rawDamage);
    enemy.applyDamage(damage);
    if (enemy.isAlive()) {
      enemy.holdCannonLift(CANNON_FIELD[snap.level].durationSec);
    }
    hits.push({ enemyId: enemy.id, damage, position });
  }

  if (primary) hit(primary, impact, raw);
  for (const enemy of ctx.enemies.values()) {
    if (!enemy.isAlive() || enemy === primary) continue;
    const position = enemy.getGridPosition();
    if (!isInCannonField(position, impact, snap.level, cover)) continue;
    const isCenterTile = Math.round(position[0]) === gx && Math.round(position[1]) === gz;
    hit(enemy, position, isCenterTile ? raw : splashRaw);
  }

  collectKills(ctx, snap.id);
  return {
    defenseId: snap.id,
    hits,
    chainLightningVfx: false,
    cannonBlast: {
      gx: impact[0], gz: impact[1], level: snap.level,
      ...(terrainImpact && { height: terrainImpact.height }),
      ...(cover && { cover }),
    },
  };
}

/** Current Cannon (tests / tools): acquire target and resolve impact immediately. */
export function resolveCurrentCannonAttack(
  ctx: CombatResolveContext,
  snap: DefenseSnapshot,
): TowerAttackResult | null {
  const alive = [...ctx.enemies.values()].filter((e) => e.isAlive());
  if (alive.length === 0) return null;

  const defense = new DefenseController(snap);
  const range = attackRangeTiles(snap.type, snap.level);
  const target = TargetingSystem.selectTarget(
    defense,
    alive,
    snap.targetMode,
    { maxAttackRangeTiles: range },
    ctx.targeting,
  );
  if (!target) return null;
  const contact = planCannonTrajectory(snap.position, target.getGridPosition(), snap.level, ctx.targeting.terrain).terrainImpact;
  return contact
    ? applyCurrentCannonImpactAt(ctx, snap, contact.center, undefined, contact)
    : applyCurrentCannonImpact(ctx, snap, target.id);
}

/** Legacy entry for tests / tools — delegates by type. */
export class DamageResolver {
  static resolveTowerAttack(
    snap: DefenseSnapshot,
    ctx: CombatResolveContext,
  ): TowerAttackResult | null {
    if (snap.type === "arc_spine") return resolveArcSpineAttack(ctx, snap);
    if (snap.type === "current_cannon") return resolveCurrentCannonAttack(ctx, snap);
    if (
      snap.type === "ink_veil" ||
      snap.type === "vibration_zone" ||
      snap.type === "tideheart_laser"
    ) {
      return null;
    }
    return resolveDirectSingleHit(ctx, snap);
  }
}

function resolveDirectSingleHit(
  ctx: CombatResolveContext,
  snap: DefenseSnapshot,
): TowerAttackResult | null {
  const alive = [...ctx.enemies.values()].filter((e) => e.isAlive());
  if (alive.length === 0) return null;

  const defense = new DefenseController(snap);
  const range = attackRangeTiles(snap.type, snap.level);
  const target = TargetingSystem.selectTarget(
    defense,
    alive,
    snap.targetMode,
    { maxAttackRangeTiles: range },
    ctx.targeting,
  );
  if (!target) return null;

  const raw = DIRECT_DAMAGE[snap.type][snap.level];
  if (raw <= 0) return null;

  const dealt = damageAfterArmorEffective(target, raw);
  target.applyDamage(dealt);
  collectKills(ctx, snap.id);
  return {
    defenseId: snap.id,
    hits: [
      {
        enemyId: target.id,
        damage: dealt,
        position: [...target.getGridPosition()] as GridPos,
      },
    ],
  };
}
