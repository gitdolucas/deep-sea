import { expect, test, type Page } from "@playwright/test";
import type { Group, OrthographicCamera } from "three";
import type { GameSession } from "../../src/game/game-session.js";
import type { MapDocument } from "../../src/game/map-types.js";
import { HUD_PREFERENCES_KEY, DEFAULT_HUD_PREFERENCES } from "../../src/render/hud-preferences.js";
import mapData from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import { seedTutorialProgress } from "./tutorial-progress.js";

type PreferencesGame = { camera: OrthographicCamera; doc: MapDocument; session: GameSession;
  defenseObjects: Map<string, { bar: { group: Group } }> };
declare global { interface Window { preferencesGame?: PreferencesGame } }
const map = mapData as unknown as MapDocument;

async function dive(page: Page): Promise<void> {
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: PreferencesGame, options?: { showMissionTip?: boolean }) {
      window.preferencesGame = this;
      return start.call(this, options);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.locator("#hudPause").click();
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
}

async function startMission(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page);
  await page.route(/\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: "text/javascript", body: `export default ${JSON.stringify({ ...map,
      defenses: [{ id: "center-tower", type: "arc_spine", position: [6, 5], level: 1, targetMode: "first" }],
      waves: [{ ...map.waves[0]!, prepTime: 180 }],
    })}`,
  }));
  await page.goto("/play");
  await dive(page);
}

async function openSettings(page: Page) {
  const trigger = page.getByRole("button", { name: "HUD settings" });
  await trigger.click();
  const panel = page.getByRole("region", { name: "HUD settings" });
  await expect(panel.getByLabel("Visual detail")).toBeVisible({ timeout: 15_000 });
  return { trigger, panel, scale: panel.getByLabel("HUD scale (%)"), noise: panel.getByLabel("Visual detail"), motion: panel.getByLabel("HUD motion") };
}

async function stored(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), HUD_PREFERENCES_KEY);
}

async function scaleTo(page: Page, input: ReturnType<Page["locator"]>, percent: number): Promise<void> {
  await input.fill(String(percent));
  await input.press("Enter");
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-hud-scale", String(percent));
}

async function visualFeedback(page: Page) {
  return page.evaluate(async (path) => {
    const { CombatFeedback } = await import(path);
    const { camera, doc } = window.preferencesGame!;
    const layer = document.getElementById("damageLayer")!;
    const feedback = new CombatFeedback(layer, doc);
    for (let gx = 1; gx < doc.gridSize[0] - 1; gx++) for (let gz = 1; gz < doc.gridSize[1] - 1; gz++) {
      feedback.damage({ enemyId: `${gx},${gz}`, damage: 3, position: [gx, gz] }, 1);
      if (gx % 3 === 0) feedback.reward({ gx, gz, shells: 2 }, 1);
    }
    feedback.update(camera, 1.1, false);
    const damage = layer.querySelectorAll(".damage-pop").length;
    const rewards = layer.querySelectorAll(".shell-earn-pop").length;
    feedback.dispose();
    return { damage, rewards };
  }, "/src/render/combat-feedback.ts");
}

