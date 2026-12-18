import { expect, test, type Page, type TestInfo } from "@playwright/test";
import type { BufferGeometry, Mesh, Object3D, OrthographicCamera, ShaderMaterial } from "three";
import mapData from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import circuitData from "../../data/campaign/map-07-symmetric-circuit.json" with { type: "json" };
import { ARMORY_DISPLAY_NAME } from "../../src/game/defense-armory-meta.js";
import { buildCostL1, DEFENSE_BUILD_COST_L1 } from "../../src/game/defense-build-costs.js";
import { DefenseController } from "../../src/game/defense-controller.js";
import { auraRadiusTiles } from "../../src/game/combat-balance.js";
import { salvageShellsForDefense, totalInvestedShells } from "../../src/game/defense-economy.js";
import type { GameSession } from "../../src/game/game-session.js";
import type { MapDocument } from "../../src/game/map-types.js";
import { buildDefenseUpgradeCompare, buildPlacedDefenseTooltipSpec } from "../../src/game/placed-defense-tooltip.js";
import type { DefenseLevel, DefenseSnapshot, DefenseTypeKey, GridPos } from "../../src/game/types.js";
import { SUPPLY_CARDS } from "../../src/game/supply-cards.js";
import { seedTutorialProgress } from "./tutorial-progress.js";

type HudQaGame = { camera: OrthographicCamera; doc: MapDocument; session: GameSession;
  defenseObjects: Map<string, { tower: Object3D; towerLevel: DefenseLevel; levelMarker: { level: DefenseLevel }; inkVeilAura?: Object3D }> };
declare global { interface Window { hudQaGame?: HudQaGame } }

const types = Object.keys(DEFENSE_BUILD_COST_L1) as DefenseTypeKey[];
const map = mapData as unknown as MapDocument;
const circuit = circuitData as unknown as MapDocument;
const hasTargetPriority = (type: DefenseTypeKey) => type !== "ink_veil" && type !== "vibration_zone";

async function startMission(page: Page, fixture: MapDocument, showMissionTip = false): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page);
  await page.route(/\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: "text/javascript", body: `export default ${JSON.stringify(fixture)}`,
  }));
  await page.goto("/play");
  await page.evaluate(async ({ path, showMissionTip }) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: HudQaGame, options?: { showMissionTip?: boolean }) {
      window.hudQaGame = this;
      return start.call(this, showMissionTip ? { ...options, showMissionTip: true } : options);
    };
  }, { path: "/src/render/GameApp.ts", showMissionTip });
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.locator("#hudPause").click();
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
}

async function capture(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const screenshot = await page.screenshot({ path: testInfo.outputPath(`${name}.png`), timeout: 25_000 });
  await testInfo.attach(name, { body: screenshot, contentType: "image/png" });
}

async function pauseAtPhase(page: Page, label: string): Promise<void> {
  // Observe the real UI and pause as soon as the requested phase is displayed.
  const reached = await page.evaluate((label) => new Promise<boolean>((resolve) => {
    const start = performance.now();
    const timer = setInterval(() => {
      if (document.getElementById("waveProgressStatus")?.textContent === label) {
        const speed = document.getElementById("hudSpeed") as HTMLSelectElement;
        if (speed.value !== "0") document.getElementById("hudPause")?.click();
        clearInterval(timer);
        resolve(true);
      } else if (performance.now() - start > 45_000) {
        clearInterval(timer);
        resolve(false);
      }
    }, 40);
  }), label);
  expect(reached).toBe(true);
  await expect(page.locator("#waveProgressStatus")).toHaveText(label);
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
}

