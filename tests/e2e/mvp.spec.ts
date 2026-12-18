import { expect, test, type Page } from "@playwright/test";
import nightmareOpener from "../../data/campaign/map-01-tutorial.json" with { type: "json" };
import normalOpener from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import normalFinale from "../../data/campaign/normal/map-15-trench-threshold.json" with { type: "json" };
import hardFinale from "../../data/campaign/hard/map-15-abyssal-lock.json" with { type: "json" };
import { buildCostL1 } from "../../src/game/defense-build-costs.js";
import { CLEARED_MISSIONS_STORAGE_KEY } from "../../src/render/campaign-progress.js";
import { CAMPAIGN_SUPPLIES_KEY } from "../../src/render/campaign-supplies.js";
import { HUD_PREFERENCES_KEY } from "../../src/render/hud-preferences.js";
import { hardMissionIds, normalMissionIds, seedHardProgress, seedTutorialProgress } from "./tutorial-progress.js";

// Scene assets (GLB models) load behind the Descent cloud; headless loads can be slow.
test.describe.configure({ timeout: 90_000 });
test.beforeEach(async ({ page }) => seedTutorialProgress(page));

/** Descent menu: open the next mission briefing, Dive, and wait for the cloud to clear. */
async function diveIntoNextMission(page: Page): Promise<void> {
  await page.locator("#btnQuickDive").click();
  await expect(page.locator("#descentBrief")).toBeVisible();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 75_000 });
}

async function beginMission(page: Page, url = "/play"): Promise<void> {
  await page.goto(url);
  await diveIntoNextMission(page);
}

