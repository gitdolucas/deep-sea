import { expect, test } from "@playwright/test";
import type { GameSession } from "../../src/game/game-session.js";
import { seedTutorialProgress } from "./tutorial-progress.js";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };

declare global { interface Window { citadelHealthTestGame: { session: GameSession } } }
test.use({ contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 90_000 });

async function startMission(page: import("@playwright/test").Page, later = false): Promise<void> {
  if (later) await seedTutorialProgress(page, [firstSpark.id]);
  await page.goto("/tutorial/");
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: { session: GameSession }, ...args: unknown[]) {
      window.citadelHealthTestGame = this;
      return start.apply(this, args);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", later ? "tutorial_03_bubble_narrows" : firstSpark.id, { timeout: 40_000 });
  await expect(page.locator("#btnDefensesToggle")).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("#statCastle")).toContainText("/", { timeout: 30_000 });
}

test("first Citadel damage highlights its health once and pauses until dismissed", async ({ page }) => {
  await startMission(page);
  const hint = page.getByRole("dialog", { name: "Citadel health" });
  const target = page.locator("#citadelHudHost");
  const speed = page.locator("#hudSpeed");
  await expect(hint).toBeHidden();
  await page.evaluate(() => window.citadelHealthTestGame.session.castle.applyDamage(1));
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("Enemies that reach the Citadel damage it");
  await expect(target).toHaveClass(/tutorial-citadel-health-target/);
  await expect(speed).toHaveValue("0");
  await expect(speed).toBeDisabled();
  await expect(page.locator(".tutorial-guide-callout")).toBeHidden();
  await expect(page.locator("#sendWave")).not.toHaveClass(/tutorial-send-wave-target/);
  await expect.poll(async () => {
    const box = (await hint.boundingBox())!;
    const hp = (await target.boundingBox())!;
    const arrow = await hint.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--level-hint-arrow-x")));
    return Math.abs(box.x + arrow - (hp.x + hp.width / 2));
  }).toBeLessThan(2);
  const button = hint.getByRole("button", { name: "Got it" });
  await expect(button).toBeFocused();
  await button.click();
  await expect(hint).toBeHidden();
  await expect(target).not.toHaveClass(/tutorial-citadel-health-target/);
  await expect(speed).toBeEnabled();
  await expect(speed).toHaveValue("1");
  await page.evaluate(() => window.citadelHealthTestGame.session.castle.applyDamage(1));
  await expect(page.locator("#statCastle")).toHaveText("21 / 23");
  await expect(hint).toBeHidden();
});

test("later tutorial missions do not repeat the first-hit explanation", async ({ page }) => {
  await startMission(page, true);
  await page.evaluate(() => window.citadelHealthTestGame.session.castle.applyDamage(1));
  await expect(page.locator("#statCastle")).toHaveText(/22\s*\/\s*23/, { timeout: 30_000 });
  await expect(page.getByRole("dialog", { name: "Citadel health" })).toHaveCount(0);
});

test("fast-forward stops on the first Citadel hit", async ({ page }) => {
  await startMission(page);
  await page.evaluate(() => {
    const game = window.citadelHealthTestGame as any;
    const session = game.session as GameSession;
    const tick = session.tick.bind(session);
    let hitCount = 0;
    session.tick = (dt: number) => {
      tick(dt);
      if (session.waveDirector.getPhase() === "active") {
        hitCount++;
        session.castle.applyDamage(1);
        (window as any).citadelFastForwardHits = hitCount;
      }
    };
    game.tutorialSpellLesson = undefined;
    game.tutorialSlowActive = () => false;
    game.simTimeScale = 10;
    session.startWaveEarly();
  });
  const hint = page.getByRole("dialog", { name: "Citadel health" });
  await expect(hint).toBeVisible();
  await expect(page.locator("#statCastle")).toHaveText("22 / 23");
  expect(await page.evaluate(() => (window as any).citadelFastForwardHits)).toBe(1);
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
});
