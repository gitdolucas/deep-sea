import type { MapDocument } from "./map-types.js";
import { MapController } from "./map-controller.js";
import {
  EconomyController,
  type EconomyInitialState,
} from "./economy-controller.js";
import { CastleController } from "./castle-controller.js";
import { WaveDirector } from "./wave-director.js";
import { EnemyController } from "./enemy-controller.js";
import {
  DamageResolver,
  fireIntervalFor,
  type CombatResolveContext,
  type TowerAttackResult,
} from "./damage-resolver.js";
import {
  ARMORED_ENEMY_LEAK_DAMAGE_MULT,
  ENEMY_GLOBAL_STRENGTH_MULT,
  ENEMY_LEAK_DAMAGE,
} from "./enemy-stats.js";
import { buildCostL1 } from "./defense-build-costs.js";
import {
  downgradeRefundForLevel,
  salvageShellsForDefense,
} from "./defense-economy.js";
import { DefenseController } from "./defense-controller.js";
import { MVP_STARTING_SHELLS } from "./mvp-constants.js";
import type { DefenseLevel, DefenseSnapshot, DefenseTypeKey, EnemyTypeKey, GridPos, TargetMode } from "./types.js";
import { applyAurasFromDefenses } from "./aura-system.js";
import {
  DIRECT_DAMAGE,
  FIRE_COOLDOWN_SEC,
  attackRangeTiles,
  tideheartDamageBonusForHits,
} from "./combat-balance.js";
import { damageAfterArmorEffective } from "./combat-damage.js";
import {
  TargetingSystem,
  cycleTargetMode,
  type TargetingContext,
} from "./targeting-system.js";
import type { BubbleColumnFxEvent } from "./bubble-column-fx-events.js";
import type { EnemyKill, KillShellPop } from "./kill-shell-pop.js";
import type { WaveFeedbackUiState } from "./wave-types.js";
import { TutorialObjectives, type TutorialObjective } from "./tutorial-objectives.js";
import {
  spawnBubbleVolley,
  tickBubbleProjectiles,
  type BubblePopFx,
  type BubbleProjectileState,
} from "./bubble-projectiles.js";
import {
  simulateCannonProjectiles,
  spawnCannonProjectile,
  type CannonProjectileState,
} from "./cannon-projectiles.js";

export type GameOutcome = "playing" | "win" | "lose";

export type MatchStats = {
  damageDealt: number;
  shellsSpent: number;
  defensesBuilt: number;
  upgrades: number;
  bubblesFired: number;
  shocksLanded: number;
  enemiesDestroyed: number;
  armorBroken: number;
  enemiesLeaked: number;
};

type TideheartTargetBonus = {
  enemyId: string;
  enemyType: EnemyTypeKey;
  damageBonus: number;
};

/** One orthogonal step when repositioning a defense from the focus UI (grid / map axes). */
export type DefenseMoveStep = "up" | "down" | "left" | "right";

type PrepBubble = Omit<BubbleProjectileState, "guardedRazoreels">;

/** Serializable state for replaying only the next wave from its current preparation. */
export type WavePrepSnapshot = {
  map: MapDocument;
  shells: number;
  castleHp: number;
  cooldowns: readonly (readonly [string, number])[];
  laserBeamPhases: readonly (readonly [string, number])[];
  bubbles: readonly PrepBubble[];
};

/**
 * Headless game loop: waves, auras, DoTs, movement, leaks, tower fire, economy/castle.
 */
export class GameSession {
  readonly map: MapController;
  readonly economy: EconomyController;
  readonly castle: CastleController;
  readonly waveDirector: WaveDirector;
  readonly availableDefenses: MapDocument["availableDefenses"];
  readonly tutorial: TutorialObjectives | undefined;
  private readonly tutorialCreditsByDefense = new Map<string, Map<DefenseLevel, number>>();

