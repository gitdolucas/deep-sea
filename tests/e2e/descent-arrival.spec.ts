import { expect, test, type Locator } from "@playwright/test";
import { hardMissionIds, normalMissionIds, seedTutorialProgress, tutorialMissionIds } from "./tutorial-progress.js";
import trench from "../../data/campaign/normal/map-15-trench-threshold.json" with { type: "json" };

test("flying map matches the interactive preview for relief and flat missions", async ({ page }) => {
  await seedTutorialProgress(page, [...tutorialMissionIds, ...normalMissionIds.slice(0, -1)]);
  await page.goto("/play");
  const flying = page.locator("#descentFlyingLens .descent-map--lens");
  const interactive = page.locator("#descentLensSlot .descent-map--lens");
  for (const [mission, relief] of [["Trench Threshold", true], ["Lantern Bend", false]] as const) {
    await page.getByRole("button", { name: new RegExp(`Mission .*: ${mission}`) }).click();
    await expect(flying).toHaveCount(1);
    await expect(interactive).toHaveCount(1);
    await expect(flying.locator(".descent-map__flow")).toHaveCount(1);
    await expect(flying.locator("[data-elevation]")).toHaveCount(relief ? trench.terrain.reduce((count, region) => count + region.size[0]! * region.size[1]!, 0) : 0);
    expect(await flying.getAttribute("viewBox")).toBe(await interactive.getAttribute("viewBox"));
    expect(await flying.locator(".descent-map__flow").getAttribute("d")).toBe(await interactive.locator(".descent-map__flow").getAttribute("d"));
    await expect(page.locator("#descentBrief")).toBeVisible();
    if (relief) {
      await page.keyboard.press("Escape");
    } else {
      await expect(page.locator("#descentLensSlot")).not.toHaveClass(/is-pending/);
      const initial = await interactive.getAttribute("viewBox");
      await page.locator("#descentLensSlot").press("ArrowRight");
      await expect(interactive).not.toHaveAttribute("viewBox", initial!);
      const rotated = await interactive.getAttribute("viewBox");
      await page.locator("#btnPlay").click();
      await expect(flying).toHaveAttribute("viewBox", rotated!);
    }
  }
});

test("shows the selected map's relief, then clears the elevation key on flat missions", async ({ page }) => {
  await page.setViewportSize({ width: 1540, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page, [...tutorialMissionIds, ...normalMissionIds.slice(0, -1)]);
  await page.goto("/play");
  await page.getByRole("button", { name: /Mission 15: Trench Threshold/ }).click();

  const map = page.locator("#descentLensSlot .descent-map--lens");
  const scale = page.getByRole("list", { name: "Elevation relative to the seabed" });
  await expect(map).toBeVisible();
  const tiles = trench.terrain.reduce((count, region) => count + region.size[0]! * region.size[1]!, 0);
  await expect(map.locator("[data-elevation]")).toHaveCount(tiles);
  await expect(map.locator(".descent-map__arrow")).toHaveCount(tiles);
  for (const height of [-2, -0.5, 0.5, 1, 3]) {
    // The highest platform is off-route. All other samples include coral path tiles.
    const fill = height === 3 ? "" : '[color="#37c4bd"]';
    const stack = map.locator(`use[data-elevation="${height}"]${fill}`).first();
    const template = await stack.getAttribute("href");
    const tops = map.locator(`defs ${template} rect`);
    await expect(tops).toHaveCount(Math.ceil(Math.abs(height)));
    await expect(tops.last()).toHaveAttribute("width", "1");
    await expect(tops.last()).toHaveAttribute("height", "1");
    await expect(tops.last()).toHaveAttribute("fill", "currentColor");
  }
  const labels = scale.getByRole("listitem");
  await expect(labels).toHaveText(["↓ −2", "↓ −1", "0", "↑ +1", "↑ +2", "↑ +3"]);
  const colors = await labels.evaluateAll(items => items.map(item => getComputedStyle(item).borderTopColor));
  expect(new Set(colors).size).toBe(6);
  await expect(map.locator(".descent-map__flow")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(scale).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Mission 1: Lantern Bend/ }).click();
  await expect(map).toBeVisible();
  await expect(map.locator("[data-elevation], .descent-map__arrow")).toHaveCount(0);
  await expect(scale).toHaveCount(0);
});

