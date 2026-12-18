import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const baseUrl = process.env.SUPPLY_PREVIEW_URL ?? "http://127.0.0.1:3000";
const outputDir = join(root, "public/assets/supply-cards");
const scratch = await mkdtemp(join(tmpdir(), "supply-spell-gifs-"));
const mapPath = "/data/campaign/normal/map-01-lantern-bend.json";
const sourceMap = JSON.parse(await readFile(join(root, `${mapPath.slice(1)}`), "utf8"));
const tutorialIds = await Promise.all([
  "01-first-spark", "03-bubble-narrows", "05-tideheart-reach", "06-citadel-crossroads",
].map(async (name) => JSON.parse(await readFile(join(root, `tutorial/${name}.json`), "utf8")).id));

const groupedStarts = [
  { position: [6, 3], speedMultiplier: 0.2, delay: 0 },
  { position: [7, 3], speedMultiplier: 0.2, delay: 0 },
  { position: [6, 5], speedMultiplier: 0.2, delay: 0.25 },
  { position: [7, 5], speedMultiplier: 2.4, delay: 0.5 },
  { position: [6, 6], speedMultiplier: 0.2, delay: 2.4 },
];
const makeSpellMap = (spell) => {
  const map = {
    ...sourceMap,
    startingShells: { citadelRepair: 60, armorBreak: 80, freeze: 65, defenseBoost: 160 }[spell],
    waves: sourceMap.waves.map((wave) => ({ ...wave, prepTime: 120 })),
  };
  if (spell === "armorBreak" || spell === "freeze") {
    const wave = sourceMap.waves[0];
    const enemy = wave.groups[0];
    map.gridSize = [13, 11];
    map.decorations = [];
    map.castle = { ...sourceMap.castle, size: [1, 1], position: [10, 9] };
    map.spawnPoints = groupedStarts.map(({ position }, index) => ({ id: `s${index}`, position, pathIds: [`p${index}`] }));
    map.paths = groupedStarts.map(({ position }, index) => ({ id: `p${index}`, waypoints: [position, [10, position[1]], [10, 9]] }));
    map.waves = [{ ...wave, prepTime: 120, groups: groupedStarts.map(({ speedMultiplier, delay }, index) => ({
      ...enemy,
      enemyType: "stoneclaw",
      spawnId: `s${index}`,
      pathId: `p${index}`,
      count: 1,
      armored: true,
      speedMultiplier,
      delay,
    })) }];
  }
  if (spell === "defenseBoost") {
    map.defenses = [{ id: "center-tower", type: "arc_spine", position: [6, 5], level: 1, targetMode: "first" }];
  }
  return map;
};

