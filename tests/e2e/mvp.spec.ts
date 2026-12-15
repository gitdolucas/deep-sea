import { expect, test, type Page } from "@playwright/test";
import tutorialMap from "../../data/maps/map-01-tutorial.json" with { type: "json" };

// Scene assets (GLB models) load behind the Descent cloud; headless loads can be slow.
test.describe.configure({ timeout: 90_000 });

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

test("in-game HUD shows shells, speed, send wave, wave progress", async ({
  page,
}) => {
  await beginMission(page);
  await expect(page.locator("#gameHud")).toBeVisible();
  await expect(page.locator("#statShells")).toHaveText(/\d+/);
  await expect(page.locator("#sendWave")).toBeVisible();
  await expect(page.locator("#hudSpeed")).toBeVisible();
  await expect(page.locator("#section-armory")).toHaveCount(1);
  await expect(page.locator("#defenseInventoryGrid")).toBeVisible();
  await expect(page.locator("#waveProgressTrack")).toBeVisible();
  await expect(page.locator("#waveProgressFraction")).toHaveText(/\d+\s*\/\s*\d+/);
});

test("all campaign missions are playable before clearing the first", async ({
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

test("victory returns to the campaign and persists the next mission", async ({ page }) => {
  const wave = tutorialMap.waves[0]!;
  const group = wave.groups[0]!;
  await page.route(/\/data\/maps\/map-01-tutorial\.json(?:\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...tutorialMap,
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 8 }] }],
      })}`,
    }),
  );

  await beginMission(page);
  await page.locator("#sendWave").click();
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
