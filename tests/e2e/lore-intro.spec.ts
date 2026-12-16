import { expect, test } from "@playwright/test";
import { LORE_INTRO_SEEN_KEY } from "../../src/render/lore-intro-progress.js";
import { LORE_INTERTITLES } from "../../src/render/lore-intro-timeline.js";

test.use({
  storageState: { cookies: [], origins: [] },
  launchOptions: {
    args: [
      "--autoplay-policy=document-user-activation-required",
      "--disable-features=PreloadMediaEngagementData,MediaEngagementBypassAutoplayPolicies",
    ],
  },
});

test("waits for Begin descent on the first visit, then starts narrated lore", async ({ page }) => {
  await page.goto("/play");
  const intro = page.getByRole("dialog", { name: "Deep Abyss intro" });
  const begin = intro.getByRole("button", { name: "Begin descent" });
  const cover = intro.getByRole("img", { name: "Deep Abyss TD" });
  await expect(begin).toBeFocused();
  await expect(cover).toHaveCSS("object-fit", "cover");
  expect(await cover.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(intro.locator("canvas")).toHaveCount(0);
  await expect(intro.locator(".lore-intro__intertitle")).toBeHidden();
  expect(await page.evaluate((key) => localStorage.getItem(key), LORE_INTRO_SEEN_KEY)).toBeNull();

  await begin.press("Enter");
  await expect(begin).toBeHidden();
  await expect(intro).toHaveAttribute("data-beat", "gates", { timeout: 20_000 });
  await expect(intro.locator(".lore-intro__typed mark")).toHaveText(/\S+/);

  await intro.getByRole("button", { name: "Skip intro" }).click();
  await expect(intro).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), LORE_INTRO_SEEN_KEY)).toBe("1");

  await page.reload();
  await expect(intro).toHaveCount(0);
  const replay = page.getByRole("button", { name: "Replay intro" });
  await replay.click();
  await expect(intro).toBeVisible();
  await expect(begin).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(intro).toHaveCount(0);
  await expect(replay).toBeFocused();
});

test("replay highlights narrated words on a full-screen black card and resumes the scene", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "1"), LORE_INTRO_SEEN_KEY);
  await page.goto("/play");
  const intro = page.getByRole("dialog", { name: "Deep Abyss intro" });
  const card = intro.locator(".lore-intro__intertitle");
  const typed = card.locator(".lore-intro__typed");
  const { text } = LORE_INTERTITLES[0];

  await page.getByRole("button", { name: "Replay intro" }).click();
  await page.evaluate(() => {
    const mark = document.querySelector(".lore-intro__typed mark")!;
    const words = new Set<string>();
    new MutationObserver(() => {
      if (mark.textContent) words.add(mark.textContent);
      mark.setAttribute("data-observed-words", [...words].join(" "));
    }).observe(mark, { childList: true });
  });

  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toHaveCSS("background-color", "rgb(0, 0, 0)");
  expect(await card.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(typed.locator("mark")).toHaveAttribute("data-observed-words", /\S+\s+\S+/, { timeout: 9_000 });
  await expect(typed).toHaveText(text, { timeout: 9_000 });
  await expect(card).toBeHidden();
  await expect(intro.locator("canvas")).toBeVisible();
});

test("types the text after starting while the narration clip is stuck loading", async ({ page }) => {
  const { clip, text } = LORE_INTERTITLES[0];
  const clipUrl = `**/assets/audios/lore/${clip}`;
  await page.route(clipUrl, () => {
    // Leave the request pending to exercise the playback deadline.
  });
  const requestedClip = page.waitForRequest(clipUrl);
  await page.goto("/play");
  const intro = page.getByRole("dialog", { name: "Deep Abyss intro" });
  await intro.getByRole("button", { name: "Begin descent" }).click();
  await requestedClip;
  const typed = intro.locator(".lore-intro__typed");
  await expect(typed).toHaveText(text, { timeout: 20_000 });
  await expect(typed.locator("mark")).toBeEmpty();
});

test("remembers reading the reduced-motion opening", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play");
  const intro = page.getByRole("dialog", { name: "Deep Abyss intro" });
  await intro.getByRole("button", { name: "Begin descent" }).click();
  const transcript = intro.locator(".lore-intro__transcript p");
  await expect(transcript).toHaveText(LORE_INTERTITLES.map(({ text }) => text));
  await expect(intro.locator("canvas")).toHaveCount(0);
  await intro.getByRole("button", { name: "Go to menu" }).click();
  await page.reload();
  await expect(intro).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Replay intro" })).toBeVisible();
});

test("opens a direct tutorial link without consuming the game opening", async ({ page }) => {
  await page.goto("/tutorial/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await expect(page.getByRole("dialog", { name: "Deep Abyss intro" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Replay intro" })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), LORE_INTRO_SEEN_KEY)).toBeNull();
});