async function assertTower(page: Page, type: DefenseTypeKey, level: DefenseLevel): Promise<void> {
  await expect.poll(() => page.evaluate((type) => {
    const { session, defenseObjects } = window.hudQaGame!;
    const snap = session.map.getDefenses().find((tower) => tower.type === type);
    const visual = snap && defenseObjects.get(snap.id);
    if (!snap || !visual) return null;
    const aura = visual.inkVeilAura?.children.find((child) => child.userData.inkVeilPart === "disk") as Mesh<BufferGeometry, ShaderMaterial> | undefined;
    return { level: snap.level, visualLevel: visual.towerLevel, markerLevel: visual.levelMarker.level,
      attached: !!visual.tower.parent, auraLevel: aura?.material.uniforms.uLevel?.value ?? null,
      auraRadius: aura?.material.uniforms.uRadius?.value ?? null };
  }, type)).toEqual({ level,
    // Ink Veil keeps its original sprite at every tier and upgrades its level marker and aura.
    visualLevel: type === "ink_veil" ? 1 : level, markerLevel: level, attached: true,
    auraLevel: type === "ink_veil" ? level : null,
    auraRadius: type === "ink_veil" ? auraRadiusTiles(type, level) : null });
}

async function assertDetails(page: Page, snap: DefenseSnapshot): Promise<void> {
  const spec = buildPlacedDefenseTooltipSpec(snap);
  const stats = spec.core.filter((row) => row.label !== "Targeting" || hasTargetPriority(snap.type));
  await expect.poll(() => page.locator("#defenseDetailStats .defense-detail-drawer__stat-row").evaluateAll((rows) =>
    rows.map((row) => [row.querySelector(".defense-detail-drawer__stat-k")?.textContent, row.querySelector(".defense-detail-drawer__stat-v")?.textContent]),
  )).toEqual(stats.map((row) => [row.label, row.value]));
  const comparison = buildDefenseUpgradeCompare(snap);
  const upgrade = page.locator("#defenseDetailUpgrade");
  if (comparison) {
    await expect(upgrade).toContainText(`${DefenseController.upgradeShellCost(snap.level, buildCostL1(snap.type))} shells`);
    await expect.poll(() => page.locator("#defenseDetailUpgradeCompare tbody tr").evaluateAll((rows) =>
      rows.map((row) => Array.from(row.children, (cell) => cell.textContent)),
    )).toEqual(comparison.map((row) => [row.label, row.before, row.after]));
  } else {
    await expect(upgrade).toBeDisabled();
    await expect(upgrade).toHaveText("Max level");
    await expect(page.locator("#defenseDetailUpgradeCompare")).toBeHidden();
  }
}

