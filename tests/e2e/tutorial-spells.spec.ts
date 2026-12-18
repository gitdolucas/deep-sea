import { expect, test, type Page } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import type { GameSession } from "../../src/game/game-session.js";

declare global { interface Window { tutorialSpellTestGame: { session: GameSession } } }

test.use({ contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 90_000 });

async function startFirstMission(page: Page, mapId: string = firstSpark.id) {
  await page.goto("/tutorial/");
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: { session: GameSession }, ...args: unknown[]) {
      window.tutorialSpellTestGame = this;
      return start.apply(this, args);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", mapId, { timeout: 40_000 });
}

test("guides Freeze and keeps combat running while another enemy enters the ice", async ({ page }) => {
  await startFirstMission(page);
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  await expect(spells).toBeHidden();
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await page.locator("#sendWave").click();
  const lesson = page.getByRole("dialog", { name: "Spell unlocked" });
  await expect(lesson).toBeVisible({ timeout: 25_000 });
  await expect(lesson).toContainText("Freeze stops enemies");
  await expect(page.locator("#gameHud")).toBeVisible();
  await expect(spells).toBeVisible();
  const arrowOffset = async () => {
    const box = (await lesson.boundingBox())!;
    const button = (await spells.boundingBox())!;
    const arrowX = await lesson.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--spell-lesson-arrow-x")));
    return Math.abs(box.x + arrowX - (button.x + button.width / 2));
  };
  await expect.poll(arrowOffset).toBeLessThan(2);
  expect((await lesson.boundingBox())!.y).toBeLessThan((await spells.boundingBox())!.y);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(arrowOffset).toBeLessThan(2);
  await lesson.getByRole("button", { name: "Continue" }).click();
  await expect(lesson).toBeHidden();
  await expect(spells).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#spellChoices")).toContainText("One free practice cast this mission");
  const choices = page.locator("#spellOptions button");
  await expect(choices).toHaveCount(1);
  const freeze = page.getByRole("button", { name: "Aim Freeze" });
  await expect(freeze).toContainText("Free practice cast");
  await expect(freeze).toHaveClass(/tutorial-spell-choice-target/);
  await expect(freeze).toBeFocused();
  await expect(page.locator(".tutorial-spell-choice-hint")).toHaveText("Select Freeze to aim.");
  await page.locator("#hudPause").click();
  const enemyCount = await page.evaluate(() => {
    const session = window.tutorialSpellTestGame.session;
    for (let i = 0; i < 150 && session.getEnemies().size < 2; i++) session.tick(1 / 30);
    return session.getEnemies().size;
  });
  expect(enemyCount).toBeGreaterThanOrEqual(2);
  await freeze.press("Enter");
  const target = page.locator(".tutorial-spell-target");
  await expect(target).toBeVisible();
  await expect(target).toContainText("Target this tile to cast Freeze.");
  await expect(page.locator("#tutorialSpellTargetStatus")).toContainText("Use arrow keys and Enter to cast.");
  const tile = (await target.boundingBox())!;
  const center = [Number(await target.getAttribute("data-grid-x")), Number(await target.getAttribute("data-grid-z"))] as const;
  const outsideIds = await page.evaluate(([x, z]) => [...window.tutorialSpellTestGame.session.getEnemies().values()]
    .filter((enemy) => { const p = enemy.getGridPosition(); return (p[0] - x) ** 2 + (p[1] - z) ** 2 > 4; })
    .map((enemy) => enemy.id), center);
  expect(outsideIds.length).toBeGreaterThan(0);
  const started = Date.now();
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await expect(page.locator("#supplyCardStatus")).toHaveAttribute("data-aim", "valid");
  await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height / 2);
  const used = page.locator(".tutorial-spell-used-hint");
  await expect(page.locator("#btnSpells")).toHaveText("Spell used");
  await expect(target).toBeHidden();
  await expect(page.locator("#hudPause")).toHaveAttribute("aria-pressed", "false");
  await expect(used).toBeHidden();
  await expect.poll(() => page.evaluate(({ ids, center: [x, z] }) => {
    const session = window.tutorialSpellTestGame.session;
    return !!session.getFrozenGround() && ids.some((id) => {
      const enemy = session.getEnemies().get(id);
      if (!enemy) return false;
      const p = enemy.getGridPosition();
      return (p[0] - x) ** 2 + (p[1] - z) ** 2 <= 4;
    });
  }, { ids: outsideIds, center }), { timeout: 2800 }).toBe(true);
  await expect(used).toBeVisible({ timeout: 5000 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(2500);
  await expect(used).toContainText("Only one spell can be used per mission.");
  await used.getByRole("button", { name: "Got it" }).click();
  await expect(used).toBeHidden();
});

test("temporarily releases tutorial slow motion during the spell demonstration", async ({ page }) => {
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, tutorialObjectives: [
      firstSpark.tutorialObjectives[0], { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ] })}`,
  }));
  await startFirstMission(page);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await page.locator("#sendWave").click();
  const lesson = page.getByRole("dialog", { name: "Spell unlocked" });
  await expect(lesson).toBeVisible({ timeout: 30_000 });
  const upgradeHint = page.locator(".tutorial-guide-callout");
  await expect(upgradeHint).toBeHidden();
  await lesson.getByRole("button", { name: "Continue" }).click();
  await expect(lesson).toBeHidden();
  await expect(upgradeHint).toBeHidden();
  await expect(page.locator(".defense-upgrade-marker:visible")).toHaveCount(0);
  await page.getByRole("button", { name: "Spells", exact: true }).click();
  await expect(upgradeHint).toBeVisible();
  await expect(page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target")).toBeVisible();
  await expect(upgradeHint).toContainText("Select the marked defense to upgrade it");
  await page.getByRole("button", { name: "Spells", exact: true }).click();
  await expect(upgradeHint).toBeHidden();
  await expect(page.locator(".defense-upgrade-marker:visible")).toHaveCount(0);
  await expect(page.locator("#hudSpeed")).toHaveValue("0.15");
  await page.getByRole("button", { name: "Aim Freeze" }).click();
  const target = page.locator(".tutorial-spell-target");
  await expect(target).toBeVisible();
  const bounds = (await target.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(page.locator("#btnSpells")).toHaveText("Spell used");
  await expect(page.locator("#hudSpeed")).toHaveValue("1");
  const usedHint = page.locator(".tutorial-spell-used-hint");
  await expect(upgradeHint).toBeHidden();
  await expect(usedHint).toBeVisible({ timeout: 5000 });
  await expect(upgradeHint).toBeHidden();
  await expect(page.locator("#hudSpeed")).toHaveValue("0.15");
  await usedHint.getByRole("button", { name: "Got it" }).click();
  await expect(upgradeHint).toBeVisible();
});


test("later tutorial spells do not repeat the single-use notice", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("deepSeaTutorialHint.spell-select", "1");
    localStorage.setItem("deepSeaTutorialHint.spell-target", "1");
  });
  const laterId = "tutorial_03_bubble_narrows";
  const wave = firstSpark.waves[0]!;
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, id: laterId,
      tutorialObjectives: [firstSpark.tutorialObjectives[0]],
      waves: [{ ...wave, wave: 3, groups: wave.groups.map((group) => ({ ...group, armored: true })) }],
    })}`,
  }));
  await startFirstMission(page, laterId);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await page.locator("#sendWave").click();
  const lesson = page.getByRole("dialog", { name: "Spell unlocked" });
  await expect(lesson).toBeVisible({ timeout: 30_000 });
  await lesson.getByRole("button", { name: "Continue" }).click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const choiceHint = page.locator(".tutorial-spell-choice-hint");
  await expect(choiceHint).toHaveClass(/tutorial-spell-hint--arrow-only/);
  await expect.poll(() => choiceHint.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("tutorial-arrow-down");
  await page.getByRole("button", { name: "Aim Armor Break" }).click();
  const target = page.locator(".tutorial-spell-target");
  await expect(target).toBeVisible();
  const targetHint = target.locator(".tutorial-spell-target__hint");
  await expect(targetHint).toHaveClass(/tutorial-spell-hint--arrow-only/);
  await expect.poll(() => targetHint.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("tutorial-arrow-down");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => targetHint.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");
  const bounds = (await target.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(page.locator("#btnSpells")).toHaveText("Spell used");
  await page.waitForTimeout(3500);
  await expect(page.locator(".tutorial-spell-used-hint")).toBeHidden();
});

test("introduces Citadel Repair only after the Citadel is hit", async ({ page }) => {
  const laterId = "tutorial_06_citadel_crossroads";
  const wave = firstSpark.waves[0]!;
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, id: laterId,
      defenses: [{ id: "prebuilt", type: "arc_spine", position: [6, 3], level: 1, targetMode: "first" }],
      tutorialObjectives: [{ wave: 3, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 }],
      waves: [{ ...wave, wave: 1 }],
    })}`,
  }));
  await startFirstMission(page, laterId);
  await page.locator("#sendWave").click();
  const lesson = page.getByRole("dialog", { name: "Spell unlocked" });
  await expect.poll(() => page.evaluate(() => window.tutorialSpellTestGame.session.waveDirector.getPhase())).toBe("active");
  await expect(lesson).toBeHidden();
  await expect(page.locator("#btnSpells")).toBeHidden();
  await page.evaluate(() => window.tutorialSpellTestGame.session.castle.applyDamage(3));
  await expect(lesson).toBeVisible({ timeout: 40_000 });
  await expect(lesson).toContainText("The Citadel was hit");
  await lesson.getByRole("button", { name: "Continue" }).click();
  await expect(lesson).toBeHidden();
  await expect(page.locator("#spellPanel")).toBeVisible();
  const repair = page.getByRole("button", { name: "Use Citadel Repair" });
  await expect(repair).toBeEnabled();
  await repair.click();
  await expect(page.locator("#btnSpells")).toHaveText("Spell used");
  await expect(page.locator("#citadelHudHost")).toContainText("23 / 23");
});

test("the highlighted green upgrade marker and the defense both open its actions", async ({ page }) => {
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, tutorialObjectives: [
      firstSpark.tutorialObjectives[0], { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
    ] })}`,
  }));
  await startFirstMission(page);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  const green = page.locator(".defense-upgrade-marker.tutorial-green-upgrade-target");
  const actions = page.getByRole("group", { name: "Defense quick actions" });
  await expect(green).toBeVisible();
  await green.click();
  await expect(actions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(actions).toBeHidden();
  await expect(green).toBeVisible();
  const position = await page.evaluate(() => {
    const game = window.tutorialSpellTestGame as any;
    const tower = [...game.defenseObjects.values()][0] as any;
    const point = tower.root.position.clone();
    point.y += 0.2;
    point.project(game.camera);
    const rect = game.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2 };
  });
  await page.mouse.click(position.x, position.y);
  await expect(actions).toBeVisible();
});

