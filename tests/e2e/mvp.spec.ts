import { expect, test, type Page } from "@playwright/test";
import nightmareOpener from "../../data/campaign/map-01-tutorial.json" with { type: "json" };
import normalOpener from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import normalFinale from "../../data/campaign/normal/map-15-trench-threshold.json" with { type: "json" };
import hardFinale from "../../data/campaign/hard/map-15-abyssal-lock.json" with { type: "json" };
import { CLEARED_MISSIONS_STORAGE_KEY } from "../../src/render/campaign-progress.js";
import { hardMissionIds, normalMissionIds, seedHardProgress, seedTutorialProgress } from "./tutorial-progress.js";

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

async function beginMission(page: Page, url = "/play"): Promise<void> {
  await page.goto(url);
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
  await seedHardProgress(page);
  await beginMission(page, "/play?difficulty=nightmare");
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

test("all Nightmare missions are playable after Hard is complete", async ({
  page,
}) => {
  await seedHardProgress(page);
  await page.goto("/play");
  await expect(page.getByRole("link", { name: "Normal" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".descent-node")).toHaveCount(15);
  await expect(page.locator(".descent__zone-name")).toHaveText(["Twilight Reef", "Midnight Trench"]);
  await page.getByRole("link", { name: "Nightmare" }).click();
  await expect(page).toHaveURL(/\?difficulty=nightmare$/);
  await expect(page.getByRole("link", { name: "Nightmare" })).toHaveAttribute("aria-current", "page");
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
  await page.goto("/play");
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

test("Normal victory unlocks the next mission and preserves Nightmare saves", async ({ page }) => {
  const wave = normalOpener.waves[0]!;
  const group = wave.groups[0]!;
  await page.route(/\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...normalOpener,
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 8 }] }],
      })}`,
    }),
  );

  await page.goto("/play");
  await page.evaluate(({ key, id }) => {
    const cleared = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    localStorage.setItem(key, JSON.stringify([...cleared, id]));
  }, { key: CLEARED_MISSIONS_STORAGE_KEY, id: nightmareOpener.id });
  await page.reload();
  await expect(page.locator("#descentProgress")).toHaveText("0 / 15 cleared");
  await expect(page.locator(".descent-node:enabled")).toHaveCount(1);
  await diveIntoNextMission(page);
  await page.locator("#sendWave").click();
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.locator("#overlayMission")).toHaveText("Lantern Bend");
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
  await expect(page.locator("#descentVictory")).toContainText("Lantern Bend cleared");
  await expect(missions.nth(1).locator("button")).toBeFocused();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("Continue");
  await expect(missions.nth(1)).toHaveClass(/is-next/);
  await expect(missions.nth(2).locator("button")).toBeDisabled();
  await expect(page.getByRole("link", { name: "Hard" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Nightmare" })).toBeDisabled();
  await page.goto("/play?difficulty=nightmare");
  await expect(page.locator("#descentProgress")).toHaveText("1 / 17 cleared");
  await expect(missions.first()).toHaveClass(/is-cleared/);
  await expect(page.locator(".descent-node:disabled")).toHaveCount(17);
  await page.getByRole("link", { name: "Normal" }).click();
  await expect(page.locator("#descentProgress")).toHaveText("1 / 15 cleared");
  await missions.first().locator("button").click();
  await expect(page.locator("#descentBriefDesc")).toHaveText(normalOpener.description);
  await expect(page.getByRole("button", { name: "Dive again" })).toBeVisible();
});

async function shortenFinale(page: Page, url: RegExp, map: typeof normalFinale | typeof hardFinale): Promise<void> {
  const wave = map.waves[0]!;
  const group = wave.groups[0]!;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...map,
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 10 }] }],
      })}`,
    }),
  );
}

async function recordClears(page: Page, ids: readonly string[]): Promise<void> {
  await page.evaluate(({ key, ids }) => {
    const cleared = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    localStorage.setItem(key, JSON.stringify([...cleared, ...ids]));
  }, { key: CLEARED_MISSIONS_STORAGE_KEY, ids });
}

test("the final Normal victory unlocks the first Hard mission", async ({ page }) => {
  await shortenFinale(page, /\/data\/campaign\/normal\/map-15-trench-threshold\.json(?:\?.*)?$/, normalFinale);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play?difficulty=hard");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(15);
  await expect(page.locator("#descentTrailRequirement")).toHaveText("Complete Normal to unlock.");
  await page.locator("#btnQuickDive").click();
  await expect(page).toHaveURL(new URL("/play", page.url()).href);
  await recordClears(page, normalMissionIds.filter((id) => id !== normalFinale.id));
  await page.reload();
  const hard = page.getByRole("link", { name: "Hard" });
  const nightmare = page.getByRole("link", { name: "Nightmare" });
  await expect(hard).toBeDisabled();
  await expect(page.locator("#btnQuickDive")).toContainText("Trench Threshold");
  await diveIntoNextMission(page);
  await page.locator("#sendWave").click();
  await page.getByRole("dialog", { name: "Victory" }).getByRole("button", { name: "Return to the descent" }).click();
  await expect(page.locator("#descentProgress")).toHaveText("15 / 15 cleared");
  await expect(hard).toBeEnabled();
  await expect(hard.locator(".descent__trail-badge use")).toHaveAttribute("href", "#trailUnlocked");
  await expect(nightmare).toBeDisabled();
  await hard.click();
  await expect(page).toHaveURL(/\?difficulty=hard$/);
  await expect(page.locator("#descentProgress")).toHaveText("0 / 15 cleared");
  await expect(page.locator(".descent-node:enabled")).toHaveCount(1);
  await expect(page.locator(".descent__zone-name")).toHaveText(["Twilight Reef", "Midnight Trench"]);
  await expect(page.locator("#btnQuickDive")).toContainText("Breaker Shelf");
});

test("the final Hard victory unlocks Nightmare and persists after reload", async ({ page }) => {
  await shortenFinale(page, /\/data\/campaign\/hard\/map-15-abyssal-lock\.json(?:\?.*)?$/, hardFinale);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play");
  await recordClears(page, [...normalMissionIds, ...hardMissionIds.filter((id) => id !== hardFinale.id)]);
  await page.goto("/play?difficulty=nightmare");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(17);
  await expect(page.locator("#descentTrailRequirement")).toHaveText("Complete Hard to unlock.");
  await page.locator("#btnQuickDive").click();
  await expect(page).toHaveURL(/\?difficulty=hard$/);
  const nightmare = page.getByRole("link", { name: "Nightmare" });
  const badge = nightmare.locator(".descent__trail-badge use");
  await expect(badge).toHaveAttribute("href", "#trailLocked");
  await expect(page.locator("#btnQuickDive")).toContainText("Abyssal Lock");
  await diveIntoNextMission(page);
  await page.locator("#sendWave").click();
  await page.getByRole("dialog", { name: "Victory" }).getByRole("button", { name: "Return to the descent" }).click();
  await expect(page.locator("#descentProgress")).toHaveText("15 / 15 cleared");
  await page.reload();
  await expect(nightmare).toBeEnabled();
  await expect(badge).toHaveAttribute("href", "#trailUnlocked");
  await expect(page.getByRole("link", { name: "Hard" }).locator(".descent__trail-badge use"))
    .toHaveAttribute("href", "#trailCheck");
  await nightmare.click();
  await expect(page.locator(".descent-node:enabled")).toHaveCount(17);
});

test("main menu and quit confirmation return to home", async ({ page }) => {
  await page.goto("/play");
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
