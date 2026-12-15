import type { MapDocument } from "../game/map-types.js";
import { loadClearedMissions } from "./campaign-progress.js";
import type { LevelEntry } from "./levels.js";

const ARMOR_LESSON_STORAGE_KEY = "deepSeaTutorialArmorLessonSeen";
let armorLessonSeen = false;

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

export function hasSeenTutorialArmorLesson(): boolean {
  try {
    return armorLessonSeen || localStorage.getItem(ARMOR_LESSON_STORAGE_KEY) === "1";
  } catch {
    return armorLessonSeen;
  }
}

export function markTutorialArmorLessonSeen(): void {
  armorLessonSeen = true;
  try {
    localStorage.setItem(ARMOR_LESSON_STORAGE_KEY, "1");
  } catch {
    // The in-memory flag also covers retries when storage is blocked.
  }
}
