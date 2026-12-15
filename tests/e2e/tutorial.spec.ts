import { expect, test, type Page } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import splitCurrent from "../../tutorial/02-split-current.json" with { type: "json" };
import bubbleNarrows from "../../tutorial/03-bubble-narrows.json" with { type: "json" };
import resonantBend from "../../tutorial/04-resonant-bend.json" with { type: "json" };
import tideheartReach from "../../tutorial/05-tideheart-reach.json" with { type: "json" };
import citadelCrossroads from "../../tutorial/06-citadel-crossroads.json" with { type: "json" };
import type { TutorialObjective } from "../../src/game/tutorial-objectives.js";
import { seedTutorialProgress, tutorialMissionIds } from "./tutorial-progress.js";

test.use({ contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 90_000 });

/** Exercise the full result flow with one quick enemy leak. */
async function shortenPhase(
  page: Page,
  filename: string,
  doc: typeof firstSpark | typeof splitCurrent | typeof bubbleNarrows | typeof resonantBend | typeof tideheartReach | typeof citadelCrossroads,
  citadelHp: number,
  options: {
    objectives?: readonly TutorialObjective[];
    enemyDelay?: number;
    startingShells?: number;
  } = {},
): Promise<void> {
  const wave = doc.waves[0]!;
  const group = wave.groups[0]!;
  await page.route((url) => url.pathname === `/tutorial/${filename}`, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...doc,
        tutorialObjectives: options.objectives,
        startingShells: options.startingShells ?? doc.startingShells,
        castle: { ...doc.castle, hp: citadelHp },
        waves: [{
          ...wave,
          groups: [{ ...group, count: 1, speedMultiplier: 8, delay: options.enemyDelay ?? group.delay }],
        }],
      })}`,
    }),
  );
}

test("an overdue objective slows the wave and the highlighted controls advance the list", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    startingShells: 100,
    enemyDelay: 10,
    objectives: [
      { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
      { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ],
  });
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  const speed = page.locator("#hudSpeed");
  const armory = page.locator("#btnDefensesToggle");
  const arcSpine = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');
  const marker = page.locator("#tutorialTarget");
  await expect(objectives).toContainText("0 / 2");
  await expect(objectives.locator(".tutorial-objectives__image img")).toBeVisible();
  await expect(marker).toBeHidden();
  await expect(arcSpine).toHaveCSS("border-top-color", "rgb(255, 228, 150)");
  await expect.poll(() => arcSpine.evaluate((card) => getComputedStyle(card, "::after").backgroundColor))
    .toBe("rgb(255, 228, 150)");
  await armory.click();
  await expect(armory).toHaveCSS("border-top-color", "rgb(255, 228, 150)");
  await expect(arcSpine).toBeHidden();
  await armory.click();
  await speed.selectOption("2");
  await page.locator("#sendWave").click();
  await expect(speed).toHaveValue("0.15");
  await expect(marker).toBeHidden();
  await arcSpine.click();
  await expect(arcSpine).not.toHaveClass(/tutorial-armory-target/);
  await expect(marker).toHaveAttribute("data-action", "build");
  await expect(marker).toBeVisible();
  const canvasCenterX = page.viewportSize()!.width / 2;
  await expect.poll(async () => {
    const bounds = await marker.boundingBox();
    return bounds ? Math.abs(bounds.x + bounds.width / 2 - canvasCenterX) : Infinity;
  }).toBeLessThan(3);
  const bounds = (await marker.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  expect(await page.evaluate(({ x, y }) =>
    document.elementFromPoint(x, y) === document.querySelector("#gameMount canvas"), { x, y },
  )).toBe(true);
  await page.mouse.click(x, y);
  await expect(objectives).toContainText("1 / 2");
  await expect(speed).toHaveValue("0.15");
  await page.getByRole("button", { name: "Select marked Arc Spine" }).click();
  await page.locator(".tutorial-upgrade-target").filter({ visible: true }).click();
  await expect(objectives).toContainText("2 / 2");
  await expect(speed).toHaveValue("2");
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#descentProgress")).toHaveText("1 / 6 cleared");
});

test("a shell shortfall keeps the guided build and upgrade available", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    startingShells: 20,
    objectives: [
      { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
      { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ],
  });
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  await expect(objectives).toContainText("Tutorial covers 10 shells");
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await expect(page.locator("#placementShellSummary")).toHaveText("Tutorial covers 10 shells on the marked tile.");
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(page.locator("#statShells")).toHaveText("0");
  await expect(objectives).toContainText("Tutorial covers 60 shells");
  await page.getByRole("button", { name: "Select marked Arc Spine" }).click();
  await page.locator(".tutorial-upgrade-target").filter({ visible: true }).click();
  await expect(objectives).toContainText("2 / 2");
  await expect(page.locator("#statShells")).toHaveText("0");
});

test("Send Wave is highlighted when only future tutorial objectives remain", async ({ page }) => {
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", firstSpark.id);
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  const send = page.locator("#sendWave");
  const tower = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');

  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
  await tower.click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(objectives).toContainText("1 / 3");
  await expect(send).toHaveClass(/tutorial-send-wave-target/);
  await expect(send).toHaveCSS("border-top-color", "rgb(255, 228, 150)");

  await page.locator("#hudSpeed").selectOption("2");
  await send.click();
  await expect(send).toBeDisabled();
  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
  await expect(tower).toHaveClass(/tutorial-armory-target/, { timeout: 35_000 });
  await expect(send).toBeEnabled();
  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
});

test("clearing the waves with a missing objective requires a retry", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    objectives: [{ wave: 1, action: "build", defense: "arc_spine", position: [6, 3] }],
  });
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  await page.locator("#sendWave").click();
  await expect(page.locator("#overlayTitle")).toHaveText("OBJECTIVES INCOMPLETE", { timeout: 35_000 });
  await expect(page.locator("#overlayBtnNext")).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaClearedMissions"))).toBeNull();
  await page.locator("#overlayBtnRetry").click();
  await expect(page.locator("#tutorialObjectives")).toContainText("0 / 1");
  await expect(page.locator("#hudSpeed")).toHaveValue("1");
});

async function dive(page: Page, name: string, mapId: string): Promise<void> {
  await expect(page.getByRole("dialog").getByRole("heading", { name })).toBeVisible();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 40_000 });
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", mapId);
}

test("tutorial trail unlocks the next phase on victory and remembers it after reload", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20);
  await page.goto("/");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(17);
  await page.getByRole("link", { name: "Tutorial", exact: true }).click();
  await expect(page).toHaveURL(/\/tutorial\/?$/);
  await expect(page.getByRole("heading", { name: "Tutorial", exact: true })).toBeVisible();
  const phases = page.locator(".descent-node");
  await expect(phases).toHaveCount(6);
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
  await expect(page.locator("#descentProgress")).toHaveText("1 / 6 cleared");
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
  await expect(page.locator("#descentProgress")).toHaveText("1 / 6 cleared");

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
  await expect(page.locator("#descentProgress")).toHaveText("2 / 6 cleared");
  await expect(page.locator(".descent-node").nth(3)).toBeDisabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("03 · Bubble Narrows");
  await page.locator("#btnQuickDive").click();
  await dive(page, "Bubble Narrows", "tutorial_03_bubble_narrows");
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(2);
  await expect(armory.nth(0)).toHaveAttribute("data-defense", "arc_spine");
  await expect(armory.nth(1)).toHaveAttribute("data-defense", "bubble_shotgun");
});

test("clearing Bubble Narrows unlocks Resonant Bend and Vibration Zone", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "deepSeaClearedMissions";
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify(["tutorial_01_first_spark", "tutorial_02_split_current"]));
    }
  });
  await shortenPhase(page, "03-bubble-narrows.json", bubbleNarrows, 20);
  await page.goto("/tutorial/");
  const fourth = page.locator(".descent-node").nth(3);
  await expect(fourth).toBeDisabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, "Bubble Narrows", "tutorial_03_bubble_narrows");
  await page.locator("#sendWave").click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  await expect(fourth).toBeEnabled();
  await expect(page.locator("#descentProgress")).toHaveText("3 / 6 cleared");

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("04 · Resonant Bend");
  await page.locator("#btnQuickDive").click();
  await dive(page, "Resonant Bend", "tutorial_04_resonant_bend");
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(3);
  await expect(armory.nth(2)).toHaveAttribute("data-defense", "vibration_zone");
});

test("clearing Resonant Bend unlocks Tideheart Reach and Tideheart Laser", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "deepSeaClearedMissions";
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify([
        "tutorial_01_first_spark", "tutorial_02_split_current", "tutorial_03_bubble_narrows",
      ]));
    }
  });
  await shortenPhase(page, "04-resonant-bend.json", resonantBend, 20);
  await page.goto("/tutorial/");
  const fifth = page.locator(".descent-node").nth(4);
  await expect(fifth).toBeDisabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, "Resonant Bend", "tutorial_04_resonant_bend");
  await expect(page.locator("#defenseInventoryGrid [data-defense=tideheart_laser]")).toHaveCount(0);
  await page.locator("#sendWave").click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#descentProgress")).toHaveText("4 / 6 cleared");
  await expect(fifth).toBeEnabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("05 · Tideheart Reach");
  await page.locator("#btnQuickDive").click();
  const threats = page.locator("#descentBriefThreats").getByRole("listitem");
  await expect(threats).toHaveCount(6);
  for (const enemy of ["Stoneclaw", "Razoreel", "Abyssal Colossus"]) {
    const variants = threats.filter({ hasText: enemy });
    await expect(variants).toHaveCount(2);
    await expect(variants.filter({ hasText: "Armored" })).toHaveCount(1);
  }
  await expect(threats.filter({ hasText: /Abyssal Colossus.*Armored/ }).locator("img")).toHaveAttribute(
    "src", "/assets/enemies/abyssal-colossus-armored.png",
  );
  await dive(page, "Tideheart Reach", "tutorial_05_tideheart_reach");
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(4);
  await expect(armory.nth(3)).toHaveAttribute("data-defense", "tideheart_laser");
  await expect(page.locator("#waveProgressFraction")).toHaveText(/1\s*\/\s*6/);
});

test("mission briefing shows separate cards for armored and unarmored enemies", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("deepSeaClearedMissions", JSON.stringify([
      "tutorial_01_first_spark", "tutorial_02_split_current", "tutorial_03_bubble_narrows",
    ]));
  });
  await page.goto("/tutorial/");

  const threats = page.locator("#descentBriefThreats");
  await page.locator(".descent-node").nth(2).click();
  await expect(threats.getByRole("listitem")).toHaveCount(3);
  const armoredCrab = threats.locator(".descent__threat--armored");
  await expect(armoredCrab).toContainText("Stoneclaw");
  await expect(armoredCrab).toContainText("Armored");
  await expect(armoredCrab.getByText("×2", { exact: true })).toBeVisible();
  await expect(threats.getByText("×22", { exact: true })).toBeVisible();
  await expect(armoredCrab.locator("img")).toHaveAttribute("src", "/assets/enemies/stoneclaw-armored.png");

  await page.locator("#descentBriefBack").click();
  await page.locator(".descent-node").nth(3).click();
  await expect(threats.getByRole("listitem")).toHaveCount(3);
  const armoredEel = threats.locator(".descent__threat--armored");
  await expect(armoredEel).toContainText("Razoreel");
  await expect(armoredEel.getByText("×7", { exact: true })).toBeVisible();
  await expect(threats.getByText("×4", { exact: true })).toBeVisible();
  await expect(armoredEel.locator("img")).toHaveAttribute("src", "/assets/enemies/razoreel-armored.png");
});

test("clearing Tideheart Reach unlocks the ten-wave Citadel Crossroads", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "deepSeaClearedMissions";
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify([
        "tutorial_01_first_spark", "tutorial_02_split_current",
        "tutorial_03_bubble_narrows", "tutorial_04_resonant_bend",
      ]));
    }
  });
  await shortenPhase(page, "05-tideheart-reach.json", tideheartReach, 20);
  await page.goto("/tutorial/");
  const sixth = page.locator(".descent-node").nth(5);
  await expect(sixth).toBeDisabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, "Tideheart Reach", "tutorial_05_tideheart_reach");
  await page.locator("#sendWave").click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#descentProgress")).toHaveText("5 / 6 cleared");
  await expect(sixth).toBeEnabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("06 · Citadel Crossroads");
  await page.locator("#btnQuickDive").click();
  await expect(page.getByText("4 coral paths", { exact: true })).toBeVisible();
  await dive(page, "Citadel Crossroads", "tutorial_06_citadel_crossroads");
  await expect(page.locator("#waveProgressFraction")).toHaveText(/1\s*\/\s*10/);
});

test("losing a tutorial phase keeps the next phase locked", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 1);
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  await page.locator("#sendWave").click();
  await expect(page.locator("#overlayBtnMenu")).toBeVisible({ timeout: 30_000 });
  await page.locator("#overlayBtnMenu").click();
  await expect(page.locator("#descentProgress")).toHaveText("0 / 6 cleared");
  await expect(page.locator(".descent-node").nth(1)).toBeDisabled();
});

test("winning the tutorial finale opens its completion screen and unlocks the whole campaign", async ({ page }) => {
  await seedTutorialProgress(page, tutorialMissionIds.slice(0, -1));
  await shortenPhase(page, "06-citadel-crossroads.json", citadelCrossroads, 20, {
    objectives: [{ wave: 1, action: "build", defense: "arc_spine", position: [8, 5] }],
  });
  await page.goto("/");
  const missions = page.locator(".descent-node");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(17);
  await page.locator("#btnQuickDive").click();
  await expect(page).toHaveURL(/\/tutorial\/?$/);
  await expect(page.locator("#btnQuickDive")).toContainText("06 · Citadel Crossroads");
  await page.locator("#btnQuickDive").click();
  await dive(page, "Citadel Crossroads", citadelCrossroads.id);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(page.locator("#tutorialObjectives")).toContainText("Objectives complete");
  await page.locator("#sendWave").click();

  const completion = page.getByRole("dialog", { name: "Tutorial complete" });
  await expect(completion).toBeVisible({ timeout: 30_000 });
  await expect(completion.getByRole("link", { name: "Enter the campaign" })).toBeFocused();
  await expect(page).toHaveURL(new URL("/", page.url()).href, { timeout: 15_000 });
  await expect(page.locator(".descent-node:enabled")).toHaveCount(17);
  await expect(page.locator("#descentProgress")).toHaveText("0 / 17 cleared");
  await page.reload();
  await expect(missions.last()).toBeEnabled();
  await missions.last().click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Last Tide" })).toBeVisible();
});
