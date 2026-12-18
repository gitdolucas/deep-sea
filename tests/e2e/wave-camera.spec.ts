import { expect, test } from "@playwright/test";
import splitShoals from "../../data/campaign/normal/map-02-split-shoals.json" with { type: "json" };
import wardensRun from "../../data/campaign/normal/map-13-wardens-run.json" with { type: "json" };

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


test("placement overview fits the stone border rather than the surrounding sand", async ({ page }) => {
  const wave = wardensRun.waves[0]!;
  const map = {
    ...wardensRun,
    id: "camera-placement-board-fit",
    name: "Placement board framing",
    startingShells: 200,
    waves: [{ ...wave, prepTime: 30, groups: wardensRun.spawnPoints.map(spawn => ({
      ...wave.groups[0]!, spawnId: spawn.id, pathId: spawn.pathIds[0]!, count: 1, delay: 0,
    })) }],
  };
  await page.addInitScript(doc => localStorage.setItem("deepSeaPlaytestMap", JSON.stringify(doc)), map);
  await page.goto("/play?playtest=1");
  const camera = page.locator("#waveCameraToggle");
  await expect(camera).toHaveText("Auto camera: paused");
  await page.locator("#hudSpeed").selectOption("0");
  const chips = page.locator(".spawn-wave-chip:not([hidden])");
  const span = () => chips.evaluateAll(elements => {
    const x = elements.map(element => Number.parseFloat((element as HTMLElement).style.left));
    const y = elements.map(element => Number.parseFloat((element as HTMLElement).style.top));
    return Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y));
  });
  await expect(chips).toHaveCount(4);
  const boardSpan = await span();
  expect(boardSpan).toBeGreaterThan(45);
  await expect(camera).toHaveText("Auto camera: on", { timeout: 8_000 });
  await page.locator('#defenseInventoryGrid [data-defense="arc_spine"]').click();
  await expect(page.locator("#placementDock")).toBeVisible();
  await page.waitForTimeout(2200);
  await expect(chips).toHaveCount(4);
  const placementSpan = await span();
  const visibleHeight = await page.locator("#placementDock").evaluate(dock => dock.getBoundingClientRect().top / window.innerHeight);
  expect(placementSpan).toBeGreaterThan(boardSpan * visibleHeight * 0.85);
  expect(placementSpan).toBeLessThan(boardSpan * 1.1);
});
