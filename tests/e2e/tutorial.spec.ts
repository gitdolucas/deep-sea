import { expect, test, type Page } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import bubbleNarrows from "../../tutorial/03-bubble-narrows.json" with { type: "json" };
import tideheartReach from "../../tutorial/05-tideheart-reach.json" with { type: "json" };
import citadelCrossroads from "../../tutorial/06-citadel-crossroads.json" with { type: "json" };
import type { TutorialObjective } from "../../src/game/tutorial-objectives.js";
import { seedTutorialProgress, tutorialMissionIds } from "./tutorial-progress.js";

test.use({ contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 90_000 });

// These flows test other tutorial mechanics; acknowledge the new optional lessons when they appear.
test.beforeEach(async ({ page }) => {
  for (const name of ["Spell unlocked", "Vibration stun"]) {
    await page.addLocatorHandler(page.getByRole("dialog", { name }), async (dialog) => {
      await dialog.getByRole("button", { name: "Continue" }).click();
      if (name === "Spell unlocked") {
        await expect(dialog).toBeHidden();
        const spells = page.locator("#btnSpells");
        if (await spells.getAttribute("aria-expanded") === "true") await spells.click();
      }
    });
  }
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Citadel health" }), async (dialog) => {
    await dialog.getByRole("button", { name: "Got it" }).click();
  });
});

async function returnFromVictory(page: Page): Promise<void> {
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await result.getByRole("button", { name: "Return to the descent" }).click();
  await expect(page.locator("#mainMenu")).toBeVisible();
}

/** Exercise the full result flow with one quick enemy leak. */
async function shortenPhase(
  page: Page,
  filename: string,
  doc: typeof firstSpark | typeof bubbleNarrows | typeof tideheartReach | typeof citadelCrossroads,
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

test("Legacy preview opens at the Citadel gate and a First Spark victory returns to Bubble Narrows", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    objectives: [{ wave: 1, action: "build", defense: "arc_spine", position: [6, 3] }],
  });
  await page.goto("/tutorial/?legacyTutorial=1&start=1");

  const mount = page.locator("#gameMount");
  await expect(mount).toHaveAttribute("data-citadel-opening", "", { timeout: 20_000 });
  await expect(page.locator("#gameHud")).toBeHidden();
  await expect(mount).not.toHaveAttribute("data-citadel-opening", "", { timeout: 60_000 });
  await expect(page.locator("#waveCameraToggle")).toHaveText("Auto camera: paused");
  await expect(page.locator("#waveCameraToggle")).toHaveAttribute("aria-pressed", "true");
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  await expect(objectives).toContainText("Build Arc Spine");
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(objectives).toContainText("Objectives complete");
  await page.locator("#sendWave").click();

  await expect(page.locator("#descentVictory")).toHaveText("First Spark cleared · Next: Bubble Narrows", { timeout: 60_000 });
  const secondMission = page.getByRole("button", { name: /^Mission 2: Bubble Narrows/ });
  await expect(secondMission).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#btnQuickDive")).toHaveAccessibleName(/Continue.*Bubble Narrows/);
  await page.reload();
  await expect(secondMission).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#gameScreen")).toBeHidden();
});

