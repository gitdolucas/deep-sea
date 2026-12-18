import { expect, it } from "vitest";
import type { EnemyController } from "../src/game/enemy-controller.js";
import { ENEMY_ENTRANCE_SECONDS } from "../src/game/enemy-stats.js";
import { GameSession } from "../src/game/game-session.js";
import { isInSupplyArea } from "../src/game/supply-cards.js";
import { LoreIntroBattle } from "../src/render/lore-intro-battle.js";
import { LORE_LEFT_PATH_ID, LORE_MAP } from "../src/render/lore-intro-scenario.js";
import { LORE_BATTLE_OVERVIEW_START, LORE_FREEZE_CUE, LORE_SURFACE_START, LORE_WAVE_START } from "../src/render/lore-intro-timeline.js";

it("stages separate closeups before the Razoreel reaches the ice", () => {
  const session = new GameSession(LORE_MAP, undefined, undefined, "spread");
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
  expect(enemies().find(({ enemyType, pathId }) => enemyType === "razoreel" && pathId === LORE_LEFT_PATH_ID)).toBeDefined();
});

it("keeps mobs fighting on both routes until the camera leaves the battlefield", () => {
  const session = new GameSession(LORE_MAP, undefined, undefined, "spread");
  const step = 1 / 60;
  const battle = new LoreIntroBattle();
  for (let frame = 1; frame <= Math.round(LORE_SURFACE_START / step); frame++) {
    const time = frame * step;
    session.tick(step);
    battle.update(session, time);
    if (time < LORE_BATTLE_OVERVIEW_START || frame % 6 !== 0) continue;
    const positions = [...session.getEnemies().values()].map((enemy) => enemy.getGridPosition());
    expect(positions.some(([x]) => x < 6), `left route at ${time}s`).toBe(true);
    expect(positions.some(([x]) => x > 6), `right route at ${time}s`).toBe(true);
  }
});

it.each([30, 60])("freezes the eel ahead of the boss, then lifts the boss, eel and crabs at %i render FPS", (fps) => {
  const battle = new LoreIntroBattle();
  const session = new GameSession(LORE_MAP, undefined, undefined, "spread");
  const prepTime = LORE_MAP.waves[0]!.prepTime;
  session.tick(prepTime);

  let eel: EnemyController | undefined;
  let eelFrozeAt = 0;
  let bossSlidAt = 0;
  let bossLiftedAt = 0;
  let eelThawedAt = 0;
  let eelLiftedAt = 0;
  let crabsLifted = false;
  let ascentStarted = false;
  let cameraTime = prepTime;
  for (let frame = 1; frame < (LORE_SURFACE_START + 4 - prepTime) * fps; frame++) {
    const time = prepTime + frame / fps;
    if (frame % (fps / 30) === 0) session.tick(1 / 30);
    battle.update(session, time);
    const holdTime = battle.cameraHoldTime();
    cameraTime = Math.min(cameraTime + 1 / fps, holdTime ?? Infinity);
    const enemies = [...session.getEnemies().values()];
    const boss = enemies.find((enemy) => enemy.enemyType === "abyssal_colossus");
    eel ??= enemies.find(({ enemyType, pathId }) => enemyType === "razoreel" && pathId === LORE_LEFT_PATH_ID);
    if (!boss || !eel) continue;
    const bossLifted = boss.getCannonLiftElapsedSec() !== undefined;
    const eelLifted = eel.getCannonLiftElapsedSec() !== undefined;
    if (eel.isFrozen()) {
      eelFrozeAt ||= time;
      expect(boss.isFrozen()).toBe(false);
    } else if (eelFrozeAt) {
      eelThawedAt ||= time;
    }
    if (session.getFrozenGround() && isInSupplyArea(LORE_FREEZE_CUE.center, boss.getGridPosition()) && !bossLifted) bossSlidAt ||= time;
    if (bossLifted) bossLiftedAt ||= time;
    if (eelLifted) eelLiftedAt ||= time;
    crabsLifted ||= enemies.some((enemy) => enemy.enemyType === "stoneclaw" && enemy.pathId === LORE_LEFT_PATH_ID && enemy.getCannonLiftElapsedSec() !== undefined);
    if (bossLifted || eelLifted) {
      expect(holdTime).toBe(LORE_SURFACE_START);
      expect(cameraTime).toBeLessThanOrEqual(LORE_SURFACE_START);
    }
    if (cameraTime > LORE_SURFACE_START) {
      expect(bossLifted || eelLifted).toBe(false);
      ascentStarted = true;
      break;
    }
  }
  expect(eelFrozeAt).toBeGreaterThan(LORE_WAVE_START);
  expect(bossSlidAt).toBeGreaterThan(eelFrozeAt);
  expect(bossLiftedAt).toBeGreaterThan(bossSlidAt + 1);
  expect(eelThawedAt).toBeGreaterThan(bossLiftedAt);
  expect(eelLiftedAt).toBeGreaterThan(eelThawedAt);
  expect(crabsLifted && ascentStarted).toBe(true);
});
