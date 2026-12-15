import type { MapDocument } from "../game/map-types.js";
import { loadClearedMissions } from "./campaign-progress.js";
import type { LevelEntry } from "./levels.js";

const maps = import.meta.glob<MapDocument>([
  "../../tutorial/01-first-spark.json",
  "../../tutorial/03-bubble-narrows.json",
  "../../tutorial/05-tideheart-reach.json",
  "../../tutorial/06-citadel-crossroads.json",
], { eager: true, import: "default" });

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
