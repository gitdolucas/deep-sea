import { expect, test, type Page } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import splitCurrent from "../../tutorial/02-split-current.json" with { type: "json" };

test.use({ reducedMotion: "reduce" });
test.describe.configure({ timeout: 90_000 });

/** Exercise the full result flow with one quick enemy leak. */
async function shortenPhase(
  page: Page,
  filename: string,
  doc: typeof firstSpark | typeof splitCurrent,
  citadelHp: number,
): Promise<void> {
  const wave = doc.waves[0]!;
  const group = wave.groups[0]!;
  await page.route((url) => url.pathname === `/tutorial/${filename}`, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...doc,
        castle: { ...doc.castle, hp: citadelHp },
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 8 }] }],
      })}`,
    }),
  );
}

async function dive(page: Page, name: string, mapId: string): Promise<void> {
  await expect(page.getByRole("dialog").getByRole("heading", { name })).toBeVisible();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 40_000 });
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", mapId);
}

test("tutorial trail unlocks the next phase on victory and remembers it after reload", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20);
  await page.goto("/");
  await page.getByRole("link", { name: "Tutorial", exact: true }).click();
  await expect(page).toHaveURL(/\/tutorial\/?$/);
  await expect(page.getByRole("heading", { name: "Tutorial", exact: true })).toBeVisible();
  const phases = page.locator(".descent-node");
  await expect(phases).toHaveCount(3);
  await expect(phases.nth(1)).toBeDisabled();
  await expect(phases.nth(2)).toBeDisabled();
  await expect(page.getByText("Clear First Spark to unlock.")).toBeVisible();

  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(1);
  await expect(armory).toHaveAttribute("data-defense", "arc_spine");
  await page.locator("#sendWave").click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#descentProgress")).toHaveText("1 / 3 cleared");
  await expect(phases.nth(1)).toBeEnabled();
  await expect(phases.nth(2)).toBeDisabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("02 · Split Current");
  await expect(phases.nth(1)).toBeEnabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, "Split Current", "tutorial_02_split_current");
  await expect(page.locator("#waveProgressFraction")).toHaveText(/1\s*\/\s*5/);
  await page.locator("#btnMainMenu").click();
  await page.locator("#quitConfirmYes").click();
  await expect(page.locator("#descentProgress")).toHaveText("1 / 3 cleared");

  await page.getByRole("link", { name: "Back to campaign" }).click();
  await expect(page.getByRole("heading", { name: "Deep Abyss" })).toBeVisible();
  await expect(phases).toHaveCount(17);
  await expect(page.locator("#descentProgress")).toHaveText("0 / 17 cleared");
});

test("clearing Split Current unlocks Bubble Narrows and Bubble Shotgun", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "deepSeaClearedMissions";
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify(["tutorial_01_first_spark"]));
    }
  });
  await shortenPhase(page, "02-split-current.json", splitCurrent, 20);
  await page.goto("/tutorial/");
  const third = page.locator(".descent-node").nth(2);
  await expect(third).toBeDisabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, "Split Current", "tutorial_02_split_current");
  await page.locator("#sendWave").click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  await expect(third).toBeEnabled();
  await expect(page.locator("#descentProgress")).toHaveText("2 / 3 cleared");

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("03 · Bubble Narrows");
  await page.locator("#btnQuickDive").click();
  await dive(page, "Bubble Narrows", "tutorial_03_bubble_narrows");
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(2);
  await expect(armory.nth(0)).toHaveAttribute("data-defense", "arc_spine");
  await expect(armory.nth(1)).toHaveAttribute("data-defense", "bubble_shotgun");
});

test("losing a tutorial phase keeps the next phase locked", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 1);
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  await page.locator("#sendWave").click();
  await expect(page.locator("#overlayBtnMenu")).toBeVisible({ timeout: 30_000 });
  await page.locator("#overlayBtnMenu").click();
  await expect(page.locator("#descentProgress")).toHaveText("0 / 3 cleared");
  await expect(page.locator(".descent-node").nth(1)).toBeDisabled();
});