test("an overdue objective slows the wave and the highlighted controls advance the list", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    startingShells: 100,
    enemyDelay: 10,
    objectives: [
      { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
      { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ],
  });
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  await expect(page.locator("#waveCameraToggle")).toHaveAttribute("aria-pressed", "true");
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  const speed = page.locator("#hudSpeed");
  const armory = page.locator("#btnDefensesToggle");
  const arcSpine = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');
  const marker = page.locator("#tutorialTarget");
  await expect(objectives).toContainText("0 / 2");
  await expect(objectives.locator(".tutorial-objectives__image img")).toBeVisible();
  await expect(marker).toBeHidden();
  const callout = page.locator(".tutorial-guide-callout");
  await expect(callout).toBeVisible();
  await expect(page.locator("#prepDefenseHint")).toBeHidden();
  await expect(callout).toContainText("Select the highlighted tower in the armory");
  await expect(arcSpine).toHaveCSS("border-top-color", "rgb(255, 228, 150)");
  await expect.poll(() => callout.evaluate((el) => getComputedStyle(el, "::after").backgroundColor))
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
  await expect(callout).toBeHidden();
  await expect(objectives).toContainText("Cyan marks the route in range.");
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
  await expect(callout).toContainText("Select the marked defense to upgrade it");
  await page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target").click();
  await expect(callout).toContainText("Upgrade Arc Spine to level 2.");
  await expect(callout).toBeVisible();
  const upgrade = page.locator(".tutorial-upgrade-target").filter({ visible: true });
  const upgradeArrowOffset = async () => {
    const box = (await callout.boundingBox())!;
    const button = (await upgrade.boundingBox())!;
    const arrowX = await callout.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--tutorial-arrow-x")));
    return box && button ? Math.abs(box.x + arrowX - (button.x + button.width / 2)) : Infinity;
  };
  await expect.poll(upgradeArrowOffset).toBeLessThan(2);
  await upgrade.click();
  await page.getByRole("dialog", { name: "Defense level" }).getByRole("button", { name: "Got it" }).click();
  await expect(objectives).toContainText("2 / 2");
  await expect(objectives).not.toContainText("Cyan marks the route in range.");
  await expect(speed).toHaveValue("2");
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.locator('[data-match-stat="shellsSpent"]')).toHaveText("75");
  await expect(result.locator('[data-match-stat="upgrades"]')).toHaveText("1");
  await returnFromVictory(page);
  await expect(page.locator("#descentProgress")).toHaveText("1 / 4 cleared");
});

test("previously shown upgrade guidance keeps its highlight and arrow without text", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("deepSeaTutorialHint.select-upgrade", "1");
    localStorage.setItem("deepSeaTutorialHint.upgrade-button", "1");
    localStorage.setItem("deepSeaTutorialHint.send-wave", "1");
  });
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    objectives: [
      { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
      { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ],
  });
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", firstSpark.id);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  const callout = page.locator(".tutorial-guide-callout");
  await expect(callout).toBeVisible();
  await expect(callout).toHaveClass(/tutorial-guide-callout--arrow-only/);
  await expect(callout).toHaveCSS("font-size", "0px");
  const green = page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target");
  await expect(green).toBeVisible();
  await expect(page.locator("#tutorialTarget")).toBeHidden();
  await expect(green.locator(".defense-upgrade-marker__glyph")).toHaveCSS("outline-color", "rgb(255, 228, 150)");
  const arrowOffset = async () => {
    const box = (await callout.boundingBox())!;
    const target = (await green.boundingBox())!;
    const arrowX = await callout.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--tutorial-arrow-x")));
    return Math.abs(box.x + arrowX - (target.x + target.width / 2));
  };
  await expect.poll(arrowOffset).toBeLessThan(2);
  await expect.poll(() => callout.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => callout.evaluate((el) => getComputedStyle(el, "::after").animationName)).toMatch(/^tutorial-arrow-(up|down)$/);
  await expect.poll(() => callout.evaluate((el) => getComputedStyle(el, "::after").backgroundColor))
    .toBe("rgb(255, 228, 150)");
  await page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target").click();
  await expect(page.locator(".tutorial-upgrade-target").filter({ visible: true })).toBeVisible();
  await expect(callout).toHaveClass(/tutorial-guide-callout--arrow-only/);
  await page.locator(".tutorial-upgrade-target").filter({ visible: true }).click();
  const levelHint = page.getByRole("dialog", { name: "Defense level" });
  await expect(levelHint).toBeVisible();
  await expect(levelHint).toContainText("Two lights mean level 2");
  const levelRing = page.locator(".tutorial-level-ring");
  await expect(levelRing).toBeVisible();
  await expect.poll(async () => {
    const card = (await levelHint.boundingBox())!;
    const ring = (await levelRing.boundingBox())!;
    const arrow = await levelHint.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--level-hint-arrow-x")));
    return Math.abs(card.x + arrow - (ring.x + ring.width / 2));
  }).toBeLessThan(2);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaTutorialHint.level-marker"))).toBe("1");
  await expect(callout).toBeHidden();
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
  await expect(page.locator("#hudSpeed")).toBeDisabled();
  await expect(levelHint.getByRole("button", { name: "Got it" })).toBeFocused();
  await levelHint.getByRole("button", { name: "Got it" }).click();
  await expect(levelHint).toBeHidden();
  await expect(page.locator("#sendWave")).toHaveClass(/tutorial-send-wave-seen/);
  await expect(page.locator(".tutorial-send-wave-hint")).toBeHidden();
  await expect.poll(() => page.locator("#sendWave").evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("tutorial-arrow-up");
  await page.getByRole("button", { name: "HUD settings" }).click();
  await page.getByRole("button", { name: "Review tutorial tips" }).click();
  await expect(page.locator("#hudTutorialTipsResetStatus")).toContainText("Tips restored");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaTutorialHint.select-upgrade"))).toBeNull();
});

