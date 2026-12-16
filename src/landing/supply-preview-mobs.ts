import { MathUtils } from "three";
import type { EnemyController } from "../game/enemy-controller.js";
import { ENEMY_BASE_SPEED_TILES_PER_SEC } from "../game/enemy-stats.js";
import type { GameSession } from "../game/game-session.js";
import { SUPPLY_CARDS, isInSupplyArea } from "../game/supply-cards.js";
import type { EnemyTypeKey, GridPos } from "../game/types.js";
import { SUPPLY_PREVIEW_CENTER, SUPPLY_PREVIEW_ORBIT_RADIUS } from "./supply-preview-scenario.js";

type Mob = {
  enemy: EnemyController;
  position: GridPos;
  yaw: number;
  travel: number;
};

const CLEARANCE: Record<EnemyTypeKey, number> = {
  stoneclaw: 0.3,
  razoreel: 0.34,
  abyssal_colossus: 0.72,
  skeleton_corsair: 0.23,
  abyssal_captain: 0.36,
};

const ARMOR_RETURN_MS = 5_000;
const ORBIT_SPEED = 0.45;

export function createSupplyPreviewMobs(session: GameSession, orbiting: boolean) {
  const [centerX, centerZ] = SUPPLY_PREVIEW_CENTER;
  const [width, depth] = session.map.gridSize;
  const enemies = [...session.getEnemies().values()];
  const mobs: Mob[] = enemies.map((enemy, i) => {
    const angle = i * 2 * Math.PI / enemies.length;
    const radius = orbiting ? SUPPLY_PREVIEW_ORBIT_RADIUS : 0.75 + 0.45 * (i % 2);
    const position: GridPos = [centerX + Math.cos(angle) * radius, centerZ + Math.sin(angle) * radius];
    const yaw = orbiting ? -angle : -angle - Math.PI / 2;
    enemy.setScriptedPose(position, { dx: Math.sin(yaw), dz: Math.cos(yaw) }, 0);
    return { enemy, position, yaw, travel: 0 };
  });
  const armorReturns = new Map<EnemyController, number>();
  let orbit = 0;

  function follow(mob: Mob, positions: readonly GridPos[], target: GridPos, dt: number): GridPos {
    const { enemy, position: [x, z] } = mob;
    const radius = CLEARANCE[enemy.enemyType];
    const toX = target[0] - x;
    const toZ = target[1] - z;
    const distance = Math.hypot(toX, toZ);
    const pull = Math.max(0, distance - radius * 0.65) / Math.max(distance, 0.001);
    let dx = toX * pull, dz = toZ * pull;
    mobs.forEach(({ enemy: other }, i) => {
      if (enemy === other) return;
      const px = x - positions[i]![0];
      const pz = z - positions[i]![1];
      const separation = Math.hypot(px, pz);
      const contact = radius + CLEARANCE[other.enemyType];
      if (separation <= 0.001 || separation >= contact) return;
      const push = (contact - separation) * 2.8 / separation;
      dx += px * push;
      dz += pz * push;
    });
    const ice = session.getFrozenGround();
    const slow = ice && isInSupplyArea(ice.center, mob.position) ? SUPPLY_CARDS.freeze.groundSlow : 0;
    const speed = ENEMY_BASE_SPEED_TILES_PER_SEC[enemy.enemyType] * (1 - slow);
    const drive = Math.hypot(dx, dz);
    if (drive < 0.015) return mob.position;
    let advance = Math.min(drive * 3, speed) * dt;
    const desired = Math.atan2(dx, dz);
    const turn = MathUtils.euclideanModulo(desired - mob.yaw + Math.PI, 2 * Math.PI) - Math.PI;
    if (enemy.enemyType === "razoreel") {
      // Limit curvature as the nose creates the next Bézier segment.
      advance *= 0.65 + 0.35 * Math.max(0, Math.cos(turn));
      mob.yaw += MathUtils.clamp(turn, -2.9 * advance, 2.9 * advance);
      dx = Math.sin(mob.yaw);
      dz = Math.cos(mob.yaw);
    } else {
      mob.yaw += turn * Math.min(1, 12 * dt);
      dx /= drive;
      dz /= drive;
    }
    return [
      MathUtils.clamp(x + dx * advance, 0.35, width - 1.35),
      MathUtils.clamp(z + dz * advance, 0.35, depth - 1.35),
    ];
  }

  return {
    rearm(enemies: readonly EnemyController[], now: number): void {
      for (const enemy of enemies) armorReturns.set(enemy, now + ARMOR_RETURN_MS);
    },
    step(dt: number, target: GridPos, now: number): boolean {
      let restored = false;
      for (const [enemy, at] of armorReturns) {
        if (now < at) continue;
        enemy.armorHp = enemy.maxArmorHp;
        armorReturns.delete(enemy);
        restored = true;
      }
      orbit += dt * ORBIT_SPEED;
      const previous = mobs.map(({ position }) => position);
      mobs.forEach((mob, i) => {
        if (mob.enemy.isFrozen()) return;
        let position: GridPos;
        if (orbiting) {
          const angle = orbit + i * 2 * Math.PI / mobs.length;
          const radius = SUPPLY_PREVIEW_ORBIT_RADIUS;
          position = [centerX + Math.cos(angle) * radius, centerZ + Math.sin(angle) * radius];
          mob.yaw = -angle;
        } else {
          position = follow(mob, previous, target, dt);
        }
        mob.travel += Math.hypot(position[0] - mob.position[0], position[1] - mob.position[1]);
        mob.position = position;
        mob.enemy.setScriptedPose(position, { dx: Math.sin(mob.yaw), dz: Math.cos(mob.yaw) }, mob.travel);
      });
      return restored;
    },
  };
}
