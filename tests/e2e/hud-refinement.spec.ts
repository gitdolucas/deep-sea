import { expect, test, type Page } from "@playwright/test";
import type { Group, OrthographicCamera } from "three";
import opener from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import circuitData from "../../data/campaign/map-07-symmetric-circuit.json" with { type: "json" };
import type { MapDocument } from "../../src/game/map-types.js";
import type { GameSession } from "../../src/game/game-session.js";
import type { DefenseSnapshot, DefenseTypeKey, GridPos } from "../../src/game/types.js";
import { MapController } from "../../src/game/map-controller.js";
import { buildCostL1 } from "../../src/game/defense-build-costs.js";
import { seedTutorialProgress } from "./tutorial-progress.js";

type RefinementGame = {
  camera: OrthographicCamera;
  doc: MapDocument;
  session: GameSession;
  enemyObjects: Map<string, { bar: { group: Group }; entrance?: unknown }>;
};
declare global { interface Window { refinementGame?: RefinementGame } }
const map = opener as unknown as MapDocument;
const circuit = circuitData as unknown as MapDocument;

async function openMission(page: Page, fixture: MapDocument): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page);
  await page.route(/\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: "text/javascript", body: `export default ${JSON.stringify(fixture)}`,
  }));
  await page.goto("/play");
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: RefinementGame, options?: { showMissionTip?: boolean }) {
      window.refinementGame = this;
      return start.call(this, options);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.locator("#hudPause").click();
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
}

