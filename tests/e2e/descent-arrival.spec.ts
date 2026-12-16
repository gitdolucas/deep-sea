import { expect, test, type Locator } from "@playwright/test";
import { LORE_INTRO_SEEN_KEY } from "../../src/render/lore-intro-progress.js";
import { hardMissionIds, normalMissionIds, seedTutorialProgress, tutorialMissionIds } from "./tutorial-progress.js";

async function expectCentered(mission: Locator): Promise<void> {
  await expect.poll(() => mission.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return Math.hypot(x + width / 2 - innerWidth / 2, y + height / 2 - innerHeight / 2);
  })).toBeLessThan(2);
}

test("after lore, introduces Tutorial and reveals maps in order while diving to the saved mission", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await seedTutorialProgress(page, tutorialMissionIds.slice(0, 2));
  await page.addInitScript((key) => localStorage.removeItem(key), LORE_INTRO_SEEN_KEY);
  await page.goto("/play");

  const menu = page.locator("#mainMenu");
  const lore = page.getByRole("dialog", { name: "Deep Abyss intro" });
  const maps = menu.locator(".descent-map--mini");
  await expect(lore).toBeVisible();
  await expect(menu).toHaveAttribute("data-arrival", "waiting");
  await expect(maps).toHaveCount(0);
  await menu.evaluate((root) => {
    const reveals: { index: string | undefined; time: number }[] = [];
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        if (target instanceof Element && target.matches(".descent-node__port")) {
          const mission = target.closest<HTMLButtonElement>(".descent-node");
          reveals.push({ index: mission?.dataset.index, time: performance.now() });
        }
      }
      (root as HTMLElement).dataset.observedReveals = JSON.stringify(reveals);
    });
    observer.observe(root, { childList: true, subtree: true });
  });

  await lore.getByRole("button", { name: "Skip intro" }).click();
  await expect(menu).toHaveAttribute("data-arrival", "intro");
  await expect(menu.getByRole("heading", { name: "Tutorial" })).toBeInViewport();
  await expect(menu.getByText("Learn to read enemy routes", { exact: false })).toBeVisible();
  const continueButton = page.locator("#btnQuickDive");
  await expect(continueButton).toBeHidden();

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