test("building remains available after the guided objectives are complete", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    startingShells: 100,
    objectives: [{ wave: 1, action: "build", defense: "arc_spine", position: [6, 3] }],
  });
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", firstSpark.id);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(page.getByRole("region", { name: "Tutorial objectives" })).toContainText("Objectives complete");
  const toggle = page.getByRole("button", { name: "DEFENSES" });
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  const tower = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');
  await expect(tower).toBeEnabled();
  await tower.click();
  await expect(page.locator("#placementDock")).toBeVisible();
});

test("a shell shortfall keeps the guided build and upgrade available", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    startingShells: 20,
    objectives: [
      { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
      { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ],
  });
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  await expect(objectives).toContainText("Tutorial covers 5 shells");
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await expect(page.locator("#placementShellSummary")).toHaveText("Tutorial covers 5 shells on the marked tile.");
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(page.locator("#statShells")).toHaveText("0");
  await expect(objectives).toContainText("Tutorial covers 50 shells");
  await page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target").click();
  await page.locator(".tutorial-upgrade-target").filter({ visible: true }).click();
  await expect(objectives).toContainText("2 / 2");
  await expect(page.locator("#statShells")).toHaveText("0");
});

test("Send Wave is highlighted when only future tutorial objectives remain", async ({ page }) => {
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", firstSpark.id);
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  const send = page.locator("#sendWave");
  const tower = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');
  const hint = send.locator(".tutorial-send-wave-hint");

  await expect(hint).toBeHidden();
  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
  await tower.click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(objectives).toContainText("1 / 3");
  await expect(send).toHaveClass(/tutorial-send-wave-target/);
  await expect(send).toHaveCSS("border-top-color", "rgb(255, 228, 150)");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText("Start the next wave when your defenses are ready.");
  await expect(send).toHaveAccessibleDescription("Start the next wave when your defenses are ready.");
  expect((await hint.boundingBox())!.y).toBeGreaterThan((await send.boundingBox())!.y);

  await page.locator("#hudSpeed").selectOption("2");
  await send.click();
  await expect(send).toBeDisabled();
  await expect(hint).toBeHidden();
  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
  await expect(tower).toHaveClass(/tutorial-armory-target/, { timeout: 35_000 });
  await expect(send).toBeEnabled();
  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
});

test("clearing the waves with a missing objective requires a retry", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20, {
    objectives: [{ wave: 1, action: "build", defense: "arc_spine", position: [6, 3] }],
  });
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  await page.locator("#sendWave").click();
  await expect(page.getByRole("dialog", { name: "Objectives incomplete" })).toBeVisible({ timeout: 35_000 });
  await expect(page.locator("#overlayBtnNext")).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaClearedMissions"))).toBeNull();
  await page.locator("#overlayBtnRetry").click();
  await expect(page.locator("#overlay")).toBeHidden();
  await expect(page.locator("#tutorialObjectives")).toContainText("0 / 1");
  await expect(page.locator("#hudSpeed")).toHaveValue("1");
});

async function dive(page: Page, name: string, mapId: string): Promise<void> {
  await expect(page.getByRole("dialog").getByRole("heading", { name })).toBeVisible();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 40_000 });
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", mapId);
}

