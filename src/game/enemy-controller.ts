import type { EnemyInstanceInput, EnemyTypeKey, GridPos } from "./types.js";
import type { EnemyVariantKey } from "./enemy-variants.js";
import {
  ARC_BURN_DAMAGE_PER_TICK,
  ARC_BURN_DURATION,
  ARC_BURN_TICK_INTERVAL,
  CANNON_LIFT_FALL_SEC,
  CANNON_LIFT_RISE_SEC,
  INK_BLIND_LINGER_SEC,
  VIBRATION_DOT_DAMAGE_PER_TICK,
  VIBRATION_DOT_TICK,
  VIBRATION_DOT_LINGER_SEC,
  VIBRATION_PULSE,
} from "./combat-balance.js";
import { vibrationWaveContact, type VibrationWave } from "./vibration-pulses.js";
import { cannonFieldEntry, cannonFieldRemaining, isInCannonField, type CannonFieldState } from "./cannon-field.js";
import { getCannonLiftFxTuning } from "./cannon-hit-fx-tuning.js";
import { ENEMY_ARMOR, ENEMY_BASE_SPEED_TILES_PER_SEC, ENRAGED_ENEMY_SPEED_MULT, RAZOREEL_STUN_MOTION } from "./enemy-stats.js";
import { FROZEN_GROUND_STEP_SEC, SUPPLY_CARDS, isInSupplyArea, type FrozenGround } from "./supply-cards.js";

const ARC_BURN_TICK_COUNT = Math.round(ARC_BURN_DURATION / ARC_BURN_TICK_INTERVAL);
// Wave and field contact sweeps use short linear segments while swimming speed changes.
const STUN_RAMP_STEP_SEC = 1 / 120;

type VibrationContact = { time: number; wave: VibrationWave };
type MovementContact = { distance: number; time: number } & ({ hold: number } | { wave: VibrationWave });

