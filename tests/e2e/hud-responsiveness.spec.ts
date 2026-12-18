import { expect, test, type Page } from "@playwright/test";
import map from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import { buildCostL1 } from "../../src/game/defense-build-costs.js";
import { SUPPLY_CARDS } from "../../src/game/supply-cards.js";
import { seedTutorialProgress } from "./tutorial-progress.js";
import type { MapDocument } from "../../src/game/map-types.js";
import type { OrthographicCamera, Vector3 } from "three";

type HudCameraProbe = { camera: OrthographicCamera; doc: MapDocument; mapYaw: number; mapPanOffset: Vector3; mapTurn: unknown;
  pinchStartSepPx: number | null; placementArmed: boolean; canvasGestureHadMultiTouch: boolean };
declare global { interface Window { hudCameraProbe?: HudCameraProbe } }

const startingShells = map.startingShells + SUPPLY_CARDS.defenseBoost.castCost;
const viewports = [[1920, 1080], [1280, 720], [768, 1024], [390, 844], [844, 390], [320, 640]] as const;

async function startMission(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page);
  await page.route(/\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...map,
      startingShells,
      defenses: [{ id: "center-tower", type: "arc_spine", position: [6, 5], level: 1, targetMode: "first" }],
      waves: map.waves.map((wave) => ({ ...wave, prepTime: 180 })),
    })}`,
  }));
  await page.goto("/play?smartCamera=0");
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: HudCameraProbe, options?: { showMissionTip?: boolean }) {
      window.hudCameraProbe = this;
      return start.call(this, options);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#gameHud")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.locator("#hudPause").click();
}

async function cameraState(page: Page): Promise<{ zoom: number; yaw: number; pan: number[] }> {
  return page.evaluate(() => {
    const game = window.hudCameraProbe!;
    return { zoom: game.camera.zoom, yaw: game.mapYaw, pan: game.mapPanOffset.toArray() };
  });
}

async function assertLandscapeBoardClear(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const game = window.hudCameraProbe!;
    const view = document.querySelector("#gameMount canvas")!.getBoundingClientRect();
    const [width, depth] = game.doc.gridSize;
    const corners = [-width / 2, width / 2].flatMap((x) => [-depth / 2, depth / 2].map((z) => {
      const p = game.camera.position.clone().set(x, 0.06, z).project(game.camera);
      return { x: view.left + (p.x + 1) * view.width / 2, y: view.top + (1 - p.y) * view.height / 2 };
    }));
    const top = document.querySelector(".hud-vitals")!.getBoundingClientRect().bottom;
    const bottom = document.getElementById("hudRightRail")!.getBoundingClientRect().top;
    const boardWidth = Math.max(...corners.map((p) => p.x)) - Math.min(...corners.map((p) => p.x));
    const boardTop = Math.min(...corners.map((p) => p.y));
    const boardBottom = Math.max(...corners.map((p) => p.y));
    return boardWidth > 150 && boardTop > top && boardBottom < bottom ? [] :
      [{ boardWidth, boardTop, boardBottom, top, bottom, zoom: game.camera.zoom, pan: game.mapPanOffset.toArray() }];
  }), { timeout: 10_000 }).toEqual([]);
}

async function assertReadableVitals(page: Page): Promise<void> {
  const contrast = await page.evaluate(() => {
    const luminance = (rgb: number[]) => rgb.map((channel) => {
      const s = channel / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i]!, 0);
    const rgb = (color: string) => color.match(/[\d.]+/g)!.map(Number);
    const backdrop = getComputedStyle(document.querySelector(".hud-vitals")!).backgroundImage;
    const stops = [...backdrop.matchAll(/rgba?\([^)]+\)/g)].map((match) => {
      const [r, g, b, alpha = 1] = rgb(match[0]);
      return luminance([r!, g!, b!].map((value) => value * alpha + 255 * (1 - alpha)));
    });
    const brightest = Math.max(...stops);
    return [".hud-vitals .label", "#statCastle", "#statShells", "#waveProgressStatus"].map((selector) => {
      const text = luminance(rgb(getComputedStyle(document.querySelector(selector)!).color));
      return (Math.max(text, brightest) + 0.05) / (Math.min(text, brightest) + 0.05);
    });
  });
  for (const ratio of contrast) expect(ratio).toBeGreaterThanOrEqual(4.5);
}

async function assertHudInsideSafeArea(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const safe = document.getElementById("hudSafeArea")!.getBoundingClientRect();
    const selectors = [".hud-vitals", "#statCastle", "#statShells", "#waveProgressHost", "#hudPause", "#hudSpeed",
      "#sendWave", "#btnMainMenu", "#hudRightRail", "#btnDefensesToggle", "#hudUtilities", "#spellPanel", "#placementDock",
      ".defense-cell-actions", ".spawn-wave-chip:not([hidden])", ".spawn-wave-manifest__trigger", ".spawn-wave-manifest__panel"];
    const outside = selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector)).flatMap((element) => {
      if (element.closest("[hidden]")) return [];
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return [];
      return rect.left >= safe.left - 1 && rect.right <= safe.right + 1 &&
        rect.top >= safe.top - 1 && rect.bottom <= safe.bottom + 1 ? [] : [selector];
    }));
    const regions = [".hud-vitals", "#hudRightRail", "#hudUtilities", "#placementDock", "#spellPanel"];
    const rects = regions.flatMap((selector) => {
      const el = document.querySelector(selector)!;
      const box = el.getBoundingClientRect();
      return !el.closest("[hidden]") && box.width && box.height ? [[selector, box] as const] : [];
    });
    const overlaps = rects.flatMap(([selector, a], i) => rects.slice(i + 1).flatMap(([other, b]) =>
      a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
        ? [`${selector} overlaps ${other}`] : []));
    const undersized = ["#hudPause", "#hudSpeed", "#sendWave", "#btnMainMenu", "#btnSpells", "#rotateMapCamera", "#waveCameraToggle"].filter((selector) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return rect.width < 44 || rect.height < 44;
    });
    return [...outside, ...overlaps, ...undersized, ...(scrollX || scrollY ? ["page scrolled"] : [])];
  }), { timeout: 10_000 }).toEqual([]);
}

test("vitals, placement and spells stay usable across six viewports and safe areas", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await startMission(page);
  await assertReadableVitals(page);
  const cdp = await page.context().newCDPSession(page);
  const armory = page.getByRole("button", { name: "Defenses" });
  const dock = page.getByRole("region", { name: "Defense placement" });
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  const aim = page.getByRole("button", { name: "Aim Defense Boost" });
  const shells = page.locator("#statShells");
  for (const [width, height] of viewports) {
    await test.step(`${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      const insets = width <= 850 ? (width > height ? { top: 0, bottom: 21, left: 44, right: 28 }
        : { top: 25, bottom: 20, left: width === 320 ? 12 : 0, right: 0 }) : { top: 0, bottom: 0, left: 0, right: 0 };
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      if (await armory.getAttribute("aria-expanded") === "false") await armory.evaluate((button: HTMLButtonElement) => button.click());
      await assertHudInsideSafeArea(page);
      if (width === 844) await assertLandscapeBoardClear(page);
      await page.screenshot({ path: testInfo.outputPath(`qa-viewport-${width}x${height}.png`) });
      await page.locator('.pick[data-defense="arc_spine"]').evaluate((button: HTMLButtonElement) => button.click());
      await expect(dock).toBeVisible();
      await assertHudInsideSafeArea(page);
      await page.keyboard.press("Escape");
      await expect(dock).toBeHidden();
      await spells.evaluate((button: HTMLButtonElement) => button.click());
      await expect(aim).toBeVisible();
      await assertHudInsideSafeArea(page);
      // A DOM click activates the keyboard path. Real pointer/touch gestures are covered below.
      await aim.evaluate((button: HTMLButtonElement) => button.click());
      await expect(page.getByRole("button", { name: "Cancel aim" })).toBeVisible();
      await assertHudInsideSafeArea(page);
      await page.keyboard.press("Escape");
      await expect(aim).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(spells).toBeFocused();
      await expect(shells).toHaveText(String(startingShells));
    });
  }
});

