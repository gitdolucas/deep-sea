import { expect, test } from "@playwright/test";
import type { MapDocument } from "../../src/game/map-types.js";

const match: MapDocument = {
  id: "combat-audio-test",
  name: "Combat audio test",
  gridSize: [13, 9],
  difficulty: "normal",
  castle: { position: [12, 4], hp: 180, size: [1, 1] },
  spawnPoints: [{ id: "eastbound", position: [0, 4], pathIds: ["lane"] }],
  paths: [{ id: "lane", waypoints: [[0, 4], [12, 4]] }],
  defenses: [
    { id: "laser", type: "tideheart_laser", position: [1, 3], level: 2, targetMode: "first" },
    { id: "arc", type: "arc_spine", position: [2, 5], level: 2, targetMode: "first" },
    { id: "bubble", type: "bubble_shotgun", position: [3, 3], level: 2, targetMode: "first" },
    { id: "gong", type: "vibration_zone", position: [3, 5], level: 2, targetMode: "first" },
    { id: "cannon", type: "current_cannon", position: [4, 3], level: 2, targetMode: "first" },
    { id: "ink", type: "ink_veil", position: [4, 5], level: 2, targetMode: "first" },
  ],
  waves: [{
    wave: 1, prepTime: 300, isBoss: false,
    groups: [
      { enemyType: "stoneclaw", armored: true, count: 16, spawnId: "eastbound", pathId: "lane",
        delay: 0, interval: 0.35, hpMultiplier: 2.6, speedMultiplier: 0.9 },
    ],
  }],
  decorations: [],
};

const combatCues = [
  "arc-spine-fire", "arc-spine-chain", "bubble-shotgun-fire", "bubble-shotgun-impact",
  "vibration-zone-pulse", "current-cannon-fire", "current-cannon-impact", "ink-veil-release",
  "tideheart-laser-fire", "armor-hit", "armor-break",
];

type AudioStart = { file: string; time: number; loop: boolean };
declare global {
  interface Window {
    combatAudioProbe: {
      starts: AudioStart[];
      peak: number;
      frames: number;
      saveRecording?: () => Promise<void>;
    };
  }
}

test("all combat cues play over the music in a live wave with headroom", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(doc => {
    localStorage.setItem("deepSeaPlaytestMap", JSON.stringify(doc));
    const probe = window.combatAudioProbe = { starts: [], peak: 0, frames: 0 } as Window["combatAudioProbe"];
    const responses = new WeakMap<ArrayBuffer, string>();
    const buffers = new WeakMap<AudioBuffer, string>();
    const arrayBuffer = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () {
      const data = await arrayBuffer.call(this);
      if (this.url.includes("/assets/audios/")) responses.set(data, this.url.split("/").at(-1)!);
      return data;
    };
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = function (data, success, error) {
      const file = responses.get(data);
      return decode.call(this, data, success, error).then(buffer => {
        if (file) buffers.set(buffer, file);
        return buffer;
      });
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      const file = this.buffer && buffers.get(this.buffer);
      const time = Math.max(when ?? 0, this.context.currentTime);
      if (file && this.context.state === "running") probe.starts.push({ file, time, loop: this.loop });
      start.call(this, when, offset, duration);
    };

    // Meter and record a copy of the actual output graph, including the looping theme.
    const connect = AudioNode.prototype.connect;
    let tap: ScriptProcessorNode | undefined;
    let stream: MediaStreamAudioDestinationNode | undefined;
    AudioNode.prototype.connect = function (this: AudioNode, destination: AudioNode | AudioParam, ...ports: number[]) {
      if (destination instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        if (!tap) {
          const ctx = this.context;
          tap = ctx.createScriptProcessor(2048, 2, 1);
          tap.onaudioprocess = ({ inputBuffer }) => {
            for (let channel = 0; channel < inputBuffer.numberOfChannels; channel++) {
              for (const sample of inputBuffer.getChannelData(channel)) {
                probe.peak = Math.max(probe.peak, Math.abs(sample));
              }
            }
            probe.frames += inputBuffer.length;
          };
          Reflect.apply(connect, tap, [destination]);
          stream = ctx.createMediaStreamDestination();
          const recording = new MediaRecorder(stream.stream, { mimeType: "audio/webm;codecs=opus" });
          const parts: Blob[] = [];
          recording.ondataavailable = ({ data }) => parts.push(data);
          recording.start();
          probe.saveRecording = () => new Promise(resolve => {
            recording.onstop = () => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(new Blob(parts, { type: recording.mimeType }));
              link.download = "combat-mix.webm";
              link.click();
              resolve();
            };
            recording.stop();
          });
        }
        Reflect.apply(connect, this, [tap]);
        Reflect.apply(connect, this, [stream]);
      }
      return Reflect.apply(connect, this, [destination, ...ports]);
    };
  }, match);

  await page.goto("/play?playtest=1");
  await expect(page.locator("#gameScreen")).toHaveAttribute("data-active-map", match.id);
  await expect(page.locator("#gameMount canvas")).toBeVisible({ timeout: 25_000 });
  const sendWave = page.locator("#sendWave");
  await sendWave.click();
  await expect(sendWave).toHaveClass(/wave-active/);
  await expect.poll(async () => {
    const starts = await page.evaluate(() => window.combatAudioProbe.starts);
    return combatCues.filter(cue => !starts.some(({ file }) => file.startsWith(`${cue}-0`)));
  }, { timeout: 25_000 }).toEqual([]);

  const mix = await page.evaluate(() => {
    const { starts, peak, frames } = window.combatAudioProbe;
    return { starts, peak, frames };
  });
  const music = mix.starts.filter(({ file }) => file === "background-music.mp3");
  expect(music).toHaveLength(1);
  expect(music[0]!.loop).toBe(true);
  const first = (prefix: string) => mix.starts.find(event => event.file.startsWith(prefix))!.time;
  expect(music[0]!.time).toBeLessThan(first("tideheart-laser-fire"));
  expect(first("arc-spine-fire")).toBeLessThan(first("arc-spine-chain"));
  expect(first("bubble-shotgun-fire")).toBeLessThan(first("bubble-shotgun-impact"));
  expect(first("current-cannon-fire")).toBeLessThan(first("current-cannon-impact"));
  expect(first("armor-hit")).toBeLessThan(first("armor-break"));
  expect(mix.frames).toBeGreaterThan(48_000);
  expect(mix.peak).toBeGreaterThan(0.06);
  expect(mix.peak).toBeLessThan(0.85);
  await testInfo.attach("mix-metrics", { body: JSON.stringify(mix, null, 2), contentType: "application/json" });
  const download = page.waitForEvent("download");
  await page.evaluate(() => window.combatAudioProbe.saveRecording!());
  const recording = testInfo.outputPath("combat-mix.webm");
  await (await download).saveAs(recording);
  await testInfo.attach("combat-mix", { path: recording, contentType: "audio/webm" });
});
