import { expect, test } from "@playwright/test";

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("preparation frames existing defenses for upgrades alongside the next spawn", async ({ page }) => {
  await page.goto("/play?cameraDemo=sequence");
  const camera = page.locator("#waveCameraToggle");
  await expect(camera).toHaveAttribute("aria-pressed", "true");
  await page.locator("#sendWave").click();
  await page.locator("#hudSpeed").selectOption("5");
  await expect(page.locator("#waveProgressHost")).toHaveAttribute("data-wave-state", "preparation", { timeout: 30_000 });
  await page.locator("#hudSpeed").selectOption("0");
  await expect(page.locator("#waveProgressFraction")).toHaveText("2 / 2");

  // Allow the automatic transition to settle on the next wave's preparation frame.
  await page.waitForTimeout(2500);
  await expect(page.locator('.spawn-wave-chip[data-spawn-id="east_trench"]')).toBeVisible();
  const marker = page.locator('.defense-upgrade-marker[data-defense-id="camera-citadel"]');
  await expect(marker).toBeInViewport();
  await marker.click();
  const upgrade = page.locator('.defense-cell-actions[data-defense-id="camera-citadel"] .defense-cell-action--upgrade');
  await expect(upgrade).toBeEnabled();
  await upgrade.click();
  await expect(upgrade).toContainText("To L3");
  await expect(camera).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#waveProgressHost")).toHaveAttribute("data-wave-state", "preparation");
});
