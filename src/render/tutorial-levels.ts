import type { MapDocument } from "../game/map-types.js";
import { loadClearedMissions } from "./campaign-progress.js";
import type { LevelEntry } from "./levels.js";

const maps = import.meta.glob<MapDocument>("../../tutorial/[0-9][0-9]-*.json", {
  eager: true,
  import: "default",
});

export const TUTORIAL_LEVELS: readonly (LevelEntry & { number: string })[] = Object.entries(maps)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([path, document]) => {
    const filename = path.slice(path.lastIndexOf("/") + 1);
    return { id: document.id, name: document.name, document, number: filename.slice(0, 2) };
  });

export function hasCompletedTutorial(): boolean {
  const cleared = loadClearedMissions();
  return TUTORIAL_LEVELS.length > 0 && TUTORIAL_LEVELS.every(({ id }) => cleared.has(id));
}
