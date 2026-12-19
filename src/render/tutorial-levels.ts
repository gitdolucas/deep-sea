import { tr } from "../i18n/runtime.js";
import { missions } from "./terrain-lab/academy-plan.js";
import type { MapDocument } from "../game/map-types.js";
import { hasClearedTrail, loadClearedMissions } from "./campaign-progress.js";
import type { LevelEntry } from "./levels.js";

const LESSON_STORAGE_KEYS = {
  armor: "deepSeaTutorialArmorLessonSeen",
  range: "deepSeaTutorialBlindSpotSeen",
  stun: "deepSeaTutorialVibrationStunSeen",
} as const;

type TutorialLesson = keyof typeof LESSON_STORAGE_KEYS;
const seenLessons = new Set<TutorialLesson>();

export const TUTORIAL_TIDEHEART_MISSION_ID = "tutorial_05_tideheart_reach";

const briefings = [
  [
    tr("First Spark", "Primeira Faísca"),
    tr(
      "Place Arc Spine at the bend. Upgrade its core twice to stop the Stoneclaws.",
      "Posicione Arc Spine dentro da primeira curva. Melhore o núcleo duas vezes para deter os Stoneclaws.",
    ),
  ],
  [
    tr("Bubble Narrows", "Estreito das Bolhas"),
    tr(
      "Cover both routes. The Bubble Machine Gun can reach Razor Eels swimming above the lightning.",
      "Proteja as duas rotas. A Metralhadora de Bolhas alcança as Razor Eels que escapam dos raios.",
    ),
  ],
  [
    tr("Resonant Bend", "Curva Ressonante"),
    tr(
      "Stun both groups with Vibration Zone and use the extra time to clear the bend.",
      "Atordoe os dois grupos com a Zona de Vibração para ganhar tempo na curva.",
    ),
  ],
  [
    tr("Citadel Crossroads", "Encruzilhada da Cidadela"),
    tr(
      "Defend four approaches. Choose one build or upgrade per wave and time your single repair.",
      "Defenda quatro rotas. Escolha uma construção ou melhoria por onda e use seu único reparo no momento certo.",
    ),
  ],
] as const;

export const TUTORIAL_LEVELS: readonly (LevelEntry & { number: string })[] =
  missions.map(({ doc }, i) => {
    const [name, description] = briefings[i];
    const document: MapDocument = { ...doc, name, description };
    return {
      id: doc.id,
      name,
      number: String(i + 1).padStart(2, "0"),
      document,
    };
  });

// Old saves earned these slots in the same order, including Tideheart Reach
// in slot three. Keep the stored IDs intact for older builds.
const previous = [
  "tutorial_01_first_spark",
  "tutorial_03_bubble_narrows",
  TUTORIAL_TIDEHEART_MISSION_ID,
  "tutorial_06_citadel_crossroads",
];
export function tutorialProgress(saved: ReadonlySet<string>) {
  const result = new Set(saved);
  previous.forEach((id, i) => {
    if (saved.has(id)) result.add(TUTORIAL_LEVELS[i].id);
  });
  return result;
}
export function hasCompletedTutorial(
  cleared: ReadonlySet<string> = loadClearedMissions(),
): boolean {
  return hasClearedTrail(TUTORIAL_LEVELS, tutorialProgress(cleared));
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
    for (const key of Object.values(LESSON_STORAGE_KEYS))
      localStorage.removeItem(key);
  } catch {
    // In-memory lesson state remains reset.
  }
}