test("vital HUD stays usable during placement and on narrow screens", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await beginMission(page);
  const vitals = page.getByRole("region", { name: "Mission controls" });
  const shells = vitals.locator("#statShells");
  await expect(shells).toHaveText(String(normalOpener.startingShells));
  await expect(vitals.locator("#statCastle")).toContainText("/");
  await expect(vitals.locator("#waveProgressStatus")).toHaveText("Preparation");
  await expect(vitals.locator("#wavePrepTimer")).toHaveText(/^\d{2}:\d{2}$/);
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  await spells.click();
  const spellPanel = page.getByRole("region", { name: "Spells" });
  await expect(spellPanel.getByRole("button")).toHaveCount(4);
  await expect(spellPanel.getByRole("button", { name: "Aim Freeze" })).toBeEnabled();
  const boost = spellPanel.getByRole("button", { name: "Aim Defense Boost" });
  await expect(boost).toBeDisabled();
  await expect(boost).toContainText("Need 95 more shells.");
  await expect(spellPanel.getByRole("button", { name: "Use Citadel Repair" })).toContainText("Citadel is at full health.");
  await page.keyboard.press("Escape");
  await expect(spells).toBeFocused();
  await expect(spells).toHaveAttribute("aria-expanded", "false");

  const speed = vitals.getByLabel("Simulation speed");
  const pause = vitals.getByRole("button", { name: "Pause", exact: true });
  await speed.selectOption("2");
  await pause.click();
  await expect(speed).toHaveValue("0");
  await expect(pause).toHaveAttribute("aria-pressed", "true");

  const armory = page.getByRole("complementary", { name: "Armory" });
  const arcSpine = armory.getByRole("button", { name: /^Arc Spine\./ });
  await arcSpine.click();
  await expect(arcSpine).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#placementDock")).toBeVisible();
  await expect(shells).toHaveText(String(normalOpener.startingShells));

  for (const viewport of [{ width: 844, height: 390 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    await expect(vitals.locator("#statCastle")).toBeInViewport({ ratio: 1 });
    await expect(shells).toBeInViewport({ ratio: 1 });
    await expect(pause).toBeInViewport({ ratio: 1 });
    await expect(speed).toBeInViewport({ ratio: 1 });
    await expect(vitals.getByRole("button", { name: "Send wave" })).toBeInViewport({ ratio: 1 });
  }

  await pause.click();
  await expect(speed).toHaveValue("2");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(page.locator("#placementDock")).toBeHidden();
  await expect(arcSpine).toHaveAttribute("aria-pressed", "false");
  await expect(shells).toHaveText(String(normalOpener.startingShells));
});

test("in-game HUD shows mission controls and upcoming enemies by spawn", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedHardProgress(page);
  await beginMission(page, "/play?difficulty=nightmare");
  await expect(page.locator("#gameHud")).toBeVisible();
  await expect(page.locator("#statShells")).toHaveText(/\d+/);
  await expect(page.locator("#sendWave")).toBeVisible();
  await expect(page.locator("#hudSpeed")).toBeVisible();
  await expect(page.locator("#section-armory")).toHaveCount(1);
  await expect(page.locator("#defenseInventoryGrid")).toBeVisible();
  await expect(page.locator("#waveProgressTrack")).toBeVisible();
  await expect(page.locator("#waveProgressFraction")).toHaveText(/\d+\s*\/\s*\d+/);
  await expect(page.locator("#tutorialObjectives")).toHaveCount(0);
  await expect(page.locator("#gameplayTips")).toBeHidden();
  const preview = page.locator(".spawn-wave-preview");
  const spawn1 = preview.getByRole("list", { name: "Next wave at spawn 1" });
  const spawn3 = preview.getByRole("list", { name: "Next wave at spawn 3" });
  await expect(spawn1.locator(".spawn-wave-chip__count")).toHaveText(["×5", "×3"]);
  await expect(spawn1.getByRole("img", { name: "Stoneclaw" })).toBeVisible();
  await expect(spawn3.locator(".spawn-wave-chip__count")).toHaveText(["×4", "×3"]);
  await expect(spawn3.getByRole("img", { name: "Razoreel" })).toBeVisible();
  await expect(preview.locator(".spawn-wave-chip")).toHaveCount(2);
  await expect(preview.locator(".spawn-wave-chip__frame:visible")).toHaveCount(2);
  await expect(preview.locator(".spawn-wave-chip__progress:visible")).toHaveCount(2);
  await expect(preview.locator("line, circle")).toHaveCount(0);
  const inspect = preview.getByRole("button", { name: "Inspect next wave at spawn 3" });
  await inspect.click();
  const details = page.getByRole("region", { name: "Next wave details" });
  await expect(details.getByRole("list", { name: "Spawn 3 roster" })).toContainText("Razoreel");
  await expect(details.getByRole("list", { name: "Spawn 1 roster" })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(inspect).toBeFocused();

  const armory = page.locator("#defenseInventoryGrid");
  await expect(armory.locator(".defense-inventory__title")).toHaveText([
    "Arc Spine", "Bubble Machine Gun", "Tideheart Laser", "Vibration Zone", "Pressure Nautilus", "Ink Veil",
  ]);
  await expect(armory.locator("[data-defense-cost]")).toHaveText(["25", "32", "32", "35", "50", String(buildCostL1("ink_veil"))]);
  const inkVeil = armory.getByRole("button", { name: /^Ink Veil\./ });
  await expect(inkVeil).toBeDisabled();
  await page.keyboard.press("6");
  await expect(armory.locator(".selected")).toHaveCount(0);
  const cannon = armory.locator('button[data-defense="current_cannon"]');
  await expect(cannon).toBeVisible();
  const thumbnail = cannon.locator(".defense-inventory__thumb canvas");
  await expect(thumbnail).toBeVisible();
  const initialFrame = await thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(150);
  expect(await thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).toBe(initialFrame);
  await cannon.hover();
  await expect.poll(() => thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(initialFrame);
  await page.keyboard.press("5");
  await expect(cannon).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
});

const dialogViewports = [
  [1920, 1080], [1280, 720], [768, 1024], [390, 844], [320, 640], [844, 390],
] as const;

async function assertDialogActions(page: Page, root: string, selectors: string[], insets: {
  top: number; right: number; bottom: number; left: number;
}): Promise<void> {
  await expect.poll(() => page.evaluate(({ root, selectors, insets }) => {
    const dialog = document.querySelector<HTMLElement>(root)!;
    const errors: string[] = [];
    for (const selector of selectors) {
      const action = dialog.querySelector<HTMLElement>(selector)!;
      if (action.hidden) continue;
      const r = action.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) errors.push(`${selector} touch target`);
      if (r.left < insets.left || r.right > innerWidth - insets.right ||
          r.top < insets.top || r.bottom > innerHeight - insets.bottom) errors.push(`${selector} outside safe area`);
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!action.contains(hit)) errors.push(`${selector} covered`);
    }
    const scroll = dialog.querySelector<HTMLElement>(".descent__brief-scroll") ?? dialog;
    if (scroll.scrollWidth > scroll.clientWidth + 1) errors.push("horizontal overflow");
    return errors;
  }, { root, selectors, insets })).toEqual([]);
}

