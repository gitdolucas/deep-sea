import { localizeTutorialMap } from "../i18n/tutorial-maps.js";
import type { MapDocument } from "../game/map-types.js";
import { hasClearedTrail } from "./campaign-progress.js";
import type { LevelEntry } from "./levels.js";

const LESSON_STORAGE_KEYS = {
  armor: "deepSeaTutorialArmorLessonSeen",
  range: "deepSeaTutorialBlindSpotSeen",
  stun: "deepSeaTutorialVibrationStunSeen",
} as const;

type TutorialLesson = keyof typeof LESSON_STORAGE_KEYS;
const seenLessons = new Set<TutorialLesson>();

export const TUTORIAL_TIDEHEART_MISSION_ID = "tutorial_05_tideheart_reach";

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
    const localized = localizeTutorialMap(document);
    return { id: localized.id, name: localized.name, document: localized, number: filename.slice(0, 2) };
  });

// Completing the V2 course unlocks Normal without awarding classic missions.
const V2_TUTORIAL_LEVELS = [
  "v2_tutorial_01_first_spark",
  "v2_tutorial_03_bubble_narrows",
  "v2_tutorial_04_resonant_bend",
  "v2_tutorial_06_citadel_crossroads",
].map(id => ({ id }));

export function hasCompletedTutorial(cleared?: ReadonlySet<string>): boolean {
  return hasClearedTrail(TUTORIAL_LEVELS, cleared) ||
    hasClearedTrail(V2_TUTORIAL_LEVELS, cleared);
}

export function hasSeenTutorialLesson(lesson: TutorialLesson): boolean {
  if (seenLessons.has(lesson)) return true;
  try {
    return localStorage.getItem(LESSON_STORAGE_KEYS[lesson]) === "1";
  } catch {
    return false;
  }
}

export function markTutorialLessonSeen(lesson: TutorialLesson): void {
  seenLessons.add(lesson);
  try {
    localStorage.setItem(LESSON_STORAGE_KEYS[lesson], "1");
  } catch {
    // The in-memory flag also covers retries when storage is blocked.
  }
}

/** Restore the one-time combat lessons for a replay. */
export function resetTutorialLessons(): void {
  seenLessons.clear();
  try {
    for (const key of Object.values(LESSON_STORAGE_KEYS)) localStorage.removeItem(key);
  } catch {
    // In-memory lesson state remains reset.
  }
}
