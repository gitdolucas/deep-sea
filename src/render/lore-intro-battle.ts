import type { EnemyController } from "../game/enemy-controller.js";
import type { GameSession } from "../game/game-session.js";
import type { GridPos } from "../game/types.js";
import { LORE_LEFT_PATH_ID } from "./lore-intro-scenario.js";
import { LORE_EEL_FOLLOW_START, LORE_FREEZE_CUE, LORE_SURFACE_START } from "./lore-intro-timeline.js";

const LORE_CANNON_RELOAD_SEC = 3;
const BOSS_SLIDE_SPEED_MULTIPLIER = 12.5;
const BOSS_RECOVERY_SPEED_MULTIPLIER = 3.7;

export class LoreIntroBattle {
  private freezePlayed = false;
  private boss?: EnemyController;
  private eel?: EnemyController;
  private cannonReloadDelayed = false;

  update(session: GameSession, time: number): void {
    if (time < LORE_EEL_FOLLOW_START) return;
    if (!this.eel || !this.boss) {
      const enemies = [...session.getEnemies().values()];
      this.eel ??= enemies.find((enemy) => enemy.enemyType === "razoreel" && enemy.pathId === LORE_LEFT_PATH_ID);
      this.boss ??= enemies.find((enemy) => enemy.enemyType === "abyssal_colossus");
    }
    const { boss, eel } = this;
    if (!this.freezePlayed && time >= LORE_FREEZE_CUE.time && time < LORE_FREEZE_CUE.time + .65) {
      this.freezePlayed = session.useAreaSupplyCard("freeze", LORE_FREEZE_CUE.center) > 0;
      if (this.freezePlayed && boss?.isAlive()) boss.speedMultiplier = BOSS_SLIDE_SPEED_MULTIPLIER;
    }

    if (!this.freezePlayed || !eel?.isAlive() || eel.isFrozen() || eel.getCannonLiftElapsedSec() === undefined) return;
    if (!this.cannonReloadDelayed) {
      const cannon = session.map.getDefenses().find(({ type }) => type === "current_cannon");
      if (!cannon) return;
      // Let the volley catch the eel and crabs, then give the shot room to end on a landing.
      session.delayDefenseFire(cannon.id, LORE_CANNON_RELOAD_SEC);
      this.cannonReloadDelayed = true;
      if (boss?.isAlive()) boss.speedMultiplier = BOSS_RECOVERY_SPEED_MULTIPLIER;
    }
  }

  getEelPosition(): GridPos | undefined {
    if (this.eel?.isAlive()) return this.eel.getGridPosition();
  }

  cameraHoldTime(): number | undefined {
    const { boss, eel } = this;
    const bossAirborne = boss?.isAlive() && boss.getCannonLiftElapsedSec() !== undefined;
    const eelControlled = eel?.isAlive() && (eel.isFrozen() || eel.getCannonLiftElapsedSec() !== undefined);
    if (bossAirborne || eelControlled) return LORE_SURFACE_START;
  }
}
