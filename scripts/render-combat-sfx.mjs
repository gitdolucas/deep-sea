import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SAMPLE_RATE = 48_000;
const TAU = 2 * Math.PI;
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MASTER_DIR = join(ROOT, "assets/audios/combat");
const GAME_DIR = join(ROOT, "public/assets/audios/combat");
const PREVIEW = join(ROOT, "output/deep-sea-combat-sfx.mp3");
const FFMPEG = process.env.FFMPEG_BIN || "ffmpeg";
const samples = seconds => Math.round(seconds * SAMPLE_RATE);
const amplitude = db => 10 ** (db / 20);

function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

function createVoice(output, random) {
  const tuning = 0.955 + random() * 0.09;

  function layer({ at = 0, length, attack = 0.002, decay, gain }, generator) {
    const start = samples(at);
    const end = Math.min(samples(length), output.length - start);
    for (let i = 0; i < end; i++) {
      const t = i / SAMPLE_RATE;
      const envelope = Math.min(1, t / attack, (length - t) / 0.009) * Math.exp(-t / decay);
      output[start + i] += gain * envelope * generator(t, t / length);
    }
  }

  function tone({ hz, to = hz, bend = 0.02, fm = 0, fmDecay = 0.04, ratio = 1.414, ...shape }) {
    let phase = 0;
    layer(shape, t => {
      const frequency = to + (hz - to) * Math.exp(-t / bend);
      phase += frequency * tuning * TAU / SAMPLE_RATE;
      return Math.sin(phase + fm * Math.exp(-t / fmDecay) * Math.sin(phase * ratio));
    });
  }

  function noise({ hz, to = hz, q = 0.85, flutter = 0, ...shape }) {
    let delay1 = 0;
    let delay2 = 0;
    const flutterPhase = random() * TAU;
    const drift = 0.9 + random() * 0.2;
    layer(shape, (t, progress) => {
      const omega = TAU * tuning * hz * (to / hz) ** progress / SAMPLE_RATE;
      const alpha = Math.sin(omega) / (2 * q);
      const inverse = 1 / (1 + alpha);
      const breath = 1 - flutter * (0.5 + 0.5 * Math.sin(t * TAU * 37 * drift + flutterPhase));
      const input = (random() * 2 - 1) * breath;
      const filtered = input * alpha * inverse + delay1;
      delay1 = 2 * Math.cos(omega) * inverse * filtered + delay2;
      delay2 = -input * alpha * inverse - (1 - alpha) * inverse * filtered;
      return filtered;
    });
  }

  function bubble(at, hz, gain, length = 0.084) {
    tone({ at, hz: hz * 0.58, to: hz, bend: 0.007, gain, length, decay: length / 5, attack: 0.003, fm: 0.18 });
    noise({ at, hz: hz * 3, to: hz * 1.6, gain: gain * 0.44, length: length * 0.75, decay: 0.012 });
  }

  return { tone, noise, bubble, random };
}

