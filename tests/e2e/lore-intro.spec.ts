import { expect, test } from "@playwright/test";
import { LORE_INTRO_SEEN_KEY } from "../../src/render/lore-intro-progress.js";

test.use({ storageState: { cookies: [], origins: [] } });

test("plays on the first visit to the game, remembers skipping, and replays from the menu", async ({ page }) => {
  await page.goto("/play");
  const intro = page.getByRole("dialog", { name: "Abertura de Deep Abyss" });
  await expect(intro).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), LORE_INTRO_SEEN_KEY)).toBeNull();

  await intro.getByRole("button", { name: "Pular abertura" }).click();
  await expect(intro).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), LORE_INTRO_SEEN_KEY)).toBe("1");

  await page.reload();
  await expect(intro).toHaveCount(0);
  const replay = page.getByRole("button", { name: "Rever lore" });
  await replay.click();
  await expect(intro).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(intro).toHaveCount(0);
  await expect(replay).toBeFocused();
});

test("remembers reading the reduced-motion opening", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play");
  const intro = page.getByRole("dialog", { name: "Abertura de Deep Abyss" });
  await expect(intro.getByText("A poluição chegou à cidadela.", { exact: false })).toBeVisible();
  await expect(intro.locator("canvas")).toHaveCount(0);
  await intro.getByRole("button", { name: "Ir para o menu" }).click();
  await page.reload();
  await expect(intro).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rever lore" })).toBeVisible();
});

test("opens a direct tutorial link without consuming the game opening", async ({ page }) => {
  await page.goto("/tutorial/");
  await expect(page.getByRole("dialog", { name: "Abertura de Deep Abyss" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rever lore" })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), LORE_INTRO_SEEN_KEY)).toBeNull();
});
