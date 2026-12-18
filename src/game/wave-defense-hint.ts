import { attackRangeTiles, auraRadiusTiles } from "./combat-balance.js";
import { ARMORY_DEFENSE_ORDER, buildCostL1 } from "./defense-build-costs.js";
import { GameSession, type WavePrepSnapshot } from "./game-session.js";
import { distanceSqPointToSegment } from "./spatial.js";
import type { DefenseTypeKey, GridPos } from "./types.js";
import { COMBAT_STEP_SEC } from "./wave-types.js";

const MAX_WAVE_TICKS = 4 * 60 / COMBAT_STEP_SEC;

// Count the full wave's damage, including when the real citadel would fall mid-wave.
const FORECAST_CITADEL_HP = Number.MAX_SAFE_INTEGER;

type DefensePurchase = {
  type: DefenseTypeKey;
  position: GridPos;
  cost: number;
};

export type WaveDefenseHint =
  | { kind: "build"; purchase: DefensePurchase; damagePrevented: number; hpSaved: number; survives: boolean }
  | { kind: "safe" | "no-build" | "no-improvement" | "unavailable" };

function* affordableBuilds(session: GameSession): Generator<DefensePurchase> {
  const guided = session.getTutorialBuildTarget();
  if (guided) {
    const { defense: type, position } = guided;
    const cost = session.getDefenseBuildCost(type, position);
    if (session.canPlaceDefense(type, position) && session.economy.canAfford(cost)) {
      yield { type, position, cost };
    }
    return;
  }
  if (session.tutorial) return;

  const [width, depth] = session.map.gridSize;
  const types = [...(session.availableDefenses ?? ARMORY_DEFENSE_ORDER)]
    .sort((a, b) => buildCostL1(a) - buildCostL1(b));
  const pathIds = new Set(session.map.getWaves()[0]?.groups.map(({ pathId }) => pathId));
  const paths = [...pathIds].map((id) => session.map.getPathWaypoints(id) ?? []);

  const tiles: { position: GridPos; distanceSq: number }[] = [];
  for (let z = 0; z < depth; z++) {
    for (let x = 0; x < width; x++) {
      const position: GridPos = [x, z];
      if (!session.map.isLegalTowerTile(position) || session.map.getDefenseAt(position)) continue;
      let distanceSq = Infinity;
      for (const path of paths) {
        for (let i = 1; i < path.length; i++) {
          const [ax, az] = path[i - 1]!;
          const [bx, bz] = path[i]!;
          distanceSq = Math.min(distanceSq, distanceSqPointToSegment(x, z, ax, az, bx, bz));
        }
      }
      tiles.push({ position, distanceSq });
    }
  }

  // A tower that can neither acquire a target nor apply an aura cannot change the result.
  for (const type of types) {
    const cost = buildCostL1(type);
    if (!session.economy.canAfford(cost)) break;
    const range = type === "vibration_zone" || type === "ink_veil"
      ? auraRadiusTiles(type, 1)
      : attackRangeTiles(type, 1);
    for (const { position, distanceSq } of tiles) {
      if (distanceSq <= range * range) yield { type, position, cost };
    }
  }
}

function projectedCastleDamage(session: GameSession, damageToBeat = Infinity): number | undefined {
  session.startWaveEarly();
  for (let tick = 0; tick < MAX_WAVE_TICKS && session.getOutcome() === "playing"; tick++) {
    session.tick(COMBAT_STEP_SEC);
    const damage = FORECAST_CITADEL_HP - session.castle.getCurrentHp();
    if (damage >= damageToBeat) return damage;
  }
  return session.getOutcome() === "playing" ? undefined : FORECAST_CITADEL_HP - session.castle.getCurrentHp();
}

export function findWaveDefenseHint(snapshot: WavePrepSnapshot): WaveDefenseHint {
  const forecast = {
    ...snapshot,
    castleHp: FORECAST_CITADEL_HP,
    map: { ...snapshot.map, castle: { ...snapshot.map.castle, hp: FORECAST_CITADEL_HP } },
  };
  const current = GameSession.fromWavePrepSnapshot(forecast);
  const builds = [...affordableBuilds(current)];
  if (builds.length === 0) return { kind: "no-build" };

  const baselineDamage = projectedCastleDamage(current);
  if (baselineDamage === undefined) return { kind: "unavailable" };
  if (baselineDamage === 0) return { kind: "safe" };

  // IDs belong to the simulation only. Ensure existing defenses still have unique IDs.
  const ids = new Set(snapshot.map.defenses.map(({ id }) => id));
  let id = "suggested_defense";
  while (ids.has(id)) id += "_";

  let bestDamage = baselineDamage;
  let best: DefensePurchase | undefined;
  for (const purchase of builds) {
    const session = GameSession.fromWavePrepSnapshot(forecast);
    if (!session.tryPurchaseDefenseL1(purchase.type, id, purchase.position)) continue;
    const damage = projectedCastleDamage(session, bestDamage);
    if (damage === undefined) return { kind: "unavailable" };
    if (damage >= bestDamage) continue;
    bestDamage = damage;
    best = purchase;
    // Cheapest valid purchase wins ties. No purchase beats a flawless defense.
    if (damage === 0) break;
  }
  if (!best) return { kind: "no-improvement" };
  return {
    kind: "build",
    purchase: best,
    damagePrevented: baselineDamage - bestDamage,
    hpSaved: Math.min(baselineDamage, snapshot.castleHp) - Math.min(bestDamage, snapshot.castleHp),
    survives: bestDamage < snapshot.castleHp,
  };
}
