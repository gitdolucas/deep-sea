import { expect, test } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import type { GameSession } from "../../src/game/game-session.js";

declare global { interface Window { tutorialBudgetTestGame: { session: GameSession } } }
test.use({ contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 90_000 });

test("shows the reserve and blocks optional upgrades while allowing planned defenses", async ({ page }) => {
  await page.route((url) => url.pathname === "/tutorial/01-first-spark.json", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export default ${JSON.stringify({ ...firstSpark, startingShells: 400,
      availableDefenses: ["arc_spine", "bubble_shotgun"],
      tutorialObjectives: [
        { wave: 1, action: "build", defense: "arc_spine", position: [6, 3] },
        { wave: 1, action: "upgrade", defense: "arc_spine", position: [6, 3], level: 2 },
        { wave: 2, action: "build", defense: "bubble_shotgun", position: [8, 6] },
        { wave: 2, action: "build", defense: "bubble_shotgun", position: [2, 1] },
        { wave: 2, action: "build", defense: "bubble_shotgun", position: [9, 8] },
      ],
    })}`,
  }));
  await page.goto("/tutorial/");
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: { session: GameSession }, ...args: unknown[]) {
      window.tutorialBudgetTestGame = this;
      return start.apply(this, args);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", firstSpark.id, { timeout: 40_000 });
  await expect(page.locator("#btnDefensesToggle")).toBeVisible({ timeout: 40_000 });
  await expect.poll(() => page.evaluate(() => !!window.tutorialBudgetTestGame)).toBe(true);
  const setup = await page.evaluate(() => {
    const game = window.tutorialBudgetTestGame as any;
    const session = game.session as GameSession;
    return [
      session.tryPurchaseDefenseL1("arc_spine", "guided", [6, 3]),
      session.tryUpgradeDefense("guided"),
      session.tryUpgradeDefense("guided"),
      session.tryPurchaseDefenseL1("arc_spine", "optional", [4, 7]),
    ];
  });
  expect(setup).toEqual([true, true, true, true]);
  await expect(page.locator("#statShells")).toHaveText("200");
  const armory = page.getByRole("button", { name: "DEFENSES" });
  if (await armory.getAttribute("aria-expanded") === "false") await armory.click();
  const arc = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');
  const bubble = page.locator('#defenseInventoryGrid [data-defense="bubble_shotgun"]');
  await expect(arc).toBeDisabled();
  await expect(arc).toHaveAccessibleName(/192 shells reserved for tutorial wave 2/);
  await expect(bubble).toBeEnabled();
  await expect(bubble).toHaveAccessibleName(/Place a planned defense/);
  await page.evaluate(() => (window.tutorialBudgetTestGame as any).selectDefense("optional"));
  const upgrade = page.getByRole("button", { name: /Upgrade to level 2.*192 shells reserved for wave 2/ });
  await expect(upgrade).toBeVisible();
  await expect(upgrade).toBeDisabled();
  await expect(upgrade).toContainText("192 reserved · W2");
  await expect(page.locator('.defense-upgrade-marker[data-defense-id="optional"]')).toBeHidden();
});


test("explains when the tutorial covers a cost to protect the next wave", async ({ page }) => {
  await page.goto("/tutorial/");
  await page.locator("#btnQuickDive").click();
  await page.getByRole("button", { name: "Dive", exact: true }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", firstSpark.id, { timeout: 40_000 });
  await expect(page.locator("#btnDefensesToggle")).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("#tutorialObjectives")).toContainText("Tutorial covers 5 shells · 25 reserved for wave 2");
  const armory = page.getByRole("button", { name: "DEFENSES" });
  if (await armory.getAttribute("aria-expanded") === "false") await armory.click();
  const tower = page.locator('#defenseInventoryGrid [data-defense="arc_spine"]');
  await expect(tower).toHaveAccessibleName(/Tutorial covers 5 shells.*25 reserved for wave 2/);
  await tower.click();
  await expect(page.locator("#placementShellSummary")).toHaveText(
    "Tutorial covers 5 shells on the marked tile. 25 reserved for wave 2.",
  );
  await page.getByRole("button", { name: "Build Arc Spine on marked tile" }).press("Enter");
  await expect(page.locator("#statShells")).toHaveText("25");
});
