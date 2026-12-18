import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { hardMissionIds, normalMissionIds, seedTutorialProgress, tutorialMissionIds } from "./tutorial-progress.js";

const nightmareMissionIds = readdirSync(new URL("../../data/campaign/", import.meta.url))
  .filter((name) => /^map-\d\d-.*\.json$/.test(name))
  .sort()
  .map((name) => (JSON.parse(readFileSync(new URL(`../../data/campaign/${name}`, import.meta.url), "utf8")) as { id: string }).id);

test.use({ locale: "pt-BR" });

test("home links to the game and opens technical sheets with keyboard focus", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Deep\s*Abyss TD/i);
  await expect(page.getByRole("button", { name: "Skip intro" })).toHaveCount(0);
  const defenses = page.getByRole("region", { name: "Defenses" });
  await expect(defenses.getByRole("listitem")).toHaveCount(5);
  await expect(defenses.getByRole("button", { name: /Ink Veil/ })).toHaveCount(0);

  const enemy = page.getByRole("button", { name: /Stoneclaw/ });
  await enemy.press("Enter");
  const enemySheet = page.getByRole("dialog", { name: "Stoneclaw" });
  await expect(enemySheet.getByRole("definition").filter({ hasText: /^36 HP$/ })).toBeVisible();
  await expect(enemySheet.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(enemySheet).toHaveCount(0);
  await expect(enemy).toBeFocused();

  const defense = page.getByRole("button", { name: /Arc Spine/ });
  await defense.click();
  const defenseSheet = page.getByRole("dialog", { name: "Arc Spine" });
  await expect(defenseSheet.getByRole("table", { name: "Stats by level" }).getByRole("row")).toHaveCount(4);
  await defenseSheet.getByRole("button", { name: "Close" }).click();
  await expect(defense).toBeFocused();

  await page.getByRole("link", { name: "Play now" }).click();
  await expect(page).toHaveURL(/\/tutorial\/\?start=1$/);
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", "tutorial_01_first_spark");
  await expect(page.locator("#mainMenu")).toBeHidden();
  await expect(page.getByRole("region", { name: "Tutorial objectives" })).toContainText("Build Arc Spine", { timeout: 20_000 });
  await expect(page.locator("#gameMount")).not.toHaveAttribute("data-citadel-opening", "");
  await expect(page.getByRole("dialog", { name: "Deep Abyss intro" })).toHaveCount(0);
});