test("spell guidance takes priority over defense placement until dismissed", async ({ page }) => {
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, tutorialObjectives: [
      firstSpark.tutorialObjectives[0], { ...firstSpark.tutorialObjectives[1], wave: 1 },
    ] })}`,
  }));
  await startFirstMission(page);
  // Advance the camera transition independently of host frame rate.
  await page.evaluate(() => {
    const game = window.tutorialSpellTestGame as any;
    const spellLesson = game.tutorialSpellLesson;
    const step = spellLesson.stepCamera.bind(spellLesson);
    spellLesson.stepCamera = (dt: number) => step(Math.max(dt, 1.3));
    game.tutorialSlowActive = () => false;
    game.simTimeScale = 2;
  });
  await page.locator("#sendWave").click();
  const lesson = page.getByRole("dialog", { name: "Spell unlocked" });
  const callout = page.locator(".tutorial-guide-callout");
  const marker = page.locator("#tutorialTarget");
  const spellHint = page.locator(".tutorial-spell-hint");
  await expect(lesson).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => window.tutorialSpellTestGame.session.castle.applyDamage(1));
  const citadelHint = page.getByRole("dialog", { name: "Citadel health" });
  await expect(citadelHint).toBeHidden();
  await expect(callout).toBeHidden();
  await expect(marker).toBeHidden();
  await expect(page.locator(".tutorial-armory-target")).toHaveCount(0);
  await lesson.getByRole("button", { name: "Continue" }).click();
  await expect(lesson).toBeHidden();
  await expect(page.locator(".tutorial-spell-choice-hint")).toBeVisible();
  await expect(callout).toBeHidden();
  await expect(marker).toBeHidden();

  const armory = page.getByRole("button", { name: "DEFENSES" });
  if (await armory.getAttribute("aria-expanded") === "false") await armory.click();
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await expect(page.locator("#spellPanel")).toBeHidden();
  await expect(spellHint).toBeVisible();
  await expect(callout).toBeHidden();
  await expect(marker).toBeHidden();
  await expect(page.locator(".tutorial-armory-target")).toHaveCount(0);
  await page.getByRole("button", { name: "Spells", exact: true }).click();
  await expect(page.locator(".tutorial-spell-choice-hint")).toBeVisible();
  await expect(spellHint).toBeHidden();
  await expect(callout).toBeHidden();
  await page.getByRole("button", { name: "Aim Freeze" }).click();
  const target = page.locator(".tutorial-spell-target");
  await expect(target).toBeVisible();
  await expect(page.locator(".tutorial-spell-choice-hint")).toBeHidden();
  await expect(callout).toBeHidden();
  const bounds = (await target.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(page.locator("#btnSpells")).toHaveText("Spell used");
  const usedHint = page.locator(".tutorial-spell-used-hint");
  await expect(usedHint).toBeVisible({ timeout: 5000 });
  await expect(callout).toBeHidden();
  await usedHint.getByRole("button", { name: "Got it" }).click();
  await expect(citadelHint).toBeVisible();
  await expect(callout).toBeHidden();
  await citadelHint.getByRole("button", { name: "Got it" }).click();
  await expect(callout).toBeVisible();
  await expect(page.locator(".tutorial-armory-target")).toHaveCount(1);
});

test("a pending spell reminder takes priority over Send Wave", async ({ page }) => {
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, tutorialObjectives: [firstSpark.tutorialObjectives[0]] })}`,
  }));
  await startFirstMission(page);
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await page.locator("#sendWave").click();
  const lesson = page.getByRole("dialog", { name: "Spell unlocked" });
  await expect(lesson).toBeVisible({ timeout: 25_000 });
  await lesson.getByRole("button", { name: "Continue" }).click();
  await expect(lesson).toBeHidden();
  const armory = page.getByRole("button", { name: "DEFENSES" });
  if (await armory.getAttribute("aria-expanded") === "false") await armory.click();
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await expect(page.locator(".tutorial-spell-hint")).toBeVisible();
  await expect(page.locator("#waveProgressFraction")).toHaveText(/2\s*\/\s*3/, { timeout: 35_000 });
  const send = page.locator("#sendWave");
  await expect(send).toBeEnabled();
  await expect(send).not.toHaveClass(/tutorial-send-wave-target/);
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  await spells.click();
  await spells.click();
  await expect(send).toHaveClass(/tutorial-send-wave-target/);
});

test("explains the first actual Vibration Zone stun and resumes on Continue", async ({ page }) => {
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark,
      availableDefenses: ["vibration_zone"],
      defenses: [{ id: "gong", type: "vibration_zone", position: [2, 3], level: 1, targetMode: "first" }],
      tutorialObjectives: [{ wave: 2, action: "upgrade", defense: "vibration_zone", position: [2, 3], level: 2 }],
    })}`,
  }));
  await startFirstMission(page);
  await page.locator("#sendWave").click();
  const spell = page.getByRole("dialog", { name: "Spell unlocked" });
  await expect(spell).toBeVisible({ timeout: 25_000 });
  await spell.getByRole("button", { name: "Continue" }).click();
  const stun = page.getByRole("dialog", { name: "Vibration stun" });
  await expect(stun).toBeVisible({ timeout: 30_000 });
  await expect(stun).toContainText("briefly stun enemies");
  await expect(page.locator("#hudSpeed")).toHaveValue("0");
  await stun.getByRole("button", { name: "Continue" }).click();
  await expect(stun).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaTutorialVibrationStunSeen"))).toBe("1");
});
