import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createServer } from "vite";

const { values } = parseArgs({
  options: { draft: { type: "boolean" }, stills: { type: "boolean" }, splash: { type: "boolean" } },
});
const width = values.draft ? 540 : 1080;
const height = values.draft ? 960 : 1920;
const fps = 30;
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg";
const output = resolve("output");
const filename = values.draft ? "deep-abyss-reels-draft.mp4" : "deep-abyss-reels.mp4";
const scratch = await mkdtemp(join(tmpdir(), "deep-abyss-reels-"));

function writeSoundEffects(duration) {
  const rate = 48000;
  const samples = new Float64Array(duration * rate);
  let seed = 908312;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };

  function cue(at, seconds, sound) {
    const start = Math.floor(at * rate);
    for (let i = 0; i < Math.floor(seconds * rate) && start + i < samples.length; i++) {
      samples[start + i] += sound(i / rate);
    }
  }

  const impact = (at, strength) => cue(at, .82, (t) => {
    const envelope = Math.min(t * 500, 1) * Math.exp(-6 * t);
    return strength * envelope * (
      .82 * Math.sin(2 * Math.PI * (49 * t + 2.7 * (1 - Math.exp(-18 * t)))) +
      .27 * noise() * Math.exp(-17 * t)
    );
  });

  const whoosh = (at, seconds, strength) => cue(at, seconds, (t) => {
    const progress = t / seconds;
    const carrier = Math.sin(2 * Math.PI * (115 * t + 580 * t * t));
    return strength * Math.sin(Math.PI * progress) ** 2 * (.55 * carrier + .45 * noise());
  });

  for (const at of [0, 1.4, 2.85, 4.15, 5.35, 6.45, 7.4, 8.25, 9.12, 9.92, 10.65, 11.35, 12, 12.6, 13.1, 13.55, 14]) {
    impact(at, at === 0 || at === 14 ? .62 : .26);
  }
  for (const [at, strength] of [[.04, .48], [.24, .17], [4.99, .31], [7.45, .60], [12.31, .43], [13.86, .74]]) impact(at, strength);
  for (const [at, seconds, strength] of [[2.75, .38, .12], [4.02, .25, .1], [6.42, .92, .27], [8.12, .26, .13], [11.52, .46, .17], [13.04, .52, .21]]) {
    whoosh(at, seconds, strength);
  }

  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round(Math.tanh(samples[i]) * 28500), 44 + i * 2);
  }
  const file = join(scratch, "impacts.wav");
  return writeFile(file, wav).then(() => file);
}

let server;
let browser;
let encoder;
try {
  await mkdir(output, { recursive: true });
  server = await createServer({ server: { host: "127.0.0.1", port: 4318, strictPort: false } });
  await server.listen();
  const url = new URL("promo.html?capture", server.resolvedUrls.local[0]);
  if (values.draft) url.searchParams.set("draft", "1");
  browser = await chromium.launch({
    channel: existsSync(chromium.executablePath()) ? undefined : "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") console.error(message.text());
  });
  await page.goto(url.href);
  await page.waitForFunction(() => window.promo || false, { timeout: 60_000 });
  const duration = await page.evaluate(() => window.promo.duration);
  const capture = (frame) => page.evaluate(({ frame, fps }) => window.promo.frame(frame, fps), { frame, fps });
  const sampleFrames = [0, 24, 65, 92, 143, 206, 228, 281, 316, 368, 414, 435];

  if (values.splash) {
    const png = Buffer.from(await page.evaluate(() => window.promo.splash()), "base64");
    const name = values.draft ? "deep-abyss-splash-draft.png" : "deep-abyss-splash.png";
    await writeFile(join(output, name), png);
    console.log(join(output, name));
  } else if (values.stills) {
    for (const frame of sampleFrames) {
      const jpg = await capture(frame);
      await writeFile(join(output, `promo-still-${frame}.jpg`), Buffer.from(jpg, "base64"));
    }
  } else {
    const effects = await writeSoundEffects(duration);
    const movie = join(scratch, "reel.mp4");
    const splash = Buffer.from(await page.evaluate(() => window.promo.splash()), "base64");
    const music = resolve("public/assets/audios/background-music.mp3");
    encoder = spawn(ffmpeg, [
      "-hide_banner", "-loglevel", "warning", "-y",
      "-thread_queue_size", "64", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(fps), "-i", "pipe:0",
      "-stream_loop", "-1", "-i", music, "-i", effects,
      "-filter_complex", "[1:a]volume=0.36,afade=t=in:d=0.3,afade=t=out:st=13.82:d=0.18[m];[m][2:a]amix=inputs=2:duration=shortest:normalize=0[a]",
      "-map", "0:v", "-map", "[a]", "-t", String(duration),
      "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
      "-c:v", "libx264", "-preset", "fast", "-crf", "19",
      "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", movie,
    ], { stdio: ["pipe", "ignore", "inherit"] });
    const finished = once(encoder, "close");
    // Handle a missing executable even while the next browser frame is rendering.
    finished.catch(() => {});
    encoder.stdin.on("error", () => {});

    for (let frame = 0; frame < duration * fps; frame++) {
      const jpg = Buffer.from(await capture(frame), "base64");
      if (!encoder.stdin.write(jpg)) {
        await Promise.race([once(encoder.stdin, "drain"), finished.then(() => {
          throw new Error("FFmpeg exited before capture completed.");
        })]);
      }
      if (frame === 368) await writeFile(join(scratch, "cover.jpg"), jpg);
      if (frame % (3 * fps) === 0) console.log(`Reels ${frame / fps}/${duration} s`);
    }

    encoder.stdin.end();
    const [code] = await finished;
    if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`);
    if (errors.length) throw new Error(errors.join("\n"));
    await rename(movie, join(output, filename));
    if (!values.draft) {
      await rename(join(scratch, "cover.jpg"), join(output, "deep-abyss-reels-cover.jpg"));
      await writeFile(join(output, "deep-abyss-splash.png"), splash);
    }
    console.log(join(output, filename));
  }
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  if (encoder && encoder.exitCode === null) encoder.kill();
  await browser?.close();
  await server?.close();
  await rm(scratch, { recursive: true, force: true });
}
