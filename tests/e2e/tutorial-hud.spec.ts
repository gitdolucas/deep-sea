import { test, expect } from "@playwright/test";
import {
  seedTutorialProgress,
  tutorialMissionIds,
} from "./tutorial-progress.js";

test("V2 uses the campaign HUD from the first build to the next map", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tutorial/?start=1");
  const screen = page.locator("#gameScreen");
  await expect(screen).toHaveAttribute("data-tutorial-phase", "build", {
    timeout: 20000,
  });
  await expect(page.locator("#gameHud")).toBeVisible();
  await expect(page.locator("#statCastle")).toHaveText("72 / 72");
  await page.locator("#hudSpeed").selectOption("10");
  await page.locator("#hudPause").click();
  await expect(page.locator("#hudPause")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#hudPause").click();
  await page
    .locator('#defenseInventoryGrid [data-defense="arc_spine"]')
    .click();
  for (let i = 1; i <= 3; i++) {
    await expect(page.locator("#waveProgressFraction")).toHaveText(i + " / 3");
    await expect(page.locator("#statShells")).toHaveText("1");
    await page.locator("#tutorialTarget").click();
    await expect(page.locator("#statShells")).toHaveText("0");
    await page.locator("#sendWave").click();
    await expect(screen).toHaveAttribute(
      "data-tutorial-phase",
      i === 3 ? "end" : "build",
      { timeout: 25000 },
    );
  }
  await page.locator("#overlayBtnNext").click();
  await expect(screen).toHaveAttribute(
    "data-active-map",
    "v2_tutorial_03_bubble_narrows",
  );
  await expect(
    page.locator("#defenseInventoryGrid [data-defense]"),
  ).toHaveCount(2);
  await page.locator("#btnMainMenu").click();
  await page.locator("#quitConfirmYes").click();
  await expect(page.locator("#descentProgress")).toHaveText("1 / 4 cleared");
  await expect(page.locator("#gameMount canvas")).toHaveCount(0);
});

test("a classic save resumes on the V2 Resonant Bend through the mission menu", async ({
  page,
}) => {
  await seedTutorialProgress(page, tutorialMissionIds.slice(0, 2));
  await page.goto("/tutorial/?start=1");
  await expect(page.locator("#descentProgress")).toHaveText("2 / 4 cleared");
  await page.locator("#btnQuickDive").click();
  await expect(page.locator("#descentBrief")).toContainText("Resonant Bend");
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute(
    "data-active-map",
    "v2_tutorial_04_resonant_bend",
    { timeout: 20000 },
  );
  await expect(
    page.locator("#defenseInventoryGrid [data-defense]"),
  ).toHaveCount(3);
  await expect(page.locator("#gameMount canvas")).toBeVisible();
});
