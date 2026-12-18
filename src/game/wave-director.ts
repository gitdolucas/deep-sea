import { spawnEnemyFromWaveGroup } from "./enemy-spawner.js";
import type { MapController } from "./map-controller.js";
import type { WaveDefinition, WaveGroupDefinition } from "./map-types.js";
import type { EnemyController } from "./enemy-controller.js";
import type { WavePhase } from "./wave-types.js";
import { ENEMY_ENTRANCE_SECONDS } from "./enemy-stats.js";
import type { EnemyTypeKey, GridPos } from "./types.js";

export interface WaveDirectorHooks {
  spawnEnemy(enemy: EnemyController): void;
  onEnemyEntrance?(position: GridPos): void;
  assignEnemyId(): string;
  onWaveStarted?(wave: WaveDefinition): void;
}

export interface EnemyEntrance {
  readonly enemy: EnemyController;
  readonly position: GridPos;
  readonly durationSec: number;
  elapsedSec: number;
}

type GroupSpawnState = {
  remainingToSpawn: number;
  delayRemaining: number;
  interval: number;
  untilNextSpawn: number;
  entrances: EnemyEntrance[];
};

const SPAWN_CLOCK_EPSILON = 1e-8;
// Align the lead-in with the 30 Hz combat loop and headless simulation steps.
const PRE_ROLL_STEP_SECONDS = 0.1;

/**
 * Prep countdown, wave activation, and per-group spawn pacing (`interval` / `delay`).
 */
export class WaveDirector {
  private waveIndex = 0;
  private phase: WavePhase = "prep";
  private prepRemaining = 0;
  private groupStates: GroupSpawnState[] | null = null;
  private readonly startedSpawns = new Set<string>();
  private readonly entrances = new Map<string, EnemyEntrance>();
  private preRollRemaining = 0;
  private deferredStart?: { waveSeconds: number; combatSeconds: number };
  private nextEntranceId = 1;

  constructor(
    private readonly map: MapController,
    private readonly hooks: WaveDirectorHooks,
    private readonly entranceSeconds: Readonly<Partial<Record<EnemyTypeKey, number>>> = ENEMY_ENTRANCE_SECONDS,
  ) {
    this.resetPrepForCurrentWave();
  }

  getWaveIndex(): number {
    return this.waveIndex;
  }

  getPhase(): WavePhase {
    return this.phase;
  }

  getPrepRemaining(): number {
    return this.prepRemaining;
  }

  getEnemyEntrances(): ReadonlyMap<string, Readonly<EnemyEntrance>> {
    return this.entrances;
  }

  /** Groups that still have enemies to release in the current wave. */
  getPendingWaveGroups(): readonly WaveGroupDefinition[] {
    const wave = this.map.getWaves()[this.waveIndex];
    if (!wave || this.phase === "completed") return [];
    return wave.groups.filter((group, i) => (this.groupStates?.[i]?.remainingToSpawn ?? group.count) > 0);
  }

  /** Spawn mouths that still have enemies to release in the current wave. */
  getPendingSpawnIds(): ReadonlySet<string> {
    return new Set(this.getPendingWaveGroups().map((group) => group.spawnId));
  }

  /** Delay until the first enemy starts emerging at this spawn. */
  getFirstSpawnDelayRemaining(spawnId: string): number | undefined {
    if (this.phase !== "active" || !this.groupStates || this.startedSpawns.has(spawnId)) return;
    const wave = this.map.getWaves()[this.waveIndex];
    if (!wave) return;

    let remaining = Infinity;
    for (let i = 0; i < wave.groups.length; i++) {
      const group = wave.groups[i]!;
      const state = this.groupStates[i]!;
      if (group.spawnId === spawnId && state.remainingToSpawn > 0) {
        const duration = this.entranceSeconds[group.enemyType] ?? 0;
        remaining = Math.min(remaining, Math.max(0, this.preRollRemaining + state.delayRemaining + state.untilNextSpawn - duration));
      }
    }
    return Number.isFinite(remaining) ? remaining : undefined;
  }

