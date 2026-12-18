import type { EnemyController } from "./enemy-controller.js";
import { tileDistanceSq } from "./spatial.js";
import type { GridPos } from "./types.js";

/** Experimental alternative to the default simultaneous spread volley. */
export type BubbleAttackMode = "spread" | "sweep";

export const BUBBLE_BURST = {
  count: 10,
  intervalSec: 0.09,
  turnRateRadPerSec: 2.4,
  alignmentToleranceRad: 0.025,
} as const;

const EPSILON = 1e-8;

function heading(origin: GridPos, target: GridPos): number {
  return Math.atan2(target[1] - origin[1], target[0] - origin[0]);
}

function angleDifference(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * One uninterrupted burst. The first shot uses the normal target priority.
 * Subsequent shots sweep backwards in path order, never switching routes or
 * jumping ahead to a different enemy. The turret's heading is authoritative;
 * projectiles keep the direction they received at launch.
 */
export class BubbleBurst {
  readonly pathId: string;
  readonly guardedRazoreels = new WeakSet<EnemyController>();
  private target: EnemyController;
  private angle: number;
  private untilShot = BUBBLE_BURST.intervalSec;
  private fired = 1;

  constructor(
    private readonly origin: GridPos,
    private readonly range: number,
    initial: EnemyController,
    enemies: readonly EnemyController[],
  ) {
    this.pathId = initial.pathId;
    this.target = initial;
    this.angle = heading(origin, initial.getGridPosition());
    this.advanceTarget(enemies);
  }

  get aim(): GridPos {
    return [this.origin[0] + Math.cos(this.angle), this.origin[1] + Math.sin(this.angle)];
  }

  get finished(): boolean {
    return this.fired >= BUBBLE_BURST.count;
  }

  private inRange(enemy: EnemyController): boolean {
    return enemy.isAlive() && enemy.pathId === this.pathId &&
      tileDistanceSq(this.origin, enemy.getGridPosition()) <= this.range ** 2;
  }

  /** Pick the nearest enemy behind the current one in path progress, not world distance. */
  private advanceTarget(enemies: readonly EnemyController[]): void {
    const progress = this.target.getPathProgress();
    let next: EnemyController | undefined;
    for (const e of enemies) {
      if (e === this.target || !this.inRange(e) || e.getPathProgress() >= progress) continue;
      if (!next || e.getPathProgress() > next.getPathProgress() ||
        (e.getPathProgress() === next.getPathProgress() && e.id < next.id)) next = e;
    }
    if (next) this.target = next;
  }

  /**
   * Advance the turret continuously and emit one direction at each shot time.
   * Even if the locked path empties, finish the burst on the last heading.
   */
  tick(dt: number, enemies: readonly EnemyController[]): GridPos[] {
    const shots: GridPos[] = [];
    while (!this.finished && dt > EPSILON) {
      if (!enemies.includes(this.target) || !this.inRange(this.target)) this.advanceTarget(enemies);
      const step = Math.min(dt, this.untilShot);
      const valid = enemies.includes(this.target) && this.inRange(this.target);
      let difference = 0;
      if (valid) {
        difference = angleDifference(this.angle, heading(this.origin, this.target.getGridPosition()));
        const limit = BUBBLE_BURST.turnRateRadPerSec * step;
        const turn = Math.max(-limit, Math.min(limit, difference));
        this.angle += turn;
        difference -= turn;
      }
      dt -= step;
      this.untilShot -= step;
      if (this.untilShot > EPSILON) break;
      shots.push(this.aim);
      this.fired++;
      this.untilShot = BUBBLE_BURST.intervalSec;
      // Keep firing while turning. Only advance to the next enemy once the
      // barrel reaches this one, so a large angle cannot skip the whole queue.
      if (valid && Math.abs(difference) <= BUBBLE_BURST.alignmentToleranceRad) {
        this.advanceTarget(enemies);
      }
    }
    return shots;
  }
}
