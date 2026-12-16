import { expect, it } from "vitest";
import { ENEMY_ENTRANCE_SECONDS } from "../src/game/enemy-stats.js";
import { GameSession } from "../src/game/game-session.js";
import { isInSupplyArea } from "../src/game/supply-cards.js";
import { LoreIntroBattle } from "../src/render/lore-intro-battle.js";
import { LORE_MAP } from "../src/render/lore-intro-scenario.js";
import { LORE_BATTLE_OVERVIEW_START, LORE_DIZZY_HOLD_START, LORE_DIZZY_ZOOM_START, LORE_FREEZE_CUE, LORE_SURFACE_START, LORE_WAVE_START } from "../src/render/lore-intro-timeline.js";

it("stages separate closeups before the freeze and keeps late mobs on the ice through the hold", () => {
  const session = new GameSession(LORE_MAP);
  const director = session.waveDirector;
  let frame = 0;
  const advanceTo = (time: number) => {
    for (; frame < Math.round(time * 60); frame++) session.tick(1 / 60);
  };
  const entrances = () => [...director.getEnemyEntrances().values()];
  const enemies = () => [...session.getEnemies().values()];

  advanceTo(LORE_WAVE_START - .1);
  expect(entrances()).toHaveLength(0);

  advanceTo(LORE_WAVE_START + 3);
  const boss = entrances().find(({ enemy }) => enemy.enemyType === "abyssal_colossus")!;
  expect(boss.durationSec).toBe(ENEMY_ENTRANCE_SECONDS.abyssal_colossus);
  expect(boss.elapsedSec).toBeGreaterThan(0);
  expect(enemies()).toHaveLength(0);
  const leftEntrances = () => entrances().filter(({ position }) =>
    position[0] === boss.position[0] && position[1] === boss.position[1]);
  expect(leftEntrances()).toEqual([boss]);

  advanceTo(LORE_WAVE_START + 5.8);
  expect(leftEntrances().map(({ enemy }) => enemy.enemyType)).toEqual(["stoneclaw"]);
  advanceTo(LORE_WAVE_START + 8.3);
  expect(leftEntrances().map(({ enemy }) => enemy.enemyType)).toEqual(["razoreel"]);

  advanceTo(LORE_FREEZE_CUE.time);
  const colossus = enemies().find(({ entranceId }) => entranceId === boss.enemy.id)!;
  expect(colossus).toBeDefined();
  expect(session.useAreaSupplyCard("freeze", LORE_FREEZE_CUE.center)).toBeGreaterThan(0);
  expect(colossus.isFrozen()).toBe(true);

  const initiallyFrozen = new Set(enemies().filter((enemy) => enemy.isFrozen()).map(({ id }) => id));
  const staggered = new Set<string>();
  let holdFramesWithDizzy = 0;
  while (frame < Math.round(LORE_SURFACE_START * 60) && session.getFrozenGround()) {
    session.tick(1 / 60);
    frame++;
    const lateMobsOnIce = enemies().filter((enemy) =>
      !initiallyFrozen.has(enemy.id) && !enemy.isFrozen() && isInSupplyArea(LORE_FREEZE_CUE.center, enemy.getGridPosition()));
    for (const { enemyType } of lateMobsOnIce) staggered.add(enemyType);
    if (frame / 60 > LORE_DIZZY_HOLD_START && lateMobsOnIce.length) holdFramesWithDizzy++;
  }
  expect(staggered).toEqual(new Set(["stoneclaw", "razoreel"]));
  expect(LORE_SURFACE_START - LORE_DIZZY_HOLD_START).toBeGreaterThanOrEqual(1);
  expect(holdFramesWithDizzy).toBeGreaterThanOrEqual(59);
  expect(colossus.isAlive()).toBe(true);
  expect(colossus.isFrozen()).toBe(false);
});

it("keeps mobs fighting on both routes until the camera leaves the battlefield", () => {
  const session = new GameSession(LORE_MAP);
  const step = 1 / 60;
  let usedFreeze = false;
  for (let frame = 1; frame <= Math.round(LORE_SURFACE_START / step); frame++) {
    const time = frame * step;
    if (!usedFreeze && time >= LORE_FREEZE_CUE.time) {
      usedFreeze = session.useAreaSupplyCard("freeze", LORE_FREEZE_CUE.center) > 0;
    }
    session.tick(step);
    if (time < LORE_BATTLE_OVERVIEW_START || frame % 6 !== 0) continue;
    const positions = [...session.getEnemies().values()].map((enemy) => enemy.getGridPosition());
    expect(positions.some(([x]) => x < 6), `left route at ${time}s`).toBe(true);
    expect(positions.some(([x]) => x > 6), `right route at ${time}s`).toBe(true);
  }
  expect(usedFreeze).toBe(true);
});

it.each([30, 60])("cuts straight from frost to cannon daze and waits until the boss lands at %i render FPS", (fps) => {
  const battle = new LoreIntroBattle();
  const session = new GameSession(LORE_MAP);
  const prepTime = LORE_MAP.waves[0]!.prepTime;
  session.tick(prepTime);

  let froze = false;
  let dazeStarted: number | undefined;
  let ascentStarted: number | undefined;
  let cameraTime = prepTime;
  for (let frame = 1; frame < (LORE_SURFACE_START + 4 - prepTime) * fps; frame++) {
    const time = prepTime + frame / fps;
    if (frame % (fps / 30) === 0) session.tick(1 / 30);
    battle.update(session, time);
    const holdTime = battle.cameraHoldTime();
    cameraTime = Math.min(cameraTime + 1 / fps, holdTime ?? Infinity);
    const boss = [...session.getEnemies().values()].find((enemy) => enemy.enemyType === "abyssal_colossus");
    if (!boss) continue;
    const frozen = boss.isFrozen();
    const lifted = boss.getCannonLiftElapsedSec() !== undefined;
    froze ||= frozen;
    if (frozen) expect(cameraTime).toBeLessThanOrEqual(LORE_DIZZY_ZOOM_START);
    if (froze && !frozen && dazeStarted === undefined) {
      expect(lifted).toBe(true);
      expect(boss.getStunElapsedSec()).toBeUndefined();
      dazeStarted = time;
    }
    if (dazeStarted !== undefined && lifted) {
      expect(boss.getCannonLiftYOffset()).toBeGreaterThan(0);
      expect(holdTime).toBe(LORE_SURFACE_START);
      expect(cameraTime).toBeLessThanOrEqual(LORE_SURFACE_START);
    }
    if (cameraTime > LORE_SURFACE_START) {
      expect(lifted).toBe(false);
      ascentStarted = time;
      break;
    }
  }
  expect(froze).toBe(true);
  expect(ascentStarted).toBeDefined();
  expect(dazeStarted).toBeDefined();
  expect(ascentStarted! - dazeStarted!).toBeGreaterThan(1.8);
  expect(ascentStarted! - dazeStarted!).toBeLessThan(2.5);
});
