import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const out = resolve("output/bubble-burst");
const scratch = await mkdtemp(join(tmpdir(), "deep-sea-burst-"));
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg";
let server, browser;
try {
  await mkdir(out, { recursive: true });
  server = await createServer({ server: { host: "127.0.0.1", port: 4319, strictPort: false } });
  await server.listen();
  browser = await chromium.launch({
    channel: existsSync(chromium.executablePath()) ? undefined : "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  for (const scenario of ["axial", "transverse"]) {
    const inputs = [];
    let fps;
    for (const mode of ["spread", "sweep"]) {
      const dir = join(scratch, scenario + "-" + mode);
      await mkdir(dir);
      const page = await browser.newPage({ viewport: { width: 640, height: 528 }, deviceScaleFactor: 1 });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.addInitScript(() => {
        let seed = 345;
        Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      });
      const url = new URL(`bubble-burst-lab.html?scenario=${scenario}&mode=${mode}&capture=1`, server.resolvedUrls.local[0]);
      await page.goto(url.href);
      await page.waitForFunction(() => Boolean(window.bubbleBurstLab), null, { timeout: 90000 });
      const info = await page.evaluate(() => ({ fps: window.bubbleBurstLab.fps, frames: window.bubbleBurstLab.totalFrames }));
      fps = info.fps;
      for (let i = 0; i < info.frames; i++) {
        const data = await page.evaluate(i => window.bubbleBurstLab.frame(i), i);
        await writeFile(join(dir, `frame-${String(i).padStart(3,"0")}.png`), Buffer.from(data, "base64"));
        if (i === 19) await writeFile(join(out, scenario + "-" + mode + "-preview.png"), Buffer.from(data, "base64"));
      }
      if (errors.length) throw new Error(errors.join("\n"));
      await page.close();
      inputs.push(join(dir, "frame-%03d.png"));
      console.log("Captured", scenario, mode);
    }
    const file = join(out, scenario === "axial" ? "fila-indiana-3d.gif" : "transversal-3d.gif");
    execFileSync(ffmpeg, [
      "-y", "-v", "error", "-framerate", String(fps), "-i", inputs[0],
      "-framerate", String(fps), "-i", inputs[1],
      "-filter_complex_threads", "1", "-filter_complex", "[0:v][1:v]hstack=inputs=2,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3",
      "-loop", "0", file,
    ], { stdio: "inherit" });
    console.log("Saved", file);
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(scratch, { recursive: true, force: true });
}
