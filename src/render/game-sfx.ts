/**
 * One-shot UI/game SFX via Web Audio (shared context, decoded buffers).
 *
 * Asset map (files in `public/assets/audios/` → game moment):
 *
 * | File                 | When it plays                                              |
 * |---------------------|-------------------------------------------------------------|
 * | tile-placement.ogg  | Map intro: each grid tile lands                             |
 * | detail-open.ogg     | Placed-tower drawer opens (tap tower on map)               |
 * | detail-close.ogg    | Drawer closes (dismiss / backdrop / Esc while not placing) |
 * | placing-defense.ogg | L1 tower successfully placed on map                         |
 * | defense-upgrade.ogg | Successful upgrade from drawer                             |
 * | mob-dying.ogg       | One shot per enemy death (shell reward pop)                |
 * | wave-release.ogg   | Send wave while in prep                                     |
 * | citadel-destroyed.ogg | Match flips to lose                                      |
 * | background-music.mp3 | Ambient BGM (loops after first click/tap)                 |
 */

import type { GameOutcome } from "../game/game-session.js";

const BGM_PATH = "/assets/audios/background-music.mp3";
/** Master level for looping BGM vs one-shot SFX in `GAINS`. */
const BGM_GAIN = 0.12;

const PATHS = {
  tilePlacement: "/assets/audios/tile-placement.ogg",
  defenseDetailOpen: "/assets/audios/detail-open.ogg",
  defenseDetailClose: "/assets/audios/detail-close.ogg",
  defenseBuy: "/assets/audios/placing-defense.ogg",
  defenseUpgrade: "/assets/audios/defense-upgrade.ogg",
  mobDie: "/assets/audios/mob-dying.ogg",
  citadelDestroyed: "/assets/audios/citadel-destroyed.ogg",
  waveRelease: "/assets/audios/wave-release.ogg",
} as const;

type SfxId = keyof typeof PATHS;

const GAINS: Record<SfxId, number> = {
  tilePlacement: 0.022,
  defenseDetailOpen: 0.11,
  defenseDetailClose: 0.09,
  defenseBuy: 0.13,
  defenseUpgrade: 0.12,
  mobDie: 0.085,
  citadelDestroyed: 0.18,
  waveRelease: 0.14,
};

let audioContext: AudioContext | null = null;
const buffers: Partial<Record<SfxId, AudioBuffer>> = {};
const decodePromises: Partial<Record<SfxId, Promise<AudioBuffer>>> = {};
let prefetchAllPromise: Promise<void> | null = null;
let pointerUnlockRegistered = false;

let bgmBuffer: AudioBuffer | null = null;
let bgmDecodePromise: Promise<AudioBuffer> | null = null;
let bgmStarted = false;

function getOrCreateContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  return audioContext;
}

function tryStartBackgroundMusic(): void {
  const ctx = audioContext;
  if (!ctx || ctx.state !== "running") return;
  if (bgmStarted || !bgmBuffer) return;

  const src = ctx.createBufferSource();
  src.buffer = bgmBuffer;
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = BGM_GAIN;
  src.connect(gain);
  gain.connect(ctx.destination);
  try {
    src.start(0);
  } catch {
    return;
  }
  bgmStarted = true;
}

async function ensureBackgroundMusicDecoded(): Promise<AudioBuffer | null> {
  if (bgmBuffer) return bgmBuffer;
  if (!bgmDecodePromise) {
    bgmDecodePromise = (async () => {
      const ctx = getOrCreateContext();
      const res = await fetch(BGM_PATH);
      if (!res.ok) {
        throw new Error(`game bgm fetch failed: ${res.status}`);
      }
      const raw = await res.arrayBuffer();
      return ctx.decodeAudioData(raw.slice(0));
    })();
  }
  try {
    const buf = await bgmDecodePromise;
    bgmBuffer = buf;
    return buf;
  } catch {
    bgmDecodePromise = null;
    return null;
  }
}

function registerPointerUnlockOnce(): void {
  if (pointerUnlockRegistered) return;
  pointerUnlockRegistered = true;
  if (typeof document === "undefined") return;
  const unlock = (): void => {
    void getOrCreateContext()
      .resume()
      .then(() =>
        void ensureBackgroundMusicDecoded().then(() => {
          tryStartBackgroundMusic();
        }),
      );
  };
  document.body.addEventListener("pointerdown", unlock, {
    once: true,
    passive: true,
  });
}

async function decodeOne(id: SfxId): Promise<AudioBuffer> {
  const ctx = getOrCreateContext();
  const path = PATHS[id];
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`game sfx fetch failed (${id}): ${res.status}`);
  }
  const raw = await res.arrayBuffer();
  return ctx.decodeAudioData(raw.slice(0));
}

function ensureDecoded(id: SfxId): Promise<AudioBuffer> {
  const cached = buffers[id];
  if (cached) return Promise.resolve(cached);

  let p = decodePromises[id];
  if (!p) {
    p = decodeOne(id).then((buf) => {
      buffers[id] = buf;
      return buf;
    });
    decodePromises[id] = p;
  }
  return p;
}

/** Decode every clip in parallel; call once from game bootstrap. */
export function prefetchGameSfx(): Promise<void> {
  registerPointerUnlockOnce();
  if (prefetchAllPromise) return prefetchAllPromise;
  void ensureBackgroundMusicDecoded().catch(() => {
    /* optional track */
  });
  prefetchAllPromise = Promise.all(
    (Object.keys(PATHS) as SfxId[]).map((id) => ensureDecoded(id)),
  ).then(() => {});
  return prefetchAllPromise;
}

function playSfx(
  id: SfxId,
  opts?: { rateJitter?: number },
): void {
  const buf = buffers[id];
  if (!buf) return;

  const ctx = getOrCreateContext();
  void ctx.resume();

  const src = ctx.createBufferSource();
  src.buffer = buf;
  const jitter = opts?.rateJitter ?? 0;
  if (jitter > 0) {
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
  }

  const gain = ctx.createGain();
  gain.gain.value = GAINS[id];

  src.connect(gain);
  gain.connect(ctx.destination);
  try {
    src.start();
  } catch {
    /* suspended / invalid */
  }
}

export function playTileLandSubtle(): void {
  playSfx("tilePlacement", { rateJitter: 0.04 });
}

export function playDefenseDetailOpenSfx(): void {
  playSfx("defenseDetailOpen");
}

export function playDefenseDetailCloseSfx(): void {
  playSfx("defenseDetailClose");
}

export function playDefenseBuySfx(): void {
  playSfx("defenseBuy");
}

export function playDefenseUpgradeSfx(): void {
  playSfx("defenseUpgrade");
}

export function playMobDieSfx(): void {
  playSfx("mobDie", { rateJitter: 0.03 });
}

export function playCitadelDestroyedSfx(): void {
  playSfx("citadelDestroyed");
}

export function playWaveReleaseSfx(): void {
  playSfx("waveRelease");
}

/** Pure helper: play citadel SFX only on transition into lose. */
export function shouldPlayCitadelDestroyedSfx(
  prev: GameOutcome | null,
  next: GameOutcome,
): boolean {
  return prev === "playing" && next === "lose";
}
