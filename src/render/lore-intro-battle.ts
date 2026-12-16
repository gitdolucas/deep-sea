import type { EnemyController } from "../game/enemy-controller.js";
import type { GameSession } from "../game/game-session.js";
import { LORE_DIZZY_ZOOM_START, LORE_FREEZE_CUE, LORE_SURFACE_START } from "./lore-intro-timeline.js";

const LORE_CANNON_RELOAD_SEC = 3;

export class LoreIntroBattle {
  private freezePlayed = false;
  private boss?: EnemyController;
  private cannonReloadDelayed = false;

  update(session: GameSession, time: number): void {
    if (time < LORE_FREEZE_CUE.time) return;
    if (!this.freezePlayed && time < LORE_FREEZE_CUE.time + .65) {
      this.freezePlayed = session.useAreaSupplyCard("freeze", LORE_FREEZE_CUE.center) > 0;
      if (this.freezePlayed) {
        this.boss = [...session.getEnemies().values()].find((enemy) =>
          enemy.enemyType === "abyssal_colossus" && enemy.isFrozen());
      }
    }

    const boss = this.boss;
    if (this.cannonReloadDelayed || !boss?.isAlive() || boss.isFrozen() || boss.getCannonLiftElapsedSec() === undefined) return;
    const cannon = session.map.getDefenses().find(({ type }) => type === "current_cannon");
    if (!cannon) return;
    // Let the last field expire and the boss land before another shot can lift it again.
    session.delayDefenseFire(cannon.id, LORE_CANNON_RELOAD_SEC);
    this.cannonReloadDelayed = true;
  }

  cameraHoldTime(): number | undefined {
    const boss = this.boss;
    if (!boss?.isAlive()) return;
    if (boss.isFrozen()) return LORE_DIZZY_ZOOM_START;
    if (boss.getStunElapsedSec() !== undefined || boss.getCannonLiftElapsedSec() !== undefined) return LORE_SURFACE_START;
  }
}