function dialogInsets(width: number, height: number) {
  return width <= 850 ? (width > height ? { top: 0, bottom: 21, left: 44, right: 28 }
    : { top: 25, bottom: 20, left: width === 320 ? 12 : 0, right: 0 })
    : { top: 0, bottom: 0, left: 0, right: 0 };
}

test("all Nightmare missions are playable after Hard is complete", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedHardProgress(page);
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ balance: 0, cards: { freeze: 1 } }));
  }, CAMPAIGN_SUPPLIES_KEY);
  await page.goto("/play");
  await expect(page.getByRole("link", { name: "Normal" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".descent-node")).toHaveCount(15);
  await expect(page.locator(".descent__zone-name")).toHaveText(["Twilight Reef", "Midnight Trench"]);
  await page.getByRole("link", { name: "Nightmare" }).click();
  await expect(page).toHaveURL(/\?difficulty=nightmare$/);
  await expect(page.getByRole("link", { name: "Nightmare" })).toHaveAttribute("aria-current", "page");
  const missions = page.locator(".descent-node");
  await expect(missions).toHaveCount(17);
  await missions.last().click();
  const briefing = page.getByRole("dialog");
  await expect(briefing).toBeVisible();
  await expect(briefing.locator("#descentBriefKicker")).toContainText("The Abyss");
  await expect(briefing.locator("#btnPlay")).toBeEnabled();
  await expect(briefing.locator("#descentBriefDesc")).toBeEmpty();
  await expect(briefing.getByText("Wave roster", { exact: true })).toHaveCount(0);
  const roster = briefing.getByRole("list", { name: "Enemy variants" });
  await expect(roster.getByRole("listitem")).toHaveCount(12);
  const needlefin = roster.getByRole("listitem").filter({ hasText: "Needlefin" });
  const portrait = needlefin.locator("img");
  await expect(portrait).toHaveAttribute("src", "/assets/enemies/razoreel-swift-armored.webp");
  await expect.poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(needlefin.locator(".descent__threat-stats")).toContainText("HP60–97");
  await expect(needlefin.locator(".descent__threat-stats")).toContainText("Shield8–12");
  await expect(needlefin.locator(".descent__threat-stats")).toContainText("Speed2.85–4.13 tiles/s");
  await expect(briefing.getByLabel("Supply card")).toHaveCount(0);
  const needlefinShare = await needlefin.locator(".descent__threat-durability").evaluate((el: HTMLElement) =>
    parseFloat(el.style.getPropertyValue("--hp-share")));
  expect(needlefinShare).toBeCloseTo(97 / (97 + 12) * 100, 2);
  const unarmored = roster.locator(".descent__threat:not(.descent__threat--armored) .descent__threat-durability").first();
  await expect(unarmored).toHaveCount(1);
  expect(await unarmored.evaluate((el: HTMLElement) => el.style.getPropertyValue("--hp-share"))).toBe("100%");
  const cdp = await page.context().newCDPSession(page);
  const scroll = briefing.locator(".descent__brief-scroll");
  for (const [width, height] of dialogViewports) {
    await test.step(`Briefing ${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      const insets = dialogInsets(width, height);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      await scroll.evaluate((el) => { el.scrollTop = 0; });
      await assertDialogActions(page, "#descentBrief", ["#btnPlay", "#descentBriefBack", "#descentBriefClose"], insets);
      await expect.poll(() => briefing.locator(".descent__actions").evaluate((actions) => {
        const back = actions.querySelector("#descentBriefBack")!.getBoundingClientRect();
        const dive = actions.querySelector("#btnPlay")!.getBoundingClientRect();
        return Math.abs(back.right - dive.left) < 1 && Math.abs(back.top - dive.top) < 1;
      })).toBe(true);
      await expect(briefing.locator(".descent__actions button svg")).toHaveCount(3);
      await expect.poll(() => briefing.locator("#btnPlay").evaluate(button =>
        button.querySelector(".descent__dive-arrow")!.getBoundingClientRect().left >=
        button.querySelector(".descent__dive-label")!.getBoundingClientRect().right,
      )).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`briefing-${width}x${height}.png`) });
      await scroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const lastThreat = roster.getByRole("listitem").last();
      await expect(lastThreat).toBeInViewport({ ratio: 1 });
      await assertDialogActions(page, "#descentBrief", ["#btnPlay", "#descentBriefBack", "#descentBriefClose"], insets);
      if (width === 390) await page.screenshot({ path: testInfo.outputPath("briefing-mobile-roster.png") });
    });
  }
  await briefing.locator("#btnPlay").focus();
  await page.keyboard.press("Escape");
  await expect(briefing).toBeHidden();
  await expect(missions.last()).toBeFocused();
});

test("mobile briefing keeps Dive in view and traps keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play");
  await page.locator("#btnQuickDive").click();
  const dive = page.getByRole("button", { name: "Dive", exact: true });
  await expect(dive).toBeFocused();
  await expect(dive).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Tab");
  await expect(page.locator("#descentBriefClose")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("region", { name: "Mission briefing details" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: /Map preview/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#descentBriefBack")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dive).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#descentBriefBack")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#btnQuickDive")).toBeFocused();
});

test("Normal victory unlocks the next mission and preserves Nightmare saves", async ({ page }, testInfo) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ scale: 100, noise: "balanced", motion: "reduced" }));
  }, HUD_PREFERENCES_KEY);
  const wave = normalOpener.waves[0]!;
  const group = wave.groups[0]!;
  await page.route(/\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...normalOpener,
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 8 }] }],
      })}`,
    }),
  );

  await page.goto("/play");
  await page.evaluate(({ key, id }) => {
    const cleared = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    localStorage.setItem(key, JSON.stringify([...cleared, id]));
  }, { key: CLEARED_MISSIONS_STORAGE_KEY, id: nightmareOpener.id });
  await page.reload();
  await expect(page.locator("#descentProgress")).toHaveText("0 / 15 cleared");
  await expect(page.locator(".descent-node:enabled")).toHaveCount(1);
  await diveIntoNextMission(page);
  await page.locator("#sendWave").click();
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.locator("#overlayMission")).toHaveText("Lantern Bend");
  await expect(result.locator("#overlayWaves")).toHaveText("1 / 1");
  await expect(result.locator('[data-match-stat="enemiesLeaked"]')).toHaveText("1");
  await expect(result.locator('[data-match-stat="enemiesDestroyed"]')).toHaveText("0");
  await expect(result.getByRole("button", { name: "Shell Shop" })).toHaveCount(0);
  const returnButton = result.getByRole("button", { name: "Return to the descent" });
  await expect(returnButton).toBeFocused();
  await expect(result.locator(".match-result__action-group > .overlay-btn:not([hidden])").last()).toHaveAttribute("id", "overlayBtnMenu");
  await expect.poll(() => result.locator("#overlayBtnMenu").evaluate(button =>
    button.querySelector(".overlay-btn__icon")!.getBoundingClientRect().left >=
    button.querySelector(".overlay-btn__label")!.getBoundingClientRect().right,
  )).toBe(true);
  await expect(result.locator(".overlay-btn:not([hidden]) .overlay-btn__icon")).toHaveCount(2);
  await expect(result).toHaveCSS("animation-name", "none");
  const originalViewport = page.viewportSize()!;
  const cdp = await page.context().newCDPSession(page);
  for (const [width, height] of dialogViewports) {
    await test.step(`Result ${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      const insets = dialogInsets(width, height);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      const actions = [".overlay-btn--primary", "#overlayBtnRetry", "#overlayBtnMenu"];
      await result.evaluate((el) => { el.scrollTop = 0; });
      await assertDialogActions(page, "#overlay", actions, insets);
      await expect.poll(() => result.locator(".match-result__action-group").evaluate((group) => {
        const retry = group.querySelector("#overlayBtnRetry")!.getBoundingClientRect();
        const primary = group.querySelector("#overlayBtnMenu")!.getBoundingClientRect();
        return Math.abs(retry.right - primary.left) <= 1.5 && Math.abs(retry.top - primary.top) < 1;
      })).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`result-${width}x${height}.png`) });
      await result.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const lastStat = result.locator('[data-match-stat="enemiesLeaked"]');
      await expect(lastStat).toBeInViewport({ ratio: 1 });
      await expect.poll(() => lastStat.evaluate((el) =>
        el.getBoundingClientRect().bottom <= document.querySelector(".match-result__actions")!.getBoundingClientRect().top)).toBe(true);
      await assertDialogActions(page, "#overlay", actions, insets);
      await expect(result.locator("#overlayWaves")).toHaveText("1 / 1");
    });
  }
  await page.setViewportSize(originalViewport);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: dialogInsets(originalViewport.width, originalViewport.height) });
  await page.keyboard.press("Escape");
  await expect(result).toBeVisible();
  await returnButton.click();
  await expect(page.locator("#mainMenu")).toBeVisible({ timeout: 30_000 });
  const missions = page.locator(".descent-node-item");
  await expect(missions.first()).toHaveClass(/is-cleared/);
  await expect(missions.nth(1)).toHaveClass(/is-next/);
  await expect(page.locator("#descentVictory")).toContainText("Lantern Bend cleared");
  await expect(missions.nth(1).locator("button")).toBeFocused();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await page.reload();
  await expect(page.locator("#btnQuickDive")).toContainText("Continue");
  await expect(missions.nth(1)).toHaveClass(/is-next/);
  await expect(missions.nth(2).locator("button")).toBeDisabled();
  await expect(page.getByRole("link", { name: "Hard" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Nightmare" })).toBeDisabled();
  await page.goto("/play?difficulty=nightmare");
  await expect(page.locator("#descentProgress")).toHaveText("1 / 17 cleared");
  await expect(missions.first()).toHaveClass(/is-cleared/);
  await expect(page.locator(".descent-node:disabled")).toHaveCount(17);
  await page.getByRole("link", { name: "Normal" }).click();
  await expect(page.locator("#descentProgress")).toHaveText("1 / 15 cleared");
  await missions.first().locator("button").click();
  await expect(page.locator("#descentBriefDesc")).toHaveText(normalOpener.description);
  await expect(page.getByRole("button", { name: "Dive again" })).toBeVisible();
});

async function shortenFinale(page: Page, url: RegExp, map: typeof normalFinale | typeof hardFinale): Promise<void> {
  const wave = map.waves[0]!;
  const group = wave.groups[0]!;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...map,
        waves: [{ ...wave, groups: [{ ...group, count: 1, speedMultiplier: 10 }] }],
      })}`,
    }),
  );
}