test("keyboard controls build, inspect, rotate and cast using the current session", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startMission(page);
  const cdp = await page.context().newCDPSession(page);
  const dock = page.getByRole("region", { name: "Defense placement" });
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  const aim = page.getByRole("button", { name: "Aim Defense Boost" });
  const shells = page.locator("#statShells");
  const board = page.getByRole("application", { name: "Tactical board" });
  await page.keyboard.press("1");
  await expect(board).toBeFocused();
  await expect(page.locator("#boardKeyboardCursor")).toBeVisible();
  await board.press("ArrowRight");
  await expect(dock.getByRole("status")).toContainText("Valid placement");
  await board.press("Enter");
  await expect(shells).toHaveText(String(startingShells - buildCostL1("arc_spine")));
  await board.press("Escape");
  await expect(dock).toBeHidden();
  await board.focus();
  await board.press("Enter");
  const actions = page.getByRole("group", { name: "Defense quick actions" });
  const detailsButton = actions.getByRole("button", { name: "Defense details" });
  await expect(detailsButton).toBeFocused();
  await detailsButton.press("Enter");
  const details = page.getByRole("dialog", { name: "Arc Spine" });
  await expect(details.getByRole("button", { name: "Back" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(details.getByRole("button", { name: /Selling/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(details.getByRole("button", { name: "Back" })).toBeFocused();
  await page.keyboard.press("1");
  await expect(dock).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(detailsButton).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 32, bottom: 24, left: 8, right: 0 } });
  await detailsButton.press("Enter");
  const sheet = page.locator("#defenseDetailDrawer .defense-detail-drawer__inner");
  await expect.poll(async () => (await sheet.boundingBox())?.width ?? 0).toBeGreaterThan(340);
  await expect(details.getByRole("button", { name: "Back" })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("qa-details-mobile.png") });
  const sell = details.getByRole("button", { name: /Selling/ });
  await sell.scrollIntoViewIfNeeded();
  await sell.press("Enter");
  const sale = page.getByRole("dialog", { name: /Sell Arc Spine/ });
  await expect(sale).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sell).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await board.focus();
  const cursor = page.locator("#boardKeyboardCursor");
  const beforeTurn = await cursor.boundingBox();
  const beforeCamera = await cameraState(page);
  await board.press("r");
  await expect.poll(() => cursor.boundingBox()).not.toEqual(beforeTurn);
  await expect.poll(async () => (await cameraState(page)).yaw).not.toEqual(beforeCamera.yaw);
  await expect.poll(() => page.evaluate(() => !window.hudCameraProbe!.mapTurn)).toBe(true);
  const beforeZoom = (await cameraState(page)).zoom;
  await board.press("+");
  await expect.poll(async () => (await cameraState(page)).zoom).toBeGreaterThan(beforeZoom);
  await board.press("-");
  await assertHudInsideSafeArea(page);
  await spells.focus();
  await spells.press("Enter");
  await aim.press("Enter");
  await expect(board).toBeFocused();
  await expect(page.locator("#supplyCardStatus")).toContainText("Enter to cast");
  await board.press("Enter");
  await expect(page.locator("#supplyCardStatus")).toContainText("Upgraded");
  await expect(shells).toHaveText(String(startingShells - buildCostL1("arc_spine") - SUPPLY_CARDS.defenseBoost.castCost));
});

