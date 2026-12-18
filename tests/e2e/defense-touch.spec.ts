import { expect, test } from "@playwright/test";
import touchMap from "../../data/maps/map-01-tutorial.json" with { type: "json" };
import { seedHardProgress } from "./tutorial-progress.js";

for (const viewport of [{ width: 360, height: 640 }, { width: 844, height: 390 }]) {
  const portrait = viewport.width < viewport.height;
  test.describe(portrait ? "Portrait" : "Landscape", () => {
    test.use({ viewport, isMobile: true, hasTouch: true });

    test("taps a placed defense while the placement dock is open", async ({ page }) => {
      test.setTimeout(90_000);
      await seedHardProgress(page);
      await page.route(/\/data\/campaign\/map-01-tutorial\.json(?:\?.*)?$/, (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `export default ${JSON.stringify(touchMap)}`,
        }),
      );
      await page.goto("/play?difficulty=nightmare");
      await page.locator("#btnQuickDive").tap();
      await page.locator("#btnPlay").tap();
      await expect(page.locator(".defense-cell-ui")).toBeVisible({ timeout: 60_000 });

      const armory = page.locator("#btnDefensesToggle");
      if (await armory.getAttribute("aria-expanded") === "false") await armory.tap();
      await page.locator('.pick[data-defense="arc_spine"]').tap();

      // The center build cell in Tidebreak Shoals stays under both taps.
      const x = viewport.width / 2;
      const y = viewport.height / 2 - 3;
      await page.touchscreen.tap(x, y);
      await expect(page.locator("#statShells")).toHaveText("25");
      await expect(page.locator("#placementDock")).toBeVisible();
      await expect(page.locator(".defense-upgrade-marker")).toBeHidden();
      await page.touchscreen.tap(x, y);

      const actions = page.getByRole("group", { name: "Defense quick actions" });
      await expect(actions).toBeVisible();
      await expect(actions.getByRole("button", { name: /Upgrade to level 2/ })).toBeDisabled();
      await actions.getByRole("button", { name: /Targeting: First/ }).tap();
      await expect(actions.getByRole("button", { name: /Targeting: Last/ })).toBeVisible();
      await expect(armory).toHaveAttribute("aria-expanded", "false");
    });
  });
}