async function recordClears(page: Page, ids: readonly string[]): Promise<void> {
  await page.evaluate(({ key, ids }) => {
    const cleared = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    localStorage.setItem(key, JSON.stringify([...cleared, ...ids]));
  }, { key: CLEARED_MISSIONS_STORAGE_KEY, ids });
}

for (const reducedMotion of [false, true]) test(`the final Normal victory opens Hard (reduced motion: ${reducedMotion})`, async ({ page }) => {
  await shortenFinale(page, /\/data\/campaign\/normal\/map-15-trench-threshold\.json(?:\?.*)?$/, normalFinale);
  await page.emulateMedia({ reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  await page.goto("/play?difficulty=hard");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(15);
  await expect(page.locator("#descentTrailRequirement")).toHaveText("Complete Normal to unlock.");
  await page.locator("#btnQuickDive").click();
  await expect(page).toHaveURL(new URL("/play", page.url()).href);
  await recordClears(page, normalMissionIds.filter((id) => id !== normalFinale.id));
  await page.reload();
  const hard = page.getByRole("link", { name: "Hard" });
  const nightmare = page.getByRole("link", { name: "Nightmare" });
  await expect(hard).toBeDisabled();
  await expect(page.locator("#btnQuickDive")).toContainText("Trench Threshold");
  await diveIntoNextMission(page);
  await page.locator("#sendWave").click();
  await page.getByRole("dialog", { name: "Victory" }).getByRole("button", { name: "Return to the descent" }).click();
  await expect(page.locator("#descentProgress")).toHaveText("15 / 15 cleared");
  await expect(hard).toBeEnabled();
  await expect(hard.locator(".descent__trail-badge use")).toHaveAttribute("href", "#trailUnlocked");
  await expect(nightmare).toBeDisabled();
  if (!reducedMotion) await expect(page.locator("#mainMenu")).toHaveAttribute("data-trail-transition", "hard");
  await expect(page).toHaveURL(/\?difficulty=hard$/, { timeout: 10_000 });
  await expect(page.locator("#descentProgress")).toHaveText("0 / 15 cleared");
  await expect(page.locator(".descent-node:enabled")).toHaveCount(1);
  await expect(page.locator(".descent__zone-name")).toHaveText(["Twilight Reef", "Midnight Trench"]);
  await expect(page.locator("#btnQuickDive")).toContainText("Breaker Shelf");
});

test("the final Hard victory unlocks Nightmare and persists after reload", async ({ page }) => {
  await shortenFinale(page, /\/data\/campaign\/hard\/map-15-abyssal-lock\.json(?:\?.*)?$/, hardFinale);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play");
  await recordClears(page, [...normalMissionIds, ...hardMissionIds.filter((id) => id !== hardFinale.id)]);
  await page.goto("/play?difficulty=nightmare");
  await expect(page.locator(".descent-node:disabled")).toHaveCount(17);
  await expect(page.locator("#descentTrailRequirement")).toHaveText("Complete Hard to unlock.");
  await page.locator("#btnQuickDive").click();
  await expect(page).toHaveURL(/\?difficulty=hard$/);
  const nightmare = page.getByRole("link", { name: "Nightmare" });
  const badge = nightmare.locator(".descent__trail-badge use");
  await expect(badge).toHaveAttribute("href", "#trailLocked");
  await expect(page.locator("#btnQuickDive")).toContainText("Abyssal Lock");
  await diveIntoNextMission(page);
  await page.locator("#sendWave").click();
  await page.getByRole("dialog", { name: "Victory" }).getByRole("button", { name: "Return to the descent" }).click();
  await expect(page.locator("#descentProgress")).toHaveText("15 / 15 cleared");
  await page.reload();
  await expect(nightmare).toBeEnabled();
  await expect(badge).toHaveAttribute("href", "#trailUnlocked");
  await expect(page.getByRole("link", { name: "Hard" }).locator(".descent__trail-badge use"))
    .toHaveAttribute("href", "#trailCheck");
  await nightmare.click();
  await expect(page.locator(".descent-node:enabled")).toHaveCount(17);
});

test("main menu and quit confirmation return to home", async ({ page }) => {
  await page.goto("/play");
  await expect(page.locator("#mainMenu")).toBeVisible();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await diveIntoNextMission(page);
  await expect(page.locator("#gameHud")).toBeVisible();
  await page.locator("#btnMainMenu").click();
  await expect(page.locator("#quitDialog")).toBeVisible();
  await page.locator("#quitConfirmNo").click();
  await expect(page.locator("#quitDialog")).toBeHidden();
  await page.locator("#btnMainMenu").click();
  await page.locator("#quitConfirmYes").click();
  await expect(page.locator("#mainMenu")).toBeVisible();
  await expect(page.locator("#gameScreen")).toBeHidden();
  await expect(page.locator("#gameScreen")).not.toHaveAttribute(
    "data-active-map",
  );
});