test("the first armor break slows Bubble Narrows before pausing for Continue", async ({ page }) => {
  await seedTutorialProgress(page, [firstSpark.id]);
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, bubbleNarrows.name, bubbleNarrows.id);

  const build = async (type: string, name: string) => {
    await page.locator(`#defenseInventoryGrid [data-defense="${type}"].tutorial-armory-target`).click({ timeout: 30_000 });
    await page.getByRole("button", { name: `Build ${name} on marked tile` }).press("Enter");
  };
  const send = page.locator("#sendWave");
  const speed = page.locator("#hudSpeed");
  const lesson = page.getByRole("dialog", { name: "Armor broken" });
  await build("bubble_shotgun", "Bubble Machine Gun");
  await build("arc_spine", "Arc Spine");
  await expect(lesson).toBeHidden();
  await speed.selectOption("5");
  await send.click();
  await build("arc_spine", "Arc Spine");
  await page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target").click({ timeout: 30_000 });
  await page.locator(".tutorial-upgrade-target").filter({ visible: true }).click();
  await page.getByRole("dialog", { name: "Defense level" }).getByRole("button", { name: "Got it" }).click();
  await build("bubble_shotgun", "Bubble Machine Gun");

  const lessonCard = page.locator(".tutorial-armor-lesson");
  await expect(lessonCard).toBeAttached({ timeout: 30_000 });
  await expect(lessonCard).toBeHidden();
  await expect(speed).toHaveValue("0.15");
  await expect(lesson).toBeVisible();
  await expect(page.locator("#waveProgressFraction")).toHaveText(/3\s*\/\s*3/);
  await expect(lesson).toContainText(/enraged.*moves faster/);
  await expect(speed).toHaveValue("0");
  const continueButton = lesson.getByRole("button", { name: "Continue" });
  await expect(continueButton).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(lesson).toBeVisible();
  await continueButton.press("Enter");
  await expect(lesson).toBeHidden();
  await expect(speed).toHaveValue("5");
  await returnFromVictory(page);
  await expect(page.locator("#descentProgress")).toHaveText("2 / 4 cleared");
});