  private readonly enemies = new Map<string, EnemyController>();
  private defenseCooldowns = new Map<string, number>();
  private nextEnemyId = 1;
  private outcome: GameOutcome = "playing";
  private readonly matchStats: MatchStats = {
    damageDealt: 0,
    shellsSpent: 0,
    defensesBuilt: 0,
    upgrades: 0,
    bubblesFired: 0,
    shocksLanded: 0,
    enemiesDestroyed: 0,
    armorBroken: 0,
    enemiesLeaked: 0,
  };
  private pendingCombat: TowerAttackResult[] = [];
  private readonly laserBeamAccum = new Map<string, number>();
  private readonly tideheartHits = new Map<string, WeakMap<EnemyController, number>>();
  private bubbleProjectiles: BubbleProjectileState[] = [];
  private readonly bubbleShotgunAims = new Map<string, GridPos>();
  private bubblePopFx: BubblePopFx[] = [];
  private bubbleColumnFxEvents: BubbleColumnFxEvent[] = [];
  private nextBubbleColumnFxSeed = 1;
  private cannonProjectiles: CannonProjectileState[] = [];
  private readonly defensePops = new Map<string, number>();
  private killShellPops: EnemyKill[] = [];

  constructor(
    private readonly doc: MapDocument,
    economy?: Partial<EconomyInitialState>,
  ) {
    this.map = new MapController(doc);
    this.availableDefenses = doc.availableDefenses;
    if (doc.tutorialObjectives?.length) this.tutorial = new TutorialObjectives(doc.tutorialObjectives);
    this.economy = new EconomyController({
      shells:
        economy?.shells ?? doc.startingShells ?? MVP_STARTING_SHELLS,
      totalShellsEarned: economy?.totalShellsEarned ?? 0,
    });
    this.castle = new CastleController(this.map.castle.hp);
    this.waveDirector = new WaveDirector(this.map, {
      spawnEnemy: (e) => {
        e.onDamageApplied = this.recordDamage;
        this.enemies.set(e.id, e);
        const from = e.getGridPosition();
        this.bubbleColumnFxEvents.push({
          preset: "bubble_shotgun_muzzle",
          seed: (this.nextBubbleColumnFxSeed++ * 0x9e3779b9) >>> 0,
          from,
          axis: "world_up",
          splash: false,
        });
      },
      assignEnemyId: () => `enemy_${this.nextEnemyId++}`,
      onWaveStarted: (wave) => this.economy.beginWave(wave),
    });
  }

  snapshotWavePrep(): WavePrepSnapshot | undefined {
    if (this.outcome !== "playing" || this.waveDirector.getPhase() !== "prep") return;
    const tutorial = this.tutorial;
    if (tutorial && !this.getTutorialBuildTarget()) return;
    const wave = this.map.getWaves()[this.waveDirector.getWaveIndex()];
    if (!wave) return;
    const defenses = this.map.snapshotDefenses();
    return {
      map: {
        ...this.doc,
        defenses,
        waves: [wave],
        tutorialObjectives: tutorial?.objectives.filter((objective) => !tutorial.isDone(objective)),
      },
      shells: this.economy.getShells(),
      castleHp: this.castle.getCurrentHp(),
      cooldowns: defenses.map(({ id }) => [id, this.getDefenseCooldownRemaining(id)]),
      laserBeamPhases: [...this.laserBeamAccum],
      // Cannon bolts target enemies from the finished wave only. Bubbles can hit new arrivals.
      bubbles: this.bubbleProjectiles.map(({ guardedRazoreels, ...bubble }) => bubble),
    };
  }

  static fromWavePrepSnapshot(snapshot: WavePrepSnapshot): GameSession {
    const session = new GameSession(snapshot.map, { shells: snapshot.shells });
    session.castle.applyDamage(session.castle.maxHp - snapshot.castleHp);
    for (const [id, cooldown] of snapshot.cooldowns) session.defenseCooldowns.set(id, cooldown);
    for (const [id, phase] of snapshot.laserBeamPhases) session.laserBeamAccum.set(id, phase);
    const guardsByVolley = new Map<number | undefined, WeakSet<EnemyController>>();
    session.bubbleProjectiles = snapshot.bubbles.map((bubble) => {
      // Past enemies are gone. Pellets still share guard tracking for new enemies.
      let guardedRazoreels = guardsByVolley.get(bubble.volleyId);
      if (!guardedRazoreels) {
        guardedRazoreels = new WeakSet();
        guardsByVolley.set(bubble.volleyId, guardedRazoreels);
      }
      return { ...bubble, guardedRazoreels };
    });
    return session;
  }

  private targetingCtx(): TargetingContext {
    const c = this.map.castle.position;
    return { castlePosition: [c[0], c[1]] };
  }

