const VOICE_PATH = "/assets/audios/lore/";
const PLAYBACK_LEAD_SEC = .05;
const MAX_CLIP_WAIT_MS = 750;

export type LorePlayback = {
  durationMs: number;
  elapsedMs: () => number;
  stop: () => void;
};

export function prepareLoreNarration(files: readonly string[]) {
  if (typeof AudioContext === "undefined") return;
  const context = new AudioContext();
  const downloads = new AbortController();
  // Request playback permission during the click that begins or replays the intro.
  const ready = context.resume().catch(() => {});

  const clips = new Map(files.map((file) => [file, load(file)]));

  async function load(file: string): Promise<AudioBuffer | undefined> {
    try {
      const response = await fetch(`${VOICE_PATH}${file}`, { signal: downloads.signal });
      if (response.ok) return await context.decodeAudioData(await response.arrayBuffer());
    } catch {
      // An unavailable clip falls back to the silent typewriter.
    }
  }

  return {
    async play(file: string, signal: AbortSignal): Promise<LorePlayback | undefined> {
      if (signal.aborted) return;
      const clip = clips.get(file);
      if (!clip) return;

      let timeout: number | undefined;
      const buffer = await Promise.race([
        Promise.all([ready, clip]).then(([, decoded]) => decoded),
        new Promise<undefined>((resolve) => {
          timeout = window.setTimeout(resolve, MAX_CLIP_WAIT_MS);
        }),
      ]);
      window.clearTimeout(timeout);
      if (!buffer || signal.aborted || context.state !== "running") return;

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const startsAt = context.currentTime + PLAYBACK_LEAD_SEC;
      source.start(startsAt);

      return {
        durationMs: buffer.duration * 1000,
        elapsedMs(): number {
          const output = context.getOutputTimestamp?.();
          const time = output?.performanceTime && output.contextTime !== undefined
            ? Math.min(context.currentTime, output.contextTime + (performance.now() - output.performanceTime) / 1000)
            : context.currentTime;
          return (time - startsAt) * 1000;
        },
        stop(): void {
          source.stop();
          source.disconnect();
        },
      };
    },
    close(): void {
      downloads.abort();
      void context.close().catch(() => {});
    },
  };
}
