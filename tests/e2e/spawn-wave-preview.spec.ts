import { expect, test } from "@playwright/test";
import circuit from "../../data/campaign/map-07-symmetric-circuit.json" with { type: "json" };
import { seedHardProgress } from "./tutorial-progress.js";

type ForecastTestGame = { mapPanOffset: { set: (x: number, y: number, z: number) => void } };

declare global {
  interface Window { forecastTestGame?: ForecastTestGame }
}

test("forecasts keep separate rosters for ten portals and remain available off screen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedHardProgress(page);
  const scenario = {
    ...circuit,
    id: "map_01_tutorial",
    waves: [{ ...circuit.waves[11]!, wave: 1, prepTime: 90 }],
  };
  await page.route(/\/data\/campaign\/map-01-tutorial\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ contentType: "text/javascript", body: `export default ${JSON.stringify(scenario)}` }),
  );
  await page.goto("/play?difficulty=nightmare");
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: ForecastTestGame, options?: { showMissionTip?: boolean }) {
      window.forecastTestGame = this;
      return start.call(this, options);
    };
  }, "/src/render/GameApp.ts");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.locator("#hudPause").click();
  const cards = page.locator(".spawn-wave-chip");
  await expect(cards).toHaveCount(10);
  await expect(cards.locator(".spawn-wave-chip__spawn")).toHaveText(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]);
  const visible = cards.filter({ visible: true });
  expect(await visible.count()).toBeGreaterThanOrEqual(5);
  const spawn3 = page.locator('.spawn-wave-chip[data-spawn-id="trench_3"]');
  await expect(spawn3.locator(".spawn-wave-chip__count")).toHaveText(["×15", "×17"]);
  await page.evaluate(() => window.forecastTestGame!.mapPanOffset.set(100, 0, 0));
  await expect(visible).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const fallback = page.getByRole("button", { name: /Next wave details, .* without a map preview/ });
  await expect(fallback).toBeInViewport({ ratio: 1 });
  await fallback.click();
  const details = page.getByRole("region", { name: "Next wave details" });
  await expect(details.locator(".spawn-wave-manifest__spawn:visible")).toHaveCount(10);
  await expect(details.getByRole("list", { name: "Spawn 3 roster" })).toContainText("×17");
  await expect(details.getByRole("heading", { name: "C · Spawn 3" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(fallback).toBeFocused();
});