test("Leva settings apply live, preserve the session, persist across reload and reset", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startMission(page);
  const screen = page.locator("#gameScreen");
  const size = () => page.locator("#statCastle").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const originalSize = await size();
  const state = () => page.evaluate(() => {
    const { session } = window.preferencesGame!;
    return { hp: session.castle.getCurrentHp(), shells: session.economy.getShells(), count: session.map.getDefenses().length };
  });
  const original = await state();
  await expect(screen).toHaveAttribute("data-hud-motion", "reduced");
  let { trigger, panel, scale, noise, motion } = await openSettings(page);
  await scaleTo(page, scale, 120);
  await expect.poll(size).toBeCloseTo(originalSize * 1.2, 1);
  await noise.selectOption({ label: "Minimal" });
  await expect(screen).toHaveAttribute("data-hud-noise", "minimal");
  await motion.selectOption({ label: "Full" });
  await expect(screen).toHaveAttribute("data-hud-motion", "full");
  await expect.poll(() => stored(page)).toEqual({ scale: 120, noise: "minimal", motion: "full" });
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
  expect(await state()).toEqual(original);
  await page.screenshot({ path: testInfo.outputPath("hud-settings-desktop.png") });
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  const minimal = await visualFeedback(page);
  expect(minimal.damage).toBe(0);
  expect(minimal.rewards).toBeLessThanOrEqual(2);
  await page.reload();
  await dive(page);
  await expect(screen).toHaveAttribute("data-hud-scale", "120");
  await expect(screen).toHaveAttribute("data-hud-noise", "minimal");
  await expect(screen).toHaveAttribute("data-hud-motion", "full");
  ({ trigger, panel, scale, noise, motion } = await openSettings(page));
  await expect(scale).toHaveValue("120");
  expect(await noise.locator("option:checked").textContent()).toBe("Minimal");
  expect(await motion.locator("option:checked").textContent()).toBe("Full");
  await noise.selectOption({ label: "Detailed" });
  await expect(screen).toHaveAttribute("data-hud-noise", "detailed");
  await expect.poll(() => page.evaluate(() => [...window.preferencesGame!.defenseObjects.values()].every((v) => v.bar.group.visible))).toBe(true);
  await motion.selectOption({ label: "Reduced" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(screen).toHaveAttribute("data-hud-motion", "reduced");
  await panel.getByRole("button", { name: "Close HUD settings" }).click();
  const detailed = await visualFeedback(page);
  expect(detailed.damage).toBeGreaterThan(0);
  expect(detailed.damage).toBeLessThanOrEqual(16);
  ({ panel } = await openSettings(page));
  await panel.getByRole("button", { name: "Reset defaults" }).click();
  await expect.poll(() => stored(page)).toEqual(DEFAULT_HUD_PREFERENCES);
  await expect(screen).toHaveAttribute("data-hud-motion", "full");
  await expect.poll(size).toBeCloseTo(originalSize, 1);
  await panel.getByRole("button", { name: "Close HUD settings" }).click();
  expect(await state()).toEqual(original);
  await page.locator("#hudSpeed").selectOption("1");
  ({ panel } = await openSettings(page));
  await expect(page.locator("#hudSpeed")).toHaveValue("1");
  await panel.getByRole("button", { name: "Close HUD settings" }).click();
});

test("maximum scale fits six viewports and safe areas while settings remain accessible", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ scale: 120, noise: "detailed", motion: "reduced" })), HUD_PREFERENCES_KEY);
  await startMission(page);
  const cdp = await page.context().newCDPSession(page);
  const armory = page.getByRole("button", { name: "Defenses" });
  for (const [width, height] of [[1920, 1080], [1280, 720], [768, 1024], [390, 844], [844, 390], [320, 640]]) {
    await test.step(`${width} x ${height}`, async () => {
      await page.setViewportSize({ width: width!, height: height! });
      const insets = width! <= 850 ? (width! > height! ? { top: 0, bottom: 21, left: 44, right: 28 } : { top: 25, bottom: 20, left: width === 320 ? 12 : 0, right: 0 }) : { top: 0, bottom: 0, left: 0, right: 0 };
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      if (await armory.getAttribute("aria-expanded") === "false") await armory.click();
      const { panel } = await openSettings(page);
      await expect.poll(() => page.evaluate(() => {
        const safe = document.getElementById("hudSafeArea")!.getBoundingClientRect();
        const selectors = [".hud-vitals", "#statCastle", "#statShells", "#waveProgressHost", "#hudPause", "#hudSpeed", "#sendWave", "#btnMainMenu",
          "#hudRightRail", "#hudUtilities", "#btnHudSettings", "#hudSettingsPanel", "#hudSettingsDismiss"];
        const outside = selectors.filter((selector) => {
          const rect = document.querySelector(selector)!.getBoundingClientRect();
          return !rect.width || !rect.height || rect.left < safe.left - 1 || rect.right > safe.right + 1 || rect.top < safe.top - 1 || rect.bottom > safe.bottom + 1;
        });
        const settings = document.getElementById("hudSettingsPanel")!.getBoundingClientRect();
        const vitals = document.querySelector(".hud-vitals")!.getBoundingClientRect();
        const armory = document.getElementById("hudRightRail")!.getBoundingClientRect();
        const gear = document.getElementById("btnHudSettings")!.getBoundingClientRect();
        return [...outside, ...(settings.top < vitals.bottom ? ["settings covers vitals"] : []), ...(settings.bottom > armory.top + 1 ? ["settings covers armory"] : []),
          ...(gear.width < 44 || gear.height < 44 ? ["gear too small"] : [])];
      })).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`hud-settings-${width}x${height}.png`) });
      await panel.getByRole("button", { name: "Close HUD settings" }).click();
      await expect(panel).toBeHidden();
      await expect(page.locator("#statCastle")).toHaveText(`${map.castle.hp} / ${map.castle.hp}`);
      await expect(page.locator("#hudSpeed")).toHaveValue("0");
    });
  }
});

test.describe("touch settings", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("touch controls save preferences without committing placement", async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ scale: 120, noise: "balanced", motion: "system" })), HUD_PREFERENCES_KEY);
    await startMission(page);
    const gear = page.getByRole("button", { name: "HUD settings" });
    const armory = page.getByRole("button", { name: "Defenses" });
    if (await armory.getAttribute("aria-expanded") === "false") await armory.tap();
    await page.locator('.pick[data-defense="arc_spine"]').tap();
    const dock = page.getByRole("region", { name: "Defense placement" });
    await expect(dock).toBeVisible();
    await gear.tap();
    const panel = page.getByRole("region", { name: "HUD settings" });
    await expect(panel).toBeVisible();
    await panel.getByLabel("Visual detail").selectOption({ label: "Minimal" });
    await expect(page.locator("#gameScreen")).toHaveAttribute("data-hud-noise", "minimal");
    await panel.getByRole("button", { name: "Reset defaults" }).tap();
    await expect(page.locator("#gameScreen")).toHaveAttribute("data-hud-noise", "balanced");
    await panel.getByRole("button", { name: "Close HUD settings" }).tap();
    await expect(dock).toBeVisible();
    await expect(page.locator("#statShells")).toHaveText(String(map.startingShells));
    await expect(page.locator("#hudSpeed")).toHaveValue("0");
    await dock.getByRole("button", { name: "Cancel placement" }).tap();
    await expect(dock).toBeHidden();
  });
});