test("QA playtest: all six armory defenses build, reach every level and sell at the real prices", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const startingShells = types.reduce((sum, type) => sum + totalInvestedShells(type, 3), 0);
  // Isolate the spending and inspection flow with an explicit six-defense armory and a paused preparation.
  await startMission(page, { ...map, availableDefenses: types, startingShells, defenses: [],
    waves: [{ ...map.waves[0]!, prepTime: 180 }] });
  const shells = page.locator("#statShells");
  const board = page.getByRole("application", { name: "Tactical board" });
  const dock = page.getByRole("region", { name: "Defense placement" });
  const actions = page.getByRole("group", { name: "Defense quick actions" });
  let balance = startingShells;
  await expect(page.locator("#defenseInventoryGrid .pick")).toHaveCount(6);
  for (const type of types) {
    await test.step(ARMORY_DISPLAY_NAME[type], async () => {
      const name = ARMORY_DISPLAY_NAME[type];
      const cost = buildCostL1(type);
      const card = page.locator(`.pick[data-defense="${type}"]`);
      await expect(card.locator("[data-defense-cost]")).toHaveText(String(cost));
      await card.press("Enter");
      await expect(board).toBeFocused();
      await expect(dock.locator("#placementCost")).toHaveText(`${cost} shells`);
      await expect(dock.getByRole("status")).toHaveText("Valid placement");
      if (type === "arc_spine") {
        await capture(page, testInfo, "qa-placement-valid-desktop");
        await board.press("ArrowLeft");
        await expect(dock.getByRole("status")).toHaveText("Enemy route");
        await capture(page, testInfo, "qa-placement-blocked-desktop");
        await board.press("Enter");
        await expect(shells).toHaveText(String(balance));
        await board.press("ArrowRight");
        await expect(dock.getByRole("status")).toHaveText("Valid placement");
      }
      await board.press("Enter");
      balance -= cost;
      await expect(shells).toHaveText(String(balance));
      await assertTower(page, type, 1);
      await board.press("Enter");
      await expect(actions).toBeVisible();
      await expect(dock).toBeHidden();
      await expect(page.locator("#gameplayTips")).toBeHidden();
      if (type === "arc_spine") await capture(page, testInfo, "qa-selected-desktop");
      const targeting = actions.getByRole("button", { name: /^Targeting:/ });
      let targetMode: DefenseSnapshot["targetMode"] = "first";
      if (hasTargetPriority(type)) {
        await expect(targeting).toHaveAttribute("aria-label", /First/);
        await targeting.click();
        targetMode = "last";
        await expect(targeting).toHaveAttribute("aria-label", /Last/);
      } else await expect(targeting).toBeHidden();
      const overviewZoom = await page.evaluate(() => window.hudQaGame!.camera.zoom);
      await actions.getByRole("button", { name: "Defense details" }).click();
      const details = page.getByRole("dialog", { name, exact: true });
      await expect(details).toBeVisible();
      await expect.poll(() => page.evaluate(() => {
        const drawer = document.getElementById("defenseDetailDrawer")!.getBoundingClientRect();
        const vitals = document.querySelector(".hud-vitals")!.getBoundingClientRect();
        return drawer.top >= vitals.bottom;
      })).toBe(true);
      await expect(page.locator("#gameplayTips")).toBeHidden();
      const snap = await page.evaluate((type) => window.hudQaGame!.session.map.getDefenses().find((tower) => tower.type === type)!, type);
      expect(snap.targetMode).toBe(targetMode);
      for (const level of [1, 2, 3] as const) {
        await expect(details.locator("#defenseDetailSubtitle")).toContainText(`Level ${level}`);
        await assertDetails(page, { ...snap, level });
        await assertTower(page, type, level);
        if (type === "arc_spine" && level === 2) await capture(page, testInfo, "qa-upgrade-compare-desktop");
        if (level === 3) break;
        const upCost = DefenseController.upgradeShellCost(level, cost)!;
        await details.locator("#defenseDetailUpgrade").click();
        balance -= upCost;
        await expect(shells).toHaveText(String(balance));
      }
      await capture(page, testInfo, `qa-${type}-level3`);
      const refund = salvageShellsForDefense({ ...snap, level: 3 });
      const selling = details.getByRole("button", { name: /^Selling/ });
      await expect(selling).toContainText(`+${refund} shells`);
      await selling.click();
      const confirm = page.getByRole("dialog", { name: new RegExp(`Sell ${name}`) });
      await expect(confirm).toContainText(`refunds ${refund} shells`);
      await confirm.getByRole("button", { name: "Sell defense" }).click();
      balance += refund;
      await expect(shells).toHaveText(String(balance));
      await expect(details).toBeHidden();
      await expect.poll(() => page.evaluate(() => window.hudQaGame!.camera.zoom)).toBeCloseTo(overviewZoom, 3);
      await expect.poll(() => page.evaluate(() => window.hudQaGame!.session.map.getDefenses().length)).toBe(0);
    });
  }
  await expect(page.locator("#statCastle")).toHaveText(`${map.castle.hp} / ${map.castle.hp}`);
  await expect(page.locator("#waveProgressStatus")).toHaveText("Preparation");

  // Spend the recovered shells on an actual defense and complete the authored first wave.
  await page.locator('.pick[data-defense="arc_spine"]').press("Enter");
  await board.press("Enter");
  await board.press("Enter");
  for (const next of [2, 3]) await actions.getByRole("button", { name: new RegExp(`Upgrade to level ${next}`) }).click();
  await assertTower(page, "arc_spine", 3);
  await page.keyboard.press("Escape");
  await capture(page, testInfo, "qa-normal-preparation-desktop");
  await page.locator("#sendWave").click();
  await expect(page.locator("#waveProgressStatus")).toHaveText("Spawning");
  await page.locator("#hudSpeed").selectOption("2");
  await pauseAtPhase(page, "Clearing");
  await assertVitalControls(page);
  await expect(page.locator("#gameplayTips")).toBeHidden();
  await capture(page, testInfo, "qa-normal-clearing-desktop");
  await page.locator("#hudSpeed").selectOption("5");
  const victory = page.getByRole("dialog", { name: "Victory" });
  await expect(victory).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#waveProgressStatus")).toHaveText("Victory");
  expect(Number(await victory.locator('[data-match-stat="enemiesDestroyed"]').textContent())).toBeGreaterThan(0);
  await capture(page, testInfo, "qa-normal-victory-desktop");
});

