import {
  ARC_BURN_DAMAGE_PER_TICK,
  ARC_BURN_DURATION,
  ARC_BURN_TICK_INTERVAL,
  FIRE_COOLDOWN_SEC,
  attackRangeTiles,
} from "../../game/combat-balance.js";
import {
  arcSpineMaxEnemiesPerDischarge,
  arcSpineChainSearchRadius,
} from "../../game/defense-controller.js";
import { terrainBlocksSight } from "../../game/defense-coverage.js";
import { ENEMY_ARMOR } from "../../game/enemy-stats.js";
import type { MapDocument } from "../../game/map-types.js";

// Only the isolated stress test uses the overcharged coil.
export const SPINE = {
  position: [9, 3],
  damage: [0, 24, 36, 48],
  levels: 3,
  maxHits: arcSpineMaxEnemiesPerDischarge(3),
  retention: 0.85,
} as const;
export const COOLDOWN = FIRE_COOLDOWN_SEC.arc_spine[3];
const range = attackRangeTiles("arc_spine", 3);
type Target = {
  grounded: boolean;
  id: number;
  x: number;
  z: number;
  hp: number;
  radius: number;
  elevation?: number;
};
export type Impact = Omit<Target, "grounded"> & {
  damage: number;
  slot: number;
};

// The simulation owns damage. Renderers may skip any or all discharges.
export function arcCombat(
  doc: MapDocument,
  targets: Target[],
  hz: number,
  replace: (slot: number) => void,
) {
  const scale = doc.gridSize[1] / doc.gridSize[0];
  const used = new Uint8Array(targets.length);
  const origin: [number, number] = [0, 0],
    point: [number, number] = [0, 0];
  const burns = new Map<
    number,
    { id: number; next: number; remaining: number }
  >();
  const stats = { volleys: 0, shots: 0, hits: 0, damage: 0, burn: 0, kills: 0 };
  const bursts = Array.from({ length: SPINE.levels }, () => ({
    level: 3,
    tick: -Infinity,
    hits: [] as Impact[],
  }));
  const spacing = Math.max(1, Math.round(hz * 0.133));
  const stage = { active: 3, requested: 3, to: 3, started: 0, auto: false };
  let lastTick = 0;
  function transition() {
    if (stage.active === stage.to && stage.requested !== stage.active) {
      stage.started = lastTick;
      stage.to = stage.active + Math.sign(stage.requested - stage.active);
    }
  }
  function select(level: number) {
    if (!Number.isInteger(level) || level < 1 || level > SPINE.levels) return;
    stage.auto = false;
    stage.requested = level;
    transition();
  }
  // A full second of extension per step. The old level remains live until
  // the terminal settles. Manual selection takes over from the opening tour.
  function animate(tick: number) {
    lastTick = tick;
    if (stage.auto) {
      if (tick === 3 * hz) stage.requested = 2;
      if (tick === 7 * hz) stage.requested = 3;
    }
    if (stage.active !== stage.to && tick - stage.started >= hz) {
      stage.active = stage.to;
      nextFire = tick;
      if (stage.active === 3) stage.auto = false;
    }
    transition();
  }
  let start = -Infinity;
  const dead: number[] = [];
  let nextFire = 1,
    fired = -Infinity;
  function reset(showcase = false) {
    stage.active = stage.to = stage.requested = showcase ? 1 : 3;
    stage.auto = showcase;
    stage.started = lastTick = 0;
    stats.volleys =
      stats.shots =
      stats.hits =
      stats.damage =
      stats.burn =
      stats.kills =
        0;
    nextFire = 1;
    fired = -Infinity;
    start = -Infinity;
    dead.length = 0;
    for (const b of bursts) {
      b.tick = -Infinity;
      b.hits.length = 0;
    }
    used.fill(0);
    burns.clear();
  }
  function hurt(slot: number, damage: number) {
    const target = targets[slot];
    const dealt = Math.min(target.hp, damage);
    stats.damage += dealt;
    target.hp -= dealt;
    if (!target.hp) {
      stats.kills++;
      burns.delete(slot);
      dead.push(slot);
    }
    return dealt;
  }
  // Acquire only at shot time. Reuse slots and logical coordinates for sight
  // checks, including non-square cells. Leave dead slots empty until the end.
  function nearest(radius: number, spread = false) {
    let best = radius ** 2,
      choice = -1;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!t.grounded || used[i] || !t.hp) continue;
      const d = (t.x - origin[0]) ** 2 + (t.z * scale - origin[1]) ** 2;
      if (
        d > best ||
        (d === best && choice !== -1 && t.id > targets[choice].id)
      )
        continue;
      // Spread the leaders across the bend so each pulse has its own group.
      if (
        spread &&
        bursts.some(
          (b) =>
            b.hits.length &&
            (t.x - b.hits[0].x) ** 2 + (t.z - b.hits[0].z) ** 2 < 0.62 ** 2,
        )
      )
        continue;
      point[0] = t.x;
      point[1] = t.z * scale;
      if (terrainBlocksSight(doc.terrain, origin, point)) continue;
      choice = i;
      best = d;
    }
    return choice;
  }
  function discharge(tick: number, index: number) {
    origin[0] = SPINE.position[0];
    origin[1] = SPINE.position[1];
    let slot = nearest(range, index !== 0);
    if (slot < 0 && index !== 0) slot = nearest(range);
    if (slot < 0) return;
    let ignited = false;
    fired = tick;
    if (index === 0) {
      start = tick;
      stats.volleys++;
      // Carry the fractional tick for the 0.85 s cooldown at 30 Hz.
      nextFire = (tick > Math.ceil(nextFire) ? tick : nextFire) + COOLDOWN * hz;
    }
    stats.shots++;
    const burst = bursts[index];
    burst.tick = tick;
    burst.level = stage.active;
    const hits = burst.hits;
    while (slot >= 0 && hits.length < SPINE.maxHits) {
      const t = targets[slot];
      used[slot] = 1;
      const raw = Math.floor(
        SPINE.damage[stage.active] * SPINE.retention ** hits.length,
      );
      const damage = hurt(slot, Math.max(1, raw - ENEMY_ARMOR.stoneclaw));
      const { x, z, id: enemy, hp, radius } = t;
      hits.push({
        x,
        z,
        elevation: t.elevation,
        id: enemy,
        hp,
        radius,
        slot,
        damage,
      });
      stats.hits++;
      // The first two arcs are lethal against standard Stoneclaws.
      if (stage.active === 3 && !ignited && t.hp > 0) {
        ignited = true;
        const active = burns.get(slot);
        burns.set(slot, {
          id: t.id,
          next: active?.next ?? tick + ARC_BURN_TICK_INTERVAL * hz,
          remaining: ARC_BURN_DURATION / ARC_BURN_TICK_INTERVAL,
        });
      }
      if (hits.length === SPINE.maxHits) break;
      origin[0] = t.x;
      origin[1] = t.z * scale;
      slot = nearest(arcSpineChainSearchRadius(3));
    }
  }
  function update(tick: number) {
    animate(tick);
    for (const [slot, b] of burns) {
      if (!targets[slot].grounded || targets[slot].id !== b.id)
        burns.delete(slot);
      else if (tick >= b.next) {
        stats.burn += hurt(slot, ARC_BURN_DAMAGE_PER_TICK);
        b.next += ARC_BURN_TICK_INTERVAL * hz;
        if (--b.remaining === 0) burns.delete(slot);
      }
    }
    if (tick >= nextFire) {
      used.fill(0);
      for (const b of bursts) b.hits.length = 0;
      discharge(tick, 0);
    } else {
      const index = (tick - start) / spacing;
      if (Number.isInteger(index) && index > 0 && index < stage.active)
        discharge(tick, index);
    }
    for (const slot of dead) replace(slot);
    const replaced = dead.length > 0;
    dead.length = 0;
    return replaced;
  }
  return {
    stats,
    stage,
    select,
    bursts,
    reset,
    update,
    get fired() {
      return fired;
    },
  };
}