test("clearing First Spark unlocks Bubble Narrows and Bubble Machine Gun after reload", async ({ page }) => {
  await shortenPhase(page, "01-first-spark.json", firstSpark, 20);
  await page.goto("/play?legacyTutorial=1");
  const nav = page.getByRole("navigation", { name: "Campaign navigation" });
  await expect(nav.getByRole("link")).toHaveText(["Tutorial", "Normal", "Hard", "Nightmare"]);
  await expect(nav.getByRole("link", { name: "Tutorial" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Tutorial" }).locator(".descent__trail-badge use"))
    .toHaveAttribute("href", "#trailUnlocked");
  await expect(nav.getByRole("link", { name: "Normal" })).toBeDisabled();
  await expect(nav.getByRole("link", { name: "Hard" })).toBeDisabled();
  await expect(nav.getByRole("link", { name: "Nightmare" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Tutorial", exact: true })).toBeVisible();
  const phases = page.locator(".descent-node");
  await expect(phases).toHaveCount(4);
  await expect(page.locator(".descent-node:disabled")).toHaveCount(3);
  await expect(page.getByText("Clear First Spark to unlock.")).toBeVisible();

  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(1);
  await expect(armory).toHaveAttribute("data-defense", "arc_spine");
  await page.locator("#sendWave").click();
  await returnFromVictory(page);
  await expect(page.locator("#descentProgress")).toHaveText("1 / 4 cleared");
  await expect(phases.nth(1)).toBeEnabled();
  await expect(phases.nth(2)).toBeDisabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("02 · Bubble Narrows");
  await expect(phases.nth(1)).toBeEnabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, bubbleNarrows.name, bubbleNarrows.id);
  await expect(armory).toHaveCount(2);
  await expect(armory.nth(0)).toHaveAttribute("data-defense", "arc_spine");
  await expect(armory.nth(1)).toHaveAttribute("data-defense", "bubble_shotgun");
  await expect(page.locator("#waveProgressFraction")).toHaveText(/1\s*\/\s*3/);
  await page.locator("#btnMainMenu").click();
  await page.locator("#quitConfirmYes").click();
  await expect(page.locator("#descentProgress")).toHaveText("1 / 4 cleared");

  await page.goto("/play?difficulty=normal");
  await expect(page.getByRole("heading", { name: "Normal", exact: true })).toBeVisible();
  await expect(phases).toHaveCount(15);
  await expect(page.locator(".descent-node:disabled")).toHaveCount(15);
  await expect(page.locator("#descentProgress")).toHaveText("0 / 15 cleared");
});

test("clearing Bubble Narrows unlocks Tideheart Reach, Vibration Zone, and Tideheart Laser", async ({ page }) => {
  await seedTutorialProgress(page, [firstSpark.id]);
  await shortenPhase(page, "03-bubble-narrows.json", bubbleNarrows, 20);
  await page.goto("/tutorial/?legacyTutorial=1");
  const third = page.locator(".descent-node").nth(2);
  await expect(third).toBeDisabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, bubbleNarrows.name, bubbleNarrows.id);
  await expect(page.locator("#defenseInventoryGrid [data-defense=vibration_zone]")).toHaveCount(0);
  await expect(page.locator("#defenseInventoryGrid [data-defense=tideheart_laser]")).toHaveCount(0);
  await page.locator("#sendWave").click();
  await returnFromVictory(page);
  await expect(page.locator("#descentProgress")).toHaveText("2 / 4 cleared");
  await expect(third).toBeEnabled();
  await expect(page.locator(".descent-node").nth(3)).toBeDisabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("03 · Tideheart Reach");
  await page.locator("#btnQuickDive").click();
  await dive(page, tideheartReach.name, tideheartReach.id);
  const armory = page.locator("#defenseInventoryGrid button[data-defense]");
  await expect(armory).toHaveCount(4);
  await expect(armory.nth(2)).toHaveAttribute("data-defense", "tideheart_laser");
  await expect(armory.nth(3)).toHaveAttribute("data-defense", "vibration_zone");
  await expect(page.locator("#waveProgressFraction")).toHaveText(/1\s*\/\s*6/);
});

test("a legacy save can replay Bubble Narrows and continue to Tideheart Reach", async ({ page }) => {
  await seedTutorialProgress(page, [
    firstSpark.id, "tutorial_02_split_current", bubbleNarrows.id, "tutorial_04_resonant_bend",
  ]);
  await page.goto("/tutorial/?legacyTutorial=1");
  await expect(page.locator("#descentProgress")).toHaveText("2 / 4 cleared");
  await expect(page.locator("#btnQuickDive")).toContainText("03 · Tideheart Reach");
  await page.locator(".descent-node").nth(1).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: bubbleNarrows.name })).toBeVisible();
  await page.locator("#descentBriefBack").click();
  await page.locator("#btnQuickDive").click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: tideheartReach.name })).toBeVisible();
});

test("mission briefing shows separate cards for armored and unarmored enemies", async ({ page }) => {
  await seedTutorialProgress(page, [firstSpark.id, bubbleNarrows.id]);
  await page.goto("/tutorial/?legacyTutorial=1");

  const threats = page.locator("#descentBriefThreats").getByRole("listitem");
  await page.locator(".descent-node").nth(1).click();
  await expect(threats).toHaveCount(3);
  const armoredCrab = threats.filter({ hasText: /Stoneclaw.*Armored/ });
  await expect(armoredCrab.getByText("×2", { exact: true })).toBeVisible();
  await expect(threats.getByText("×22", { exact: true })).toBeVisible();
  await expect(armoredCrab.locator("img")).toHaveAttribute("src", "/assets/enemies/stoneclaw-armored.png");

  await page.locator("#descentBriefBack").click();
  await page.locator(".descent-node").nth(2).click();
  await expect(threats).toHaveCount(6);
  for (const enemy of ["Stoneclaw", "Razoreel", "Abyssal Colossus"]) {
    const variants = threats.filter({ hasText: enemy });
    await expect(variants).toHaveCount(2);
    await expect(variants.filter({ hasText: "Armored" })).toHaveCount(1);
  }
  await expect(threats.filter({ hasText: /Abyssal Colossus.*Armored/ }).locator("img")).toHaveAttribute(
    "src", "/assets/enemies/abyssal-colossus-armored.png",
  );
  const armoredEel = threats.filter({ hasText: /Razoreel.*Armored/ });
  await expect(armoredEel.getByText("×20", { exact: true })).toBeVisible();
  await expect(armoredEel.locator("img")).toHaveAttribute("src", "/assets/enemies/razoreel-armored.png");
});