  isWaveSpawnComplete(): boolean {
    if (this.phase !== "active" || !this.groupStates) return false;
    return this.entrances.size === 0 && this.groupStates.every((s) => s.remainingToSpawn <= 0);
  }

  /**
   * Fraction of enemies from the current wave that have **entered play** (0–1).
   * Only meaningful in `active` phase; otherwise 0.
   */
  getWaveSpawnReleaseFraction(): number {
    if (this.phase !== "active" || !this.groupStates) return 0;
    const wave = this.map.getWaves()[this.waveIndex];
    if (!wave) return 0;
    let total = 0;
    let remaining = 0;
    for (let i = 0; i < wave.groups.length; i++) {
      total += wave.groups[i]!.count;
      remaining += this.groupStates[i]!.remainingToSpawn;
    }
    if (total <= 0) return 1;
    return Math.min(1, Math.max(0, (total - remaining) / total));
  }

  /** Skip remaining prep time (e.g. "Send Wave"); next `tick` finishes prep if `dt` > 0. */
  skipPrep(): void {
    if (this.phase === "prep") this.prepRemaining = 0;
  }

  /** Advance spawn visuals and run combat ticks on the authored wave clock. */
  tick(dt: number, simulateCombat?: (seconds: number) => void): void {
    if (dt <= 0) return;
    if (this.phase === "completed") {
      simulateCombat?.(dt);
      return;
    }

    let timeLeft = dt;

    if (this.phase === "prep") {
      const use = Math.min(timeLeft, this.prepRemaining);
      this.prepRemaining -= use;
      timeLeft -= use;
      if (this.prepRemaining > 0) {
        simulateCombat?.(dt);
        return;
      }
      this.enterActivePhase();
      if (this.preRollRemaining > 0) {
        // Replay the original transition tick after the lead-in, including its prep remainder.
        this.deferredStart = { waveSeconds: timeLeft, combatSeconds: simulateCombat ? dt : 0 };
        this.tickGroups(this.preRollRemaining, 0);
        return;
      }
    }

    if (this.deferredStart) {
      const hold = Math.min(this.preRollRemaining, timeLeft);
      this.preRollRemaining -= hold;
      this.tickGroups(this.preRollRemaining, 0);
      if (this.preRollRemaining > SPAWN_CLOCK_EPSILON) return;
      this.preRollRemaining = 0;
      const start = this.deferredStart;
      this.deferredStart = undefined;
      this.tickGroups(-start.waveSeconds, start.waveSeconds);
      if (start.combatSeconds > 0) simulateCombat?.(start.combatSeconds);
      timeLeft -= hold;
      if (timeLeft > SPAWN_CLOCK_EPSILON) this.tick(timeLeft, simulateCombat);
      return;
    }

    this.tickGroups(-timeLeft, timeLeft);
    simulateCombat?.(dt);
  }

  private tickGroups(offsetSec: number, waveSeconds: number): void {
    const wave = this.map.getWaves()[this.waveIndex];
    if (!wave || !this.groupStates) return;
    for (let i = 0; i < wave.groups.length; i++) {
      const group = wave.groups[i]!;
      const st = this.groupStates[i]!;
      this.updateEntrances(group, st, offsetSec);
      if (waveSeconds > 0) this.tickOneGroup(group, st, waveSeconds);
    }
  }

  /**
   * When all enemies from this wave are spawned and none remain alive, advance prep for the next wave
   * or mark `completed` after the final wave.
   */
  tryAdvanceWaveIfCleared(livingEnemyCount: number): void {
    if (this.phase !== "active") return;
    if (!this.isWaveSpawnComplete() || livingEnemyCount > 0) return;

    const lastIndex = this.map.getWaves().length - 1;
    if (this.waveIndex >= lastIndex) {
      this.phase = "completed";
      this.groupStates = null;
      return;
    }

    this.waveIndex++;
    this.resetPrepForCurrentWave();
  }

