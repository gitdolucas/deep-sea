import { expect, test } from "@playwright/test";
import map from "../../data/maps/map-01-tutorial.json" with { type: "json" };
import { buildCostL1 } from "../../src/game/defense-build-costs.js";
import { DefenseController } from "../../src/game/defense-controller.js";
import { salvageShellsForDefense } from "../../src/game/defense-economy.js";
import { seedHardProgress } from "./tutorial-progress.js";

test("tower actions compare real upgrades and selling refunds the displayed amount", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedHardProgress(page);

  const baseCost = buildCostL1("arc_spine");
  const toL2 = DefenseController.upgradeShellCost(1, baseCost)!;
  const toL3 = DefenseController.upgradeShellCost(2, baseCost)!;
  const startingShells = baseCost + toL2 + toL3;
  const fixture = {
    ...map, startingShells,
    waves: map.waves.map((wave) => ({ ...wave, prepTime: 180 })),
  };
  await page.route(/\/data\/campaign\/map-01-tutorial\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ contentType: "text/javascript", body: `export default ${JSON.stringify(fixture)}` }),
  );
  await page.goto("/play?difficulty=nightmare");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  const speed = page.getByLabel("Simulation speed");
  await speed.selectOption("2");

  const shells = page.locator("#statShells");
  const board = page.getByRole("application", { name: "Tactical board" });
  await page.locator('.pick[data-defense="arc_spine"]').press("Enter");
  await expect(page.locator("#placementDock").getByRole("status")).toHaveText("Valid placement");
  await board.press("Enter");
  await expect(shells).toHaveText(String(toL2 + toL3));
  await board.press("Enter");

  const actions = page.getByRole("group", { name: "Defense quick actions" });
  const detailsAction = actions.getByRole("button", { name: "Defense details" });
  const selling = actions.getByRole("button", { name: /^Selling/ });
  await expect(selling).toBeInViewport({ ratio: 1 });
  await actions.getByRole("button", { name: /^Targeting: First/ }).click();
  await expect(actions.getByRole("button", { name: /^Targeting: Last/ })).toBeVisible();

  await detailsAction.click();
  const details = page.getByRole("dialog", { name: "Arc Spine" });
  const comparison = details.getByRole("table", { name: "Current and next level" });
  const upgrade = details.locator("#defenseDetailUpgrade");
  await expect(details).toContainText("Level 1 · Halo");
  await expect(details).toContainText("25% of the selected speed");
  await expect(details.locator("#defenseDetailTargetingOptions")).toHaveText("Cycle: First · Last · Strongest · Weakest · Closest");
  await expect(comparison.getByRole("columnheader", { name: "L1" })).toBeVisible();
  await expect(comparison.getByRole("columnheader", { name: "L2" })).toBeVisible();
  await expect(upgrade).toContainText(`${toL2} shells`);

  await details.getByRole("button", { name: "Back" }).click();
  await expect(detailsAction).toBeFocused();
  await expect(speed).toHaveValue("2");
  await actions.getByRole("button", { name: /Upgrade to level 2/ }).click();
  await expect(shells).toHaveText(String(toL3));
  await detailsAction.click();
  await expect(comparison.getByRole("columnheader", { name: "L3" })).toBeVisible();
  await expect(comparison.getByRole("row", { name: /Primary burn/ })).toBeVisible();
  await expect(upgrade).toContainText(`${toL3} shells`);
  await upgrade.click();
  await expect(shells).toHaveText("0");
  await expect(upgrade).toHaveText("Max level");
  await expect(comparison).toBeHidden();
  await details.getByRole("button", { name: "Back" }).click();

  const refund = salvageShellsForDefense({ id: "arc", type: "arc_spine", level: 3, position: [0, 0], targetMode: "last" });
  await expect(selling).toContainText(`+${refund} shells`);
  await selling.click();
  const confirm = page.getByRole("dialog", { name: /Sell Arc Spine/ });
  await expect(confirm).toContainText(`refunds ${refund} shells`);
  await expect(shells).toHaveText("0");
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(selling).toBeFocused();
  await selling.click();
  await confirm.getByRole("button", { name: "Sell defense" }).click();
  await expect(shells).toHaveText(String(refund));
  await expect(actions).toBeHidden();

  await page.locator('.pick[data-defense="vibration_zone"]').press("Enter");
  await expect(page.locator("#placementDock").getByRole("status")).toHaveText("Valid placement");
  await board.press("Enter");
  await expect(shells).toHaveText(String(refund - buildCostL1("vibration_zone")));
  await board.press("Enter");
  await expect(selling).toBeVisible();
  await expect(actions.getByRole("button", { name: /^Targeting:/ })).toBeHidden();
  await expect(detailsAction).toBeVisible();
});