const CUES = {
  "arc-spine-fire": {
    length: 0.206, peakDb: -5, gameGain: 0.085,
    design({ tone, noise, random }) {
      noise({ hz: 3400, to: 1550, gain: 0.86, length: 0.105, decay: 0.017, attack: 0.0007, flutter: 0.72 });
      tone({ hz: 485, to: 168, gain: 0.65, length: 0.136, decay: 0.035, fm: 1.4 });
      for (const at of [0.014, 0.031, 0.056]) {
        noise({ at: at + random() * 0.011, hz: 2800, to: 1700, gain: 0.31, length: 0.056, decay: 0.009 });
      }
    },
  },
  "arc-spine-chain": {
    length: 0.112, peakDb: -7, gameGain: 0.049,
    design({ tone, noise }) {
      noise({ hz: 4200, to: 1850, gain: 0.75, length: 0.069, decay: 0.012, attack: 0.0008 });
      tone({ hz: 730, to: 315, bend: 0.009, gain: 0.33, length: 0.080, decay: 0.023, fm: 1.2 });
    },
  },
  "bubble-shotgun-fire": {
    length: 0.244, peakDb: -5, gameGain: 0.080,
    design({ tone, noise, bubble, random }) {
      tone({ hz: 295, to: 128, bend: 0.014, gain: 0.57, length: 0.135, decay: 0.032 });
      noise({ hz: 2000, to: 840, gain: 0.62, length: 0.146, decay: 0.037, flutter: 0.35 });
      for (const [index, hz] of [320, 480, 620, 515, 790].entries()) {
        bubble(index * 0.013 + random() * 0.009, hz, 0.35 - index * 0.042);
      }
    },
  },
  "bubble-shotgun-impact": {
    length: 0.153, peakDb: -7, gameGain: 0.051,
    design({ noise, bubble, random }) {
      bubble(0, 815, 0.64, 0.076);
      bubble(0.017 + random() * 0.012, 560, 0.28, 0.063);
      bubble(0.031 + random() * 0.013, 1050, 0.19, 0.060);
      noise({ hz: 3300, to: 1650, gain: 0.40, length: 0.083, decay: 0.015 });
    },
  },
  "vibration-zone-pulse": {
    length: 0.592, peakDb: -5, gameGain: 0.069,
    design({ tone, noise }) {
      noise({ hz: 1100, to: 690, gain: 0.43, length: 0.115, decay: 0.026 });
      tone({ hz: 120, to: 97, gain: 0.64, length: 0.466, decay: 0.126, attack: 0.013 });
      tone({ hz: 226, to: 211, gain: 0.58, length: 0.460, decay: 0.138, attack: 0.008, fm: 0.4 });
      tone({ hz: 379, to: 355, gain: 0.31, length: 0.360, decay: 0.087, attack: 0.006 });
      tone({ hz: 716, gain: 0.13, length: 0.253, decay: 0.062 });
      tone({ at: 0.18, hz: 214, to: 204, gain: 0.16, length: 0.293, decay: 0.092, attack: 0.022 });
    },
  },
  "current-cannon-fire": {
    length: 0.319, peakDb: -4, gameGain: 0.093,
    design({ tone, noise }) {
      tone({ hz: 243, to: 71, bend: 0.020, gain: 0.73, length: 0.188, decay: 0.055, fm: 0.51 });
      noise({ hz: 680, to: 310, gain: 0.77, length: 0.189, decay: 0.046, attack: 0.002 });
      noise({ at: 0.011, hz: 1230, to: 3350, gain: 0.61, length: 0.193, decay: 0.053, attack: 0.012, flutter: 0.3 });
      noise({ at: 0.033, hz: 580, to: 1560, gain: 0.51, length: 0.182, decay: 0.067, attack: 0.017 });
    },
  },
  "current-cannon-impact": {
    length: 0.414, peakDb: -4, gameGain: 0.083,
    design({ tone, noise, bubble, random }) {
      tone({ hz: 185, to: 76, bend: 0.026, gain: 0.68, length: 0.219, decay: 0.057 });
      noise({ hz: 1520, to: 540, gain: 0.97, length: 0.246, decay: 0.053, flutter: 0.23 });
      noise({ at: 0.026, hz: 3700, to: 1200, gain: 0.57, length: 0.220, decay: 0.050, attack: 0.006, flutter: 0.52 });
      for (const [index, hz] of [270, 410, 310, 490].entries()) {
        bubble(0.041 + index * 0.027 + random() * 0.015, hz, 0.29 - index * 0.046, 0.12);
      }
    },
  },
  "ink-veil-release": {
    length: 0.473, peakDb: -6, gameGain: 0.067,
    design({ tone, noise, bubble, random }) {
      tone({ hz: 375, to: 148, gain: 0.37, length: 0.216, decay: 0.056, attack: 0.014, fm: 0.9 });
      noise({ hz: 685, to: 315, q: 1.55, gain: 0.89, length: 0.363, decay: 0.091, attack: 0.022, flutter: 0.62 });
      noise({ at: 0.024, hz: 1320, to: 460, gain: 0.49, length: 0.351, decay: 0.088, attack: 0.033, flutter: 0.50 });
      for (const [index, hz] of [210, 290, 245].entries()) {
        bubble(0.043 + index * 0.037 + random() * 0.015, hz, 0.24 - index * 0.042, 0.11);
      }
    },
  },
  "tideheart-laser-fire": {
    length: 0.362, peakDb: -5, gameGain: 0.081,
    design({ tone, noise }) {
      tone({ hz: 710, to: 1030, bend: 0.009, gain: 0.23, length: 0.108, decay: 0.025, fm: 0.69, ratio: 2.01 });
      tone({ hz: 1730, to: 1420, gain: 0.17, length: 0.096, decay: 0.022 });
      noise({ hz: 3420, to: 1900, gain: 0.24, length: 0.097, decay: 0.020, attack: 0.001 });
      tone({ at: 0.009, hz: 141, to: 94, bend: 0.043, gain: 0.65, length: 0.311, decay: 0.133, attack: 0.019, fm: 1.8, fmDecay: 0.18, ratio: 1 });
      tone({ at: 0.015, hz: 149, to: 99, bend: 0.049, gain: 0.42, length: 0.289, decay: 0.117, attack: 0.020, fm: 1.2, fmDecay: 0.16, ratio: 1 });
      tone({ at: 0.016, hz: 415, to: 278, bend: 0.050, gain: 0.31, length: 0.281, decay: 0.104, attack: 0.019, fm: 0.72, ratio: 1 });
      noise({ at: 0.022, hz: 1230, to: 560, q: 1.7, gain: 0.43, length: 0.275, decay: 0.095, attack: 0.016, flutter: 0.54 });
    },
  },
  "armor-hit": {
    length: 0.214, peakDb: -4, gameGain: 0.105,
    design({ tone, noise }) {
      noise({ hz: 2450, to: 1170, gain: 0.78, length: 0.085, decay: 0.013, attack: 0.0005 });
      tone({ hz: 243, to: 182, gain: 0.73, length: 0.144, decay: 0.027 });
      tone({ hz: 1180, to: 1130, gain: 0.32, length: 0.160, decay: 0.042 });
      tone({ hz: 1810, gain: 0.23, length: 0.143, decay: 0.031 });
      tone({ hz: 2720, gain: 0.13, length: 0.110, decay: 0.024 });
    },
  },
  "armor-break": {
    length: 0.479, peakDb: -3, gameGain: 0.158,
    design({ tone, noise, random }) {
      noise({ hz: 3970, to: 1430, gain: 0.94, length: 0.143, decay: 0.021, attack: 0.0006 });
      tone({ hz: 260, to: 89, bend: 0.026, gain: 0.60, length: 0.192, decay: 0.043, fm: 0.47 });
      for (const [index, hz] of [1970, 2840, 1310, 3600, 2350, 1530].entries()) {
        const at = 0.017 + index * 0.024 + random() * 0.017;
        const gain = 0.44 * 0.78 ** index;
        noise({ at, hz: hz * 1.4, to: hz * 0.75, gain, length: 0.125, decay: 0.019, attack: 0.0009 });
        tone({ at, hz, to: hz * 0.94, gain: gain * 0.58, length: 0.134, decay: 0.037 });
      }
      noise({ at: 0.073, hz: 1490, to: 490, gain: 0.48, length: 0.282, decay: 0.071, flutter: 0.65 });
    },
  },
};

