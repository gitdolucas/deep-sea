import type * as THREE from "three";
import { applyAurasFromDefenses } from "../game/aura-system.js";
import { VIBRATION_PULSE } from "../game/combat-balance.js";
import { EnemyController } from "../game/enemy-controller.js";
import type { DefenseSnapshot, EnemyTypeKey, GridPos } from "../game/types.js";
import { vibrationWavesInTick } from "../game/vibration-pulses.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { EnemyArmorBreakFx } from "./enemy-armor-break-fx.js";
import type { EnemyDazeFx } from "./enemy-daze-fx.js";
import { faceEnemyModel, releaseEnemyModel, stepEnemyModelMotion } from "./enemy-models.js";
import { poseEnemyIceStun, type EnemyVisualBuild } from "./enemy-visuals.js";

export type VibrationDazeLane = {
  waypoints: readonly GridPos[];
  surfaceY: number;
  elevation: number;
  enemyType?: EnemyTypeKey;
  onStun?: (position: GridPos, elapsedSec: number) => void;
};

/** Repeat short lanes through the actual headless wave/stun logic in the focused showcase. */
export class VibrationDazePreview {
  private readonly mobs: { id: string; zone: DefenseSnapshot; enemyType: EnemyTypeKey; visual: EnemyVisualBuild; lane?: VibrationDazeLane }[];
  private readonly enemies = new Map<string, EnemyController>();
  private readonly armorFx: EnemyArmorBreakFx;
  private elapsed = 0;
  private lastFrame?: number;

  constructor(scene: THREE.Scene, private readonly zones: readonly DefenseSnapshot[],
    private readonly dazeFx: EnemyDazeFx, createVisual: (enemyType: EnemyTypeKey) => EnemyVisualBuild,
    lanes?: readonly VibrationDazeLane[],
  ) {
    this.armorFx = new EnemyArmorBreakFx(scene);
    this.mobs = zones.flatMap((zone) => (lanes ?? [undefined]).map((lane, index) => {
      const enemyType = lane?.enemyType ?? "stoneclaw";
      const visual = createVisual(enemyType);
      scene.add(visual.root);
      return { id: `${zone.id}_${index}`, zone, enemyType, visual, lane };
    }));
    this.resetEnemies();
  }

  private resetEnemies(): void {
    for (const { id, zone, enemyType, visual, lane } of this.mobs) {
      const [x, z] = zone.position;
      const enemy = new EnemyController({
        id, enemyType, pathId: zone.id,
        waypoints: lane?.waypoints ?? [[x - 2, z + 0.95], [x + 3.5, z + 0.95], [x + 3.5, z - 0.95], [x - 2, z - 0.95]],
        elevation: lane?.elevation ?? 0,
        pathProgress: 0, hp: 100, maxHp: 100, speedMultiplier: 1,
        maxArmorHp: visual.armor ? 15 : 0,
      });
      this.enemies.set(id, enemy);
      visual.iceStun = undefined;
      if (visual.armor) visual.armor.visible = true;
    }
  }

  update(animationTime: number): number {
    const dt = Math.min(0.1, Math.max(0, animationTime - (this.lastFrame ?? animationTime)));
    this.armorFx.update(dt);
    this.lastFrame = animationTime;
    const next = this.elapsed + dt;
    if (Math.floor(next / VIBRATION_PULSE.cycleSec) !== Math.floor(this.elapsed / VIBRATION_PULSE.cycleSec)) {
      this.resetEnemies();
    }
    const waves = vibrationWavesInTick(this.zones, this.elapsed, dt);
    applyAurasFromDefenses(this.enemies, this.zones, dt);
    for (const { id, visual, lane } of this.mobs) {
      const enemy = this.enemies.get(id)!;
      const before = enemy.getPathProgress();
      const wasStunned = enemy.getStunElapsedSec() !== undefined;
      enemy.tickMovement(dt, [], undefined, waves);
      const [x, z] = enemy.getGridPosition();
      const stun = enemy.getStunElapsedSec();
      if (!wasStunned && stun !== undefined) lane?.onStun?.([x, z], next - stun);
      const heading = enemy.getPathTangentGrid();
      visual.root.position.set(x, lane?.surfaceY ?? MAP_TILE_SURFACE_Y, z);
      visual.body.position.set(0, 0, 0);
      visual.body.rotation.set(0, 0, 0);
      if (visual.spriteBillboard) visual.spriteBillboard.material.rotation = 0;
      const isRazoreel = enemy.enemyType === "razoreel";
      const isStoneclaw = enemy.enemyType === "stoneclaw";
      const stunPose = isRazoreel ? "none" : isStoneclaw ? "stoneclawFloat" : "wobble";
      const weight = poseEnemyIceStun(visual, stun, Math.atan2(heading.dx, heading.dz), dt, stunPose);
      if (visual.model) faceEnemyModel(visual.model, heading);
      if (visual.motion) {
        const distance = (enemy.getPathProgress() - before) * enemy.totalPathLength() / visual.root.scale.x;
        stepEnemyModelMotion(visual.motion, distance, dt, stun === undefined ? "walk" : "stun", isRazoreel || isStoneclaw ? stun : undefined);
      }
      const armorChips = enemy.consumeVibrationArmorChips();
      if (visual.armor) {
        const floorY = lane?.surfaceY ?? MAP_TILE_SURFACE_Y;
        for (let hit = 0; hit < armorChips; hit++) {
          this.armorFx.chip(visual.root, visual.armor, enemy.enemyType, floorY);
        }
        if (enemy.isEnraged()) this.armorFx.shatter(visual.root, visual.armor, enemy.enemyType, floorY);
      }
      if (stun !== undefined) this.dazeFx.record(visual, enemy.enemyType, stun, weight);
    }
    this.dazeFx.commit();
    this.elapsed = next;
    return next;
  }

  dispose(): void {
    this.armorFx.dispose();
    for (const { visual } of this.mobs) {
      releaseEnemyModel(visual.model, visual.motion);
      visual.root.removeFromParent();
    }
  }
}