test("the pillar laser teaches the first blind spot during real combat", async ({ page }) => {
  await seedTutorialProgress(page, [firstSpark.id, bubbleNarrows.id]);
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, tideheartReach.name, tideheartReach.id);

  await page.locator('#defenseInventoryGrid [data-defense="tideheart_laser"]').click();
  await expect(page.getByText("Amber marks blind spots.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Build Tideheart Laser on marked tile" }).press("Enter");
  await expect(page.locator("#tutorialObjectives")).toContainText("1 / 8");

  const dialog = page.getByRole("dialog", { name: "Blind spot" });
  const speed = page.locator("#hudSpeed");
  await expect(dialog).toBeHidden();
  await speed.selectOption("5");
  await page.locator("#sendWave").click();
  await expect(page.locator(".tutorial-range-lesson")).toBeAttached({ timeout: 45_000 });
  await expect(speed).toHaveValue("0.15");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog).toContainText("The pillar blocks the beam.");
  await expect(speed).toHaveValue("0");
  await dialog.getByRole("button", { name: "Continue" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(speed).toHaveValue("5");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaTutorialBlindSpotSeen"))).toBe("1");
});

test("Tideheart Reach requires a quarter turn before placing the wave four Arc Spine", async ({ page }) => {
  await seedTutorialProgress(page, [firstSpark.id, bubbleNarrows.id]);
  await page.addInitScript(() => {
    localStorage.setItem("deepSeaTutorialArmorLessonSeen", "1");
    localStorage.setItem("deepSeaTutorialBlindSpotSeen", "1");
  });
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, tideheartReach.name, tideheartReach.id);

  const hint = page.locator("#tutorialRotateHint");
  const rotate = page.getByRole("button", { name: "Rotate camera 90°" });
  const objectives = page.getByRole("region", { name: "Tutorial objectives" });
  const send = page.locator("#sendWave");
  const tower = (type: string) => page.locator(`#defenseInventoryGrid [data-defense="${type}"].tutorial-armory-target`);
  const build = async (type: string, name: string) => {
    await tower(type).click({ timeout: 30_000 });
    await page.getByRole("button", { name: `Build ${name} on marked tile` }).press("Enter");
  };

  await build("tideheart_laser", "Tideheart Laser");
  await expect(hint).toBeHidden();
  await page.locator("#hudSpeed").selectOption("5");
  await send.click();
  await expect(page.locator("#waveProgressFraction")).toHaveText(/2\s*\/\s*6/, { timeout: 30_000 });
  await build("tideheart_laser", "Tideheart Laser");
  await send.click();
  await build("bubble_shotgun", "Bubble Machine Gun");
  await expect(hint).toBeHidden();
  await send.click();

  await expect(tower("tideheart_laser")).toBeVisible({ timeout: 30_000 });
  await expect(hint).toBeHidden();
  await build("tideheart_laser", "Tideheart Laser");
  await expect(hint).toBeHidden();

  await tower("arc_spine").click();
  const marker = page.getByRole("button", { name: "Build Arc Spine on marked tile" });
  await expect(marker).toBeVisible();
  await expect(marker).toBeDisabled();
  await expect(hint).toBeVisible();
  await expect(rotate).toHaveAccessibleDescription("Rotate 90° to place Arc Spine behind the Tideheart Laser.");
  await expect(rotate).toHaveCSS("border-top-color", "rgb(255, 228, 150)");
  await marker.dispatchEvent("click");
  const before = (await marker.boundingBox())!;
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);
  await expect(objectives).toContainText("4 / 8");

  await rotate.click();
  await expect(hint).toBeHidden();
  await expect(marker).toBeEnabled();
  const { x, y, width, height } = (await marker.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(objectives).toContainText("5 / 8");
  await expect(tower("bubble_shotgun")).toBeVisible();
  await expect(hint).toBeHidden();
});

