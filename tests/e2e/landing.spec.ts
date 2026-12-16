import { expect, test } from "@playwright/test";

test("home links to the game and opens technical sheets with keyboard focus", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Deep\s*Abyss TD/i);
  await expect(page.getByRole("button", { name: "Pular abertura" })).toHaveCount(0);

  const enemy = page.getByRole("button", { name: /Stoneclaw/ });
  await enemy.press("Enter");
  const enemySheet = page.getByRole("dialog", { name: "Stoneclaw" });
  await expect(enemySheet.getByRole("definition").filter({ hasText: /^36 PV$/ })).toBeVisible();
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
  await expect(sheet.getByRole("definition").filter({ hasText: /^3 s$/ })).toBeVisible();
  await expect(sheet.getByRole("definition").filter({ hasText: /^50%$/ })).toBeVisible();
  expect(await sheet.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  const board = sheet.getByRole("group", { name: /Mapa 3D/ });
  await expect(board.locator("canvas")).toBeVisible();
  await board.click();
  await expect(sheet.locator("output")).toHaveText(/mobs congelados/);
  await sheet.getByRole("button", { name: "Fechar" }).click();

  await page.goto("/?difficulty=normal");
  await expect(page).toHaveURL(/\/play\?difficulty=normal$/);
  await expect(page.locator("#mainMenu")).toBeVisible();
});

test("each supply sheet applies its card on the 3D board and releases the canvas", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");

  const cards = [
    ["Citadel Repair", "5 PV", /\+5 PV · 15\/20 PV/],
    ["Armor Break", "100% da atual", /5 armaduras quebradas/],
    ["Freeze", "50%", /8 mobs congelados/],
    ["Defense Boost", "+1 nível", /2 defesas evoluíram/],
  ] as const;
  for (const [name, stat, afterCast] of cards) {
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet.getByRole("heading", { name: "Como usar" })).toBeVisible();
    await expect(sheet.getByText(stat, { exact: true })).toBeVisible();
    const board = sheet.getByRole("group", { name: /Mapa 3D/ });
    await expect(board.locator("canvas")).toBeVisible({ timeout: 15_000 });
    const status = sheet.locator("output");
    await board.press("Enter");
    await expect(status).toHaveText(afterCast);
    if (name === "Armor Break") {
      await board.press("Enter");
      await expect(status).toHaveText("Sem mobs com armadura no alcance.");
      await expect(status).toHaveText("Armadura recuperada.", { timeout: 9000 });
      await board.press("Enter");
      await expect(status).toHaveText(afterCast);
    }
    if (name === "Defense Boost" || name === "Citadel Repair") {
      await sheet.getByRole("button", { name: "Reiniciar" }).click();
      await board.press("Enter");
      await expect(status).toHaveText(afterCast);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("#supply-preview canvas")).toHaveCount(0);
  }
});

test("the Razoreel preview responds to the pointer and releases its canvas on close", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: /Razoreel/ }).click();
  const sheet = page.getByRole("dialog", { name: "Razoreel" });
  const stage = sheet.getByRole("group", { name: /Prévia 3D/ });
  const canvas = stage.locator("canvas");
  await expect(canvas).toBeVisible();
  const before = await canvas.screenshot();
  await stage.click({ position: { x: 120, y: 240 } });
  expect(await canvas.screenshot()).not.toEqual(before);

  await expect(sheet.getByRole("heading", { name: "Variantes" })).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Razoreel com armadura" })).toBeVisible();
  const clip = sheet.getByRole("combobox", { name: "Animação do inimigo" });
  await clip.selectOption("enraged");
  await sheet.getByRole("button", { name: "Reproduzir GIF" }).click();
  await expect(sheet.getByRole("img", { name: "Fúria de Razoreel" })).toHaveAttribute("src", /enraged.*\.gif/);
  await clip.selectOption("spawn");
  await expect(sheet.getByRole("img", { name: "Entrada de Razoreel" })).toHaveAttribute("src", /spawn.*\.gif/);
  await expect(sheet.getByText("Entrada · 3,25 s")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator("#enemy-preview canvas")).toHaveCount(0);
});

test("pirate spawn GIFs report the full in-game entrance time", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const [name, duration] of [["Corsário", "2 s"], ["Capitão Abissal", "2,5 s"]]) {
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const sheet = page.getByRole("dialog", { name });
    await sheet.getByRole("combobox", { name: "Animação do inimigo" }).selectOption("spawn");
    await sheet.getByRole("button", { name: "Reproduzir GIF" }).click();
    const image = sheet.getByRole("img", { name: `Entrada de ${name}` });
    await expect(image).toHaveAttribute("src", /spawn.*\.gif/);
    expect(await image.evaluate(async (gif: HTMLImageElement) => {
      await gif.decode();
      return [gif.naturalWidth, gif.naturalHeight];
    })).toEqual([352, 264]);
    await expect(sheet.getByText(`Entrada · ${duration}`, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  }
});

test("defense previews idle, then attack on the card and in the technical sheet", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("button", { name: /Arc Spine/ });
  const artwork = page.getByRole("listitem").filter({ has: card }).getByRole("button", { name: "Testar ataque" });
  await artwork.scrollIntoViewIfNeeded();
  const thumbnail = artwork.locator("canvas");
  await expect(thumbnail).toBeVisible();
  const thumbnailBefore = await thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await expect.poll(() => thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()))
    .not.toEqual(thumbnailBefore);

  await artwork.click({ position: { x: 25, y: 20 } });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await card.click();
  const sheet = page.getByRole("dialog", { name: "Arc Spine" });
  const preview = sheet.getByRole("button", { name: /Disparar com os níveis 1, 2 e 3/ });
  const canvas = preview.locator("canvas");
  await expect(canvas).toBeVisible();
  const before = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  await preview.hover({ position: { x: 30, y: 80 } });
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())).not.toEqual(before);

  await page.emulateMedia({ reducedMotion: "reduce" });
  const impactAlpha = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const x = Math.round(100 * element.width / element.clientWidth);
    const y = Math.round(120 * element.height / element.clientHeight);
    const rgba = element.getContext("2d")!.getImageData(x - 10, y - 10, 20, 20).data;
    return rgba.filter((value, i) => i % 4 === 3 && value > 0).length;
  });
  expect(await impactAlpha()).toBe(0);
  await preview.click({ position: { x: 100, y: 120 } });
  await expect.poll(impactAlpha).toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(page.locator("#defense-preview canvas")).toHaveCount(0);
  await expect(thumbnail).toBeVisible();
});

test("Vibration Zone and Ink Veil stomp in place at either side of the preview", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const name of [/Vibration Zone/, /Ink Veil/]) {
    await page.getByRole("button", { name }).click();
    const preview = page.getByRole("button", { name: /Ativar impacto nos níveis 1, 2 e 3/ });
    const canvas = preview.locator("canvas");
    await expect(canvas).toBeVisible();
    const frame = () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
    const idle = await frame();
    const { width } = (await preview.boundingBox())!;
    await preview.click({ position: { x: 30, y: 110 } });
    const left = await frame();
    expect(left).not.toBe(idle);
    await preview.click({ position: { x: width - 30, y: 110 } });
    expect(await frame()).toBe(left);
    await page.keyboard.press("Escape");
    await expect(page.locator("#defense-preview canvas")).toHaveCount(0);
  }
});
