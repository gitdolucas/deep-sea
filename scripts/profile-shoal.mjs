import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const server = await createServer({
  server: { port: 3196, strictPort: true, hmr: false, watch: null },
});
const combat = process.env.ARC === "1";
const traffic = combat || process.env.TRAFFIC === "1";
const url =
  "http://127.0.0.1:3196/stoneclaw-horde.html" +
  (combat ? "" : traffic ? "?traffic" : "?load");
const dir = "test-results/shoal";
await mkdir(dir, { recursive: true });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.DEEP_SEA_AUDIT_CHROME,
    args: ["--enable-precise-memory-info"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(url);
  await page.waitForSelector("#measure:enabled");
  const gpu = await page.evaluate(() => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "indisponível";
  });
  const report = { browser: browser.version(), gpu, samples: [], memory: [] };
  const save = () =>
    writeFile(
      dir + "/" + (process.env.REPORT ?? "profile") + ".json",
      JSON.stringify(report, null, 2),
    );
  const pickCount = (count) =>
    page
      .getByRole("button", { name: count.toLocaleString("pt-BR"), exact: true })
      .click();
  console.log(report.browser, gpu);
  const modes = traffic
    ? ["ik"]
    : (process.env.MODES?.split(",") ?? ["ik", "baked", "skeleton"]);
  const counts = (
    process.env.COUNTS ?? (traffic ? "2000" : "500,50,200,1000,2000")
  )
    .split(",")
    .map(Number);
  const rounds = Number(process.env.ROUNDS ?? 3);
  for (let round = 1; round <= rounds; round++) {
    for (const mode of modes) {
      // Start each series at the default camera and simulation state.
      await page.goto(url);
      await page.waitForSelector("#measure:enabled");
      await page.selectOption("#mode", mode);
      for (const count of counts) {
        await pickCount(count);
        for (const active of traffic ? [true, false] : [false]) {
          const sim = combat || active;
          if (traffic) {
            if (combat) {
              if (
                (await page.getAttribute("#fx", "aria-pressed")) !==
                String(active)
              )
                await page.click("#fx");
            } else await page.click(sim ? "#sim" : "#load");
            await page.locator("#size").press("Home");
            await page.locator("#size").press("ArrowRight");
          }
          await page.click("#measure");
          await page.waitForSelector("#measure:enabled", { timeout: 60000 });
          assert.deepEqual(errors, []);
          const sample = await page
            .locator("#result")
            .evaluate((e) => JSON.parse(e.dataset.sample));
          assert.equal(sample.width, 1280);
          assert.equal(sample.height, 720);
          assert.equal(sample.mode, mode);
          assert.equal(sample.visible + (sample.waiting ?? 0), count);
          assert.equal(sample.count, count);
          assert.equal(sample.swell, true);
          assert.equal(sample.grid, false);
          assert.equal(sample.span, traffic ? 0.1 : 0.17);
          assert.equal(sample.simulation, sim);
          if (combat) {
            assert.equal(sample.level, 3);
            assert.equal(sample.gunLevel, 3);
            assert.equal(sample.pressLevel, 3);
            if (count === 2000) {
              assert.equal(sample.sectors.length, 8);
              assert.ok(sample.sectors.every((n) => n > 0));
              assert.ok(
                sample.siege.stoneclaw > 0 && sample.siege.razoreel > 0,
              );
            }
            assert.ok(
              sample.vibration.walkers > 0 && sample.vibration.eels > 0,
            );
            assert.ok(sample.vibration.damage > 0);
            assert.equal(sample.effects, active);
            assert.equal(sample.tick, 360);
            assert.ok(
              sample.bubble.shots > 2000 &&
                sample.bubble.shots > sample.bubble.hits,
            );
            const potential =
              2 * (sample.bubble.hits + sample.bubble.splashHits);
            assert.ok(sample.bubble.damage <= potential);
            assert.ok(sample.bubble.damage >= potential - sample.bubble.kills);
            assert.ok(sample.bubble.splashHits <= 2 * sample.bubble.groundHits);
            // At 12s the first school is still crossing. The full 20s cycle,
            // including splash kills and retargeting, runs in stoneclaw-bubbles.
            if (count === 2000) {
              assert.equal(sample.bubble.groundShots, 0);
              assert.ok(sample.bubble.stunnedHits > 0);
              assert.ok(sample.bubble.earlySwitches > 0);
              assert.ok(sample.bubble.hits > 0);
            }
            assert.ok(sample.bubble.kills > 0 && sample.bubble.surfaced > 0);
            assert.ok(sample.combat.shots > 0 && sample.combat.damage > 0);
            if (count === 2000) {
              assert.equal(sample.combat.hits, 6 * sample.combat.shots);
              assert.ok(sample.combat.kills > 0);
              assert.equal(sample.combat.volleys, 15);
              assert.equal(sample.combat.shots, 43);
            }
            if (!active) {
              const other = report.samples.at(-1);
              assert.deepEqual(sample.combat, other.combat);
              assert.deepEqual(sample.bubble, other.bubble);
              assert.deepEqual(sample.vibration, other.vibration);
              assert.deepEqual(sample.siege, other.siege);
              assert.deepEqual(sample.sectors, other.sectors);
              assert.deepEqual(sample.exits, other.exits);
              assert.equal(sample.waiting, other.waiting);
              assert.ok(other.peakCalls > sample.peakCalls);
            }
          }
          if (sim) {
            assert.equal(
              sample.alive.reduce((a, b) => a + b) + sample.waiting,
              count,
            );
            assert.ok(sample.tick >= 359);
            if (count === 2000) assert.ok(sample.exits.every((n) => n > 0));
          }
          assert.ok(sample.calls > 0 && sample.triangles > 0);
          report.samples.push({ round, ...sample });
          console.log(
            round,
            mode,
            count,
            combat ? (active ? "arc+fx" : "arc") : sim ? "simulation" : "load",
            sample.fps.toFixed(1),
            sample.p95.toFixed(1),
            sample.cpuP50.toFixed(2),
            sample.peakCalls,
            sample.slow,
          );
          await save();
        }
      }
    }
  }
  // A reading immediately after a run may still count discarded skeletons.
  // Measure retained heap in a separate pass, outside the timing windows.
  const cdp = await page.context().newCDPSession(page);
  for (const mode of modes) {
    await page.goto(url);
    await page.waitForSelector("#measure:enabled");
    await page.selectOption("#mode", mode);
    for (const count of counts) {
      await pickCount(count);
      await page.waitForFunction((n) => {
        const label = document.querySelector("#info").textContent;
        return (
          Number(label.match(/^(\d+) ativos/)?.[1]) +
            Number(label.match(/(\d+) no spawn/)?.[1] ?? 0) ===
          n
        );
      }, count);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize, backingStorageSize } = await cdp.send(
        "Runtime.getHeapUsage",
      );
      report.memory.push({ mode, count, usedSize, backingStorageSize });
      console.log(mode, count, "heap MiB", (usedSize / 1048576).toFixed(1));
    }
  }
  await cdp.detach();
  await save();
  await page.selectOption("#mode", "ik");
  if (traffic) {
    if (combat) {
      if ((await page.getAttribute("#fx", "aria-pressed")) !== "true")
        await page.click("#fx");
      await pickCount(2000);
      await page.click("#citadel");
      await page.click("#reset");
      await page
        .getByText("8 / 8 setores atingidos")
        .waitFor({ timeout: 15000 });
      await page.screenshot({ path: dir + "/citadel.png" });
      await page.click("#impact");
      await page.getByRole("heading", { name: "Vibration Zone" }).waitFor();
      for (const level of [1, 2, 3]) {
        const button = page.locator("#pressLevels button").nth(level - 1);
        await button.click();
        await page
          .getByText(`Nível ${level} · ${level + 1} células`, { exact: true })
          .waitFor({ timeout: 5000 });
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        await page.click("#reset");
        await page
          .locator("#strike")
          .filter({ hasText: `Impacto · ${level * 2 + 2} PV` })
          .waitFor({ timeout: 5000 });
        await page.screenshot({ path: dir + "/press-" + level + ".png" });
      }
      await page.click("#reset");
      for (const [phase, file] of [
        ["Carregando", "lift"],
        ["Impacto", "strike"],
        ["Eco", "echo"],
      ]) {
        await page
          .locator("#strike")
          .filter({ hasText: phase })
          .waitFor({ timeout: 9500 });
        await page.screenshot({ path: dir + "/" + file + ".png" });
      }
      for (const key of ["eel", "bubbles", "surface"]) {
        await page.click("#" + key);
        await page.screenshot({ path: dir + "/" + key + ".png" });
      }
      await page.click("#intake");
      // Let the independent Arc Spine showcase finish before changing guns.
      await page.waitForFunction(
        () => document.getElementById("levelState").textContent === "Nível 3",
      );
      const arcLevel = page.locator("#levels [aria-pressed=true]");
      const arcText = await arcLevel.innerText();
      for (const [i, shots] of [96, 132, 186].entries()) {
        const button = page.locator("#gunLevels button").nth(i);
        await button.click();
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        assert.equal(await arcLevel.innerText(), arcText);
        await page
          .getByText(shots + " bolhas por rajada")
          .waitFor({ timeout: 6000 });
        await page.screenshot({ path: dir + "/intake-" + (i + 1) + ".png" });
      }
      await page.click("#tower");
      await page.click("#reset");
      for (const tier of [1, 2, 3]) {
        const button = page.getByRole("button", {
          name: "Nível " + tier,
          exact: true,
        });
        await button.click();
        await page.waitForFunction(
          (n) =>
            document.getElementById("levelState").textContent === "Nível " + n,
          tier,
        );
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        await page.screenshot({ path: dir + "/tower-" + tier + ".png" });
      }
    } else await page.click("#sim");
    await page.click("#reset");
    await page.click("#ramp");
    await page.waitForFunction(() => {
      const info = document
        .querySelector("#info")
        .textContent.match(/(\d+) ativos · (\d+) em cena/);
      return info && Number(info[1]) > Number(info[2]);
    });
    await page.mouse.click(640, 360);
    await page.waitForFunction(() =>
      document.querySelector("#selected").textContent.includes("Alvo #"),
    );
    await page.click("#reset");
    await page.waitForFunction(
      () => !document.querySelector("#selected").textContent,
    );
  } else await pickCount(500);
  for (const key of ["map", "channel", "ramp"]) {
    await page.click("#" + key);
    await page.screenshot({ path: dir + "/" + key + ".png" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#grid");
  await page.click("#pause");
  assert.equal(await page.innerText("#pause"), "Retomar");
  await page.locator("#size").press("ArrowLeft");
  assert.equal(await page.innerText("#span"), traffic ? "9%" : "16%");
  await page.click("#swell");
  await page.click("#pause");
  await page.click(combat ? "#tower" : "#channel");
  await page.screenshot({ path: dir + "/mobile.png" });
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("select,input,button")]
        .filter((el) => !el.hidden)
        .every((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.x >= 0 &&
            b.y >= 0 &&
            b.right <= innerWidth &&
            b.bottom <= innerHeight
          );
        }),
    ),
  );
  await page.click("#measure");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForSelector("#measure:enabled");
  assert.match(await page.innerText("#result"), /cancelada/);
  assert.deepEqual(errors, []);
  console.log("Câmeras, controles e layout 390×844 OK");
} finally {
  await browser?.close();
  await server.close();
}