  private combatCtx(): CombatResolveContext {
    return {
      enemies: this.enemies,
      economy: this.economy,
      targeting: this.targetingCtx(),
      onDefensePop: (defenseId, count) => {
        const prev = this.defensePops.get(defenseId) ?? 0;
        this.defensePops.set(defenseId, prev + count);
      },
      onKillShell: (pop, enemy) => this.recordKill(pop, enemy),
    };
  }

  /** Enemies this defense removed from the board (direct fire paths; excludes auras / bubbles). */
  getDefensePops(defenseId: string): number {
    return this.defensePops.get(defenseId) ?? 0;
  }

  getOutcome(): GameOutcome {
    return this.outcome;
  }

  getMatchStats(): Readonly<MatchStats> {
    return { ...this.matchStats };
  }

  hasFailedTutorial(): boolean {
    return this.outcome === "lose" && this.waveDirector.getPhase() === "completed" &&
      (this.tutorial?.remaining ?? 0) > 0;
  }

  getDueTutorialObjective(): TutorialObjective | undefined {
    if (!this.tutorial || this.outcome !== "playing") return;
    const wave = this.map.getWaves()[this.waveDirector.getWaveIndex()];
    return wave ? this.tutorial.due(wave.wave) : undefined;
  }

  getTutorialBuildTarget(): TutorialObjective | undefined {
    const objective = this.getDueTutorialObjective();
    if (objective?.action === "build") return objective;
    if (objective?.action === "upgrade" && !this.map.getDefenseAt(objective.position)) return objective;
  }

  canPlaceDefense(type: DefenseTypeKey, position: GridPos): boolean {
    if (this.outcome !== "playing") return false;
    if (this.availableDefenses && !this.availableDefenses.includes(type)) return false;
    if (!this.map.isLegalTowerTile(position) || this.map.getDefenseAt(position)) return false;
    if (!this.tutorial) return true;
    const target = this.getTutorialBuildTarget();
    return target !== undefined && this.tutorial.matches(target, type, position);
  }

  isTutorialUpgradeLocked(defense: DefenseSnapshot): boolean {
    if (!this.tutorial?.remaining) return false;
    const objective = this.getDueTutorialObjective();
    return objective?.action !== "upgrade" ||
      !this.tutorial.matches(objective, defense.type, defense.position) ||
      defense.level >= objective.level;
  }

  getEnemies(): ReadonlyMap<string, EnemyController> {
    return this.enemies;
  }

  /** Accumulated bonus for the next hit on each living enemy this Tideheart has hit. */
  getTideheartTargetBonuses(defenseId: string): TideheartTargetBonus[] {
    const hitsByEnemy = this.tideheartHits.get(defenseId);
    if (!hitsByEnemy) return [];

    const bonuses: TideheartTargetBonus[] = [];
    for (const enemy of this.enemies.values()) {
      const hits = hitsByEnemy.get(enemy);
      if (hits === undefined || !enemy.isAlive()) continue;
      bonuses.push({
        enemyId: enemy.id,
        enemyType: enemy.enemyType,
        damageBonus: tideheartDamageBonusForHits(hits),
      });
    }
    return bonuses;
  }

  getLivingEnemyCount(): number {
    return [...this.enemies.values()].filter((e) => e.isAlive()).length;
  }

  getDefenseCooldownRemaining(defenseId: string): number {
    return Math.max(0, this.defenseCooldowns.get(defenseId) ?? 0);
  }

  consumeCombatEvents(): TowerAttackResult[] {
    const out = this.pendingCombat;
    this.pendingCombat = [];
    return out;
  }

  /** Simulated bubble positions for 3D visuals (read-only; mutated next tick). */
  getBubbleProjectiles(): readonly BubbleProjectileState[] {
    return this.bubbleProjectiles;
  }

  getBubbleShotgunAim(defenseId: string): GridPos | undefined {
    return this.bubbleShotgunAims.get(defenseId);
  }

  /** Current Cannon water bolts for render (read-only; mutated next tick). */
  getCannonProjectiles(): readonly CannonProjectileState[] {
    return this.cannonProjectiles;
  }

  /** Impact bursts from this tick’s bubble contacts; clears when consumed. */
  consumeBubblePopFx(): BubblePopFx[] {
    if (this.bubblePopFx.length === 0) return [];
    const out = this.bubblePopFx.slice();
    this.bubblePopFx.length = 0;
    return out;
  }

