import { expect, test, type Page } from "@playwright/test";
import type { MapDocument } from "../../src/game/map-types.js";

test.use({ locale: "en-US" });

async function authorMap(page: Page, name: string, fragile = false): Promise<void> {
  await page.goto("/map-builder.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Map name")).toHaveValue("New map");
  await page.getByLabel("Map name").fill(name);
  await page.getByRole("button", { name: "Citadel", exact: true }).click();
  await page.locator('[data-cell="6,4"]').click();
  await page.getByRole("button", { name: "Spawn point", exact: true }).click();
  await page.locator('[data-cell="1,4"]').click();
  await page.locator('[data-cell="3,4"]').click();
  await page.locator('[data-cell="6,4"]').click();
  await page.getByRole("button", { name: "Decoration", exact: true }).click();
  await page.locator('[data-cell="2,2"]').click();

  if (fragile) {
    await page.getByText("Grid and Citadel settings", { exact: true }).click();
    await page.getByLabel("Citadel health").fill("1");
    await page.getByLabel("Citadel health").press("Tab");
  }

  await page.getByRole("button", { name: "Continue to waves" }).click();
  await page.getByRole("button", { name: "+ Wave", exact: true }).click();
  await page.getByLabel("Wave shell reward").fill("24");
  await page.getByLabel("Delay (s)").fill("0.5");
  await page.getByLabel("Delay (s)").press("Tab");
  await expect(page.getByText(/Last spawn at 0\.5 s/)).toBeVisible();
  await page.getByText("Variant, armor, and stats").click();
  await page.getByLabel("Speed multiplier").fill("8");
  await page.getByLabel("Speed multiplier").press("Tab");

  await expect(page.getByRole("button", { name: "Save map locally" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export JSON" })).toBeDisabled();
}

test("a submitted playtest victory unlocks the tested snapshot, local play and export", async ({ page }) => {
  await authorMap(page, "Recife de teste");
  await page.getByRole("button", { name: "Start playtest" }).click();
  await expect(page.locator("#wavePrepTimer")).toBeVisible({ timeout: 25_000 });
  await page.locator("#sendWave").click();
  await page.locator("#hudSpeed").selectOption("5");
  const victory = page.getByRole("dialog", { name: "Victory" });
  await expect(victory).toBeVisible({ timeout: 25_000 });
  await expect(victory.locator("#overlayWaves")).toHaveText("1 / 1");
  const originalViewport = page.viewportSize()!;
  const actions = victory.locator(".match-result__action-group > .overlay-btn:not([hidden])");
  await expect(actions).toHaveCount(3);
  await expect(actions.last()).toHaveAttribute("id", "overlayBtnMapBuilder");
  await expect(actions.locator(".overlay-btn__icon")).toHaveCount(3);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const action of await actions.all()) {
    await expect(action).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize(originalViewport);
  await victory.getByRole("button", { name: "Submit victory" }).click();

  await expect(page.getByText("Victory recorded for this version of the map.")).toBeVisible();
  await page.getByRole("button", { name: "Save map locally" }).click();
  await expect(page.getByRole("button", { name: "Map saved" })).toBeDisabled();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  let contents = "";
  for await (const chunk of stream) contents += chunk.toString();
  const exported: MapDocument = JSON.parse(contents);
  expect(exported).toMatchObject({
    name: "Recife de teste",
    castle: { position: [6, 4] },
    spawnPoints: [{ position: [1, 4], pathIds: ["path_1"] }],
    paths: [{ id: "path_1", waypoints: [[1, 4], [3, 4], [6, 4]] }],
    decorations: [{ type: "coral_branch", position: [2, 0, 2] }],
    waves: [{ shellBudget: 24, groups: [{ spawnId: "spawn_1", pathId: "path_1", speedMultiplier: 8 }] }],
  });

  await page.getByLabel("Wave shell reward").fill("25");
  await page.getByLabel("Wave shell reward").press("Tab");
  await expect(page.getByRole("button", { name: "Save map locally" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export JSON" })).toBeDisabled();

  await page.getByRole("button", { name: "Local maps" }).click();
  const library = page.getByRole("dialog", { name: "Local maps" });
  await expect(library.getByText("Recife de teste")).toBeVisible();
  await library.getByRole("link", { name: "Play" }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", exported.id);
  await expect(page.locator("#gameMount canvas")).toBeVisible({ timeout: 25_000 });
});

test("a defeated playtest restores the draft and keeps publishing locked", async ({ page }) => {
  await authorMap(page, "Recife frágil", true);
  await page.getByRole("button", { name: "Start playtest" }).click();
  await expect(page.locator("#wavePrepTimer")).toBeVisible({ timeout: 25_000 });
  await page.locator("#sendWave").click();
  await page.locator("#hudSpeed").selectOption("5");
  const defeat = page.getByRole("dialog", { name: "Defeat" });
  await expect(defeat).toBeVisible({ timeout: 25_000 });
  await defeat.getByRole("button", { name: "Back to Map Builder" }).click();

  await expect(page.getByLabel("Wave shell reward")).toHaveValue("24");
  await expect(page.getByRole("button", { name: "Save map locally" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export JSON" })).toBeDisabled();
});

test("a draft with a retired enemy can be repaired without losing its wave", async ({ page }) => {
  await authorMap(page, "Old draft");
  await page.evaluate(() => {
    const key = "deepSeaMapBuilderDraft";
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    draft.waves[0].groups[0].enemyType = "retired_enemy";
    sessionStorage.setItem(key, JSON.stringify(draft));
  });
  await page.reload();
  await page.getByRole("button", { name: "Continue to waves" }).click();
  const enemy = page.getByRole("combobox", { name: "Enemy", exact: true });
  await expect(enemy).toHaveValue("");
  await expect(page.getByRole("button", { name: "Start playtest" })).toBeDisabled();
  await enemy.selectOption("razoreel");
  await expect(page.getByRole("button", { name: "Start playtest" })).toBeEnabled();
  await expect(page.getByLabel("Wave shell reward")).toHaveValue("24");
  await expect(page.getByLabel("Delay (s)")).toHaveValue("0.5");
});