test("Play links resume the campaign after the tutorial", async ({ page }) => {
  await seedTutorialProgress(page);
  await page.goto("/");
  const playLinks = page.getByRole("link", { name: /^Play(?: now)?$/i });
  await expect(playLinks).toHaveCount(3);
  for (const link of await playLinks.all()) {
    await expect(link).toHaveAttribute("href", "/tutorial/?start=1");
  }
  await page.getByRole("link", { name: "Play now" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.locator("#mainMenu")).toHaveAttribute("data-trail", "normal");
  await expect(page.getByRole("button", { name: /Mission 1: Lantern Bend/ })).toHaveAttribute("aria-current", "step");
});

for (const scenario of [
  { name: "unfinished tutorial", cleared: tutorialMissionIds.slice(0, 2), trail: "tutorial", mission: 3, url: /\/tutorial\/\?start=1$/ },
  { name: "normal progress", cleared: [...tutorialMissionIds, ...normalMissionIds.slice(0, 2)], trail: "normal", mission: 3, url: /\/play$/ },
  { name: "hard progress", cleared: [...tutorialMissionIds, ...normalMissionIds, ...hardMissionIds.slice(0, 2)], trail: "hard", mission: 3, url: /\/play\?difficulty=hard$/ },
  { name: "nightmare unlocked", cleared: [...tutorialMissionIds, ...normalMissionIds, ...hardMissionIds], trail: "nightmare", mission: 1, url: /\/play\?difficulty=nightmare$/ },
  { name: "nightmare progress", cleared: [...tutorialMissionIds, ...normalMissionIds, ...hardMissionIds, ...nightmareMissionIds.slice(0, 2)], trail: "nightmare", mission: 3, url: /\/play\?difficulty=nightmare$/ },
  { name: "completed campaign", cleared: [...tutorialMissionIds, ...normalMissionIds, ...hardMissionIds, ...nightmareMissionIds], trail: "nightmare", mission: nightmareMissionIds.length, url: /\/play\?difficulty=nightmare$/ },
]) {
  test(`start link resumes ${scenario.name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedTutorialProgress(page, scenario.cleared);
    await page.goto("/tutorial/?start=1");
    await expect(page).toHaveURL(scenario.url);
    await expect(page.locator("#mainMenu")).toHaveAttribute("data-trail", scenario.trail);
    await expect(page.getByRole("button", { name: new RegExp(`Mission ${scenario.mission}:`) })).toHaveAttribute("aria-current", "step");
  });
}

test("tutorial tab remains available after progressing", async ({ page }) => {
  await seedTutorialProgress(page, [...tutorialMissionIds, ...normalMissionIds]);
  await page.goto("/tutorial/");
  await expect(page.locator("#mainMenu")).toHaveAttribute("data-trail", "tutorial");
});

test("supply sheets fill the mobile viewport and old campaign URLs reach the game", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /Freeze/ }).click();
  const sheet = page.getByRole("dialog", { name: "Freeze" });
  await expect(sheet.getByText("450 shells")).toBeVisible();
  await expect(sheet.getByRole("definition").filter({ hasText: /^3 s$/ })).toBeVisible();
  await expect(sheet.getByRole("definition").filter({ hasText: /^50%$/ })).toBeVisible();
  expect(await sheet.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  const board = sheet.getByRole("group", { name: /3D supply card preview/ });
  await expect(board.locator("canvas")).toBeVisible();
  await board.click();
  await expect(sheet.locator("output")).toHaveText(/enemies frozen/);
  await sheet.getByRole("button", { name: "Close" }).click();

  await page.goto("/?difficulty=normal");
  await expect(page).toHaveURL(/\/play\?difficulty=normal$/);
  await expect(page.locator("#mainMenu")).toBeVisible();
});

test("each supply sheet applies its card on the 3D board and releases the canvas", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");

  const cards = [
    ["Citadel Repair", "5 HP", /\+5 HP · 15\/20 HP/],
    ["Armor Break", "100% of remaining armor", /3 enemies lost their armor/],
    ["Freeze", "50%", /5 enemies frozen/],
    ["Defense Boost", "+1 level", /2 defenses upgraded/],
  ] as const;
  for (const [name, stat, afterCast] of cards) {
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet.getByRole("heading", { name: "How to use" })).toBeVisible();
    await expect(sheet.getByText(stat, { exact: true })).toBeVisible();
    const board = sheet.getByRole("group", { name: /3D supply card preview/ });
    await expect(board.locator("canvas")).toBeVisible({ timeout: 15_000 });
    const status = sheet.locator("output");
    await board.press("Enter");
    await expect(status).toHaveText(afterCast);
    if (name === "Armor Break") {
      await board.press("Enter");
      await expect(status).toHaveText("No armored enemies in range.");
      await expect(status).toHaveText("Armor restored.", { timeout: 9000 });
      await board.press("Enter");
      await expect(status).toHaveText(afterCast);
    }
    if (name === "Defense Boost" || name === "Citadel Repair") {
      await sheet.getByRole("button", { name: "Reset" }).click();
      await board.press("Enter");
      await expect(status).toHaveText(afterCast);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("#supply-preview canvas")).toHaveCount(0);
  }
});

test("the Razoreel preview responds to the pointer and releases its canvas on close", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: /Razoreel/ }).click();
  const sheet = page.getByRole("dialog", { name: "Razoreel" });
  const stage = sheet.getByRole("group", { name: /3D enemy preview/ });
  const canvas = stage.locator("canvas");
  await expect(canvas).toBeVisible();
  const before = await canvas.screenshot();
  await stage.click({ position: { x: 120, y: 240 } });
  expect(await canvas.screenshot()).not.toEqual(before);

  await expect(sheet.getByRole("heading", { name: "Variants" })).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Armored Razoreel", exact: true })).toBeVisible();
  const clip = sheet.getByRole("combobox", { name: "Enemy animation" });
  await clip.selectOption("enraged");
  await sheet.getByRole("button", { name: "Play GIF" }).click();
  await expect(sheet.getByRole("img", { name: "Razoreel — Enraged" })).toHaveAttribute("src", /enraged.*\.gif/);
  await clip.selectOption("spawn");
  await expect(sheet.getByRole("img", { name: "Razoreel — Spawn" })).toHaveAttribute("src", /spawn.*\.gif/);
  await expect(sheet.getByText("Spawn · 3.25 s")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator("#enemy-preview canvas")).toHaveCount(0);
});

test("the enemy catalog shows only Stoneclaw, Razoreel and Abyssal Colossus", async ({ page }) => {
  await page.goto("/");
  const enemies = page.getByRole("region", { name: "Enemies" });
  await expect(enemies.getByRole("listitem")).toHaveText([/Stoneclaw/, /Razoreel/, /Abyssal Colossus/]);
});

test("defense previews idle, then attack on the card and in the technical sheet", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("button", { name: /Arc Spine/ });
  const artwork = page.getByRole("listitem").filter({ has: card }).getByRole("button", { name: "Test attack" });
  await artwork.scrollIntoViewIfNeeded();
  const thumbnail = artwork.locator("canvas");
  await expect(thumbnail).toBeVisible();
  const thumbnailBefore = await thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await expect.poll(() => thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()))
    .not.toEqual(thumbnailBefore);

  await artwork.click({ position: { x: 25, y: 20 } });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await card.click();
  const sheet = page.getByRole("dialog", { name: "Arc Spine" });
  const preview = sheet.getByRole("button", { name: /Fire the defense at levels 1, 2, and 3/ });
  const canvas = preview.locator("canvas");
  await expect(canvas).toBeVisible();
  const before = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  await preview.hover({ position: { x: 30, y: 80 } });
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())).not.toEqual(before);

  await page.emulateMedia({ reducedMotion: "reduce" });
  const impactAlpha = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const x = Math.round(100 * element.width / element.clientWidth);
    const y = Math.round(120 * element.height / element.clientHeight);
    const rgba = element.getContext("2d")!.getImageData(x - 10, y - 10, 20, 20).data;
    return rgba.filter((value, i) => i % 4 === 3 && value > 0).length;
  });
  expect(await impactAlpha()).toBe(0);
  await preview.click({ position: { x: 100, y: 120 } });
  await expect.poll(impactAlpha).toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(page.locator("#defense-preview canvas")).toHaveCount(0);
  await expect(thumbnail).toBeVisible();
});

test("Vibration Zone stomps in place at either side of the preview", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: /Vibration Zone/ }).click();
  const preview = page.getByRole("button", { name: /Trigger the area attack at levels 1, 2, and 3/ });
  const canvas = preview.locator("canvas");
  await expect(canvas).toBeVisible();
  const frame = () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  const idle = await frame();
  const { width } = (await preview.boundingBox())!;
  await preview.click({ position: { x: 30, y: 110 } });
  const left = await frame();
  expect(left).not.toBe(idle);
  await preview.click({ position: { x: width - 30, y: 110 } });
  expect(await frame()).toBe(left);
  await page.keyboard.press("Escape");
  await expect(page.locator("#defense-preview canvas")).toHaveCount(0);
});