  /** Bubble column VFX requests (muzzle / impact); clears when consumed. */
  consumeBubbleColumnFxEvents(): BubbleColumnFxEvent[] {
    if (this.bubbleColumnFxEvents.length === 0) return [];
    const out = this.bubbleColumnFxEvents.slice();
    this.bubbleColumnFxEvents.length = 0;
    return out;
  }

  /** Enemy deaths and their loot for the render layer. Drained on read. */
  consumeKillShellPops(): EnemyKill[] {
    if (this.killShellPops.length === 0) return [];
    const out = this.killShellPops.slice();
    this.killShellPops.length = 0;
    return out;
  }

  private readonly recordDamage = (damage: number, armorBroken: boolean): void => {
    this.matchStats.damageDealt += damage;
    if (armorBroken) this.matchStats.armorBroken++;
  };

  private recordKill(pop: KillShellPop, enemy: EnemyController): void {
    this.matchStats.enemiesDestroyed++;
    this.killShellPops.push({
      ...pop,
      enemyId: enemy.id,
      enemyType: enemy.enemyType,
      ...(enemy.variant !== "standard" ? { variant: enemy.variant } : {}),
      ...(enemy.maxArmorHp > 0 ? { armored: true } : {}),
      direction: enemy.getPathTangentGrid(),
    });
  }

  getDefenseBuildCost(type: DefenseTypeKey, position: GridPos): number {
    return this.tutorialAdjustedCost("build", type, position, buildCostL1(type));
  }

  getDefenseUpgradeCost(defense: DefenseSnapshot): number | null {
    const cost = DefenseController.upgradeShellCost(defense.level, buildCostL1(defense.type));
    return cost === null ? null : this.tutorialAdjustedCost("upgrade", defense.type, defense.position, cost);
  }

  getDefenseSalvageValue(defense: DefenseSnapshot): number {
    let credit = 0;
    for (const amount of this.tutorialCreditsByDefense.get(defense.id)?.values() ?? []) credit += amount;
    return salvageShellsForDefense(defense, credit);
  }

  private tutorialAdjustedCost(
    action: "build" | "upgrade",
    type: DefenseTypeKey,
    position: GridPos,
    cost: number,
  ): number {
    const objective = this.getDueTutorialObjective();
    if (!objective || !this.tutorial?.matches(objective, type, position)) return cost;
    // An upgrade objective can also cover replacing its missing tower.
    if (action === "upgrade" && objective.action !== "upgrade") return cost;
    return Math.min(cost, this.economy.getShells());
  }

  private recordTutorialCredit(defense: DefenseSnapshot, credit: number): void {
    if (credit <= 0) return;
    let credits = this.tutorialCreditsByDefense.get(defense.id);
    if (!credits) {
      credits = new Map();
      this.tutorialCreditsByDefense.set(defense.id, credits);
    }
    credits.set(defense.level, credit);
  }

  tryPurchaseDefenseL1(
    type: DefenseTypeKey,
    defenseId: string,
    position: GridPos,
  ): boolean {
    if (!this.canPlaceDefense(type, position)) return false;
    const cost = this.getDefenseBuildCost(type, position);
    if (!this.economy.trySpend(cost)) return false;
    const defense = {
      id: defenseId,
      type,
      position,
      level: 1 as const,
      targetMode: "first" as const,
    };
    if (!this.map.placeDefense(defense)) {
      this.economy.refund(cost);
      return false;
    }
    this.matchStats.shellsSpent += cost;
    this.matchStats.defensesBuilt++;
    this.recordTutorialCredit(defense, buildCostL1(type) - cost);
    this.tutorial?.record("build", defense);
    return true;
  }

  tryPurchaseArcSpineL1(defenseId: string, position: GridPos): boolean {
    return this.tryPurchaseDefenseL1("arc_spine", defenseId, position);
  }

  /**
   * Spend shells and raise tier (uses {@link DefenseController.upgradeShellCost} × L1 build cost).
   */
  tryUpgradeDefense(defenseId: string): boolean {
    if (this.outcome !== "playing") return false;
    const before = this.map.getDefenses().find((d) => d.id === defenseId);
    if (!before || before.level >= 3 || this.isTutorialUpgradeLocked(before)) return false;
    const normalCost = DefenseController.upgradeShellCost(before.level, buildCostL1(before.type));
    const cost = this.getDefenseUpgradeCost(before);
    if (normalCost === null || cost === null || !this.economy.trySpend(cost)) return false;
    if (!this.map.tryIncrementDefenseLevel(defenseId)) {
      this.economy.refund(cost);
      return false;
    }
    this.matchStats.shellsSpent += cost;
    this.matchStats.upgrades++;
    const after = this.map.getDefenses().find((d) => d.id === defenseId)!;
    this.recordTutorialCredit(after, normalCost - cost);
    this.defenseCooldowns.set(
      defenseId,
      fireIntervalFor(after.type, after.level),
    );
    if (after.type === "tideheart_laser") {
      this.laserBeamAccum.set(defenseId, 0);
    }
    this.tutorial?.record("upgrade", after);
    return true;
  }

