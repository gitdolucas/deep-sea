import { afterEach, describe, expect, it, vi } from "vitest";

describe("tutorial hint history", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it("remembers each shown hint across tutorial sessions", async () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
    const first = await import("../src/render/tutorial-seen-hints.js");
    expect(first.claimTutorialHint("select-upgrade")).toBe(true);
    expect(first.claimTutorialHint("select-upgrade")).toBe(false);
    expect(first.claimTutorialHint("upgrade-button")).toBe(true);
    vi.resetModules();
    const later = await import("../src/render/tutorial-seen-hints.js");
    expect(later.claimTutorialHint("select-upgrade")).toBe(false);
    expect(later.claimTutorialHint("send-wave")).toBe(true);
  });

  it("can restore guidance without erasing unrelated progress", async () => {
    const data = new Map<string, string>([["deepSeaClearedMissions", "saved"]]);
    vi.stubGlobal("localStorage", {
      get length() { return data.size; },
      key: (index: number) => [...data.keys()][index] ?? null,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
    const { claimTutorialHint, resetTutorialHints } = await import("../src/render/tutorial-seen-hints.js");
    expect(claimTutorialHint("select-upgrade")).toBe(true);
    expect(claimTutorialHint("select-upgrade")).toBe(false);
    resetTutorialHints();
    expect(data.get("deepSeaClearedMissions")).toBe("saved");
    expect(claimTutorialHint("select-upgrade")).toBe(true);
  });

  it("still remembers hints for the current session without storage", async () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    const { claimTutorialHint } = await import("../src/render/tutorial-seen-hints.js");
    expect(claimTutorialHint("select-upgrade")).toBe(true);
    expect(claimTutorialHint("select-upgrade")).toBe(false);
  });
});
