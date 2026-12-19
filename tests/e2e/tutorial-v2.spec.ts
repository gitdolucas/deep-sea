import { expect, test } from "@playwright/test";
import { seedTutorialProgress } from "./tutorial-progress.js";

test("V2 gates the siege, guides the first construction and saves the next mission", async ({
  page,
}) => {
  test.setTimeout(75_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.text().includes("Shader Error")) errors.push(msg.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tutorial-v2.html?mission=4");
  await expect(page.locator("#title")).toHaveText("Primeira faísca");
  await expect(page.locator("#forecast")).toHaveText(/18 Stoneclaws/i);
  const primary = page.locator("#action");
  await page.locator("#speed").click();
  await page.locator("#speed").click();
  for (let wave = 1; wave <= 3; wave++) {
    await page.locator("#pin").click();
    await expect(primary).toHaveText("Iniciar onda " + wave);
    await primary.click();
    await expect(primary).toBeEnabled({ timeout: 20000 });
  }
  await expect(primary).toHaveText("Próxima missão");
  await page.goto("/tutorial-v2.html");
  await expect(page.locator("#title")).toHaveText("Estreito das bolhas");
  await expect(primary).toHaveText("Construir Bubble Machine Gun", {
    timeout: 15000,
  });
  expect(errors).toEqual([]);
});

test("V2 allows a losing build and resets the siege on retry", async ({
  page,
}) => {
  test.setTimeout(90000);
  await seedTutorialProgress(page, [
    "v2_tutorial_01_first_spark",
    "v2_tutorial_03_bubble_narrows",
    "v2_tutorial_04_resonant_bend",
  ]);
  await page.goto("/tutorial-v2.html");
  await page.locator("#speed").click();
  await page.locator("#speed").click();
  const primary = page.locator("#action");
  // The first two waves can now breach the wall without a counter.
  for (let wave = 0; wave < 2; wave++) {
    await page
      .locator("#choices button")
      .filter({ hasText: "Vibration Zone" })
      .click();
    await primary.click();
    await primary.click();
    await expect(primary).toBeEnabled({ timeout: 20000 });
  }
  await expect(primary).toHaveText("Tentar novamente");
  await primary.click();
  await expect(primary).toHaveText("Construir Arc Spine", { timeout: 15000 });
  await expect(page.locator("#hp")).toHaveText("72 / 72");
});