test("orbits the relief preview and restores the original view on reset or reopen", async ({ page }) => {
  await page.setViewportSize({ width: 1540, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page, [...tutorialMissionIds, ...normalMissionIds.slice(0, -1)]);
  await page.goto("/play");
  const mission = page.getByRole("button", { name: /Mission 15: Trench Threshold/ });
  await mission.click();
  const lens = page.getByRole("group", { name: /Map preview/ });
  const map = lens.locator(".descent-map--lens");
  const reset = lens.getByRole("button", { name: "Reset map view" });
  const flow = map.locator(".descent-map__flow");
  const initial = (await map.getAttribute("viewBox"))!;
  const route = (await flow.getAttribute("d"))!;
  const { x, y, width } = (await lens.boundingBox())!;
  await page.mouse.move(x + width / 4, y + width / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.75, y + width / 2, { steps: 10 });
  await page.mouse.up();
  await expect(reset).toBeVisible();
  await expect(map).not.toHaveAttribute("viewBox", initial);
  await expect(flow).not.toHaveAttribute("d", route);
  await reset.click();
  await expect(map).toHaveAttribute("viewBox", initial);
  await expect(flow).toHaveAttribute("d", route);
  await lens.press("ArrowUp");
  await expect(map).not.toHaveAttribute("viewBox", initial);
  await lens.press("Home");
  await expect(map).toHaveAttribute("viewBox", initial);
  await lens.press("ArrowRight");
  await expect(reset).toBeVisible();
  await page.keyboard.press("Escape");
  await mission.click();
  await expect(reset).toBeHidden();
  await expect(map).toHaveAttribute("viewBox", initial);
});

test.describe("touch map preview", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("tilts a flat map without scrolling the mission briefing", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedTutorialProgress(page);
    await page.goto("/play");
    await page.getByRole("button", { name: /Mission 1: Lantern Bend/ }).click();
    const lens = page.getByRole("group", { name: /Map preview/ });
    const map = lens.locator(".descent-map--lens");
    const initial = (await map.getAttribute("viewBox"))!;
    const bounds = (await lens.boundingBox())!;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 110 }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(map).not.toHaveAttribute("viewBox", initial);
    expect((await lens.boundingBox())!.y).toBeCloseTo(bounds.y);
    await lens.getByRole("button", { name: "Reset map view" }).tap();
    await expect(map).toHaveAttribute("viewBox", initial);
  });
});

async function expectCentered(mission: Locator): Promise<void> {
  await expect.poll(() => mission.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return Math.hypot(x + width / 2 - innerWidth / 2, y + height / 2 - innerHeight / 2);
  })).toBeLessThan(2);
}

test("opens the Tutorial trail and reveals maps in order while diving to the saved mission", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await seedTutorialProgress(page, tutorialMissionIds.slice(0, 2));
  await page.addInitScript(() => {
    const reveals: { index: string | undefined; time: number }[] = [];
    const observer = new MutationObserver((records) => {
      const root = document.getElementById("mainMenu");
      if (!root) return;
      for (const { target } of records) {
        if (target instanceof Element && target.matches(".descent-node__port")) {
          const mission = target.closest<HTMLButtonElement>(".descent-node");
          reveals.push({ index: mission?.dataset.index, time: performance.now() });
        }
      }
      root.dataset.observedReveals = JSON.stringify(reveals);
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto("/play");

  const menu = page.locator("#mainMenu");
  const maps = menu.locator(".descent-map--mini");
  await expect(page.getByRole("dialog", { name: "Deep Abyss intro" })).toHaveCount(0);
  await expect(menu.getByRole("heading", { name: "Tutorial" })).toBeAttached();
  const continueButton = page.locator("#btnQuickDive");

  await expect(maps).toHaveCount(4);
  const reveals = JSON.parse((await menu.getAttribute("data-observed-reveals"))!) as { index: string; time: number }[];
  expect(reveals.map(({ index }) => index)).toEqual(["0", "1", "2", "3"]);
  expect(reveals.every(({ time }, index) => index === 0 || time > reveals[index - 1]!.time)).toBe(true);
  await expectCentered(menu.locator('.descent-node[aria-current="step"]'));
  await expect(continueButton).toHaveAccessibleName(/Continue.*Tideheart Reach/);
  await expect(continueButton).toBeInViewport({ ratio: 1 });
  await expect.poll(() => continueButton.evaluate((button) => innerHeight - button.getBoundingClientRect().bottom))
    .toBeLessThan(36);
  await continueButton.click();
  await expect(page.locator("#descentBrief").getByRole("heading", { name: "Tideheart Reach" })).toBeVisible();
});

test("switches tabs and centers a deep saved mission on a narrow screen with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTutorialProgress(page, [...tutorialMissionIds, ...normalMissionIds, ...hardMissionIds.slice(0, -1)]);
  await page.goto("/play");
  await page.getByRole("link", { name: "Hard", exact: true }).click();

  const menu = page.locator("#mainMenu");
  await expect(menu.getByRole("heading", { name: "Hard", exact: true })).toBeAttached();
  await expect(menu).toHaveAttribute("data-arrival", "ready");
  await expect(menu.locator(".descent-map--mini")).toHaveCount(15);
  await expectCentered(menu.locator('.descent-node[aria-current="step"]'));
  await expect(page.getByRole("button", { name: /Continue.*Abyssal Lock/ })).toBeInViewport({ ratio: 1 });
});
