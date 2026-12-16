import { expect, test } from "@playwright/test";

test("home links to the game and opens technical sheets with keyboard focus", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Deep\s*Abyss TD/i);
  await expect(page.getByRole("button", { name: "Pular abertura" })).toHaveCount(0);

  const enemy = page.getByRole("button", { name: /Stoneclaw/ });
  await enemy.press("Enter");
  const enemySheet = page.getByRole("dialog", { name: "Stoneclaw" });
  await expect(enemySheet.getByText("36 PV")).toBeVisible();
  await expect(enemySheet.getByRole("button", { name: "Fechar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(enemySheet).toHaveCount(0);
  await expect(enemy).toBeFocused();

  const defense = page.getByRole("button", { name: /Arc Spine/ });
  await defense.click();
  const defenseSheet = page.getByRole("dialog", { name: "Arc Spine" });
  await expect(defenseSheet.getByRole("table", { name: "Atributos por nível" }).getByRole("row")).toHaveCount(4);
  await defenseSheet.getByRole("button", { name: "Fechar" }).click();
  await expect(defense).toBeFocused();

  await page.getByRole("link", { name: "Jogar agora" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.locator("#mainMenu")).toBeVisible();
});

test("supply sheets fill the mobile viewport and old campaign URLs reach the game", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /Freeze/ }).click();
  const sheet = page.getByRole("dialog", { name: "Freeze" });
  await expect(sheet.getByText("450 conchas")).toBeVisible();
  expect(await sheet.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  await sheet.getByRole("button", { name: "Fechar" }).click();

  await page.goto("/?difficulty=normal");
  await expect(page).toHaveURL(/\/play\?difficulty=normal$/);
  await expect(page.locator("#mainMenu")).toBeVisible();
});