async function sampleFeedback(page: Page, path: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  return page.evaluate(async (path) => {
    const { CombatFeedback } = await import(path);
    const { camera, doc } = window.refinementGame!;
    const layer = document.getElementById("damageLayer")!;
    const feedback = new CombatFeedback(layer, doc);
    const labels = () => Array.from(layer.querySelectorAll<HTMLElement>(".damage-pop, .shell-earn-pop"));
    const snapshot = () => labels().map((el) => ({ text: el.textContent, left: el.style.left, top: el.style.top, opacity: el.style.opacity }));
    const position: GridPos = [Math.floor(doc.gridSize[0] / 2), Math.floor(doc.gridSize[1] / 2)];
    feedback.damage({ enemyId: "target", damage: 2.25, position }, 0);
    feedback.damage({ enemyId: "target", damage: 3.15, position }, 0.05);
    feedback.update(camera, 0.1, false);
    const grouped = snapshot();
    feedback.update(camera, 0.3, false);
    const later = snapshot();
    const movedCamera = camera.clone();
    movedCamera.position.x += 0.5;
    feedback.update(movedCamera, 0.3, false);
    const moved = snapshot();
    feedback.reward({ gx: position[0], gz: position[1], shells: 4 }, 0.3);
    feedback.reward({ gx: position[0], gz: position[1], shells: 3 }, 0.35);
    feedback.update(camera, 0.4, false);
    const priority = snapshot();
    feedback.dispose();

    for (let gx = 1; gx < doc.gridSize[0] - 1; gx++) {
      for (let gz = 1; gz < doc.gridSize[1] - 1; gz++) {
        feedback.damage({ enemyId: `${gx},${gz}`, damage: gx + gz, position: [gx, gz] }, 1);
        if (gx % 3 === 0) feedback.reward({ gx, gz, shells: 2 }, 1);
      }
    }
    feedback.update(camera, 1.1, false);
    const active = labels();
    const rects = active.map((el) => el.getBoundingClientRect());
    const markerRects = Array.from(document.querySelectorAll<HTMLElement>(".defense-upgrade-marker:not([hidden]) .defense-upgrade-marker__glyph"))
      .map((el) => el.getBoundingClientRect()).filter((rect) => rect.width && rect.height);
    const overlaps = rects.some((a, i) => [...rects.slice(i + 1), ...markerRects].some((b) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
    const damages = active.filter((el) => el.classList.contains("damage-pop")).length;
    const rewards = active.length - damages;
    feedback.update(camera, 1.2, true);
    const whileAiming = layer.querySelectorAll(".damage-pop").length;
    feedback.update(camera, 2, false);
    const expired = labels().length;
    feedback.dispose();
    return { grouped, later, moved, priority, overlaps, damages, rewards, whileAiming, expired };
  }, path);
}

test("combat labels aggregate, prioritize rewards, respect density and reduced motion", async ({ page }) => {
  await openMission(page, { ...map, defenses: [], waves: [{ ...map.waves[0]!, prepTime: 180 }] });
  const path = "/src/render/combat-feedback.ts";
  const desktop = await sampleFeedback(page, path, 1280, 720);
  expect(desktop.grouped.map((label) => label.text)).toEqual(["5.4"]);
  expect(desktop.grouped).toEqual(desktop.later);
  expect(desktop.moved[0]!.left).not.toBe(desktop.later[0]!.left);
  expect(desktop.priority.filter((label) => label.text.startsWith("+")).map((label) => label.text)).toEqual(["+7"]);
  expect(desktop.damages).toBeGreaterThan(0);
  expect(desktop.damages).toBeLessThanOrEqual(10);
  expect(desktop.rewards).toBeGreaterThan(0);
  expect(desktop.rewards).toBeLessThanOrEqual(5);
  expect(desktop.overlaps).toBe(false);
  expect(desktop.whileAiming).toBe(0);
  expect(desktop.expired).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const mobile = await sampleFeedback(page, path, 390, 844);
  expect(mobile.grouped.map((label) => label.text)).toEqual(["5.4"]);
  expect(mobile.grouped[0]!.top).not.toBe(mobile.later[0]!.top);
  expect(mobile.damages).toBeLessThanOrEqual(5);
  expect(mobile.rewards).toBeLessThanOrEqual(3);
  expect(mobile.overlaps).toBe(false);
  expect(mobile.expired).toBe(0);
});

test("armory previews animate only the focused card and spending gives local feedback", async ({ page }) => {
  await openMission(page, { ...map, defenses: [], waves: [{ ...map.waves[0]!, prepTime: 180 }] });
  const cannon = page.locator('.pick[data-defense="current_cannon"]');
  const arc = page.locator('.pick[data-defense="arc_spine"]');
  const poster = (card: typeof cannon) => card.locator("canvas").evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await expect(cannon.locator("canvas")).toBeVisible();
  await cannon.hover();
  const reduced = await poster(cannon);
  await page.waitForTimeout(200);
  expect(await poster(cannon)).toBe(reduced);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const other = await poster(arc);
  const before = await poster(cannon);
  await expect.poll(() => poster(cannon)).not.toBe(before);
  expect(await poster(arc)).toBe(other);
  await arc.press("Enter");
  const board = page.getByRole("application", { name: "Tactical board" });
  await board.press("Enter");
  await expect(page.locator("#statShells")).toHaveText(String(map.startingShells! - buildCostL1("arc_spine")));
  await expect(page.locator("#statShellsRow")).toHaveAttribute("data-shell-change", "spend");
  await expect(page.locator("#statShellsRow")).not.toHaveAttribute("data-shell-change", "spend");
});

test("dense real combat keeps HP, damage, shells and survival feedback legible", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const terrain = new MapController(circuit);
  const suggested: [DefenseTypeKey, GridPos][] = [
    ["tideheart_laser", [5, 4]], ["arc_spine", [9, 5]], ["tideheart_laser", [15, 5]],
    ["arc_spine", [19, 15]], ["current_cannon", [11, 9]], ["vibration_zone", [13, 11]],
    ["tideheart_laser", [7, 4]], ["arc_spine", [16, 14]], ["bubble_shotgun", [19, 16]],
  ];
  const defenses: DefenseSnapshot[] = suggested.filter(([, pos]) => terrain.isLegalTowerTile(pos)).map(([type, position], i) => ({
    id: `qa-${i}`, type, position, level: 1, targetMode: "first",
  }));
  expect(defenses.length).toBeGreaterThanOrEqual(3);
  await openMission(page, { ...circuit, id: map.id, difficulty: map.difficulty, defenses,
    waves: [{ ...circuit.waves[6]!, wave: 1, prepTime: 180 }] });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator("#sendWave").click();
  await page.locator("#hudSpeed").selectOption("1");
  const evidence = await page.evaluate(() => new Promise<{ alive: number; damage: number; hiddenFull: number; visibleRelevant: number }>((resolve) => {
    const start = performance.now();
    const timer = setInterval(() => {
      const { session, enemyObjects } = window.refinementGame!;
      let hiddenFull = 0;
      let visibleRelevant = 0;
      for (const [id, visual] of enemyObjects) {
        const enemy = session.getEnemies().get(id);
        if (!enemy?.isAlive() || visual.entrance) continue;
        if (enemy.hp === enemy.maxHp && enemy.maxArmorHp === 0 && !visual.bar.group.visible) hiddenFull++;
        if ((enemy.hp < enemy.maxHp || enemy.maxArmorHp > 0) && visual.bar.group.visible) visibleRelevant++;
      }
      const alive = session.getLivingEnemyCount();
      const damage = document.querySelectorAll(".damage-pop").length;
      if ((alive >= 20 && damage >= 2 && hiddenFull && visibleRelevant) || performance.now() - start > 35_000) {
        clearInterval(timer);
        document.getElementById("hudPause")?.click();
        resolve({ alive, damage, hiddenFull, visibleRelevant });
      }
    }, 40);
  }));
  expect(evidence.alive).toBeGreaterThanOrEqual(20);
  expect(evidence.damage).toBeGreaterThanOrEqual(2);
  expect(evidence.damage).toBeLessThanOrEqual(10);
  expect(evidence.hiddenFull).toBeGreaterThan(0);
  expect(evidence.visibleRelevant).toBeGreaterThan(0);
  const overlapsUpgrade = await page.evaluate(() => {
    const glyphs = Array.from(document.querySelectorAll(".defense-upgrade-marker:not([hidden]) .defense-upgrade-marker__glyph"))
      .map((el) => el.getBoundingClientRect()).filter((rect) => rect.width && rect.height);
    return Array.from(document.querySelectorAll(".damage-pop, .shell-earn-pop")).some((el) => {
      const a = el.getBoundingClientRect();
      return glyphs.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
    });
  });
  expect(overlapsUpgrade).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("p2-combat-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#hudSpeed").selectOption("2");
  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".damage-pop").length)).toBeGreaterThan(0);
  expect(await page.locator(".damage-pop").count()).toBeLessThanOrEqual(5);
  await page.locator("#hudPause").click();
  await page.screenshot({ path: testInfo.outputPath("p2-combat-mobile.png") });
  await page.locator("#hudSpeed").selectOption("5");
  await expect.poll(() => page.evaluate(() => {
    const game = window.refinementGame!;
    return game.session.economy.getShells();
  }), { timeout: 40_000 }).toBeGreaterThan(circuit.startingShells!);
  await expect(page.locator("#citadelHudHost")).toHaveClass(/citadel-hud--hit|citadel-hud--critical/, { timeout: 40_000 });
  await expect(page.locator("#statCastle")).toBeVisible();
});
