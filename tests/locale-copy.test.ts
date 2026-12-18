import { afterEach, describe, expect, it, vi } from "vitest";
import type { MapDocument } from "../src/game/map-types.js";

// Runtime copy is selected once when a page loads, as it is in the browser.
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("Brazilian Portuguese copy", () => {
  it("translates dynamic map errors without changing unknown values", async () => {
    vi.stubGlobal("location", { search: "?lang=pt-BR" });
    const { localizeMapIssue } = await import("../src/i18n/map-issues.js");
    expect(localizeMapIssue("Spawn 2 needs a route.")).toBe("A origem 2 precisa de uma rota.");
    expect(localizeMapIssue("Duplicate path id \"route_a\".")).toBe("ID de rota duplicado: route_a.");
    expect(localizeMapIssue("Unknown error")).toBe("Unknown error");
  });

  it("translates defense copy without changing its numbers", async () => {
    vi.stubGlobal("location", { search: "?lang=pt-BR" });
    const { localizeDefenseCopy } = await import("../src/i18n/defense-tooltip.js");
    expect(localizeDefenseCopy("Range")).toBe("Alcance");
    expect(localizeDefenseCopy("Chain: up to 3 enemies, hop radius 2 tiles")).toBe("Cadeia: até 3 inimigos, raio de salto de 2 casas");
  });

  it("localizes campaigns by map id without changing stored identifiers", async () => {
    vi.stubGlobal("location", { search: "?lang=pt-BR" });
    const { localizeCampaignMap } = await import("../src/i18n/campaign-maps.js");
    const { default: map } = await import("../data/campaign/normal/map-01-lantern-bend.json");
    const document = map as unknown as MapDocument;
    const translated = localizeCampaignMap(document, "normal");
    expect(translated.id).toBe(map.id);
    expect(translated.name).toBe("Curva da Lanterna");
    expect(localizeCampaignMap({ ...document, id: "custom" }, "normal").name).toBe(map.name);
  });
});