  tryDowngradeDefense(defenseId: string): boolean {
    if (this.outcome !== "playing") return false;
    const before = this.map.getDefenses().find((d) => d.id === defenseId);
    if (!before || before.level <= 1) return false;
    const refundAmt = downgradeRefundForLevel(before.type, before.level);
    if (refundAmt === null) return false;
    const level = before.level;
    const credits = this.tutorialCreditsByDefense.get(defenseId);
    if (!this.map.tryDecrementDefenseLevel(defenseId)) return false;
    this.economy.refund(refundAmt - (credits?.get(level) ?? 0));
    credits?.delete(level);
    const after = this.map.getDefenses().find((d) => d.id === defenseId)!;
    this.defenseCooldowns.set(
      defenseId,
      fireIntervalFor(after.type, after.level),
    );
    if (after.type === "tideheart_laser") {
      this.laserBeamAccum.set(defenseId, 0);
    }
    return true;
  }

  trySalvageDefense(defenseId: string): boolean {
    if (this.outcome !== "playing") return false;
    const before = this.map.getDefenses().find((d) => d.id === defenseId);
    if (!before) return false;
    const salvage = this.getDefenseSalvageValue(before);
    if (!this.map.removeDefense(defenseId)) return false;
    this.economy.refund(salvage);
    this.tutorialCreditsByDefense.delete(defenseId);
    this.defenseCooldowns.delete(defenseId);
    this.laserBeamAccum.delete(defenseId);
    this.tideheartHits.delete(defenseId);
    for (let i = this.cannonProjectiles.length - 1; i >= 0; i--) {
      if (this.cannonProjectiles[i]!.defenseId === defenseId) {
        this.cannonProjectiles.splice(i, 1);
      }
    }
    return true;
  }

  /**
   * Move a placed defense by one tile (same rules as build cells). Fails if blocked.
   * Resets fire cooldown (and Tideheart beam accum) like a reposition.
   */
  tryMoveDefenseStep(defenseId: string, step: DefenseMoveStep): boolean {
    if (this.outcome !== "playing" || this.tutorial) return false;
    const d = this.map.getDefenses().find((x) => x.id === defenseId);
    if (!d) return false;
    const [gx, gz] = d.position;
    let ngx = gx;
    let ngz = gz;
    switch (step) {
      case "up":
        ngz -= 1;
        break;
      case "down":
        ngz += 1;
        break;
      case "left":
        ngx -= 1;
        break;
      case "right":
        ngx += 1;
        break;
      default:
        return false;
    }
    const position: GridPos = [ngx, ngz];
    if (!this.map.tryMoveDefenseTo(defenseId, position)) return false;
    const after = this.map.getDefenses().find((x) => x.id === defenseId)!;
    this.defenseCooldowns.set(
      defenseId,
      fireIntervalFor(after.type, after.level),
    );
    if (after.type === "tideheart_laser") {
      this.laserBeamAccum.set(defenseId, 0);
    }
    return true;
  }

  /**
   * Advance targeting priority for this tower (first → last → … → closest → first).
   */
  cycleDefenseTargetMode(defenseId: string): boolean {
    if (this.outcome !== "playing") return false;
    const d = this.map.getDefenses().find((x) => x.id === defenseId);
    if (!d) return false;
    const next: TargetMode = cycleTargetMode(d.targetMode);
    return this.map.trySetDefenseTargetMode(defenseId, next);
  }

  startWaveEarly(): void {
    if (this.outcome !== "playing") return;
    if (this.waveDirector.getPhase() !== "prep") return;
    this.waveDirector.skipPrep();
    this.waveDirector.tick(1e-9);
  }

  getTideDisplayNumber(): number {
    return this.waveDirector.getWaveIndex() + 1;
  }

