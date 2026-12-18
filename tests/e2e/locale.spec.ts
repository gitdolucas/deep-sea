import { expect, test } from "@playwright/test";

test("language selection persists across the game and landing page", async ({ page }) => {
  await page.goto("/play");
  await page.evaluate(() => localStorage.setItem("deepSeaClearedMissions", JSON.stringify(["tutorial_01_first_spark"])));
  await page.getByLabel("Language").selectOption("pt-BR");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("button", { name: /Missão 1: Primeira Faísca/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Loja, 0 conchas guardadas/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Idioma")).toHaveValue("pt-BR");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepSeaClearedMissions"))).toBe(JSON.stringify(["tutorial_01_first_spark"]));
  await page.goto("/");
  await expect(page.getByLabel("Idioma")).toHaveValue("pt-BR");
  await expect(page.getByRole("link", { name: /Jogar agora/ })).toBeVisible();
  await page.getByLabel("Idioma").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("link", { name: /Play now/ })).toBeVisible();
});

test("Portuguese browser locale is selected on first visit", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pt-BR" });
  const page = await context.newPage();
  await page.goto("/play");
  await expect(page.getByLabel("Idioma")).toHaveValue("pt-BR");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await context.close();
});

test("tutorial briefing and mission controls use the selected language", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("deepSeaLocale", "pt-BR"));
  await page.goto("/play");
  await page.getByRole("button", { name: /Missão 1: Primeira Faísca/ }).click();
  await expect(page.getByRole("heading", { name: "Primeira Faísca" })).toBeVisible();
  await expect(page.getByText(/Posicione Arc Spine dentro da primeira curva/)).toBeVisible();
  await page.getByRole("button", { name: "Mergulhar" }).click();
  await expect(page.getByRole("button", { name: "Enviar onda" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("button", { name: /Arc Spine.*Tutorial cobre/ })).toBeVisible();
});

test("map builder respects a saved Portuguese preference", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("deepSeaLocale", "pt-BR"));
  await page.goto("/map-builder.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("heading", { name: "Editor de Mapas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar para ondas →" })).toBeVisible();
});

test("language and shop remain reachable on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem("deepSeaLocale", "pt-BR"));
  await page.goto("/play");
  await expect(page.getByLabel("Idioma")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: /Loja, 0 conchas guardadas/ })).toBeInViewport({ ratio: 1 });
});

test("language can be changed when local storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
  });
  await page.goto("/");
  await page.getByLabel("Language").selectOption("pt-BR");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByLabel("Idioma")).toHaveValue("pt-BR");
  await expect(page).toHaveURL(/lang=pt-BR/);
});