const tileAt = async (page, tile) => page.evaluate(async (position) => {
  const { worldFromGrid } = await import("/src/render/board.ts");
  const game = window.__supplyCaptureGame;
  const canvas = document.querySelector("#gameMount canvas").getBoundingClientRect();
  game.camera.updateMatrixWorld();
  const point = worldFromGrid(position[0], position[1], game.doc, 0).project(game.camera);
  return { x: canvas.left + (point.x + 1) * canvas.width / 2, y: canvas.top + (1 - point.y) * canvas.height / 2 };
}, tile);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
try {
  for (const spell of ["citadelRepair", "armorBreak", "freeze", "defenseBoost"]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 640 }, deviceScaleFactor: 1 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript((ids) => localStorage.setItem("deepSeaClearedMissions", JSON.stringify(ids)), tutorialIds);
    await page.route(new RegExp(`${mapPath.replaceAll("/", "\\/")}(?:\\?.*)?$`), (route) => route.fulfill({
      contentType: "text/javascript",
      body: `export default ${JSON.stringify(makeSpellMap(spell))}`,
    }));
    await page.goto(`${baseUrl}/play?spellCapture=1`);
    await page.locator("#btnQuickDive").click();
    await page.locator("#btnPlay").click();
    await page.locator("#mainMenu").waitFor({ state: "hidden", timeout: 60_000 });
    await page.waitForFunction(() => Boolean(window.__supplyCaptureGame));
    await page.waitForFunction(() => !window.__supplyCaptureGame.mapBoardIntroActive, { timeout: 30_000 });
    // Keep the framing steady when a wave starts and throughout the cast.
    await page.evaluate(() => window.__supplyCaptureGame.setWaveCameraEnabled(false));

    if (spell === "citadelRepair") {
      await page.evaluate(() => window.__supplyCaptureGame.session.castle.applyDamage(4));
    } else if (spell === "armorBreak" || spell === "freeze") {
      await page.locator("#hudSpeed").selectOption("0");
      await page.locator("#sendWave").click();
      await page.waitForFunction(() => window.__supplyCaptureGame.session.waveDirector.getPhase() === "active");
      await page.evaluate(() => {
        const { session } = window.__supplyCaptureGame;
        for (let frame = 0; frame < 180 && session.getEnemies().size < 3; frame++) session.tick(1 / 30);
      });
      await page.locator("#hudSpeed").selectOption("1");
    }

    const spellFrames = join(scratch, spell);
    await mkdir(spellFrames, { recursive: true });
    let frame = 0;
    const capture = async (count) => {
      for (let i = 0; i < count; i++) {
        await page.locator("#gameMount canvas").screenshot({ path: join(spellFrames, `${String(frame++).padStart(2, "0")}.png`) });
        await page.waitForTimeout(100);
      }
    };
    await page.addStyleTag({ content: `.spawn-wave-preview { visibility: hidden !important; } #damageLayer > :not(.supply-card-pop) { visibility: hidden !important; } #damageLayer .supply-card-pop { font-size: 24px !important; }` });
    const hideHud = await page.addStyleTag({ content: "#gameHud { visibility: hidden !important; }" });
    await capture(4);
    await hideHud.evaluate((style) => style.remove());
    await page.getByRole("button", { name: "Spells", exact: true }).click();
    await page.getByRole("button", { name: spell === "citadelRepair" ? "Use Citadel Repair" : `Aim ${{
      armorBreak: "Armor Break", freeze: "Freeze", defenseBoost: "Defense Boost",
    }[spell]}` }).click();
    if (spell !== "citadelRepair") {
      const target = await tileAt(page, [6, 5]);
      await page.mouse.move(target.x, target.y);
      await page.addStyleTag({ content: `#gameHud { visibility: hidden !important; }` });
      await capture(5);
      await page.mouse.click(target.x, target.y);
    }
    const castStatus = await page.locator("#supplyCardStatus").textContent();
    const expectedStatus = {
      citadelRepair: "Restored",
      armorBreak: "Armor removed",
      freeze: "Froze",
      defenseBoost: "Upgraded",
    }[spell];
    if (!castStatus.includes(expectedStatus)) throw new Error(`${spell} did not cast: ${castStatus}`);
    await page.locator("#gameMount canvas").waitFor({ state: "visible" });
    await page.evaluate(() => window.__supplyCaptureGame.hideTowerHoverTip());
    await page.mouse.move(630, 8);
    await page.addStyleTag({ content: `
      #gameHud { display: none !important; }
      .spawn-wave-preview { display: none !important; }
      #damageLayer > :not(.supply-card-pop) { display: none !important; }
      #damageLayer .supply-card-pop { font-size: 24px !important; }
    ` });
    await page.waitForTimeout(60);

    await capture(spell === "freeze" ? 26 : 18);
    await page.close();
    console.log(`Recorded ${spell}`);
  }
} finally {
  await browser.close();
}

await mkdir(outputDir, { recursive: true });
const encoder = String.raw`
from glob import glob
from PIL import Image
import os, sys
centers = {'citadelRepair': (380, 420), 'armorBreak': (320, 320), 'freeze': (320, 320), 'defenseBoost': (320, 320)}
cx, cy = centers[os.path.basename(sys.argv[1])]
frames = []
for path in sorted(glob(os.path.join(sys.argv[1], '*.png'))):
    source = Image.open(path).convert('RGB')
    # Keep the same close framing throughout the loop.
    half = 96
    image = source.crop((cx - half, cy - half, cx + half, cy + half)).resize((320, 320), Image.Resampling.LANCZOS)
    frames.append(image)
if not frames:
    raise SystemExit('No PNG frames found')
sample = Image.new('RGB', (320, 320 * len(frames)))
for index, frame in enumerate(frames):
    sample.paste(frame, (0, index * 320))
palette = sample.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
indexed[0].save(sys.argv[2], save_all=True, append_images=indexed[1:], duration=100, loop=0, optimize=True, disposal=2)
frames[0].save(os.path.splitext(sys.argv[2])[0] + '.jpg', quality=86)
`;
for (const spell of ["citadelRepair", "armorBreak", "freeze", "defenseBoost"]) {
  const result = spawnSync("/usr/bin/python3", ["-c", encoder, join(scratch, spell), join(outputDir, `${spell}.gif`)], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`Could not encode ${spell}.gif (${result.status ?? result.signal}): ${result.stderr || result.error?.message || result.stdout}`);
  console.log(`Wrote public/assets/supply-cards/${spell}.gif`);
}
await rm(scratch, { recursive: true, force: true });