test("clearing Tideheart Reach unlocks the ten-wave Citadel Crossroads", async ({ page }) => {
  await seedTutorialProgress(page, [firstSpark.id, bubbleNarrows.id]);
  await shortenPhase(page, "05-tideheart-reach.json", tideheartReach, 20);
  await page.goto("/tutorial/?legacyTutorial=1");
  const finale = page.locator(".descent-node").last();
  await expect(finale).toBeDisabled();
  await page.locator("#btnQuickDive").click();
  await dive(page, "Tideheart Reach", "tutorial_05_tideheart_reach");
  await page.locator("#sendWave").click();
  await returnFromVictory(page);
  await expect(page.locator("#descentProgress")).toHaveText("3 / 4 cleared");
  await expect(finale).toBeEnabled();

  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("04 · Citadel Crossroads");
  await page.locator("#btnQuickDive").click();
  await expect(page.getByText("4 coral paths", { exact: true })).toBeVisible();
  await dive(page, "Citadel Crossroads", "tutorial_06_citadel_crossroads");
  await expect(page.locator("#waveProgressFraction")).toHaveText(/1\s*\/\s*10/);
});

test("losing a tutorial phase keeps the next phase locked", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await shortenPhase(page, "01-first-spark.json", firstSpark, 1);
  await page.goto("/tutorial/?legacyTutorial=1");
  await page.locator("#btnQuickDive").click();
  await dive(page, "First Spark", "tutorial_01_first_spark");
  await page.locator("#sendWave").click();
  const result = page.getByRole("dialog", { name: "Defeat" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.locator("#overlayCitadel")).toHaveText("0 / 1");
  await expect(result.locator("#overlayWaves")).toHaveText("0 / 1");
  await expect(result.locator('[data-match-stat="enemiesLeaked"]')).toHaveText("1");
  await expect(result.getByRole("button", { name: "Retry mission" })).toBeFocused();
  await expect(page.locator("#overlayBtnMenu")).toBeInViewport();
  await page.locator("#overlayBtnMenu").click();
  await expect(page.locator("#descentProgress")).toHaveText("0 / 4 cleared");
  await expect(page.locator(".descent-node").nth(1)).toBeDisabled();
});

test("winning the tutorial finale opens its completion screen and unlocks Normal", async ({ page }) => {
  await seedTutorialProgress(page, tutorialMissionIds.slice(0, -1));
  await shortenPhase(page, "06-citadel-crossroads.json", citadelCrossroads, 20, {
    objectives: [{ wave: 1, action: "build", defense: "arc_spine", position: [8, 5] }],
  });
  await page.goto("/play?difficulty=normal&legacyTutorial=1");
  const missions = page.locator(".descent-node");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(15);
  await page.locator("#btnQuickDive").click();
  await expect(page).toHaveURL(/\/tutorial\/\?legacyTutorial=1$/);
  await expect(page.locator("#btnQuickDive")).toContainText("04 · Citadel Crossroads");
  await page.locator("#btnQuickDive").click();
  await dive(page, "Citadel Crossroads", citadelCrossroads.id);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(page.locator("#tutorialObjectives")).toContainText("Objectives complete");
  await page.locator("#sendWave").click();

  const completion = page.getByRole("dialog", { name: "Tutorial complete" });
  await expect(completion).toBeVisible({ timeout: 30_000 });
  await expect(completion.locator('[data-match-stat="defensesBuilt"]')).toHaveText("1");
  const enterCampaign = completion.getByRole("link", { name: "Enter the campaign" });
  await expect(enterCampaign).toBeFocused();
  await enterCampaign.click();
  await expect(page).toHaveURL(new URL("/play", page.url()).href, { timeout: 15_000 });
  await expect(page.locator(".descent-node:enabled")).toHaveCount(1);
  await expect(page.locator("#descentProgress")).toHaveText("0 / 15 cleared");
  await page.reload();
  await expect(missions.first()).toBeEnabled();
  const normal = page.getByRole("link", { name: "Normal" });
  await expect(normal).toBeEnabled();
  await expect(normal.locator(".descent__trail-badge use")).toHaveAttribute("href", "#trailUnlocked");
  await expect(page.getByRole("link", { name: "Tutorial" }).locator(".descent__trail-badge use"))
    .toHaveAttribute("href", "#trailCheck");
  await expect(page.getByRole("link", { name: "Hard" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Nightmare" })).toBeDisabled();
});
