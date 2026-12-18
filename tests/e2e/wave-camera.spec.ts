import { expect, test } from "@playwright/test";
import splitShoals from "../../data/campaign/normal/map-02-split-shoals.json" with { type: "json" };

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("preparation frames reachable defenses for upgrades alongside the next spawn", async ({ page }) => {
  await page.goto("/play?cameraDemo=sequence");
  const camera = page.locator("#waveCameraToggle");
  await expect(camera).toHaveAttribute("aria-pressed", "true");
  await page.locator("#sendWave").click();
  await page.locator("#hudSpeed").selectOption("5");
  await expect(page.locator("#waveProgressHost")).toHaveAttribute("data-wave-state", "preparation", { timeout: 30_000 });
  await page.locator("#hudSpeed").selectOption("0");
  await expect(page.locator("#waveProgressFraction")).toHaveText("2 / 2");
  await expect(camera).toHaveText("Auto camera: on", { timeout: 8_000 });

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


test("the initial full map overview yields to the upcoming flank after inactivity", async ({ page }) => {
  const wave = splitShoals.waves[0]!;
  const map = {
    ...splitShoals,
    id: "camera-prep-flank",
    name: "Camera prep test",
    startingShells: 200,
    defenses: [
      { id: "active-defense", type: "current_cannon", position: [13, 3], level: 1, targetMode: "first" },
      { id: "idle-defense", type: "vibration_zone", position: [0, 12], level: 1, targetMode: "first" },
    ],
    waves: [{ ...wave, prepTime: 15, groups: wave.groups.filter(group => group.spawnId === "east_trench").map(group => ({ ...group, delay: 0 })) }],
  };
  await page.addInitScript(doc => localStorage.setItem("deepSeaPlaytestMap", JSON.stringify(doc)), map);
  await page.goto("/play?playtest=1");
  const camera = page.locator("#waveCameraToggle");
  await expect(camera).toHaveText("Auto camera: paused");
  await expect(camera).toHaveAttribute("aria-pressed", "true");
  await page.locator("#hudSpeed").selectOption("0");

  const active = page.locator('.defense-upgrade-marker[data-defense-id="active-defense"]');
  const idle = page.locator('.defense-upgrade-marker[data-defense-id="idle-defense"]');
  await expect(idle).toBeVisible();
  await expect(active).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(camera).toHaveText("Auto camera: paused");
  await expect(camera).toHaveText("Auto camera: on", { timeout: 6_000 });
  await expect(idle).toBeHidden({ timeout: 10_000 });
  await expect(active).toBeInViewport();
  await expect(page.locator('.spawn-wave-chip[data-spawn-id="east_trench"]')).toBeVisible();
  await expect(page.locator("#waveProgressHost")).toHaveAttribute("data-wave-state", "not_started");
});
