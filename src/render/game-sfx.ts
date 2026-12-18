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

type CombatSfxSettings = {
  gain: number;
  voices: number;
  gap?: number;
};

const COMBAT_SFX = {
  "arc-spine-fire": { gain: 0.085, voices: 3 },
  "arc-spine-chain": { gain: 0.049, voices: 2 },
  "bubble-shotgun-fire": { gain: 0.080, voices: 3 },
  "bubble-shotgun-impact": { gain: 0.051, voices: 2, gap: 0.065 },
  "vibration-zone-pulse": { gain: 0.069, voices: 2 },
  "current-cannon-fire": { gain: 0.093, voices: 2 },
  "current-cannon-impact": { gain: 0.083, voices: 2 },
  "ink-veil-release": { gain: 0.067, voices: 2 },
  "tideheart-laser-fire": { gain: 0.081, voices: 2 },
  "armor-hit": { gain: 0.105, voices: 3, gap: 0.065 },
  "armor-break": { gain: 0.158, voices: 2 },
} satisfies Record<string, CombatSfxSettings>;

export type CombatSfxId = keyof typeof COMBAT_SFX;
const COMBAT_TAKES = ["01", "02", "03"] as const;
const COMBAT_PATHS = (Object.keys(COMBAT_SFX) as CombatSfxId[]).flatMap(id =>
  COMBAT_TAKES.map(take => combatSfxPath(id, take)),
);
const combatPlayback = new Map<CombatSfxId, { voices: number; nextTake: number; lastPlayed: number }>();
let activeCombatVoices = 0;

function combatSfxPath(id: CombatSfxId, take: (typeof COMBAT_TAKES)[number]): string {
  return `/assets/audios/combat/${id}-${take}.ogg`;
}

let audioContext: AudioContext | null = null;
const buffers = new Map<string, AudioBuffer>();
const decodePromises = new Map<string, Promise<AudioBuffer>>();
let prefetchAllPromise: Promise<void> | null = null;
let unlockRegistered = false;
let bgmStarted = false;

function getOrCreateContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  return audioContext;
}

function tryStartBackgroundMusic(): void {
  const ctx = audioContext;
  const bgmBuffer = buffers.get(BGM_PATH);
  if (!ctx || ctx.state !== "running" || bgmStarted || !bgmBuffer) return;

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

function startMusicWhenReady(): void {
  void ensureDecoded(BGM_PATH).then(tryStartBackgroundMusic, () => {});
}

function registerAudioUnlock(): void {
  if (unlockRegistered || typeof document === "undefined") return;
  unlockRegistered = true;
  const unlock = (): void => {
    void getOrCreateContext().resume().then(() => {
      document.removeEventListener("pointerup", unlock, true);
      document.removeEventListener("keydown", unlock, true);
      startMusicWhenReady();
    }, () => {});
  };
  document.addEventListener("pointerup", unlock, { capture: true, passive: true });
  document.addEventListener("keydown", unlock, true);
}

async function decodeOne(path: string): Promise<AudioBuffer> {
  const ctx = getOrCreateContext();
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`Game audio fetch failed (${path}): ${res.status}`);
  }
  return ctx.decodeAudioData(await res.arrayBuffer());
}

function ensureDecoded(path: string): Promise<AudioBuffer> {
  const cached = buffers.get(path);
  if (cached) return Promise.resolve(cached);

  let p = decodePromises.get(path);
  if (!p) {
    p = decodeOne(path)
      .then((buf) => {
        buffers.set(path, buf);
        return buf;
      })
      .finally(() => decodePromises.delete(path));
    decodePromises.set(path, p);
  }
  return p;
}

/** Decode every clip in parallel; call once from game bootstrap. */
export function prefetchGameSfx(): Promise<void> {
  registerAudioUnlock();
  startMusicWhenReady();
  if (prefetchAllPromise) return prefetchAllPromise;
  prefetchAllPromise = Promise.allSettled(
    [...Object.values(PATHS), ...COMBAT_PATHS].map(ensureDecoded),
  ).then(results => {
    if (results.some(result => result.status === "rejected")) prefetchAllPromise = null;
  });
  return prefetchAllPromise;
}

function playBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  options: { rate?: number; startAt?: number; onEnd?: () => void } = {},
): boolean {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  if (options.rate !== undefined) src.playbackRate.value = options.rate;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.connect(gain);
  gain.connect(ctx.destination);
  const disconnect = (): void => {
    src.disconnect();
    gain.disconnect();
  };
  try {
    src.start(options.startAt);
  } catch {
    disconnect();
    return false;
  }
  src.addEventListener("ended", () => {
    disconnect();
    options.onEnd?.();
  }, { once: true });
  return true;
}

function playSfx(id: SfxId, rateJitter = 0): void {
  const buffer = buffers.get(PATHS[id]);
  const ctx = audioContext;
  if (!buffer || !ctx) return;
  const play = (): void => {
    playBuffer(ctx, buffer, GAINS[id], {
      rate: rateJitter ? 1 + (Math.random() * 2 - 1) * rateJitter : undefined,
    });
  };
  if (ctx.state === "running") play();
  else if (typeof navigator !== "undefined" && navigator.userActivation?.isActive) {
    void ctx.resume().then(play, () => {});
  }
}

export function playCombatSfx(id: CombatSfxId, delaySeconds = 0, gainMultiplier = 1): boolean {
  const ctx = audioContext;
  if (!ctx || ctx.state !== "running") return false;
  // Reserve two slots for ordinary armor hits and two more for armor breaks.
  const totalLimit = id === "armor-break" ? 14 : id === "armor-hit" ? 12 : 10;
  if (activeCombatVoices >= totalLimit) return false;

  const cue: CombatSfxSettings = COMBAT_SFX[id];
  let state = combatPlayback.get(id);
  if (!state) {
    state = { voices: 0, nextTake: 0, lastPlayed: -Infinity };
    combatPlayback.set(id, state);
  }
  const startAt = ctx.currentTime + delaySeconds;
  if (state.voices >= cue.voices || (cue.gap && startAt - state.lastPlayed < cue.gap)) return false;

  for (let offset = 0; offset < COMBAT_TAKES.length; offset++) {
    const take = (state.nextTake + offset) % COMBAT_TAKES.length;
    const buffer = buffers.get(combatSfxPath(id, COMBAT_TAKES[take]!));
    if (!buffer) continue;
    const playback = state;
    if (!playBuffer(ctx, buffer, cue.gain * gainMultiplier, {
      startAt,
      onEnd: () => {
        playback.voices--;
        activeCombatVoices--;
      },
    })) return false;
    playback.voices++;
    activeCombatVoices++;
    playback.lastPlayed = startAt;
    playback.nextTake = (take + 1) % COMBAT_TAKES.length;
    return true;
  }
  return false;
}

export function playTileLandSubtle(): void {
  playSfx("tilePlacement", 0.04);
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
  playSfx("mobDie", 0.03);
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
