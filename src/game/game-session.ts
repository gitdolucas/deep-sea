import type { MapDocument } from "./map-types.js";
import { MapController, type TowerTileBlockReason } from "./map-controller.js";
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
import { SUPPLY_CARDS, isInSupplyArea, type AreaSupplyCardId, type FrozenGround, type SupplyCardId, type SupplyCardImpact } from "./supply-cards.js";
import type { DefenseLevel, DefenseSnapshot, DefenseTypeKey, EnemyTypeKey, GridPos, TargetMode } from "./types.js";
import { applyAurasFromDefenses } from "./aura-system.js";
import { vibrationWavesInTick } from "./vibration-pulses.js";
import {
  CANNON_FIELD_FADE_SEC,
  DIRECT_DAMAGE,
  FIRE_COOLDOWN_SEC,
  attackRangeTiles,
  tideheartDamageBonusForHits,
} from "./combat-balance.js";
import { cannonFieldRemaining, type CannonFieldState } from "./cannon-field.js";
import { damageAfterArmorEffective } from "./combat-damage.js";
import {
  TargetingSystem,
  cycleTargetMode,
  type TargetingContext,
} from "./targeting-system.js";
import { BubbleBurst, bubbleTargetPitch, DEFAULT_BUBBLE_ATTACK_MODE, type BubbleAttackMode, type BubbleBurstShot } from "./bubble-burst.js";
import type { BubbleColumnFxEvent } from "./bubble-column-fx-events.js";
import type { EnemyKill, KillShellPop } from "./kill-shell-pop.js";
import type { WaveFeedbackUiState } from "./wave-types.js";
import { TutorialObjectives, type TutorialObjective } from "./tutorial-objectives.js";
import { TUTORIAL_SPELLS } from "./tutorial-spells.js";
import { tutorialBudgetBlocked, tutorialShellReserve, type TutorialBudgetAction, type TutorialShellReserve } from "./tutorial-budget.js";
import {
  spawnBubbleVolley,
  spawnBubbleShot,
  tickBubbleProjectiles,
  type BubblePopFx,
  type BubbleProjectileState,
} from "./bubble-projectiles.js";
import {
  aimCannonAt,
  simulateCannonProjectiles,
  spawnCannonProjectile,
  type CannonProjectileState,
} from "./cannon-projectiles.js";

export type GameOutcome = "playing" | "win" | "lose";

export type DefenseAction = Pick<DefenseSnapshot, "type" | "position" | "level"> & {
  action: "place" | "upgrade";
};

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

type SupplyTargets = { defenses: readonly DefenseSnapshot[] } | { enemies: readonly EnemyController[] };

/** One orthogonal step when repositioning a defense from the focus UI (grid / map axes). */
export type DefenseMoveStep = "up" | "down" | "left" | "right";

export type DefensePlacementBlockReason = TowerTileBlockReason | "occupied" | "unavailable" | "tutorial" | "ended";

