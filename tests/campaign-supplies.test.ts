import { describe, expect, it, vi } from "vitest";
import { SUPPLY_CARDS } from "../src/game/supply-cards.js";
import { CampaignSupplies } from "../src/render/campaign-supplies.js";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("campaign supplies", () => {
  it("credits only improvements to a mission record, including after spending and reloading", async () => {
    const storage = memoryStorage();
    const supplies = new CampaignSupplies(storage);
    const { cost } = SUPPLY_CARDS.citadelRepair;
    expect(await supplies.recordVictory("normal-01", cost + 2)).toEqual({ banked: cost + 2, best: cost + 2, balance: cost + 2 });
    expect(await supplies.buyCard("citadelRepair")).toBe("bought");

    const reloaded = new CampaignSupplies(storage);
    expect(await reloaded.recordVictory("normal-01", cost + 1)).toEqual({ banked: 0, best: cost + 2, balance: 2 });
    expect(await reloaded.recordVictory("normal-01", cost + 2)).toEqual({ banked: 0, best: cost + 2, balance: 2 });
    expect(await reloaded.recordVictory("normal-01", cost + 6)).toEqual({ banked: 4, best: cost + 6, balance: 6 });
    expect(await reloaded.recordVictory("nightmare-01", 3)).toEqual({ banked: 3, best: 3, balance: 9 });
    expect(reloaded.getSnapshot()?.cards.get("citadelRepair")).toBe(1);
  });

  it("spends one copy only when the card can apply", async () => {
    const supplies = new CampaignSupplies(memoryStorage());
    const apply = vi.fn();
    expect(await supplies.buyCard("citadelRepair")).toBe("insufficient");
    await supplies.recordVictory("tutorial-01", SUPPLY_CARDS.citadelRepair.cost);
    expect(await supplies.buyCard("citadelRepair")).toBe("bought");
    expect(await supplies.useCard("citadelRepair", () => false, apply)).toBe(false);
    expect(await supplies.useCard("citadelRepair", () => true, apply)).toBe(true);
    expect(await supplies.useCard("citadelRepair", () => true, apply)).toBe(false);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(supplies.getSnapshot()?.balance).toBe(0);
  });

  it("reports a failed save and leaves the card effect unapplied", async () => {
    const storage = memoryStorage();
    const supplies = new CampaignSupplies(storage);
    await supplies.recordVictory("normal-01", SUPPLY_CARDS.citadelRepair.cost);
    await supplies.buyCard("citadelRepair");

    const blocked = new CampaignSupplies({ ...storage, setItem: () => { throw new Error("Storage full"); } });
    const apply = vi.fn();
    expect(await blocked.useCard("citadelRepair", () => true, apply)).toBeNull();
    expect(apply).not.toHaveBeenCalled();
    expect(supplies.getSnapshot()?.cards.get("citadelRepair")).toBe(1);
    expect(await blocked.recordVictory("normal-02", 10)).toBeNull();
    expect(supplies.getSnapshot()?.bestByMission.has("normal-02")).toBe(false);
  });
});