async function assertVitalControls(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const safe = document.getElementById("hudSafeArea")!.getBoundingClientRect();
    const selectors = ["#statCastle", "#statShells", "#waveProgressHost", "#waveProgressFraction", "#waveProgressStatus", "#hudPause", "#hudSpeed", "#sendWave", "#btnMainMenu"];
    const optional = ["#waveReleasePct", "#waveReleaseBar", "#wavePrepTimer"].filter((selector) => !document.querySelector(selector)?.closest("[hidden]"));
    const outside = [...selectors, ...optional].filter((selector) => {
      const el = document.querySelector(selector)!;
      const rect = el.getBoundingClientRect();
      return el.closest("[hidden]") || !rect.width || !rect.height || rect.left < safe.left - 1 || rect.right > safe.right + 1 ||
        rect.top < safe.top - 1 || rect.bottom > safe.bottom + 1;
    });
    const vitals = document.querySelector(".hud-vitals")!.getBoundingClientRect();
    const coveringVitals = Array.from(document.querySelectorAll("#spellPanel, #placementDock, .spawn-wave-chip:not([hidden])")).filter((el) => {
      const rect = el.getBoundingClientRect();
      return !el.closest("[hidden]") && rect.width && rect.height && rect.left < vitals.right && rect.right > vitals.left && rect.top < vitals.bottom && rect.bottom > vitals.top;
    }).map((el) => el.id || el.className);
    return [...outside, ...coveringVitals];
  })).toEqual([]);
}

async function chooseSpellTarget(page: Page): Promise<{ x: number; y: number; center: GridPos }> {
  return page.evaluate(async (path) => {
    const { worldFromGrid } = await import(path);
    const { camera, doc, session } = window.hudQaGame!;
    const view = document.querySelector("#gameMount canvas")!.getBoundingClientRect();
    camera.updateMatrixWorld();
    for (const enemy of session.getEnemies().values()) {
      if (!enemy.isAlive()) continue;
      const [gx, gz] = enemy.getGridPosition();
      const center: GridPos = [Math.round(gx), Math.round(gz)];
      if (!session.canUseAreaSupplyCard("freeze", center)) continue;
      const p = worldFromGrid(...center, doc, 0.06).project(camera);
      const x = view.left + (p.x + 1) * view.width / 2;
      const y = view.top + (1 - p.y) * view.height / 2;
      if (document.elementFromPoint(x, y) === document.querySelector("#gameMount canvas")) return { x, y, center };
    }
    throw new Error("No visible valid Freeze target");
  }, "/src/render/board.ts");
}

