import { expect, test, type Page } from "@playwright/test";
import normalOpener from "../../data/campaign/normal/map-01-lantern-bend.json" with { type: "json" };
import type { GameSession } from "../../src/game/game-session.js";
import type { MapDocument } from "../../src/game/map-types.js";
import { SUPPLY_CARDS } from "../../src/game/supply-cards.js";
import type { GridPos } from "../../src/game/types.js";
import { CAMPAIGN_SUPPLIES_KEY } from "../../src/render/campaign-supplies.js";
import { seedTutorialProgress } from "./tutorial-progress.js";
import type { Camera, InstancedBufferGeometry, Mesh, Object3D, Scene } from "three";

type CardTestGame = {
  session: GameSession;
  camera: Camera;
  scene: Scene;
  doc: MapDocument;
  defenseObjects: Map<string, { root: Object3D }>;
  enemyObjects: Map<string, {
    body: Object3D;
    frozen: boolean;
    iceSlip?: { angle: number; startedAt: number; timeLeft: number };
    iceRecoveryYaw?: number;
    iceStun?: { elapsedSec: number; recoverySec?: number };
    motion?: { move: { time: number } };
  }>;
};

declare global {
  interface Window { cardTestGame: CardTestGame }
}

const openerUrl = /\/data\/campaign\/normal\/map-01-lantern-bend\.json(?:\?.*)?$/;

async function watchMission(page: Page): Promise<void> {
  await page.evaluate(async (path) => {
    const { GameApp } = await import(path);
    const start = GameApp.prototype.start;
    GameApp.prototype.start = function (this: CardTestGame, ...args: unknown[]) {
      window.cardTestGame = this;
      return start.apply(this, args);
    };
  }, "/src/render/GameApp.ts");
}

async function tileAt(page: Page, position: GridPos): Promise<{ x: number; y: number }> {
  return page.evaluate(async ({ path, tile }) => {
    const { worldFromGrid } = await import(path);
    const game = window.cardTestGame;
    const canvas = document.querySelector("#gameMount canvas")!.getBoundingClientRect();
    game.camera.updateMatrixWorld();
    const p = worldFromGrid(tile[0], tile[1], game.doc, 0).project(game.camera);
    return { x: canvas.left + (p.x + 1) * canvas.width / 2, y: canvas.top + (1 - p.y) * canvas.height / 2 };
  }, { path: "/src/render/board.ts", tile: position });
}

async function targetEffectOffsets(page: Page, card: "defenseBoost" | "armorBreak"): Promise<number[] | null> {
  return page.evaluate((card) => {
    const { scene, session, defenseObjects, enemyObjects } = window.cardTestGame;
    const group = scene.getObjectByName(`supply-target-fx-${card}`);
    if (!group?.visible) return [];
    const firstEnemyId = session.getEnemies().keys().next().value;
    const anchor = card === "defenseBoost"
      ? defenseObjects.get("center-tower")?.root
      : firstEnemyId && enemyObjects.get(firstEnemyId)?.body;
    if (!anchor) return null;
    const origin = anchor.getWorldPosition(anchor.position.clone());
    return group.children.filter(({ visible }) => visible).map(({ position }) =>
      Number(Math.hypot(position.x - origin.x, position.z - origin.z).toFixed(4)));
  }, card);
}

test("shop fits a narrow tutorial menu and restores focus on close", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/tutorial/");
  const trigger = page.getByRole("button", { name: "Shop, 0 saved shells" });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#btnQuickDive")).toBeInViewport({ ratio: 1 });
  await trigger.click();
  const shop = page.getByRole("dialog", { name: "Shell Shop" });
  await expect(shop.getByRole("heading", { name: "Citadel Repair" })).toBeInViewport({ ratio: 1 });
  await expect(shop.getByText("60 shells per cast", { exact: true })).toBeVisible();
  await shop.getByRole("button", { name: "Close shop" }).click();
  await expect(trigger).toBeFocused();
});

