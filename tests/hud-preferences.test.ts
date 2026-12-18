import { describe, expect, it } from "vitest";
import { DEFAULT_HUD_PREFERENCES, normalizeHudPreferences } from "../src/render/hud-preferences.js";

describe("HUD preference normalization", () => {
  it("uses defaults for missing, malformed or unsupported values", () => {
    expect(normalizeHudPreferences(null)).toEqual(DEFAULT_HUD_PREFERENCES);
    expect(normalizeHudPreferences({ scale: NaN, noise: "loud", motion: false })).toEqual(DEFAULT_HUD_PREFERENCES);
  });
  it("clamps and rounds scale while retaining valid saved choices", () => {
    expect(normalizeHudPreferences({ scale: 500, noise: "minimal", motion: "reduced" })).toEqual({ scale: 120, noise: "minimal", motion: "reduced" });
    expect(normalizeHudPreferences({ scale: 60, noise: "detailed", motion: "full" })).toEqual({ scale: 90, noise: "detailed", motion: "full" });
    expect(normalizeHudPreferences({ scale: 112 })).toEqual({ scale: 110, noise: "balanced", motion: "system" });
  });
});