  private resetPrepForCurrentWave(): void {
    const w = this.map.getWaves()[this.waveIndex];
    if (!w) {
      this.phase = "completed";
      this.prepRemaining = 0;
      this.groupStates = null;
      return;
    }
    this.phase = "prep";
    this.prepRemaining = w.prepTime;
    this.groupStates = null;
  }

  private enterActivePhase(): void {
    const w = this.map.getWaves()[this.waveIndex];
    if (!w) {
      this.phase = "completed";
      return;
    }
    this.phase = "active";
    this.startedSpawns.clear();
    // Keep the authored arrival spacing across groups with different clip lengths.
    const lead = Math.max(0, ...w.groups.map((group) =>
      (this.entranceSeconds[group.enemyType] ?? 0) - group.delay));
    this.preRollRemaining = Math.ceil(lead / PRE_ROLL_STEP_SECONDS) * PRE_ROLL_STEP_SECONDS;
    this.groupStates = w.groups.map((g) => ({
      remainingToSpawn: g.count,
      delayRemaining: g.delay,
      interval: g.interval,
      untilNextSpawn: 0,
      entrances: [],
    }));
    this.hooks.onWaveStarted?.(w);
  }

  private updateEntrances(group: WaveGroupDefinition, st: GroupSpawnState, offsetSec: number): void {
    const durationSec = this.entranceSeconds[group.enemyType] ?? 0;
    if (durationSec <= 0 || st.remainingToSpawn <= 0) return;
    const position = this.map.getSpawnPoint(group.spawnId)?.position;
    if (!position) return;
    const nextArrival = offsetSec + st.delayRemaining + st.untilNextSpawn;
    for (let i = 0; i < st.remainingToSpawn; i++) {
      const elapsedSec = durationSec - nextArrival - i * Math.max(0, st.interval);
      if (elapsedSec < -SPAWN_CLOCK_EPSILON) break;
      let entrance = st.entrances[i];
      if (!entrance) {
        const enemy = spawnEnemyFromWaveGroup(group, this.map, `entrance_${this.nextEntranceId++}`);
        if (!enemy) break;
        entrance = { enemy, position, durationSec, elapsedSec: 0 };
        st.entrances.push(entrance);
        this.entrances.set(enemy.id, entrance);
        this.startedSpawns.add(group.spawnId);
        this.hooks.onEnemyEntrance?.(position);
      }
      entrance.elapsedSec = Math.max(0, Math.min(elapsedSec, durationSec));
    }
  }

  private tickOneGroup(
    group: WaveGroupDefinition,
    st: GroupSpawnState,
    dt: number,
  ): void {
    let remaining = dt;
    while (st.remainingToSpawn > 0) {
      if (st.delayRemaining > 0) {
        if (remaining <= 0) return;
        const use = Math.min(remaining, st.delayRemaining);
        st.delayRemaining -= use;
        remaining -= use;
        continue;
      }

      if (st.untilNextSpawn > 0) {
        if (remaining <= 0) return;
        const use = Math.min(remaining, st.untilNextSpawn);
        st.untilNextSpawn -= use;
        remaining -= use;
        continue;
      }

      const entrance = st.entrances.shift();
      const enemy = spawnEnemyFromWaveGroup(
        group,
        this.map,
        this.hooks.assignEnemyId(),
        entrance?.enemy.id,
      );
      if (enemy) {
        this.startedSpawns.add(group.spawnId);
        if (entrance) this.entrances.delete(entrance.enemy.id);
        else this.hooks.onEnemyEntrance?.(this.map.getSpawnPoint(group.spawnId)!.position);
        this.hooks.spawnEnemy(enemy);
      }

      st.remainingToSpawn--;
      if (st.remainingToSpawn > 0) {
        st.untilNextSpawn = Math.max(0, st.interval);
      }
    }
  }
}
