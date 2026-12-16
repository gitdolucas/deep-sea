import { expect, test, type Page } from "@playwright/test";
import campaignOpener from "../../data/campaign/map-01-tutorial.json" with { type: "json" };
import { seedTutorialProgress } from "./tutorial-progress.js";

// Scene assets (GLB models) load behind the Descent cloud; headless loads can be slow.
test.describe.configure({ timeout: 90_000 });
test.beforeEach(async ({ page }) => seedTutorialProgress(page));

/** Descent menu: open the next mission briefing, Dive, and wait for the cloud to clear. */
async function diveIntoNextMission(page: Page): Promise<void> {
  await page.locator("#btnQuickDive").click();
  await expect(page.locator("#descentBrief")).toBeVisible();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 75_000 });
}

async function beginMission(page: Page): Promise<void> {
  await page.goto("/");
  await diveIntoNextMission(page);
}

test("MVP HUD shows shells and castle HP", async ({ page }) => {
  await beginMission(page);
  await expect(page.locator("#statShells")).toHaveText(/\d+/);
  await expect(page.locator("#statCastle")).toContainText("/");
});

test("in-game HUD shows mission controls and upcoming enemies by spawn", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await beginMission(page);
  await expect(page.locator("#gameHud")).toBeVisible();
  await expect(page.locator("#statShells")).toHaveText(/\d+/);
  await expect(page.locator("#sendWave")).toBeVisible();
  await expect(page.locator("#hudSpeed")).toBeVisible();
  await expect(page.locator("#section-armory")).toHaveCount(1);
  await expect(page.locator("#defenseInventoryGrid")).toBeVisible();
  await expect(page.locator("#waveProgressTrack")).toBeVisible();
  await expect(page.locator("#waveProgressFraction")).toHaveText(/\d+\s*\/\s*\d+/);
  await expect(page.locator("#tutorialObjectives")).toHaveCount(0);
  await expect(page.locator("#gameplayTips")).toBeHidden();
  const preview = page.locator(".spawn-wave-preview");
  await expect(preview.getByRole("list", { name: "Next wave at spawn 1" })).toContainText("×5");
  await expect(preview.getByRole("list", { name: "Next wave at spawn 3" })).toContainText("×4");
  await expect(preview.locator(".spawn-wave-chip")).toHaveCount(2);

  const armory = page.locator("#defenseInventoryGrid");
  await expect(armory.locator(".defense-inventory__title")).toHaveText([
    "Arc Spine", "Bubble Shotgun", "Tideheart Laser", "Vibration Zone", "Pressure Nautilus",
  ]);
  await expect(armory.locator("[data-defense-cost]")).toHaveText(["25", "32", "32", "35", "50"]);
  const cannon = armory.locator('button[data-defense="current_cannon"]');
  await expect(cannon).toBeVisible();
  const thumbnail = cannon.locator(".defense-inventory__thumb canvas");
  await expect(thumbnail).toBeVisible();
  const initialFrame = await thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(initialFrame);
  await page.keyboard.press("5");
  await expect(cannon).toHaveAttribute("aria-pressed", "true");
});

test("all campaign missions are playable after the tutorial before any campaign win", async ({
  page,
}) => {
  await page.goto("/");
  const missions = page.locator(".descent-node");
  await expect(missions).toHaveCount(17);
  await missions.last().click();
  const briefing = page.getByRole("dialog");
  await expect(briefing).toBeVisible();
  await expect(briefing.locator("#descentBriefKicker")).toContainText("The Abyss");
  await expect(briefing.locator("#btnPlay")).toBeEnabled();
  await expect(briefing.locator("#descentBriefDesc")).toBeEmpty();
  await expect(briefing.getByText("Wave roster", { exact: true })).toHaveCount(0);
  const roster = briefing.getByRole("list", { name: "Enemy variants" });
  await expect(roster.getByRole("listitem")).toHaveCount(12);
  const needlefin = roster.getByRole("listitem").filter({ hasText: "Needlefin" });
  const portrait = needlefin.locator("img");
  await expect(portrait).toHaveAttribute("src", "/assets/enemies/razoreel-swift-armored.webp");
  await expect.poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(needlefin.locator(".descent__threat-stats")).toContainText("HP60–97");
  await expect(needlefin.locator(".descent__threat-stats")).toContainText("Shield8–12");
  await expect(needlefin.locator(".descent__threat-stats")).toContainText("Speed2.85–4.13 tiles/s");
  await page.keyboard.press("Escape");
  await expect(briefing).toBeHidden();
  await expect(missions.last()).toBeFocused();
});

test("mobile briefing keeps Dive in view and traps keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#btnQuickDive").click();
  const dive = page.getByRole("button", { name: "Dive", exact: true });
  await expect(dive).toBeFocused();
  await expect(dive).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.locator("#descentBriefClose")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#btnQuickDive")).toBeFocused();
});

test("victory shows match stats and persists campaign progress", async ({ page }) => {
  const wave = campaignOpener.waves[0]!;
  const group = wave.groups[0]!;
  await page.route(/\/data\/campaign\/map-01-tutorial\.json(?:\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...campaignOpener,
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 8 }] }],
      })}`,
    }),
  );

  await beginMission(page);
  await page.locator("#sendWave").click();
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.locator("#overlayMission")).toHaveText("Tidebreak Shoals");
  await expect(result.locator("#overlayWaves")).toHaveText("1 / 1");
  await expect(result.locator('[data-match-stat="enemiesLeaked"]')).toHaveText("1");
  await expect(result.locator('[data-match-stat="enemiesDestroyed"]')).toHaveText("0");
  const returnButton = result.getByRole("button", { name: "Return to the descent" });
  await expect(returnButton).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(result).toBeVisible();
  await returnButton.click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  const missions = page.locator(".descent-node-item");
  await expect(missions.first()).toHaveClass(/is-cleared/);
  await expect(missions.nth(1)).toHaveClass(/is-next/);
  await expect(page.locator("#descentVictory")).toContainText("Tidebreak Shoals cleared");
  await expect(missions.nth(1).locator("button")).toBeFocused();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("Continue");
  await expect(missions.nth(1)).toHaveClass(/is-next/);
});

test("main menu and quit confirmation return to home", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#mainMenu")).toBeVisible();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await diveIntoNextMission(page);
  await expect(page.locator("#gameHud")).toBeVisible();
  await page.locator("#btnMainMenu").click();
  await expect(page.locator("#quitDialog")).toBeVisible();
  await page.locator("#quitConfirmNo").click();
  await expect(page.locator("#quitDialog")).toBeHidden();
  await page.locator("#btnMainMenu").click();
  await page.locator("#quitConfirmYes").click();
  await expect(page.locator("#mainMenu")).toBeVisible();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await expect(page.locator("#gameScreen")).not.toHaveAttribute(
    "data-active-map",
  );
});