/** Cubic ease-in-out on [0, 1]. */
function easeInOutCubic(u: number): number {
  const t = Math.min(1, Math.max(0, u));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Runtime enemy: path progress, HP, movement, and combat debuffs (docs/combat.md §5).
 */
export class EnemyController {
  readonly id: string;
  readonly entranceId?: string;
  readonly enemyType: EnemyTypeKey;
  readonly variant: EnemyVariantKey;
  readonly pathId: string;
  elevation: number;

  private readonly waypoints: readonly GridPos[];
  private pathProgress: number;
  private previousPathProgress: number;
  private scriptedPose?: { position: GridPos; heading: { dx: number; dz: number }; travel: number };
  hp: number;
  readonly maxHp: number;
  armorHp: number;
  readonly maxArmorHp: number;
  speedMultiplier: number;
  onDamageApplied?: (damage: number, armorBroken: boolean, armorAbsorbed: number) => void;

  private auraSlowFrac = 0;
  private inInkCloud = false;
  private inkArmorShredActive = 0;
  private inkCitadelMultActive = 1;

  private blindLingerSec = 0;
  private blindMultDuringLinger = 1;
  private wasInInkLastFrame = false;

  private stunRemaining = 0;
  private stunDuration = 0;
  private stunSpeedFactor = 1;
  private stunBrakeRate = 1 / RAZOREEL_STUN_MOTION.brakeSec;
  private readonly vibrationHitCycle = [-1, -1];
  private vibrationArmorChips = 0;
  private freezeRemaining = 0;
  private cannonHoldRemainingSec = 0;
  private cannonLift = 0;
  private cannonLiftElapsedSec = 0;
  /** Keeps airborne motion out of phase across enemies. */
  private cannonLiftTwistSeed = 0;
  /** Remaining Arc Spine L3 burn pulses (docs/combat.md §5). */
  private burnTickCharges = 0;
  private burnTickAccum = 0;

  private inVibrationL3DotZone = false;
  private vibrationDotLingerSec = 0;
  private vibrationDotTickAccum = 0;

  constructor(input: EnemyInstanceInput) {
    this.id = input.id;
    this.entranceId = input.entranceId;
    this.enemyType = input.enemyType;
    this.variant = input.variant ?? "standard";
    this.pathId = input.pathId;
    this.elevation = input.elevation ?? 0;
    this.waypoints = input.waypoints;
    this.pathProgress = input.pathProgress;
    this.previousPathProgress = input.pathProgress;
    this.hp = input.hp;
    this.maxHp = input.maxHp;
    this.maxArmorHp = input.maxArmorHp ?? 0;
    this.armorHp = this.maxArmorHp;
    this.speedMultiplier = input.speedMultiplier;
  }

  getPathProgress(): number {
    return this.pathProgress;
  }

  /** Sample the path between movement ticks without changing combat state. */
  getInterpolatedPathProgress(alpha: number): number {
    if (this.getCannonMovementPauseSec() > 1e-8) return this.pathProgress;
    return this.previousPathProgress +
      (this.pathProgress - this.previousPathProgress) * this.clamp(alpha, 0, 1);
  }

  isAlive(): boolean {
    return this.hp > 0;
  }

  isEnraged(): boolean {
    return this.maxArmorHp > 0 && this.armorHp === 0;
  }

  /** Position a stationary-route enemy in an interactive showcase. Combat still reads its position and status. */
  setScriptedPose(position: GridPos, heading: { dx: number; dz: number }, travel: number): void {
    this.scriptedPose = { position, heading, travel };
  }

  getScriptedTravel(): number | undefined {
    return this.scriptedPose?.travel;
  }

  getGridPosition(progress = this.pathProgress): GridPos {
    return this.scriptedPose?.position ?? this.positionFromProgress(progress);
  }

  getPredictedGridPosition(secondsAhead: number): GridPos {
    const length = this.totalPathLength();
    if (length <= 0) return this.getGridPosition();
    const duration = Math.max(0, secondsAhead);
    const hardPause = Math.min(duration, Math.max(this.freezeRemaining, this.getCannonMovementPauseSec()));
    const movingSec = this.stunTravelSeconds(duration) - this.stunTravelSeconds(hardPause);
    return this.getGridPosition(this.pathProgress + this.effectiveSpeedTilesPerSec() * movingSec / length);
  }

  /**
   * Normalized movement direction on the current path segment (grid XZ).
   * For render-facing (8-way / diagonal art). Defaults to (1,0) if degenerate.
   */
  getPathTangentGrid(progress = this.pathProgress): { dx: number; dz: number } {
    if (this.scriptedPose) return this.scriptedPose.heading;
    if (this.waypoints.length < 2) return { dx: 1, dz: 0 };
    const p = this.clamp(progress, 0, 1);
    const total = this.totalPathLength();
    if (total <= 0) return { dx: 1, dz: 0 };

    let remaining = p * total;
    for (let i = 1; i < this.waypoints.length; i++) {
      const a = this.waypoints[i - 1]!;
      const b = this.waypoints[i]!;
      const len = this.segmentLength(a, b);
      const isLast = i === this.waypoints.length - 1;
      if (remaining <= len || isLast) {
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const d = Math.hypot(dx, dz);
        if (d < 1e-8) {
          if (isLast) return { dx: 1, dz: 0 };
          continue;
        }
        return { dx: dx / d, dz: dz / d };
      }
      remaining -= len;
    }
    return { dx: 1, dz: 0 };
  }

  getInkArmorShred(): number {
    return this.inInkCloud ? this.inkArmorShredActive : 0;
  }

  isVibrationSlowed(): boolean {
    return this.auraSlowFrac > 0;
  }

  getCitadelLeakMultiplier(): number {
    if (this.inInkCloud) return this.inkCitadelMultActive;
    if (this.blindLingerSec > 0) return this.blindMultDuringLinger;
    return 1;
  }

  resetAuraForTick(): void {
    this.auraSlowFrac = 0;
    this.inInkCloud = false;
    this.inkArmorShredActive = 0;
    this.inkCitadelMultActive = 1;
    this.inVibrationL3DotZone = false;
  }

  applyVibrationAura(slowFrac: number, isL3Zone: boolean): void {
    this.auraSlowFrac = Math.max(this.auraSlowFrac, slowFrac);
    if (isL3Zone) this.inVibrationL3DotZone = true;
  }

  applyInkAura(citadelMult: number, armorShred: number): void {
    this.inInkCloud = true;
    this.inkCitadelMultActive = Math.min(
      this.inkCitadelMultActive,
      citadelMult,
    );
    this.inkArmorShredActive = Math.max(
      this.inkArmorShredActive,
      armorShred,
    );
  }

  /** After scanning all auras: blind linger 0.5s after leaving ink (docs/combat.md §5). */
  postAuraTick(dt: number): void {
    if (this.inInkCloud) {
      this.blindMultDuringLinger = this.inkCitadelMultActive;
    } else if (this.wasInInkLastFrame) {
      this.blindLingerSec = INK_BLIND_LINGER_SEC;
    }
    if (!this.inInkCloud && this.blindLingerSec > 0) {
      this.blindLingerSec -= dt;
    }
    this.wasInInkLastFrame = this.inInkCloud;

    if (this.inVibrationL3DotZone) {
      this.vibrationDotLingerSec = VIBRATION_DOT_LINGER_SEC;
    } else if (this.vibrationDotLingerSec > 0) {
      this.vibrationDotLingerSec -= dt;
    }
  }

  addStun(seconds: number): void {
    if (seconds <= this.stunRemaining) return;
    if (this.enemyType === "razoreel" && this.getStunElapsedSec() === undefined) {
      this.stunBrakeRate = Math.max(1 / RAZOREEL_STUN_MOTION.brakeSec, this.stunSpeedFactor / seconds);
    }
    this.stunDuration = (this.getStunElapsedSec() ?? 0) + seconds;
    this.stunRemaining = seconds;
  }

  getStunElapsedSec(): number | undefined {
    return this.stunRemaining > 1e-8 ? this.stunDuration - this.stunRemaining : undefined;
  }

  freeze(seconds: number): void {
    this.freezeRemaining = Math.max(this.freezeRemaining, seconds);
  }

  isFrozen(): boolean {
    return this.freezeRemaining > 1e-8;
  }

  holdCannonLift(seconds: number): void {
    if (seconds <= 0) return;
    if (this.cannonHoldRemainingSec <= 0 && this.cannonLift <= 0) {
      this.cannonLiftTwistSeed = Math.random() * Math.PI * 2;
      this.cannonLiftElapsedSec = 0;
    }
    this.cannonHoldRemainingSec = Math.max(this.cannonHoldRemainingSec, seconds);
  }

  getCannonLiftElapsedSec(): number | undefined {
    return this.getCannonMovementPauseSec() > 1e-8 ? this.cannonLiftElapsedSec : undefined;
  }

  getCannonLiftWeight(): number {
    return easeInOutCubic(this.cannonLift);
  }

  /** World-space Y offset for sprite lift during cannon hit (render only). */
  getCannonLiftYOffset(): number {
    const { peakWorldY } = getCannonLiftFxTuning();
    const weight = this.enemyType === "abyssal_colossus" ? 0.82 : 1;
    return peakWorldY * weight * this.getCannonLiftWeight();
  }

  /**
   * Local Euler twist (radians) while cannon lift is active — wobble on X/Y/Z in the air.
   */
  getCannonLiftTwistEuler(): { x: number; y: number; z: number } {
    if (this.cannonLift <= 0) {
      return { x: 0, y: 0, z: 0 };
    }
    const t = getCannonLiftFxTuning();
    const env = this.getCannonLiftWeight();
    const seed = this.cannonLiftTwistSeed;
    const el = this.cannonLiftElapsedSec;
    return {
      x: env * t.twistAmpX * Math.sin(seed + el * t.twistFreqX),
      y: env * t.twistAmpY * Math.sin(seed * 1.31 + el * t.twistFreqY),
      z: env * t.twistAmpZ * Math.cos(seed * 0.73 + el * t.twistFreqZ),
    };
  }

  refreshArcBurn(): void {
    this.burnTickCharges = ARC_BURN_TICK_COUNT;
  }

  effectiveArmorValue(): number {
    const base = ENEMY_ARMOR[this.enemyType];
    return Math.max(0, base - this.getInkArmorShred());
  }

  tickDamageOverTime(
    dt: number,
    onDamage: (enemy: EnemyController, amount: number) => void,
  ): void {
    if (!this.isAlive()) return;
    if (this.burnTickCharges > 0) {
      this.burnTickAccum += dt;
      while (
        this.burnTickAccum >= ARC_BURN_TICK_INTERVAL &&
        this.burnTickCharges > 0
      ) {
        this.burnTickAccum -= ARC_BURN_TICK_INTERVAL;
        this.burnTickCharges -= 1;
        onDamage(this, ARC_BURN_DAMAGE_PER_TICK);
      }
    } else {
      this.burnTickAccum = 0;
    }

    const dotActive =
      this.inVibrationL3DotZone || this.vibrationDotLingerSec > 0;
    if (dotActive) {
      this.vibrationDotTickAccum += dt;
      while (this.vibrationDotTickAccum >= VIBRATION_DOT_TICK) {
        this.vibrationDotTickAccum -= VIBRATION_DOT_TICK;
        onDamage(this, VIBRATION_DOT_DAMAGE_PER_TICK);
      }
    } else {
      this.vibrationDotTickAccum = 0;
    }
  }

  tickMovement(
    deltaSeconds: number, fields: readonly CannonFieldState[] = [], frozenGround?: Readonly<FrozenGround>,
    vibrationWaves: readonly VibrationWave[] = [],
  ): void {
    this.previousPathProgress = this.pathProgress;
    if (!this.isAlive() || this.waypoints.length < 2) return;
    const pathLength = this.totalPathLength();
    let elapsed = 0;
    while (elapsed < deltaSeconds - 1e-8) {
      const remaining = deltaSeconds - elapsed;
      const iceTimeLeft = (frozenGround?.remainingSec ?? 0) - elapsed;
      const iceActive = iceTimeLeft > 1e-8;
      // Resample the field on long ticks, including the step where it expires.
      let step = iceActive ? Math.min(remaining, iceTimeLeft, FROZEN_GROUND_STEP_SEC) : remaining;
      if (this.enemyType === "razoreel" && (this.stunRemaining > 1e-8
        ? this.stunSpeedFactor > 1e-8
        : this.stunSpeedFactor < 1 - 1e-8)) {
        step = Math.min(step, STUN_RAMP_STEP_SEC);
      }
      if (fields.length) {
        const pos = this.getGridPosition();
        for (const field of fields) {
          const hold = cannonFieldRemaining(field) - elapsed;
          if (hold > 1e-8 && isInCannonField(pos, field.center, field.level)) this.holdCannonLift(hold);
        }
      }
      const pause = Math.min(this.getMovementPauseSec(), step);
      if (pause > 1e-8) {
        elapsed += this.tickStationaryMovement(elapsed, pause, vibrationWaves);
        continue;
      }
      const iceSlow = frozenGround && iceActive && isInSupplyArea(frozenGround.center, this.getGridPosition())
        ? SUPPLY_CARDS.freeze.groundSlow : 0;
      const speed = this.effectiveSpeedTilesPerSec(iceSlow) * this.stunTravelSeconds(step) / step;
      if (pathLength <= 0 || speed <= 0 || this.pathProgress >= 1) {
        elapsed += this.tickStationaryMovement(elapsed, step, vibrationWaves);
        continue;
      }

      const from = this.pathProgress * pathLength;
      const nextProgress = this.clamp(this.pathProgress + this.clamp(speed * step / pathLength, 0, 1), 0, 1);
      const contact = fields.length || vibrationWaves.length
        ? this.firstMovementContact(from, nextProgress * pathLength, speed, elapsed, fields, vibrationWaves)
        : undefined;
      if (!contact) {
        this.pathProgress = nextProgress;
        this.advanceMovementTimers(step);
        elapsed += step;
        continue;
      }
      this.pathProgress = contact.distance / pathLength;
      this.advanceMovementTimers(contact.time - elapsed);
      elapsed = contact.time;
      if ("wave" in contact) this.applyVibrationHit(contact);
      else this.holdCannonLift(contact.hold);
    }
  }

  private firstVibrationContact(
    from: GridPos, to: GridPos, fromSec: number, toSec: number, waves: readonly VibrationWave[],
  ): VibrationContact | undefined {
    let first: VibrationContact | undefined;
    for (const wave of waves) {
      if (this.vibrationHitCycle[wave.echo]! >= wave.cycle) continue;
      const time = vibrationWaveContact(wave, from, to, fromSec, toSec, this.elevation);
      if (time !== undefined && (!first || time < first.time)) first = { time, wave };
    }
    return first;
  }

  private applyVibrationHit({ wave, time }: VibrationContact): void {
    // All zones share a cycle. Overlapping emitters cannot reapply either wave to this enemy.
    this.vibrationHitCycle[wave.echo] = wave.cycle;
    const remainingEchoDelay = wave.echo === 0 ? VIBRATION_PULSE.echoDelaySec : 0;
    this.addStun(wave.startSec + remainingEchoDelay + VIBRATION_PULSE.travelSec - time);
    if (this.armorHp > 0) {
      this.applyDamage(Math.min(this.armorHp, wave.armorDamage));
      // Full armor destruction uses the existing shatter effect.
      if (this.armorHp > 0) this.vibrationArmorChips++;
    }
  }

  /** Drain non-breaking wave hits for armor fragment effects. */
  consumeVibrationArmorChips(): number {
    const hits = this.vibrationArmorChips;
    this.vibrationArmorChips = 0;
    return hits;
  }

  private tickStationaryMovement(elapsed: number, duration: number, waves: readonly VibrationWave[]): number {
    const position = this.getGridPosition();
    const contact = waves.length && this.firstVibrationContact(position, position, elapsed, elapsed + duration, waves);
    const step = contact ? contact.time - elapsed : duration;
    this.advanceMovementTimers(step);
    if (contact) this.applyVibrationHit(contact);
    return step;
  }

  private getMovementPauseSec(): number {
    const braking = this.enemyType === "razoreel" && this.stunSpeedFactor > 1e-8;
    return Math.max(braking ? 0 : this.stunRemaining, this.freezeRemaining, this.getCannonMovementPauseSec());
  }

  /** Integrate the stun speed factor, including a partial brake or recovery. */
  private stunTravelSeconds(dt: number): number {
    if (this.enemyType !== "razoreel") return Math.max(0, dt - this.stunRemaining);
    const stunned = Math.min(dt, this.stunRemaining);
    const braking = Math.min(stunned, this.stunSpeedFactor / this.stunBrakeRate);
    const stoppedFactor = Math.max(0, this.stunSpeedFactor - braking * this.stunBrakeRate);
    const brakeTravel = (this.stunSpeedFactor + stoppedFactor) * braking / 2;
    const released = dt - stunned;
    const recovery = Math.min(released, (1 - stoppedFactor) * RAZOREEL_STUN_MOTION.recoverySec);
    const recoveredFactor = stoppedFactor + recovery / RAZOREEL_STUN_MOTION.recoverySec;
    return brakeTravel + (stoppedFactor + recoveredFactor) * recovery / 2 + released - recovery;
  }

  private getCannonMovementPauseSec(): number {
    const liftAtRelease = Math.min(1, this.cannonLift + this.cannonHoldRemainingSec / CANNON_LIFT_RISE_SEC);
    return this.cannonHoldRemainingSec + liftAtRelease * CANNON_LIFT_FALL_SEC;
  }

  private advanceMovementTimers(dt: number): void {
    if (this.enemyType === "razoreel") {
      const stunned = Math.min(dt, this.stunRemaining);
      const stoppedFactor = Math.max(0, this.stunSpeedFactor - stunned * this.stunBrakeRate);
      this.stunSpeedFactor = Math.min(1, stoppedFactor + (dt - stunned) / RAZOREEL_STUN_MOTION.recoverySec);
    }
    this.stunRemaining = Math.max(0, this.stunRemaining - dt);
    this.freezeRemaining = Math.max(0, this.freezeRemaining - dt);
    if (this.cannonHoldRemainingSec === 0 && this.cannonLift === 0) return;
    const held = Math.min(dt, this.cannonHoldRemainingSec);
    this.cannonHoldRemainingSec -= held;
    this.cannonLift = this.clamp(
      Math.min(1, this.cannonLift + held / CANNON_LIFT_RISE_SEC) - (dt - held) / CANNON_LIFT_FALL_SEC, 0, 1,
    );
    this.cannonLiftElapsedSec += dt;
  }

  /** Sweep each traversed path segment for fields and moving vibration fronts. */
  private firstMovementContact(
    from: number, to: number, speed: number, elapsed: number, fields: readonly CannonFieldState[],
    waves: readonly VibrationWave[],
  ): MovementContact | undefined {
    let segmentStart = 0;
    for (let i = 1; i < this.waypoints.length; i++) {
      const a = this.waypoints[i - 1]!;
      const b = this.waypoints[i]!;
      const length = this.segmentLength(a, b);
      const segmentEnd = segmentStart + length;
      const start = Math.max(from, segmentStart);
      const end = Math.min(to, segmentEnd);
      if (end > start) {
        const fromFrac = (start - segmentStart) / length;
        const toFrac = (end - segmentStart) / length;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const p: GridPos = [a[0] + dx * fromFrac, a[1] + dz * fromFrac];
        const q: GridPos = [a[0] + dx * toFrac, a[1] + dz * toFrac];
        let first: MovementContact | undefined;
        for (const field of fields) {
          const expiresAt = cannonFieldRemaining(field);
          if (expiresAt <= elapsed + (start - from) / speed) continue;
          const fraction = cannonFieldEntry(p, q, field);
          if (fraction === undefined) continue;
          const distance = start + (end - start) * fraction;
          const time = elapsed + (distance - from) / speed;
          const hold = expiresAt - time;
          if (hold <= 1e-8) continue;
          if (!first || time < first.time || (time === first.time && "hold" in first && hold > first.hold)) first = { distance, time, hold };
        }
        const startSec = elapsed + (start - from) / speed;
        const endSec = elapsed + (end - from) / speed;
        const vibration = this.firstVibrationContact(p, q, startSec, endSec, waves);
        if (vibration && (!first || vibration.time < first.time)) {
          first = { ...vibration, distance: start + (vibration.time - startSec) * speed };
        }
        if (first) return first;
      }
      if (segmentEnd >= to) break;
      segmentStart = segmentEnd;
    }
    return undefined;
  }

  applyDamage(amount: number): void {
    if (amount <= 0 || !this.isAlive()) return;
    const absorbed = Math.min(this.armorHp, amount);
    const healthDamage = Math.min(this.hp, amount - absorbed);
    this.armorHp -= absorbed;
    this.hp -= healthDamage;
    this.onDamageApplied?.(absorbed + healthDamage, absorbed > 0 && this.armorHp === 0, absorbed);
  }

  private effectiveSpeedTilesPerSec(groundSlow = 0): number {
    const slow = this.clamp(1 - Math.max(this.auraSlowFrac, groundSlow), 0, 1);
    const enrageMult = this.isEnraged() ? ENRAGED_ENEMY_SPEED_MULT : 1;
    return (
      ENEMY_BASE_SPEED_TILES_PER_SEC[this.enemyType] *
      this.speedMultiplier *
      enrageMult *
      slow
    );
  }

  totalPathLength(): number {
    if (this.waypoints.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < this.waypoints.length; i++) {
      sum += this.segmentLength(this.waypoints[i - 1]!, this.waypoints[i]!);
    }
    return sum;
  }

  private segmentLength(a: GridPos, b: GridPos): number {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    return Math.hypot(dx, dz);
  }

  private positionFromProgress(progress: number): GridPos {
    const p = this.clamp(progress, 0, 1);
    if (this.waypoints.length === 0) return [0, 0];
    if (this.waypoints.length === 1) return [...this.waypoints[0]!] as GridPos;

    const total = this.totalPathLength();
    if (total <= 0) return [...this.waypoints[0]!] as GridPos;

    let remaining = p * total;
    for (let i = 1; i < this.waypoints.length; i++) {
      const a = this.waypoints[i - 1]!;
      const b = this.waypoints[i]!;
      const len = this.segmentLength(a, b);
      if (remaining <= len || i === this.waypoints.length - 1) {
        const t = len > 0 ? Math.min(1, remaining / len) : 1;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
      remaining -= len;
    }
    const last = this.waypoints[this.waypoints.length - 1]!;
    return [last[0], last[1]];
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }
}
