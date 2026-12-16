/** Missions the player has won at least once, kept in localStorage. */
export const CLEARED_MISSIONS_STORAGE_KEY = "deepSeaClearedMissions";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadClearedMissions(
  storage: ReadStorage | null = defaultStorage(),
): Set<string> {
  try {
    const raw = storage?.getItem(CLEARED_MISSIONS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

export function hasClearedTrail(
  levels: readonly { id: string }[],
  cleared: ReadonlySet<string> = loadClearedMissions(),
): boolean {
  return levels.length > 0 && levels.every(({ id }) => cleared.has(id));
}

export function markMissionCleared(
  missionId: string,
  storage: WriteStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const cleared = loadClearedMissions(storage);
  if (cleared.has(missionId)) return;
  cleared.add(missionId);
  try {
    storage.setItem(CLEARED_MISSIONS_STORAGE_KEY, JSON.stringify([...cleared]));
  } catch {
    /* storage full or blocked — progress is cosmetic, ignore */
  }
}
