const seenHints = new Set<string>();
const STORAGE_PREFIX = "deepSeaTutorialHint.";

/** Returns true the first time this guidance is shown, including across tutorial missions. */
export function claimTutorialHint(key: string): boolean {
  let seen = seenHints.has(key);
  try {
    seen ||= localStorage.getItem(STORAGE_PREFIX + key) === "1";
    localStorage.setItem(STORAGE_PREFIX + key, "1");
  } catch {
    // Keep the current session usable when persistent storage is unavailable.
  }
  seenHints.add(key);
  return !seen;
}

/** Restore text guidance on the next appearance, including when storage is unavailable. */
export function resetTutorialHints(): void {
  seenHints.clear();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // In-memory guidance remains reset.
  }
}
