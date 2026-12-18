export const HUD_PREFERENCES_KEY = "deepSeaHudPreferences";
export const HUD_SCALE_MIN = 90;
export const HUD_SCALE_MAX = 120;
export const HUD_SCALE_STEP = 5;

export type HudNoise = "minimal" | "balanced" | "detailed";
export type HudMotion = "system" | "reduced" | "full";
export type HudPreferences = { scale: number; noise: HudNoise; motion: HudMotion };

export const DEFAULT_HUD_PREFERENCES: Readonly<HudPreferences> = { scale: 100, noise: "balanced", motion: "system" };

export function normalizeHudPreferences(value: unknown): HudPreferences {
  const input = value && typeof value === "object" ? value as Partial<HudPreferences> : {};
  const scale = typeof input.scale === "number" && Number.isFinite(input.scale)
    ? Math.min(HUD_SCALE_MAX, Math.max(HUD_SCALE_MIN, Math.round(input.scale / HUD_SCALE_STEP) * HUD_SCALE_STEP))
    : DEFAULT_HUD_PREFERENCES.scale;
  const noise = input.noise === "minimal" || input.noise === "detailed" ? input.noise : "balanced";
  const motion = input.motion === "reduced" || input.motion === "full" ? input.motion : "system";
  return { scale, noise, motion };
}

let preferences: Readonly<HudPreferences> = DEFAULT_HUD_PREFERENCES;
let systemMotion: MediaQueryList | undefined;
const listeners = new Set<(value: Readonly<HudPreferences>) => void>();

function readSavedPreferences(): HudPreferences {
  try {
    return normalizeHudPreferences(JSON.parse(localStorage.getItem(HUD_PREFERENCES_KEY) ?? "null"));
  } catch {
    return normalizeHudPreferences(null);
  }
}

export function getHudPreferences(): Readonly<HudPreferences> {
  return preferences;
}

export function isHudMotionReduced(): boolean {
  return preferences.motion === "reduced" || (preferences.motion === "system" &&
    (systemMotion?.matches ?? (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches)));
}

function applyPreferences(): void {
  const screen = document.getElementById("gameScreen");
  if (!screen) return;
  screen.style.setProperty("--hud-scale-requested", String(preferences.scale / 100));
  screen.dataset.hudScale = String(preferences.scale);
  screen.dataset.hudLarge = String(preferences.scale > 110);
  screen.dataset.hudNoise = preferences.noise;
  screen.dataset.hudMotion = isHudMotionReduced() ? "reduced" : "full";
}

function acceptPreferences(next: HudPreferences): void {
  preferences = next;
  applyPreferences();
  for (const listener of listeners) listener(preferences);
}

/** Initialized once per page, before the first playable HUD is measured. */
export function initializeHudPreferences(): void {
  if (systemMotion) {
    applyPreferences();
    return;
  }
  systemMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  preferences = readSavedPreferences();
  applyPreferences();
  systemMotion.addEventListener("change", applyPreferences);
  window.addEventListener("storage", (event) => {
    if (event.key === HUD_PREFERENCES_KEY || event.key === null) acceptPreferences(readSavedPreferences());
  });
}

export function setHudPreferences(change: Partial<HudPreferences>): void {
  const next = normalizeHudPreferences({ ...preferences, ...change });
  if (next.scale === preferences.scale && next.noise === preferences.noise && next.motion === preferences.motion) return;
  try {
    localStorage.setItem(HUD_PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // Keep the preference usable in memory when browser storage is unavailable.
  }
  acceptPreferences(next);
}

export function resetHudPreferences(): void {
  setHudPreferences(DEFAULT_HUD_PREFERENCES);
}

export function subscribeHudPreferences(listener: (value: Readonly<HudPreferences>) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