function renderCue(cue, seed) {
  const dry = new Float32Array(samples(cue.length));
  cue.design(createVoice(dry, seededRandom(seed)));
  const result = new Float32Array(dry.length);
  const firstReflection = samples(0.019);
  const secondReflection = samples(0.047);
  const release = samples(0.02);
  let reflection = 0;
  let slow = 0;
  let peak = 0;
  for (let i = 0; i < dry.length; i++) {
    const room = 0.12 * (dry[i - firstReflection] ?? 0) + 0.07 * (dry[i - secondReflection] ?? 0);
    reflection += 0.13 * (room - reflection);
    const input = dry[i] + reflection;
    slow += 0.005 * (input - slow);
    result[i] = Math.tanh(0.8 * (input - slow)) * Math.min(1, (dry.length - 1 - i) / release);
    peak = Math.max(peak, Math.abs(result[i]));
  }
  const scale = amplitude(cue.peakDb) / peak;
  return result.map(value => value * scale);
}

function wav24(track) {
  const dataBytes = track.length * 3;
  const wav = Buffer.alloc(44 + dataBytes + dataBytes % 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 3, 28);
  wav.writeUInt16LE(3, 32);
  wav.writeUInt16LE(24, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < track.length; i++) {
    wav.writeIntLE(Math.round(track[i] * 0x7fffff), 44 + i * 3, 3);
  }
  return wav;
}

function encode(wav, args) {
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-i", "pipe:0", ...args], {
    input: wav,
    stdio: ["pipe", "ignore", "inherit"],
  });
}

const encoders = execFileSync(FFMPEG, ["-hide_banner", "-encoders"], { encoding: "utf8" });
for (const encoder of ["libvorbis", "libmp3lame"]) {
  if (!encoders.includes(encoder)) throw new Error(`FFmpeg needs the ${encoder} encoder.`);
}
await Promise.all([MASTER_DIR, GAME_DIR, join(ROOT, "output")].map(path => mkdir(path, { recursive: true })));

const firstTakes = new Map();
for (const [index, [name, cue]] of Object.entries(CUES).entries()) {
  for (let take = 1; take <= 3; take++) {
    const track = renderCue(cue, 0xabb155 + 101 * index + 997 * take);
    const stem = `${name}-0${take}`;
    const wav = wav24(track);
    await writeFile(join(MASTER_DIR, `${stem}.wav`), wav);
    encode(wav, ["-c:a", "libvorbis", "-q:a", "5", "-fflags", "+bitexact", join(GAME_DIR, `${stem}.ogg`)]);
    if (take === 1) firstTakes.set(name, track);
  }
}

const preview = new Float32Array(samples(8.8));
const reel = [
  [0.3, "arc-spine-fire"], [0.43, "arc-spine-chain"], [0.50, "arc-spine-chain"],
  [1.35, "bubble-shotgun-fire"], [1.58, "bubble-shotgun-impact"],
  [2.4, "vibration-zone-pulse"],
  [3.55, "current-cannon-fire"], [3.92, "current-cannon-impact"],
  [4.85, "ink-veil-release"],
  [5.95, "tideheart-laser-fire"],
  [6.95, "armor-hit"], [7.16, "armor-hit"], [7.69, "armor-break"],
];
for (const [at, name] of reel) {
  const track = firstTakes.get(name);
  const gain = 4 * CUES[name].gameGain;
  const start = samples(at);
  for (let i = 0; i < track.length; i++) preview[start + i] += track[i] * gain;
}
encode(wav24(preview), ["-c:a", "libmp3lame", "-q:a", "3", PREVIEW]);