test("each shop card has a playable preview with a reduced-motion poster", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/play");
  const trigger = page.locator("#btnCampaignShop");
  await trigger.click();
  const shop = page.getByRole("dialog", { name: "Shell Shop" });
  for (const [id, card] of Object.entries(SUPPLY_CARDS)) {
    const preview = shop.getByRole("button", { name: `Animate ${card.name} preview` });
    await expect(preview).toHaveAttribute("aria-pressed", "false");
    await expect(preview.locator("img")).toHaveAttribute("src", `/assets/supply-cards/${id}.jpg`);
    const gif = await page.request.get(`/assets/supply-cards/${id}.gif`);
    expect(gif.headers()["content-type"]).toContain("image/gif");
  }
  const preview = shop.getByRole("button", { name: "Animate Armor Break preview" });
  await preview.click();
  await expect(preview).toHaveAttribute("aria-pressed", "true");
  await expect(preview.locator("img")).toHaveAttribute("src", "/assets/supply-cards/armorBreak.gif");
  await expect.poll(() => preview.locator("img").evaluate((image: HTMLImageElement) =>
    image.complete && image.naturalWidth === 320 && image.currentSrc.endsWith(".gif"),
  )).toBe(true);
  await preview.click();
  await expect(preview).toHaveAttribute("aria-pressed", "false");

  await shop.getByRole("button", { name: "Close shop" }).click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await trigger.click();
  await expect(shop.locator('.campaign-shop__preview[aria-pressed="true"]')).toHaveCount(4);
});

test("each in-game spell card shows its square preview", async ({ page }) => {
  await seedTutorialProgress(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/play");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });

  await page.getByRole("button", { name: "Spells", exact: true }).click();
  const previews = page.locator(".hud-spells__preview-frame");
  await expect(previews).toHaveCount(Object.keys(SUPPLY_CARDS).length);
  for (const [index, id] of Object.keys(SUPPLY_CARDS).entries()) {
    const preview = previews.nth(index);
    await expect(preview.locator("img")).toHaveAttribute("src", `/assets/supply-cards/${id}.jpg`);
    await expect.poll(() => preview.locator("img").evaluate((image: HTMLImageElement, cardId: string) =>
      image.complete && image.naturalWidth === 320 && image.currentSrc.endsWith(`${cardId}.gif`), id,
    )).toBe(true);
    const bounds = await preview.boundingBox();
    expect(bounds).not.toBeNull();
    expect(Math.abs(bounds!.width - bounds!.height)).toBeLessThan(1);
  }
});

test("the catalog shows match prices without spending the campaign wallet", async ({ page }) => {
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ balance: 123, cards: { freeze: 2 } }));
  }, CAMPAIGN_SUPPLIES_KEY);
  await page.goto("/play?shopShells=1200");
  const shop = page.getByRole("dialog", { name: "Shell Shop" });
  const balance = shop.locator("#campaignShopBalance");
  await page.locator("#btnCampaignShop").click();
  await expect(balance).toHaveText("1,200");
  await expect(shop.locator('[data-card-id="freeze"] [data-cast-price]')).toHaveText("65 shells per cast");
  await expect(shop.getByRole("button", { name: /Buy/ })).toHaveCount(0);

  await page.goto("/play");
  await page.locator("#btnCampaignShop").click();
  await expect(balance).toHaveText("123");
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), CAMPAIGN_SUPPLIES_KEY)).toEqual({
    balance: 123, cards: { freeze: 2 },
  });
});

