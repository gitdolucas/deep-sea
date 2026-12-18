import type { EnemyController } from "./enemy-controller.js";
import { defenseCoverageAt, sightHeightAt } from "./defense-coverage.js";
import type { TerrainRegion } from "./map-types.js";
import type { GridPos } from "./types.js";

/** Sequential burst or the legacy simultaneous spread volley. */
export type BubbleAttackMode = "spread" | "sweep";
export const DEFAULT_BUBBLE_ATTACK_MODE: BubbleAttackMode = "sweep";
export function bubbleAttackModeFromQuery(value: string | null): BubbleAttackMode {
  return value === "spread" ? "spread" : DEFAULT_BUBBLE_ATTACK_MODE;
}
export type BubbleBurstShot = { aim: GridPos; pitchRad: number };

export const BUBBLE_BURST = {
  count: 10,
  intervalSec: 0.09,
  turnRateRadPerSec: 2.4,
  alignmentToleranceRad: 0.025,
} as const;

const EPSILON = 1e-8;

export function bubbleTargetPitch(origin: GridPos, target: GridPos, terrain?: readonly TerrainRegion[]): number {
  if (!terrain?.length) return 0;
  const horizontal = Math.hypot(target[0] - origin[0], target[1] - origin[1]);
  return Math.atan2(sightHeightAt(terrain, target) - sightHeightAt(terrain, origin), Math.max(EPSILON, horizontal));
}

function heading(origin: GridPos, target: GridPos): number {
  return Math.atan2(target[1] - origin[1], target[0] - origin[0]);
}

function angleDifference(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * One uninterrupted burst. The first shot uses the normal target priority.
 * Subsequent shots sweep backwards in path order, never switching routes or
 * jumping ahead to a different enemy. Shots use the actual yaw and pitch,
 * including while turning. Obstacles and terrain flight use the main combat system.
 */
export class BubbleBurst {
  readonly pathId: string;
  private target: EnemyController;
  private angle: number;
  private pitch: number;
  private untilShot = BUBBLE_BURST.intervalSec;
  private fired = 1;

  constructor(
    private readonly origin: GridPos,
    private readonly range: number,
    initial: EnemyController,
    enemies: readonly EnemyController[],
    private readonly terrain?: readonly TerrainRegion[],
  ) {
    this.pathId = initial.pathId;
    this.target = initial;
    this.angle = heading(origin, initial.getGridPosition());
    this.pitch = bubbleTargetPitch(origin, initial.getGridPosition(), terrain);
    this.advanceTarget(enemies);
  }

  get aim(): GridPos {
    return [this.origin[0] + Math.cos(this.angle), this.origin[1] + Math.sin(this.angle)];
  }

  get pitchRad(): number { return this.pitch; }

  get shot(): BubbleBurstShot { return { aim: this.aim, pitchRad: this.pitch }; }

  get finished(): boolean { return this.fired >= BUBBLE_BURST.count; }

  private canAimAt(enemy: EnemyController): boolean {
    return enemy.isAlive() && enemy.pathId === this.pathId &&
      defenseCoverageAt("bubble_shotgun", this.origin, enemy.getGridPosition(), this.range, this.terrain) === "covered";
  }

  /** Pick the nearest visible enemy behind the current one in route progress. */
  private advanceTarget(enemies: readonly EnemyController[]): void {
    const progress = this.target.getPathProgress();
    let next: EnemyController | undefined;
    for (const e of enemies) {
      if (e === this.target || !this.canAimAt(e) || e.getPathProgress() >= progress) continue;
      if (!next || e.getPathProgress() > next.getPathProgress() ||
        (e.getPathProgress() === next.getPathProgress() && e.id < next.id)) next = e;
    }
    if (next) this.target = next;
  }

  /** Even if the locked path empties, finish the burst on the last heading. */
  tick(dt: number, enemies: readonly EnemyController[]): BubbleBurstShot[] {
    const shots: BubbleBurstShot[] = [];
    while (!this.finished && dt > EPSILON) {
      if (!enemies.includes(this.target) || !this.canAimAt(this.target)) this.advanceTarget(enemies);
      const step = Math.min(dt, this.untilShot);
      const valid = enemies.includes(this.target) && this.canAimAt(this.target);
      let difference = 0;
      if (valid) {
        const pos = this.target.getGridPosition();
        const yawDelta = angleDifference(this.angle, heading(this.origin, pos));
        const pitchDelta = bubbleTargetPitch(this.origin, pos, this.terrain) - this.pitch;
        const distance = Math.hypot(yawDelta, pitchDelta);
        const fraction = distance > EPSILON ? Math.min(1, BUBBLE_BURST.turnRateRadPerSec * step / distance) : 1;
        this.angle += yawDelta * fraction;
        this.pitch += pitchDelta * fraction;
        difference = distance * (1 - fraction);
      }
      dt -= step;
      this.untilShot -= step;
      if (this.untilShot > EPSILON) break;
      shots.push(this.shot);
      this.fired++;
      this.untilShot = BUBBLE_BURST.intervalSec;
      if (valid && difference <= BUBBLE_BURST.alignmentToleranceRad) this.advanceTarget(enemies);
    }
    return shots;
  }
}
