import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const frames = "test-results/stoneclaw/cycle";
const media = "docs/enemies/media/stoneclaw-v2";
await mkdir(frames, { recursive: true });
await mkdir(media, { recursive: true });
const server = await createServer({ server: { port: 3194, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.DEEP_SEA_AUDIT_CHROME,
  });
  const page = await browser.newPage({
    viewport: { width: 960, height: 960 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("http://127.0.0.1:3194/stoneclaw-lab.html");
  await page.waitForFunction(() =>
    document.querySelector("#info").textContent.includes("ossos"),
  );
  await page.click("#pause");
  await page.click("#slow");
  assert.equal(await page.getAttribute("#slow", "aria-pressed"), "true");
  await page.addStyleTag({ content: "header,footer { visibility:hidden }" });
  const seek = async (frame) =>
    page.locator("#phase").evaluate(
      async (el, value) => {
        el.value = String(value);
        el.dispatchEvent(new Event("input"));
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      },
      Math.round((1000 * frame) / 24),
    );
  const capture = () =>
    page.screenshot({ clip: { x: 64, y: 168, width: 832, height: 624 } });
  let first;
  for (let i = 0; i < 24; i++) {
    await seek(i);
    const png = await page.screenshot({
      path: `${frames}/${String(i).padStart(2, "0")}.png`,
      clip: { x: 64, y: 168, width: 832, height: 624 },
    });
    if (i === 0) first = png;
    if (i === 12) assert.ok(!png.equals(first), "Walk must animate");
  }
  await seek(24);
  assert.ok((await capture()).equals(first), "Loop must be seamless");
  await page.addStyleTag({ content: "header,footer { visibility:visible }" });
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const mode of ["ramp", "map"]) {
    await page.click(`[data-view="${mode}"]`);
    await seek(8);
    if (mode === "ramp") {
      const ramp = () =>
        page.screenshot({ clip: { x: 395, y: 186, width: 490, height: 348 } });
      const swell = await ramp();
      await page.click("#swell");
      await seek(8);
      assert.ok(!(await ramp()).equals(swell), "Swell must deform the ramp");
      await page.click("#swell");
      await seek(8);
      assert.ok((await ramp()).equals(swell), "Ramp must be repeatable");
    }
    await page.screenshot({ path: `test-results/stoneclaw/${mode}.png` });
    assert.match(
      await page.innerText("#info"),
      mode === "map" ? /1 km²/ : /33°/,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-view="studio"]');
  await page.click("#pause");
  await page.waitForFunction(
    () => document.querySelector("#pause").textContent === "Pausar",
  );
  await page.screenshot({ path: "test-results/stoneclaw/mobile.png" });
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("button,input")].every((el) => {
        const b = el.getBoundingClientRect();
        return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
      }),
    ),
  );
  assert.deepEqual(errors, []);
  execFileSync(process.env.FFMPEG_BIN ?? "ffmpeg", [
    "-v",
    "error",
    "-y",
    "-framerate",
    "24",
    "-i",
    frames + "/%02d.png",
    "-c:v",
    "libx264",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    media + "/walk.mp4",
  ]);
  console.log("24 frames • seamless loop • ramp, map, mobile OK");
} finally {
  await browser?.close();
  await server.close();
}