  /**
   * Wave HUD state: first-tide prep vs later preps, release progress vs spawn-complete.
   */
  getWaveFeedbackState(): WaveFeedbackUiState {
    const phase = this.waveDirector.getPhase();
    if (phase === "completed") return "all_complete";
    if (phase === "prep") {
      return this.waveDirector.getWaveIndex() === 0 ? "not_started" : "preparation";
    }
    const frac = this.waveDirector.getWaveSpawnReleaseFraction();
    return frac >= 1 ? "passed" : "started";
  }

  tick(deltaSeconds: number): void {
    if (this.outcome !== "playing" || deltaSeconds <= 0) return;

    this.waveDirector.tick(deltaSeconds);

    applyAurasFromDefenses(
      this.enemies,
      this.map.getDefenses(),
      deltaSeconds,
    );

    for (const enemy of [...this.enemies.values()]) {
      if (!enemy.isAlive()) continue;
      enemy.tickDamageOverTime(deltaSeconds, (e, amt) => {
        e.applyDamage(amt);
      });
    }
    this.collectDeadEnemies();

    for (const enemy of [...this.enemies.values()]) {
      if (!enemy.isAlive()) {
        this.enemies.delete(enemy.id);
        continue;
      }
      enemy.tickMovement(deltaSeconds);
      if (enemy.getPathProgress() >= 1) {
        const base = ENEMY_LEAK_DAMAGE[enemy.enemyType];
        const armorMult = enemy.maxArmorHp > 0 ? ARMORED_ENEMY_LEAK_DAMAGE_MULT : 1;
        const damage = base * ENEMY_GLOBAL_STRENGTH_MULT * armorMult *
          enemy.getCitadelLeakMultiplier();
        this.castle.applyDamage(Math.max(0, Math.floor(damage)));
        this.matchStats.enemiesLeaked++;
        this.enemies.delete(enemy.id);
      }
    }

    if (this.castle.isDestroyed()) {
      this.outcome = "lose";
      return;
    }

    tickBubbleProjectiles(
      this.bubbleProjectiles,
      deltaSeconds,
      this.enemies,
      this.economy,
      this.bubblePopFx,
      this.bubbleColumnFxEvents,
      (pop, enemy) => this.recordKill(pop, enemy),
    );
    this.tickTideheartLasers(deltaSeconds);
    this.tickMainDefenses(deltaSeconds);
    simulateCannonProjectiles(
      this.cannonProjectiles,
      deltaSeconds,
      this.combatCtx(),
      (defenseId) =>
        this.map.getDefenses().find((d) => d.id === defenseId),
      (r) => {
        this.pendingCombat.push(r);
      },
    );

    this.waveDirector.tryAdvanceWaveIfCleared(this.getLivingEnemyCount());

    if (this.castle.isDestroyed()) {
      this.outcome = "lose";
      return;
    }
    if (this.waveDirector.getPhase() === "completed") {
      this.outcome = this.tutorial?.remaining ? "lose" : "win";
    }
  }

  private collectDeadEnemies(): void {
    for (const e of [...this.enemies.values()]) {
      if (!e.isAlive()) {
        const pos = e.getGridPosition();
        const shells = this.economy.earnKillReward();
        this.recordKill({ gx: pos[0], gz: pos[1], shells }, e);
        this.enemies.delete(e.id);
      }
    }
  }

