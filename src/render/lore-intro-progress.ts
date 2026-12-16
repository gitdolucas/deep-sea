export const LORE_INTRO_SEEN_KEY = "deepSeaLoreSeen";

export function hasSeenLoreIntro(): boolean {
  try {
    return localStorage.getItem(LORE_INTRO_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markLoreIntroSeen(): void {
  try {
    localStorage.setItem(LORE_INTRO_SEEN_KEY, "1");
  } catch {
    // Reading the lore and opening the menu still work with storage disabled.
  }
}
