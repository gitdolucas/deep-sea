import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

const server = await createServer({ server: { port: 3192, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.DEEP_SEA_AUDIT_CHROME,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("http://127.0.0.1:3192/terrain-lab.html");
  await page.waitForSelector("#mesh:not(:empty)");
  const gpu = await page.evaluate(() => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "indisponível";
  });
  console.log(browser.version(), gpu);
  for (let i = 0; i < 3; i++) {
    for (const [n, life] of [
      [2, true],
      [4, true],
      [8, true],
      [4, false],
    ]) {
      await page.click(`[data-n="${n}"]`);
      if ((await page.getAttribute("#life", "aria-pressed")) !== String(life))
        await page.click("#life");
      await page.click("#measure");
      await page.waitForSelector("#measure:enabled", { timeout: 60000 });
      const result = await page.innerText("#result");
      assert.ok(
        result.startsWith(
          `${n}× · #42 · habitat ${life ? "on" : "off"} · grade off · 1280×720`,
        ),
        result,
      );
      console.log(i + 1, result, await page.innerText("#build"));
      assert.deepEqual(errors, []);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#grid");
  assert.equal(await page.getAttribute("#grid", "aria-pressed"), "true");
  for (let i = 0; i < 10; i++) await page.click("#seed");
  assert.equal(await page.innerText("#seed"), "Semente 52");
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("button")].every((el) => {
        const box = el.getBoundingClientRect();
        return (
          box.x >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
        );
      }),
    ),
  );
  assert.deepEqual(errors, []);
  console.log("Layout 390×844 e 10 regenerações OK");
} finally {
  await browser?.close();
  await server.close();
}
