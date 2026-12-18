import { expect, test, type Page } from "@playwright/test";
import map from "../../data/maps/map-01-tutorial.json" with { type: "json" };
import type { OrthographicCamera } from "three";
import type { MapDocument } from "../../src/game/map-types.js";
import type { GridPos } from "../../src/game/types.js";
import { buildCostL1 } from "../../src/game/defense-build-costs.js";
import { seedHardProgress } from "./tutorial-progress.js";

test.describe.configure({ timeout: 90_000 });

declare global {
  interface Window {
    placementTestGame?: { camera: OrthographicCamera; doc: MapDocument };
  }
}

async function projectTile(page: Page, tile: GridPos): Promise<{ x: number; y: number }> {
  return page.evaluate(async ({ tile, modulePath }) => {
    const { worldFromGrid } = await import(modulePath);
    const { camera, doc } = window.placementTestGame!;
    const canvas = document.querySelector("#gameMount canvas")!.getBoundingClientRect();
    camera.updateMatrixWorld();
    const point = worldFromGrid(...tile, doc, 0).project(camera);
    return { x: canvas.left + (point.x + 1) * canvas.width / 2, y: canvas.top + (1 - point.y) * canvas.height / 2 };
  }, { tile, modulePath: "/src/render/board.ts" });
}

async function openPlacementMap(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedHardProgress(page);
  await page.route(/\/data\/campaign\/map-01-tutorial\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ contentType: "text/javascript", body: `export default ${JSON.stringify(map)}` }),
  );
  await page.goto("/play?difficulty=nightmare");
  await page.evaluate(async modulePath => {
    const { GameApp } = await import(modulePath);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: NonNullable<Window["placementTestGame"]>, ...args: unknown[]) {
      window.placementTestGame = this;
      return start.apply(this, args);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
}

test("placement marks valid and blocked tiles and only spends on confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openPlacementMap(page);
  const cannon = page.locator('.pick[data-defense="current_cannon"]');
  const arcSpine = page.locator('.pick[data-defense="arc_spine"]');
  const dock = page.getByRole("region", { name: "Defense placement" });
  const shells = page.locator("#statShells");
  const feedback = dock.getByRole("status");
  await arcSpine.click();
  await cannon.click();
  await expect(dock).toContainText("Pressure Nautilus · L1");
  await expect(dock.locator("#placementCost")).toHaveText(`${buildCostL1("current_cannon")} shells`);
  await expect(page.locator("#statCastle")).toBeVisible();
  await expect(page.locator("#hudSpeed")).toBeEnabled();

  const path = await projectTile(page, [4, 5]);
  await page.mouse.move(path.x, path.y);
  await expect(feedback).toHaveText("Enemy route");
  await expect(page.locator("#placementMarker")).toHaveText("Enemy route");
  await page.mouse.click(path.x, path.y);
  await expect(shells).toHaveText(String(map.startingShells));

  let build = await projectTile(page, [3, 5]);
  await page.mouse.move(build.x, build.y);
  await expect(feedback).toHaveText("Valid placement");
  await expect(page.locator("#placementMarker")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dock).toBeHidden();
  await expect(page.locator("#placementMarker")).toBeHidden();
  await expect(cannon).toBeFocused();
  await expect(shells).toHaveText(String(map.startingShells));

  await cannon.click();
  build = await projectTile(page, [3, 5]);
  await page.mouse.move(build.x, build.y);
  await expect(feedback).toHaveText("Valid placement");
  await page.mouse.click(build.x, build.y);
  await expect(shells).toHaveText("0");

  await arcSpine.click();
  await expect(feedback).toHaveText(`Need ${buildCostL1("arc_spine")} more shells`);
  await dock.getByRole("button", { name: "Cancel placement" }).click();
  await expect(dock).toBeHidden();
  await expect(shells).toHaveText("0");
});

test.describe("Touch preview", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("holding previews without spending and cancel clears the pending gesture", async ({ page }) => {
    await openPlacementMap(page);
    await page.getByRole("button", { name: "Defenses" }).tap();
    await page.locator('.pick[data-defense="arc_spine"]').tap();
    const dock = page.getByRole("region", { name: "Defense placement" });
    const shells = page.locator("#statShells");

    const touch = await page.context().newCDPSession(page);
    const tile = await projectTile(page, [3, 5]);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [tile],
    });
    await expect(dock.getByRole("status")).toHaveText("Valid placement");
    await expect(page.locator("#placementMarker")).toBeVisible();
    await expect(shells).toHaveText(String(map.startingShells));
    await page.keyboard.press("Escape");
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(dock).toBeHidden();
    await expect(page.locator("#placementMarker")).toBeHidden();
    await expect(shells).toHaveText(String(map.startingShells));
  });
});
