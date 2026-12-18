import type { WavePrepSnapshot } from "./game-session.js";
import { findWaveDefenseHint } from "./wave-defense-hint.js";

self.addEventListener("message", ({ data }: MessageEvent<WavePrepSnapshot>) => {
  self.postMessage(findWaveDefenseHint(data));
});