type PrepBubble = Omit<BubbleProjectileState, "guardedRazoreels">;
export type WavePrepSnapshot = {
  map: MapDocument;
  bubbleAttackMode: BubbleAttackMode;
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
  private readonly creditsByDefense = new Map<string, Map<DefenseLevel, number>>();

  private readonly enemies = new Map<string, EnemyController>();
  private vibrationElapsedSec = 0;
  private defenseCooldowns = new Map<string, number>();
  private nextEnemyId = 1;
  private outcome: GameOutcome = "playing";
  private readonly defenseActions: DefenseAction[] = [];
  private supplyCardImpacts: SupplyCardImpact[] = [];
  private frozenGround?: FrozenGround;
  private spellCast = false;
  private tutorialSpellUnlocked = false;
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
  private armorFeedback = { hits: 0, breaks: 0 };
  private readonly laserBeamAccum = new Map<string, number>();
  private readonly tideheartHits = new Map<string, WeakMap<EnemyController, number>>();
  private bubbleProjectiles: BubbleProjectileState[] = [];
  private readonly bubbleBursts = new Map<string, BubbleBurst>();
  private readonly bubbleShotgunPitches = new Map<string, number>();
  private readonly bubbleShotgunAims = new Map<string, GridPos>();
  private readonly cannonAims = new Map<string, GridPos>();
  private bubblePopFx: BubblePopFx[] = [];
  private bubbleColumnFxEvents: BubbleColumnFxEvent[] = [];
  private nextBubbleColumnFxSeed = 1;
  private cannonProjectiles: CannonProjectileState[] = [];
  private readonly cannonFields: CannonFieldState[] = [];
  private readonly defensePops = new Map<string, number>();
  private killShellPops: EnemyKill[] = [];

  constructor(
    private readonly doc: MapDocument,
    economy?: Partial<EconomyInitialState>,
    entranceSeconds?: Readonly<Partial<Record<EnemyTypeKey, number>>>,
    readonly bubbleAttackMode: BubbleAttackMode = DEFAULT_BUBBLE_ATTACK_MODE,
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
      },
      onEnemyEntrance: (from) => {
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
    }, entranceSeconds);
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
      bubbleAttackMode: this.bubbleAttackMode,
      shells: this.economy.getShells(),
      castleHp: this.castle.getCurrentHp(),
      cooldowns: defenses.map(({ id }) => [id, this.getDefenseCooldownRemaining(id)]),
      laserBeamPhases: [...this.laserBeamAccum],
      // Cannon bolts target enemies from the finished wave only. Bubbles can hit new arrivals.
      bubbles: this.bubbleProjectiles.map(({ guardedRazoreels, ...bubble }) => bubble),
    };
  }

  static fromWavePrepSnapshot(snapshot: WavePrepSnapshot): GameSession {
    const session = new GameSession(snapshot.map, { shells: snapshot.shells }, undefined, snapshot.bubbleAttackMode);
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
    return { castlePosition: [c[0], c[1]], terrain: this.map.terrain };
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

  getDefenseActions(): readonly DefenseAction[] {
    return this.defenseActions;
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
    return this.getDefensePlacementBlockReason(type, position) === null;
  }

  getDefensePlacementBlockReason(type: DefenseTypeKey, position: GridPos): DefensePlacementBlockReason | null {
    if (this.outcome !== "playing") return "ended";
    if (type === "ink_veil" || (this.availableDefenses && !this.availableDefenses.includes(type))) return "unavailable";
    const tileBlock = this.map.getTowerTileBlockReason(position);
    if (tileBlock) return tileBlock;
    if (this.map.getDefenseAt(position)) return "occupied";
    if (!this.tutorial) return null;
    if (!this.getDueTutorialObjective()) {
      const reserved = this.tutorial.objectives.find((objective) => !this.tutorial!.isDone(objective) &&
        objective.action === "build" && objective.position[0] === position[0] && objective.position[1] === position[1]);
      return reserved && reserved.defense !== type ? "tutorial" : null;
    }
    const target = this.getTutorialBuildTarget();
    return target && this.tutorial.matches(target, type, position) ? null : "tutorial";
  }

  isTutorialUpgradeLocked(defense: DefenseSnapshot): boolean {
    if (!this.tutorial?.remaining) return false;
    const objective = this.getDueTutorialObjective();
    if (!objective) {
      const firstUpgrade = this.tutorial.objectives.find((step) => step.action === "upgrade");
      const wave = this.map.getWaves()[this.waveDirector.getWaveIndex()]?.wave ?? 0;
      return firstUpgrade !== undefined && wave < firstUpgrade.wave;
    }
    return objective.action !== "upgrade" ||
      !this.tutorial.matches(objective, defense.type, defense.position) ||
      defense.level >= objective.level;
  }

  getEnemies(): ReadonlyMap<string, EnemyController> {
    return this.enemies;
  }

  getTutorialSpell(): SupplyCardId | undefined {
    return this.tutorial ? TUTORIAL_SPELLS[this.map.id]?.card : undefined;
  }

  isTutorialSpellUnlocked(): boolean { return this.tutorialSpellUnlocked; }

  /** Unlock only at a teachable moment, never based on inventory or shell balance. */
  unlockTutorialSpellIfReady(): boolean {
    const lesson = this.tutorial && TUTORIAL_SPELLS[this.map.id];
    const wave = this.map.getWaves()[this.waveDirector.getWaveIndex()]?.wave;
    if (!lesson || this.tutorialSpellUnlocked || this.outcome !== "playing" || !wave || wave < lesson.wave) return false;
    const enemies = [...this.enemies.values()].filter((enemy) => enemy.isAlive());
    const ready = lesson.card === "freeze" ? enemies.length > 0
      : lesson.card === "armorBreak" ? enemies.some((enemy) => enemy.armorHp > 0)
      : lesson.card === "defenseBoost" ? this.map.getDefenses().some((defense) => defense.level < 3)
      : lesson.card === "citadelRepair" ? !this.castle.isDestroyed() && this.castle.getCurrentHp() < this.castle.maxHp
      : true;
    if (!ready) return false;
    this.tutorialSpellUnlocked = true;
    return true;
  }

  getSpellCastCost(card: SupplyCardId): number {
    return this.tutorial && this.getTutorialSpell() === card ? 0 : SUPPLY_CARDS[card].castCost;
  }

  private spellAllowed(card: SupplyCardId): boolean {
    return !this.tutorial || (this.tutorialSpellUnlocked && this.getTutorialSpell() === card);
  }

  hasCastSpell(): boolean {
    return this.spellCast;
  }

  tryCastSpell(card: SupplyCardId, center?: GridPos): number {
    if (this.spellCast || this.outcome !== "playing" || !this.spellAllowed(card)) return 0;
    const valid = card === "citadelRepair" ? this.canUseRepairSupplyCard() :
      center !== undefined && this.canUseAreaSupplyCard(card, center);
    const castCost = this.getSpellCastCost(card);
    if (!valid || !this.economy.trySpend(castCost)) return 0;

    const affected = card === "citadelRepair" ? this.useRepairSupplyCard() : this.useAreaSupplyCard(card, center!);
    if (affected === 0) {
      this.economy.refund(castCost);
      return 0;
    }
    this.spellCast = true;
    this.matchStats.shellsSpent += castCost;
    return affected;
  }

  /** Simulation clock shared by the gong animation and its expanding waves. */
  getVibrationElapsedSec(): number {
    return this.vibrationElapsedSec;
  }

  canUseAreaSupplyCard(card: AreaSupplyCardId, center: GridPos): boolean {
    const targets = this.getAreaSupplyTargets(card, center);
    return targets !== undefined && ("defenses" in targets ? targets.defenses.length : targets.enemies.length) > 0;
  }

  useAreaSupplyCard(card: AreaSupplyCardId, center: GridPos): number {
    const targets = this.getAreaSupplyTargets(card, center);
    if (!targets) return 0;
    const targetIds: string[] = [];
    if ("defenses" in targets) {
      for (const { id } of targets.defenses) {
        if (this.upgradeDefense(id, true)) targetIds.push(id);
      }
    } else {
      for (const enemy of targets.enemies) {
        if (card === "armorBreak") enemy.applyDamage(enemy.armorHp);
        else enemy.freeze(SUPPLY_CARDS.freeze.seconds);
        targetIds.push(enemy.id);
      }
    }
    if (targetIds.length) {
      if (card === "freeze") this.frozenGround = { center, remainingSec: SUPPLY_CARDS.freeze.seconds };
      this.supplyCardImpacts.push({ card, center, targetIds });
    }
    return targetIds.length;
  }

  getAreaSupplyTargets(card: AreaSupplyCardId, center: GridPos): SupplyTargets | undefined {
    if (this.outcome !== "playing" || !this.spellAllowed(card) || !this.map.positionInBounds(center)) return;
    const inRange = (pos: GridPos) => isInSupplyArea(center, pos);
    if (card === "defenseBoost") {
      return { defenses: this.map.getDefenses().filter((defense) => defense.level < 3 && inRange(defense.position)) };
    }
    return {
      enemies: [...this.enemies.values()].filter((enemy) => enemy.isAlive() &&
        (card !== "armorBreak" || enemy.armorHp > 0) && inRange(enemy.getGridPosition())),
    };
  }

  getFrozenGround(): Readonly<FrozenGround> | undefined {
    return this.outcome === "playing" ? this.frozenGround : undefined;
  }

  canUseRepairSupplyCard(): boolean {
    return this.outcome === "playing" && this.spellAllowed("citadelRepair") && !this.castle.isDestroyed() &&
      this.castle.getCurrentHp() < this.castle.maxHp;
  }

  useRepairSupplyCard(): number {
    if (!this.canUseRepairSupplyCard()) return 0;
    const before = this.castle.getCurrentHp();
    this.castle.heal(SUPPLY_CARDS.citadelRepair.healHp);
    const after = this.castle.getCurrentHp();
    if (after > before) this.supplyCardImpacts.push({ card: "citadelRepair", before, after });
    return after - before;
  }

  consumeSupplyCardImpacts(): SupplyCardImpact[] {
    if (this.supplyCardImpacts.length === 0) return this.supplyCardImpacts;
    const impacts = this.supplyCardImpacts;
    this.supplyCardImpacts = [];
    return impacts;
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

  delayDefenseFire(defenseId: string, seconds: number): void {
    this.defenseCooldowns.set(defenseId, Math.max(this.getDefenseCooldownRemaining(defenseId), seconds));
  }

  consumeCombatEvents(): TowerAttackResult[] {
    const out = this.pendingCombat;
    this.pendingCombat = [];
    return out;
  }

  /** Separate hits on intact armor from the blow that breaks it. */
  consumeArmorFeedback(): { hits: number; breaks: number } | undefined {
    const feedback = this.armorFeedback;
    if (!feedback.hits && !feedback.breaks) return;
    this.armorFeedback = { hits: 0, breaks: 0 };
    return feedback;
  }

  /** Simulated bubble positions for 3D visuals (read-only; mutated next tick). */
  getBubbleProjectiles(): readonly BubbleProjectileState[] {
    return this.bubbleProjectiles;
  }

  getBubbleShotgunAim(defenseId: string): GridPos | undefined {
    return this.bubbleShotgunAims.get(defenseId);
  }

  isBubbleBurstActive(defenseId: string): boolean {
    return this.bubbleBursts.has(defenseId);
  }

  getBubbleShotgunPitch(defenseId: string): number {
    return this.bubbleShotgunPitches.get(defenseId) ?? 0;
  }

  getCannonAim(defenseId: string): GridPos | undefined {
    return this.cannonAims.get(defenseId);
  }

  /** Current Cannon water bolts for render (read-only; mutated next tick). */
  getCannonProjectiles(): readonly CannonProjectileState[] {
    return this.cannonProjectiles;
  }

  getCannonFields(): readonly CannonFieldState[] {
    return this.cannonFields;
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

  private readonly recordDamage = (damage: number, armorBroken: boolean, armorAbsorbed: number): void => {
    this.matchStats.damageDealt += damage;
    if (armorBroken) {
      this.matchStats.armorBroken++;
      this.armorFeedback.breaks++;
    } else if (armorAbsorbed > 0) {
      this.armorFeedback.hits++;
    }
  };

  private recordKill(pop: KillShellPop, enemy: EnemyController): void {
    this.matchStats.enemiesDestroyed++;
    this.killShellPops.push({
      ...pop,
      enemyId: enemy.id,
      ...(enemy.entranceId ? { entranceId: enemy.entranceId } : {}),
      enemyType: enemy.enemyType,
      ...(enemy.variant !== "standard" ? { variant: enemy.variant } : {}),
      ...(enemy.maxArmorHp > 0 ? { armored: true } : {}),
      direction: enemy.getPathTangentGrid(),
    });
  }

  /** Shells needed for the next wave with unfinished tutorial objectives. */
  getTutorialShellReserve(action?: TutorialBudgetAction): TutorialShellReserve | undefined {
    const wave = this.map.getWaves()[this.waveDirector.getWaveIndex()]?.wave ?? 0;
    return tutorialShellReserve(this.tutorial, wave, this.map.getDefenses(), action);
  }

  private isTutorialBudgetBlocked(action: TutorialBudgetAction, cost: number): boolean {
    const due = this.getDueTutorialObjective();
    // Required actions retain their existing shortfall assistance.
    if (due && this.tutorial?.matches(due, action.defense, action.position) &&
        (action.action === "build" || due.action === "upgrade")) return false;
    return tutorialBudgetBlocked(this.economy.getShells(), cost, this.getTutorialShellReserve(), this.getTutorialShellReserve(action));
  }

  isTutorialBuildBudgetLocked(type: DefenseTypeKey, position: GridPos): boolean {
    return this.isTutorialBudgetBlocked({ action: "build", defense: type, position, level: 1 }, this.getDefenseBuildCost(type, position));
  }

  isTutorialUpgradeBudgetLocked(defense: DefenseSnapshot): boolean {
    const cost = this.getDefenseUpgradeCost(defense);
    return cost !== null && this.isTutorialBudgetBlocked({
      action: "upgrade", defense: defense.type, position: defense.position, level: (defense.level + 1) as DefenseLevel,
    }, cost);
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
    for (const amount of this.creditsByDefense.get(defense.id)?.values() ?? []) credit += amount;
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
    // Required actions retain shortfall assistance without consuming the next wave's reserve.
    if (action === "upgrade" && objective.action !== "upgrade") return cost;
    const reserve = this.getTutorialShellReserve()?.shells ?? 0;
    return Math.min(cost, Math.max(0, this.economy.getShells() - reserve));
  }

  private recordDefenseCredit(defense: DefenseSnapshot, credit: number): void {
    if (credit <= 0) return;
    let credits = this.creditsByDefense.get(defense.id);
    if (!credits) {
      credits = new Map();
      this.creditsByDefense.set(defense.id, credits);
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
    if (this.isTutorialBuildBudgetLocked(type, position) || !this.economy.trySpend(cost)) return false;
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
    this.defenseActions.push({ action: "place", type, position: [...position], level: 1 });
    this.recordDefenseCredit(defense, buildCostL1(type) - cost);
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
    return this.upgradeDefense(defenseId);
  }

  private upgradeDefense(defenseId: string, coveredByCard = false): boolean {
    if (this.outcome !== "playing") return false;
    const before = this.map.getDefenses().find((d) => d.id === defenseId);
    if (!before || before.level >= 3 || (!coveredByCard && this.isTutorialUpgradeLocked(before))) return false;
    const normalCost = DefenseController.upgradeShellCost(before.level, buildCostL1(before.type));
    const cost = coveredByCard ? 0 : this.getDefenseUpgradeCost(before);
    if (normalCost === null || cost === null || (!coveredByCard && this.isTutorialUpgradeBudgetLocked(before)) || !this.economy.trySpend(cost)) return false;
    if (!this.map.tryIncrementDefenseLevel(defenseId)) {
      this.economy.refund(cost);
      return false;
    }
    this.matchStats.shellsSpent += cost;
    this.matchStats.upgrades++;
    const after = this.map.getDefenses().find((d) => d.id === defenseId)!;
    this.defenseActions.push({ action: "upgrade", type: after.type, position: [...after.position], level: after.level });
    this.recordDefenseCredit(after, normalCost - cost);
    this.bubbleBursts.delete(defenseId);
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
    const credits = this.creditsByDefense.get(defenseId);
    if (!this.map.tryDecrementDefenseLevel(defenseId)) return false;
    this.economy.refund(refundAmt - (credits?.get(level) ?? 0));
    credits?.delete(level);
    const after = this.map.getDefenses().find((d) => d.id === defenseId)!;
    this.bubbleBursts.delete(defenseId);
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
    this.creditsByDefense.delete(defenseId);
    this.defenseCooldowns.delete(defenseId);
    this.bubbleBursts.delete(defenseId);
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
    this.bubbleBursts.delete(defenseId);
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

    this.waveDirector.tick(deltaSeconds, this.tickCombat);
  }

  private readonly tickCombat = (deltaSeconds: number): void => {
    if (this.outcome !== "playing") return;

    const defenses = this.map.getDefenses();
    const vibrationWaves = vibrationWavesInTick(defenses, this.vibrationElapsedSec, deltaSeconds, this.map.terrain);
    this.vibrationElapsedSec += deltaSeconds;
    applyAurasFromDefenses(
      this.enemies,
      defenses,
      deltaSeconds,
      this.map.terrain,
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
      enemy.tickMovement(deltaSeconds, this.cannonFields, this.frozenGround, vibrationWaves);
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

    if (this.frozenGround) {
      this.frozenGround.remainingSec -= deltaSeconds;
      if (this.frozenGround.remainingSec <= 1e-8) this.frozenGround = undefined;
    }

    for (let i = this.cannonFields.length - 1; i >= 0; i--) {
      const field = this.cannonFields[i]!;
      field.ageSec += deltaSeconds;
      if (cannonFieldRemaining(field) <= -CANNON_FIELD_FADE_SEC) this.cannonFields.splice(i, 1);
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
        if (r.cannonBlast) {
          const { gx, gz, ...field } = r.cannonBlast;
          this.cannonFields.push({ center: [gx, gz], ...field, ageSec: 0 });
        }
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
  };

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

  private fireBurstBubble(snap: DefenseSnapshot, shot: BubbleBurstShot): void {
    const seed = (this.nextBubbleColumnFxSeed++ * 0x9e3779b9) >>> 0;
    this.bubbleProjectiles.push(spawnBubbleShot(
      snap.position, shot.aim, snap.level, seed, new WeakSet<EnemyController>(), this.map.terrain, shot.pitchRad,
    ));
    this.matchStats.bubblesFired++;
    this.bubbleColumnFxEvents.push({
      preset: "bubble_shotgun_muzzle", seed, defenseId: snap.id, from: snap.position, to: shot.aim,
      axis: "segment", splash: false, singleProjectile: true, pitchRad: shot.pitchRad,
      intensity: 0.45, durationScale: 0.5,
    });
  }

  private tickBubbleBurst(snap: DefenseSnapshot, dt: number, cooldown: number, ctx: TargetingContext): void {
    const enemies = [...this.enemies.values()];
    const burst = this.bubbleBursts.get(snap.id);
    this.defenseCooldowns.set(snap.id, Math.max(0, cooldown));
    if (burst) {
      for (const shot of burst.tick(dt, enemies)) this.fireBurstBubble(snap, shot);
      this.bubbleShotgunAims.set(snap.id, burst.aim);
      this.bubbleShotgunPitches.set(snap.id, burst.pitchRad);
      if (burst.finished) this.bubbleBursts.delete(snap.id);
      return;
    }
    const range = attackRangeTiles(snap.type, snap.level);
    const target = TargetingSystem.selectTarget(new DefenseController(snap), enemies, snap.targetMode,
      { maxAttackRangeTiles: range }, ctx);
    if (!target) return;
    const pos = target.getGridPosition();
    this.bubbleShotgunAims.set(snap.id, pos);
    this.bubbleShotgunPitches.set(snap.id, bubbleTargetPitch(snap.position, pos, this.map.terrain));
    if (cooldown > 1e-8) return;
    const nextBurst = new BubbleBurst(snap.position, range, target, enemies, this.map.terrain);
    this.bubbleBursts.set(snap.id, nextBurst);
    this.bubbleShotgunAims.set(snap.id, nextBurst.aim);
    this.bubbleShotgunPitches.set(snap.id, nextBurst.pitchRad);
    this.fireBurstBubble(snap, nextBurst.shot);
    this.defenseCooldowns.set(snap.id, fireIntervalFor(snap.type, snap.level));
  }

  private tickMainDefenses(dt: number): void {
    const ctx = this.targetingCtx();
    this.bubbleShotgunAims.clear();
    this.bubbleShotgunPitches.clear();
    this.cannonAims.clear();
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
      if (snap.type === "bubble_shotgun" && this.bubbleAttackMode === "sweep") {
        this.tickBubbleBurst(snap, dt, cd, ctx);
        continue;
      }
      if (snap.type === "bubble_shotgun" || snap.type === "current_cannon") {
        const range = attackRangeTiles(snap.type, snap.level);
        const defense = new DefenseController(snap);
        const target = TargetingSystem.selectTarget(
          defense,
          [...this.enemies.values()],
          snap.targetMode,
          { maxAttackRangeTiles: range },
          ctx,
        );
        const isCannon = snap.type === "current_cannon";
        const aim = target && (isCannon ? aimCannonAt(snap.position, target, snap.level) : target.getGridPosition());
        const aims = isCannon ? this.cannonAims : this.bubbleShotgunAims;
        if (aim) aims.set(snap.id, aim);
        if (cd > 0) {
          this.defenseCooldowns.set(snap.id, cd);
        } else if (aim) {
          if (isCannon) {
            this.cannonProjectiles.push(spawnCannonProjectile(snap.position, aim, snap.level, snap.id, this.map.terrain));
          } else {
            const seed = (this.nextBubbleColumnFxSeed++ * 0x9e3779b9) >>> 0;
            const volley = spawnBubbleVolley(snap.position, aim, snap.level, seed, this.map.terrain);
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
          }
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