test("repair charges the match only after damage and reduces the shells banked on a win", async ({ page }) => {
  test.setTimeout(120_000);
  await seedTutorialProgress(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const wave = normalOpener.waves[0]!;
  const group = wave.groups[0]!;
  const { castCost } = SUPPLY_CARDS.citadelRepair;
  const shells = castCost + 90;
  await page.route(openerUrl, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...normalOpener,
        startingShells: shells,
        waves: [1, 2].map((number) => ({
          ...wave,
          wave: number,
          prepTime: 45,
          groups: [{ ...group, count: 1, speedMultiplier: 8 }],
        })),
      })}`,
    }),
  );

  await page.goto("/play");
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  const repair = page.getByRole("button", { name: "Use Citadel Repair" });
  const wallet = page.locator("#statShells");
  await spells.click();
  await expect(repair).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(spells).toHaveAttribute("aria-expanded", "false");
  await expect(wallet).toHaveText(String(shells));

  const send = page.locator("#sendWave");
  await send.click();
  await expect(page.locator("#waveProgressHost")).toHaveAttribute("data-wave-state", "preparation", { timeout: 15_000 });
  const maxHp = normalOpener.castle.hp;
  await expect(page.locator("#statCastle")).not.toHaveText(`${maxHp} / ${maxHp}`);
  const missingHp = maxHp - Number((await page.locator("#statCastle").innerText()).split(" /")[0]);
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const pop = document.querySelector(".supply-card-pop--repair")?.textContent;
      const segments = document.querySelectorAll("#citadelHpTrack .citadel-seg--repaired").length;
      if (!pop || !segments) return;
      document.documentElement.dataset.testRepairPop = pop;
      document.documentElement.dataset.testRepairSegments = String(segments);
      observer.disconnect();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
  await spells.click();
  await repair.click();
  await expect(page.locator("#statCastle")).toHaveText(`${maxHp} / ${maxHp}`);
  await expect(page.locator("html")).toHaveAttribute("data-test-repair-pop", `+${missingHp}`);
  await expect(page.locator("html")).toHaveAttribute("data-test-repair-segments", String(missingHp));
  await expect(wallet).toHaveText("90");
  await expect(page.getByRole("button", { name: "Spell used" })).toBeDisabled();
  await expect(page.locator("#supplyCardStatus")).toContainText("Citadel HP.");
  await send.click();
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result.locator("#overlaySavings")).toHaveText("+90 shells saved · Total saved 90", { timeout: 15_000 });
  await expect(result.locator('[data-match-stat="shellsSpent"]')).toHaveText(String(castCost));
});

test("boost previews eligibility, charges only on a hit, and resets on a new mission", async ({ page }) => {
  test.setTimeout(120_000);
  await seedTutorialProgress(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ balance: 0, cards: { defenseBoost: 2 } }));
  }, CAMPAIGN_SUPPLIES_KEY);
  const { castCost } = SUPPLY_CARDS.defenseBoost;
  const startingShells = castCost + SUPPLY_CARDS.freeze.castCost;
  await page.route(openerUrl, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify({
        ...normalOpener,
        startingShells,
        defenses: [{ id: "center-tower", type: "arc_spine", position: [6, 5], level: 1, targetMode: "first" }],
        waves: normalOpener.waves.map((wave) => ({ ...wave, prepTime: 120 })),
      })}`,
    }),
  );

  await page.goto("/play");
  await watchMission(page);
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  const spells = page.getByRole("button", { name: "Spells", exact: true });
  const boost = page.getByRole("button", { name: "Aim Defense Boost" });
  await spells.click();
  await boost.click();
  const cancelAim = page.getByRole("button", { name: "Cancel aim" });
  await expect(cancelAim).toBeFocused();
  const vitals = page.getByRole("region", { name: "Mission controls" });
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(cancelAim).toBeInViewport({ ratio: 1 });
  await expect(vitals).toBeInViewport({ ratio: 1 });
  await page.setViewportSize(viewport);
  await page.keyboard.press("Escape");
  await expect(boost).toBeFocused();
  await boost.click();

  const miss = await tileAt(page, [3, 4]);
  await page.mouse.click(miss.x, miss.y);
  const status = page.locator("#supplyCardStatus");
  await expect(status).toHaveText("No upgradable defenses in range.");
  await expect(status).toHaveAttribute("data-aim", "empty");
  await expect(page.locator("#statShells")).toHaveText(String(startingShells));
  await expect.poll(() => targetEffectOffsets(page, "defenseBoost")).toEqual([]);
  const hit = await tileAt(page, [6, 5]);
  await page.mouse.move(hit.x, hit.y);
  await expect(status).toHaveAttribute("data-aim", "valid");
  await expect.poll(() => targetEffectOffsets(page, "defenseBoost")).toEqual([0]);
  await page.mouse.click(hit.x, hit.y);
  await expect(page.locator("#supplyCardStatus")).toHaveText("Upgraded 1 defense.");
  await expect.poll(() => targetEffectOffsets(page, "defenseBoost")).toEqual([]);
  const upgradePop = page.locator(".supply-card-pop--upgrade");
  await expect(upgradePop).toHaveText("+1");
  await expect(upgradePop).toBeVisible();
  await expect(page.getByRole("button", { name: "Spell used" })).toBeDisabled();
  await expect(page.locator("#statShells")).toHaveText(String(startingShells - castCost));
  const left = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).cards.defenseBoost, CAMPAIGN_SUPPLIES_KEY);
  expect(left).toBe(2);

  await page.locator("#btnMainMenu").click();
  await page.locator("#quitConfirmYes").click();
  await expect(page.locator(".supply-card-pop")).toHaveCount(0);
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await expect(spells).toBeEnabled();
  await expect(page.locator("#supplyCardStatus")).toHaveText("");
  await spells.click();
  await expect(boost).toBeEnabled();
});

