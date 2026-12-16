import { expect, test, type Page } from "@playwright/test";
import type { MapDocument } from "../../src/game/map-types.js";

async function authorMap(page: Page, name: string, fragile = false): Promise<void> {
  await page.goto("/map-builder.html");
  await page.getByLabel("Nome do mapa").fill(name);
  await page.getByRole("button", { name: "Citadela", exact: true }).click();
  await page.locator('[data-cell="6,4"]').click();
  await page.getByRole("button", { name: "Entrada", exact: true }).click();
  await page.locator('[data-cell="1,4"]').click();
  await page.locator('[data-cell="3,4"]').click();
  await page.locator('[data-cell="6,4"]').click();
  await page.getByRole("button", { name: "Decoração", exact: true }).click();
  await page.locator('[data-cell="2,2"]').click();

  if (fragile) {
    await page.getByText("Dimensões e citadela", { exact: true }).click();
    await page.getByLabel("Vida da citadela").fill("1");
    await page.getByLabel("Vida da citadela").press("Tab");
  }

  await page.getByRole("button", { name: "Continuar para ondas" }).click();
  await page.getByRole("button", { name: "+ Onda", exact: true }).click();
  await page.getByLabel("Conchas da onda").fill("24");
  await page.getByLabel("Atraso (s)").fill("0");
  await page.getByText("Variante, armadura e atributos").click();
  await page.getByLabel("Multiplicador de velocidade").fill("8");
  await page.getByLabel("Multiplicador de velocidade").press("Tab");

  await expect(page.getByRole("button", { name: "Salvar mapa local" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Exportar JSON" })).toBeDisabled();
}

test("a submitted playtest victory unlocks the tested snapshot, local play and export", async ({ page }) => {
  await authorMap(page, "Recife de teste");
  await page.getByRole("button", { name: "Jogar teste" }).click();
  await page.locator("#sendWave").click({ timeout: 25_000 });
  const victory = page.getByRole("dialog", { name: "Victory" });
  await expect(victory).toBeVisible({ timeout: 25_000 });
  await expect(victory.locator("#overlayWaves")).toHaveText("1 / 1");
  await victory.getByRole("button", { name: "Submeter vitória" }).click();

  await expect(page.getByText("Vitória registrada para esta versão do mapa.")).toBeVisible();
  await page.getByRole("button", { name: "Salvar mapa local" }).click();
  await expect(page.getByRole("button", { name: "Mapa salvo" })).toBeDisabled();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  let contents = "";
  for await (const chunk of stream) contents += chunk.toString();
  const exported: MapDocument = JSON.parse(contents);
  expect(exported).toMatchObject({
    name: "Recife de teste",
    castle: { position: [6, 4] },
    spawnPoints: [{ position: [1, 4], pathIds: ["path_1"] }],
    paths: [{ id: "path_1", waypoints: [[1, 4], [3, 4], [6, 4]] }],
    decorations: [{ type: "coral_branch", position: [2, 0, 2] }],
    waves: [{ shellBudget: 24, groups: [{ spawnId: "spawn_1", pathId: "path_1", speedMultiplier: 8 }] }],
  });

  await page.getByLabel("Conchas da onda").fill("25");
  await page.getByLabel("Conchas da onda").press("Tab");
  await expect(page.getByRole("button", { name: "Salvar mapa local" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Exportar JSON" })).toBeDisabled();

  await page.getByRole("button", { name: "Mapas locais" }).click();
  const library = page.getByRole("dialog", { name: "Mapas locais" });
  await expect(library.getByText("Recife de teste")).toBeVisible();
  await library.getByRole("link", { name: "Jogar" }).click();
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", exported.id);
  await expect(page.locator("#gameMount canvas")).toBeVisible({ timeout: 25_000 });
});

test("a defeated playtest restores the draft and keeps publishing locked", async ({ page }) => {
  await authorMap(page, "Recife frágil", true);
  await page.getByRole("button", { name: "Jogar teste" }).click();
  await page.locator("#sendWave").click({ timeout: 25_000 });
  const defeat = page.getByRole("dialog", { name: "Defeat" });
  await expect(defeat).toBeVisible({ timeout: 25_000 });
  await defeat.getByRole("button", { name: "Voltar ao criador" }).click();

  await expect(page.getByLabel("Conchas da onda")).toHaveValue("24");
  await expect(page.getByRole("button", { name: "Salvar mapa local" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Exportar JSON" })).toBeDisabled();
});