test("QA playtest: dense multi-entry wave, live spell aim, camera and defeat stay consistent", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const denseWave = circuit.waves[6]!;
  // Use the authored 88-enemy wave on its authored ten-portal board; preparation is held for the HUD checks.
  const fixture: MapDocument = { ...circuit, id: map.id, difficulty: map.difficulty,
    waves: [{ ...denseWave, wave: 1, prepTime: 180 }], defenses: [] };
  await startMission(page, fixture);
  const status = page.locator("#waveProgressStatus");
  const send = page.locator("#sendWave");
  const pause = page.locator("#hudPause");
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  await expect(status).toHaveText("Preparation");
  await expect(page.locator(".spawn-wave-chip")).toHaveCount(new Set(denseWave.groups.map((group) => group.spawnId)).size);
  await capture(page, testInfo, "qa-dense-preparation-desktop");
  await send.click();
  await expect(status).toHaveText("Spawning");
  await expect(send).toBeDisabled();
  // A paused simulation stops combat time even when the wave has been released.
  const initial = await page.evaluate(() => window.hudQaGame!.session.waveDirector.getWaveSpawnReleaseFraction());
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.hudQaGame!.session.waveDirector.getWaveSpawnReleaseFraction())).toBe(initial);
  await pause.click();
  await expect.poll(() => page.evaluate(() => window.hudQaGame!.session.getLivingEnemyCount()), { timeout: 30_000 }).toBeGreaterThanOrEqual(35);
  await pause.click();
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
  await expect(status).toHaveText("Spawning");
  await assertVitalControls(page);
  await capture(page, testInfo, "qa-dense-spawning-desktop");
  const zoomBefore = await page.evaluate(() => window.hudQaGame!.camera.zoom);
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, 160);
  await expect.poll(() => page.evaluate(() => window.hudQaGame!.camera.zoom)).toBeGreaterThan(zoomBefore);
  await assertVitalControls(page);
  await capture(page, testInfo, "qa-dense-zoom-desktop");
  await spells.click();
  await page.getByRole("button", { name: "Aim Freeze" }).click();
  const beforeCast = await page.evaluate(() => window.hudQaGame!.session.economy.getShells());
  const target = await chooseSpellTarget(page);
  await page.mouse.move(target.x, target.y);
  await expect(page.locator("#supplyCardStatus")).toContainText("in range");
  await assertVitalControls(page);
  await capture(page, testInfo, "qa-dense-spell-aim-desktop");
  await page.mouse.click(target.x, target.y);
  await expect(page.locator("#supplyCardStatus")).toContainText("Froze");
  await expect(page.getByRole("button", { name: "Spell used" })).toBeDisabled();
  await expect(page.locator("#statShells")).toHaveText(String(beforeCast - SUPPLY_CARDS.freeze.castCost));
  await page.keyboard.press("Escape");
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, -160);
  await expect.poll(() => page.evaluate(() => window.hudQaGame!.camera.zoom)).toBeCloseTo(zoomBefore, 3);
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 24, bottom: 20 } });
  await assertVitalControls(page);
  await capture(page, testInfo, "qa-dense-spawning-mobile");
  await page.locator("#hudSpeed").selectOption("2");
  await pauseAtPhase(page, "Clearing");
  await expect(send).toBeDisabled();
  await assertVitalControls(page);
  await capture(page, testInfo, "qa-dense-clearing-mobile");
  await page.locator("#hudSpeed").selectOption("10");
  const defeat = page.getByRole("dialog", { name: "Defeat" });
  await expect(defeat).toBeVisible({ timeout: 60_000 });
  await expect(defeat.getByRole("button", { name: "Shell Shop" })).toHaveCount(0);
  await expect(defeat.locator(".match-result__action-group > .overlay-btn:not([hidden])").last()).toHaveAttribute("id", "overlayBtnRetry");
  await expect(defeat.locator(".overlay-btn:not([hidden]) .overlay-btn__icon")).toHaveCount(2);
  await expect.poll(() => defeat.locator(".match-result__action-group").evaluate((group) => {
    const menu = group.querySelector("#overlayBtnMenu")!.getBoundingClientRect();
    const retry = group.querySelector("#overlayBtnRetry")!.getBoundingClientRect();
    return Math.abs(menu.right - retry.left) <= 1.5 && Math.abs(menu.top - retry.top) < 1;
  })).toBe(true);
  await expect(status).toHaveText("Defeat");
  await expect(send).toBeDisabled();
  await capture(page, testInfo, "qa-dense-defeat-mobile");
});


test("mission tips yield to contextual actions and active combat when enabled", async ({ page }) => {
  await startMission(page, { ...map, availableDefenses: types, defenses: [],
    waves: [{ ...map.waves[0]!, prepTime: 180 }] }, true);
  const tips = page.getByRole("region", { name: "Gameplay tips" });
  const board = page.getByRole("application", { name: "Tactical board" });
  await expect(tips).toBeVisible();
  await page.locator('.pick[data-defense="arc_spine"]').press("Enter");
  await board.press("Enter");
  await board.press("Enter");
  await expect(page.getByRole("group", { name: "Defense quick actions" })).toBeVisible();
  await expect(tips).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(tips).toBeVisible();
  await page.locator("#sendWave").click();
  await expect(page.locator("#waveProgressStatus")).toHaveText("Spawning");
  await expect(tips).toBeHidden();
  await page.locator("#hudSpeed").selectOption("5");
  await pauseAtPhase(page, "Clearing");
  await expect(tips).toBeHidden();
});