async function prepareAreaTest(page: Page, card: "armorBreak" | "freeze"): Promise<void> {
  await seedTutorialProgress(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const groupStarts: { position: GridPos; speedMultiplier: number; delay: number }[] = [
    { position: [6, 3], speedMultiplier: 0.2, delay: 0 },
    { position: [7, 3], speedMultiplier: 0.2, delay: 0 },
    { position: [6, 5], speedMultiplier: 0.2, delay: 0.25 },
  ];
  if (card === "freeze") groupStarts.push(
    { position: [7, 5], speedMultiplier: 2.4, delay: 0.5 },
    { position: [6, 6], speedMultiplier: 0.2, delay: 2.4 },
  );
  const wave = normalOpener.waves[0]!;
  const enemy = wave.groups[0]!;
  const map: MapDocument = {
    ...normalOpener,
    difficulty: "normal",
    startingShells: SUPPLY_CARDS[card].castCost,
    gridSize: [13, 11],
    decorations: [],
    castle: { ...normalOpener.castle, size: [1, 1], position: [10, 9] },
    spawnPoints: groupStarts.map(({ position }, i) => ({ id: `s${i}`, position, pathIds: [`p${i}`] })),
    paths: groupStarts.map(({ position }, i) => ({ id: `p${i}`, waypoints: [position, [10, position[1]], [10, 9]] })),
    waves: [{ ...wave, prepTime: 120, groups: groupStarts.map(({ speedMultiplier, delay }, i) => ({
      ...enemy, enemyType: "stoneclaw", spawnId: `s${i}`, pathId: `p${i}`, count: 1, armored: true, speedMultiplier, delay,
    })) }],
  };
  await page.route(openerUrl, (route) => route.fulfill({ contentType: "text/javascript", body: `export default ${JSON.stringify(map)}` }));
  await page.goto("/play");
  await watchMission(page);
  await page.locator("#btnQuickDive").click();
  await page.locator("#btnPlay").click();
  await expect(page.locator("#mainMenu")).toBeHidden({ timeout: 60_000 });
  await page.locator("#hudSpeed").selectOption("0");
  await page.locator("#sendWave").click();
  await expect.poll(() => page.evaluate(() => window.cardTestGame?.session.waveDirector.getPhase())).toBe("active");
  const arrived = await page.evaluate(() => {
    const { session } = window.cardTestGame;
    // Advance the paused fixture until the attackers reach the ring boundary.
    for (let frame = 0; frame < 180 && session.getEnemies().size < 2; frame++) {
      session.tick(1 / 30);
    }
    return session.getEnemies().size;
  });
  expect(arrived).toBe(2);
}

test("armor-break targets an armored enemy on the exact ring boundary", async ({ page }) => {
  test.setTimeout(90_000);
  await prepareAreaTest(page, "armorBreak");
  await page.getByRole("button", { name: "Spells", exact: true }).click();
  await page.getByRole("button", { name: "Aim Armor Break" }).click();
  const target = await tileAt(page, [6, 5]);
  await page.mouse.move(target.x, target.y);
  await expect(page.locator("#supplyCardStatus")).toHaveText("1 target in range · Click to cast.");
  await expect.poll(() => targetEffectOffsets(page, "armorBreak")).toEqual([0]);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator("#supplyCardStatus")).toHaveText("Armor removed from 1 enemy.");
  await expect.poll(() => targetEffectOffsets(page, "armorBreak")).toEqual([]);
  expect(await page.evaluate(() => [...window.cardTestGame.session.getEnemies().values()]
    .map((enemy) => [enemy.armorHp === 0, enemy.hp === enemy.maxHp]))).toEqual([[true, true], [false, true]]);
});