test.describe("touch camera", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test("pinching cancels the placement gesture without a purchase", async ({ page }) => {
    test.setTimeout(90_000);
    await startMission(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 44, right: 28, bottom: 21, top: 0 } });
    const armory = page.getByRole("button", { name: "Defenses" });
    if (await armory.getAttribute("aria-expanded") === "false") await armory.tap();
    await page.locator('.pick[data-defense="arc_spine"]').tap();
    const dock = page.getByRole("region", { name: "Defense placement" });
    await expect(dock).toBeVisible();
    await expect(page.locator(".defense-upgrade-marker:visible")).toHaveCount(0);
    const shells = page.locator("#statShells");

    // A second contact on the HUD also interrupts an armed placement gesture.
    const tile = await page.evaluate(() => {
      const game = window.hudCameraProbe!;
      const view = document.querySelector("#gameMount canvas")!.getBoundingClientRect();
      const [width, depth] = game.doc.gridSize;
      const p = game.camera.position.clone().set(7 - (width - 1) / 2, 0.06, 5 - (depth - 1) / 2).project(game.camera);
      return { x: view.left + (p.x + 1) * view.width / 2, y: view.top + (1 - p.y) * view.height / 2, id: 1 };
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tile] });
    await expect(dock.getByRole("status")).toHaveText("Valid placement");
    await expect.poll(() => page.evaluate(() => window.hudCameraProbe!.placementArmed)).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tile, { x: 100, y: 30, id: 2 }] });
    await expect.poll(() => page.evaluate(() => window.hudCameraProbe!.canvasGestureHadMultiTouch)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.hudCameraProbe!.placementArmed)).toBe(false);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(shells).toHaveText(String(startingShells));
    await expect(dock).toBeVisible();

    const beforeZoom = (await cameraState(page)).zoom;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 390, y: 188, id: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 390, y: 188, id: 1 }, { x: 450, y: 188, id: 2 }] });
    await expect.poll(() => page.evaluate(() => window.hudCameraProbe!.pinchStartSepPx)).not.toBeNull();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 340, y: 188, id: 1 }, { x: 490, y: 188, id: 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await cameraState(page)).zoom).toBeGreaterThan(beforeZoom);
    await expect(shells).toHaveText(String(startingShells));
    await expect(dock).toBeVisible();
    await dock.getByRole("button", { name: "Cancel placement" }).tap();
    await expect(dock).toBeHidden();
    const beforePan = (await cameraState(page)).pan;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 330, y: 202 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 385, y: 220 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await cameraState(page)).pan).not.toEqual(beforePan);
    const beforeYaw = (await cameraState(page)).yaw;
    await page.getByRole("button", { name: "Rotate camera 90°" }).tap();
    await expect.poll(async () => (await cameraState(page)).yaw).not.toEqual(beforeYaw);
    await assertHudInsideSafeArea(page);
    await expect(shells).toHaveText(String(startingShells));
  });
});
