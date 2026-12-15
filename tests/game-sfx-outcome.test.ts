import { describe, expect, it } from "vitest";
import { shouldPlayCitadelDestroyedSfx } from "../src/render/game-sfx.js";

describe("shouldPlayCitadelDestroyedSfx", () => {
  it("is true only when transitioning from playing to lose", () => {
    expect(shouldPlayCitadelDestroyedSfx(null, "playing")).toBe(false);
    expect(shouldPlayCitadelDestroyedSfx(null, "lose")).toBe(false);
    expect(shouldPlayCitadelDestroyedSfx("playing", "lose")).toBe(true);
    expect(shouldPlayCitadelDestroyedSfx("playing", "playing")).toBe(false);
    expect(shouldPlayCitadelDestroyedSfx("playing", "win")).toBe(false);
    expect(shouldPlayCitadelDestroyedSfx("lose", "lose")).toBe(false);
    expect(shouldPlayCitadelDestroyedSfx("win", "lose")).toBe(false);
  });
});
