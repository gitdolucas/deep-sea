import { SUPPLY_CARDS, type SupplyCardId } from "../game/supply-cards.js";

export const CAMPAIGN_SUPPLIES_KEY = "deepSeaCampaignSupplies";
export const SHOP_SHELLS_PARAM = "shopShells";

type SupplyStorage = Pick<Storage, "getItem" | "setItem">;
type SupplySave = {
  balance: number;
  bestByMission: Map<string, number>;
  cards: Map<string, number>;
};

export type MissionShellReward = { banked: number; best: number; balance: number };

function defaultStorage(): SupplyStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseShopShells(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return;
  const shells = Number(value);
  return isCount(shells) ? shells : undefined;
}

export function createShopTestSupplies(shells: number): CampaignSupplies {
  const key = `${CAMPAIGN_SUPPLIES_KEY}:test:${shells}`;
  const initial = JSON.stringify({ balance: shells });
  return new CampaignSupplies({
    getItem: () => sessionStorage.getItem(key) ?? initial,
    setItem: (_, value) => sessionStorage.setItem(key, value),
  });
}

function readCounts(value: unknown): Map<string, number> {
  const counts = new Map<string, number>();
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, count] of Object.entries(value)) {
      if (isCount(count)) counts.set(key, count);
    }
  }
  return counts;
}

function readSave(storage: SupplyStorage): SupplySave {
  const raw = storage.getItem(CAMPAIGN_SUPPLIES_KEY);
  let data: Record<string, unknown> = {};
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      // An invalid save starts with an empty wallet.
    }
  }
  return {
    balance: isCount(data.balance) ? data.balance : 0,
    bestByMission: readCounts(data.bestByMission),
    cards: readCounts(data.cards),
  };
}

/** The shop wallet, mission records and inventory share one local save. */
export class CampaignSupplies {
  constructor(
    private readonly storage = defaultStorage(),
    private readonly locks: Pick<LockManager, "request"> | undefined = globalThis.window?.navigator.locks,
  ) {}

  getSnapshot(): SupplySave | null {
    try {
      return this.storage ? readSave(this.storage) : null;
    } catch {
      return null;
    }
  }

  recordVictory(missionId: string, shellsLeft: number): Promise<MissionShellReward | null> {
    return this.transact((state, save) => {
      const best = state.bestByMission.get(missionId) ?? 0;
      if (!isCount(shellsLeft)) return null;
      const banked = Math.max(0, shellsLeft - best);
      if (banked > 0) {
        state.balance += banked;
        state.bestByMission.set(missionId, shellsLeft);
        save();
      }
      return { banked, best: Math.max(best, shellsLeft), balance: state.balance };
    });
  }

  buyCard(id: SupplyCardId): Promise<"bought" | "insufficient" | null> {
    return this.transact((state, save) => {
      const { cost } = SUPPLY_CARDS[id];
      if (state.balance < cost) return "insufficient";
      state.balance -= cost;
      state.cards.set(id, (state.cards.get(id) ?? 0) + 1);
      save();
      return "bought";
    });
  }

  useCard(id: SupplyCardId, canUse: () => boolean, apply: () => void): Promise<boolean | null> {
    return this.transact((state, save) => {
      const count = state.cards.get(id) ?? 0;
      if (count === 0 || !canUse()) return false;
      state.cards.set(id, count - 1);
      save();
      apply();
      return true;
    });
  }

  private async transact<T>(change: (state: SupplySave, save: () => void) => T): Promise<T | null> {
    const storage = this.storage;
    if (!storage) return null;
    const run = () => {
      try {
        const state = readSave(storage);
        return change(state, () => {
          storage.setItem(CAMPAIGN_SUPPLIES_KEY, JSON.stringify({
            balance: state.balance,
            bestByMission: Object.fromEntries(state.bestByMission),
            cards: Object.fromEntries(state.cards),
          }));
        });
      } catch {
        return null;
      }
    };
    try {
      return this.locks ? await this.locks.request(CAMPAIGN_SUPPLIES_KEY, run) : run();
    } catch {
      return null;
    }
  }
}