  private tickTideheartLasers(dt: number): void {
    const targ = this.targetingCtx();
    for (const snap of this.map.getDefenses()) {
      if (snap.type !== "tideheart_laser") continue;
      let acc = this.laserBeamAccum.get(snap.id) ?? 0;
      acc += dt;
      const interval = FIRE_COOLDOWN_SEC.tideheart_laser[snap.level];
      const baseDamage = DIRECT_DAMAGE.tideheart_laser[snap.level];
      let hitsByEnemy = this.tideheartHits.get(snap.id);
      if (!hitsByEnemy) {
        hitsByEnemy = new WeakMap();
        this.tideheartHits.set(snap.id, hitsByEnemy);
      }
      const beamCount =
        snap.level === 1 ? 1 : snap.level === 2 ? 2 : 3;
      const defense = new DefenseController(snap);
      const range = attackRangeTiles(snap.type, snap.level);
      const hits: TowerAttackResult["hits"] = [];
      let lastVolleyStart = 0;
      let cooldown = this.getDefenseCooldownRemaining(snap.id) - dt;

      while (acc >= interval) {
        acc -= interval;
        const living = [...this.enemies.values()].filter((e) => e.isAlive());
        if (living.length === 0) continue;
        const targets = TargetingSystem.selectTargetsUnique(
          defense,
          living,
          snap.targetMode,
          { maxAttackRangeTiles: range },
          targ,
          beamCount,
        );
        const firstHit = hits.length;
        for (const t of targets) {
          if (!t.isAlive()) continue;
          const priorHits = hitsByEnemy.get(t) ?? 0;
          const dealt = damageAfterArmorEffective(t, baseDamage) *
            (1 + tideheartDamageBonusForHits(priorHits));
          t.applyDamage(dealt);
          hitsByEnemy.set(t, priorHits + 1);
          if (!t.isAlive()) {
            const prev = this.defensePops.get(snap.id) ?? 0;
            this.defensePops.set(snap.id, prev + 1);
          }
          hits.push({
            enemyId: t.id,
            damage: dealt,
            position: [...t.getGridPosition()] as GridPos,
          });
        }
        if (hits.length > firstHit) {
          lastVolleyStart = firstHit;
          cooldown = interval - acc;
        }
        this.collectDeadEnemies();
      }

      this.laserBeamAccum.set(snap.id, acc);
      this.defenseCooldowns.set(snap.id, Math.max(0, cooldown));
      if (hits.length > 0) {
        this.pendingCombat.push({
          defenseId: snap.id,
          hits,
          tideheartBeamHits: hits.slice(lastVolleyStart),
        });
      }
    }
  }

  private tickMainDefenses(dt: number): void {
    const ctx = this.targetingCtx();
    this.bubbleShotgunAims.clear();
    for (const snap of this.map.getDefenses()) {
      if (
        snap.type === "tideheart_laser" ||
        snap.type === "vibration_zone" ||
        snap.type === "ink_veil"
      ) {
        continue;
      }

      let cd = this.defenseCooldowns.get(snap.id) ?? 0;
      cd -= dt;
      if (snap.type === "bubble_shotgun") {
        const range = attackRangeTiles(snap.type, snap.level);
        const defense = new DefenseController(snap);
        const target = TargetingSystem.selectTarget(
          defense,
          [...this.enemies.values()],
          snap.targetMode,
          { maxAttackRangeTiles: range },
          ctx,
        );
        const aim = target?.getGridPosition();
        if (aim) this.bubbleShotgunAims.set(snap.id, aim);
        if (cd > 0) {
          this.defenseCooldowns.set(snap.id, cd);
        } else if (aim) {
          const seed = (this.nextBubbleColumnFxSeed++ * 0x9e3779b9) >>> 0;
          const volley = spawnBubbleVolley(snap.position, aim, snap.level, seed);
          this.bubbleProjectiles.push(...volley);
          this.matchStats.bubblesFired += volley.length;
          this.bubbleColumnFxEvents.push({
            preset: "bubble_shotgun_muzzle",
            seed,
            defenseId: snap.id,
            from: snap.position,
            to: aim,
            axis: "segment",
            splash: false,
          });
          this.defenseCooldowns.set(
            snap.id,
            fireIntervalFor(snap.type, snap.level),
          );
        }
        continue;
      }

      if (cd > 0) {
        this.defenseCooldowns.set(snap.id, cd);
        continue;
      }

      if (snap.type === "current_cannon") {
        const cannonAlive = [...this.enemies.values()].filter((e) =>
          e.isAlive(),
        );
        const defense = new DefenseController(snap);
        const cannonRange = attackRangeTiles(snap.type, snap.level);
        const aimTarget = TargetingSystem.selectTarget(
          defense,
          cannonAlive,
          snap.targetMode,
          { maxAttackRangeTiles: cannonRange },
          ctx,
        );
        if (aimTarget) {
          this.cannonProjectiles.push(
            spawnCannonProjectile(
              snap.position,
              aimTarget.id,
              snap.level,
              snap.id,
            ),
          );
          this.defenseCooldowns.set(
            snap.id,
            fireIntervalFor(snap.type, snap.level),
          );
        }
        continue;
      }

      const result = DamageResolver.resolveTowerAttack(snap, this.combatCtx());
      if (result) {
        if (snap.type === "arc_spine") this.matchStats.shocksLanded += result.hits.length;
        this.pendingCombat.push(result);
        this.defenseCooldowns.set(
          snap.id,
          fireIntervalFor(snap.type, snap.level),
        );
      }
    }
  }
}