test.describe("touch cards", () => {
  test.use({ hasTouch: true, viewport: { width: 430, height: 844 } });

  test("freeze previews on the first tap and follows paused and accelerated simulation", async ({ page }) => {
    test.setTimeout(120_000);
    await prepareAreaTest(page, "freeze");
    const dazeState = () => page.evaluate(() => {
      const { scene, enemyObjects } = window.cardTestGame;
      const mesh = scene.getObjectByName("enemy_daze_fx") as Mesh<InstancedBufferGeometry>;
      const sliding = [...enemyObjects.values()].filter(({ iceSlip }) => iceSlip && iceSlip.startedAt > iceSlip.timeLeft);
      return { visible: mesh.visible, dazed: mesh.geometry.instanceCount, sliding: sliding.length };
    });
    expect(await dazeState()).toEqual({ visible: false, dazed: 0, sliding: 0 });
    const spells = page.getByRole("button", { name: "Spells", exact: true });
    const freeze = page.getByRole("button", { name: "Aim Freeze" });
    await spells.tap();
    await expect(page.getByRole("button", { name: "Aim Armor Break" })).toBeDisabled();
    await freeze.tap();
    const target = await tileAt(page, [6, 5]);
    await page.touchscreen.tap(target.x, target.y);
    const status = page.locator("#supplyCardStatus");
    await expect(status).toHaveText("1 target in range · Tap again to cast.");
    await expect(page.locator("#statShells")).toHaveText("65");
    await page.getByRole("button", { name: "Cancel aim" }).tap();
    await expect(freeze).toBeFocused();
    await freeze.tap();
    await page.touchscreen.tap(target.x, target.y);
    await expect(status).toHaveText("1 target in range · Tap again to cast.");
    await page.touchscreen.tap(target.x, target.y);
    await expect(status).toHaveText("Froze 1 enemy.");
    await expect(page.locator("#statShells")).toHaveText("0");
    const iceOnGround = () => page.evaluate(() => Boolean(window.cardTestGame.scene.getObjectByName("frozen-ground")));
    await expect.poll(iceOnGround).toBe(true);
    const state = () => page.evaluate(() => {
      const game = window.cardTestGame;
      return [...game.session.getEnemies().values()].map((enemy) => {
        const visual = game.enemyObjects.get(enemy.id);
        const slip = visual?.iceSlip;
        return {
          path: enemy.pathId,
          progress: enemy.getPathProgress(),
          frozen: enemy.isFrozen(),
          visualFrozen: visual?.frozen,
          spin: slip?.angle,
          spinElapsed: slip && slip.startedAt - slip.timeLeft,
          recoveryYaw: visual?.iceRecoveryYaw,
          stunElapsed: visual?.iceStun?.elapsedSec,
          pose: visual?.motion?.move.time,
        };
      });
    });
    await expect.poll(async () => (await state())[0]?.visualFrozen).toBe(true);
    expect(await dazeState()).toEqual({ visible: false, dazed: 0, sliding: 0 });
    const paused = (await state())[0]!;
    await page.locator("#hudSpeed").selectOption("1");

    const oneTurn = 2 * Math.PI;
    let midTurn: Awaited<ReturnType<typeof state>>[number] | undefined;
    let crossedEdge = false;
    // Observe both entrants together so neither brief phase can pass between checks.
    await expect.poll(async () => {
      const enemies = await state();
      const sliding = enemies.find(({ path }) => path === "p2");
      if (sliding?.spin !== undefined && sliding.spin > 0.1 && sliding.spin < oneTurn) midTurn ??= sliding;
      const fast = enemies.find(({ path }) => path === "p3");
      crossedEdge ||= fast?.recoveryYaw !== undefined && fast.spin === undefined && fast.progress > 1 / 7;
      return midTurn !== undefined && crossedEdge;
    }, { intervals: [25, 50, 100], timeout: 12_000 }).toBe(true);

    const daze = await dazeState();
    expect(daze).toMatchObject({ visible: true, dazed: daze.sliding });
    expect(daze.sliding).toBeGreaterThan(0);
    const slidingEnemy = async () => (await state()).find(({ path }) => path === "p2");
    expect(midTurn!.frozen).toBe(false);
    expect(midTurn!.progress).toBeGreaterThan(0);
    expect(midTurn!.stunElapsed).toBe(midTurn!.spinElapsed);

    await expect.poll(async () => (await slidingEnemy())?.spin, { timeout: 25_000 }).toBe(oneTurn);
    const afterTurn = (await slidingEnemy())!;
    expect(afterTurn.spinElapsed).toBeGreaterThanOrEqual(1.25);
    expect(afterTurn.stunElapsed).toBeGreaterThan(midTurn!.stunElapsed!);
    await expect.poll(async () => {
      const enemy = await slidingEnemy();
      return enemy?.spin === oneTurn && enemy.progress > afterTurn.progress + 0.002;
    }, { timeout: 12_000 }).toBe(true);
    expect((await state())[0]).toEqual(paused);

    // The late entrant is still turning when the ice melts.
    const lateEnemy = async () => (await state()).find(({ path }) => path === "p4");
    const sawThawRecovery = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const speed = document.querySelector<HTMLSelectElement>("#hudSpeed")!;
      const deadline = performance.now() + 12_000;
      let accelerated = false;
      const sample = () => {
        const { session, enemyObjects } = window.cardTestGame;
        const late = [...session.getEnemies().values()].find(({ pathId }) => pathId === "p4");
        const visual = late && enemyObjects.get(late.id);
        if (accelerated && visual?.iceRecoveryYaw !== undefined) {
          resolve(visual.iceSlip === undefined);
          return;
        }
        if (!accelerated && (visual?.iceSlip?.angle ?? 0) > 0.1) {
          speed.value = "5";
          speed.dispatchEvent(new Event("change", { bubbles: true }));
          accelerated = true;
        }
        if (performance.now() >= deadline) resolve(false);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    expect(sawThawRecovery).toBe(true);
    await expect.poll(async () => (await state())[0]?.visualFrozen).toBe(false);
    expect((await state())[0]?.frozen).toBe(false);
    await expect.poll(iceOnGround).toBe(false);
    await expect.poll(dazeState).toEqual({ visible: false, dazed: 0, sliding: 0 });
    expect((await state()).find(({ path }) => path === "p2")?.spin).toBeUndefined();
    await expect.poll(async () => (await lateEnemy())?.recoveryYaw).toBeUndefined();
    await expect.poll(async () => (await lateEnemy())?.stunElapsed).toBeUndefined();
    await expect.poll(async () => (await state())[0]?.progress ?? 0).toBeGreaterThan(paused.progress);
  });
});
