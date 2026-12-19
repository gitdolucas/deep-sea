import { expect, it } from "vitest";
import {
  hasCompletedTutorial,
  tutorialProgress,
  TUTORIAL_LEVELS,
} from "../src/render/tutorial-levels.js";
import { missions } from "../src/render/terrain-lab/academy-plan.js";

it("migrates a partial save by mission, without overwriting classic progress", () => {
  const saved = new Set([
    "tutorial_01_first_spark",
    "tutorial_03_bubble_narrows",
    "tutorial_05_tideheart_reach",
  ]);
  expect(hasCompletedTutorial(saved)).toBe(false);
  expect(tutorialProgress(saved).has("v2_tutorial_04_resonant_bend")).toBe(
    true,
  );
  expect(saved.size).toBe(3);
  saved.add("v2_tutorial_06_citadel_crossroads");
  expect(hasCompletedTutorial(saved)).toBe(true);
});

it("shows the scheduled attackers at each portal, including uneven groups", () => {
  expect(TUTORIAL_LEVELS.map((level) => level.document.waves.length)).toEqual([
    3, 3, 6, 10,
  ]);
  let total = 0;
  for (const [i, { document: doc }] of TUTORIAL_LEVELS.entries()) {
    expect(doc.id).toBe(missions[i].doc.id);
    expect(doc.availableDefenses).toHaveLength(Math.min(i + 1, 3));
    for (const [j, { groups }] of doc.waves.entries()) {
      const { walkers, eels, lanes, eelLanes } = missions[i].lessons[j];
      for (const [type, count, pattern] of [
        ["stoneclaw", walkers, lanes],
        ["razoreel", eels, eelLanes],
      ] as const) {
        const expected = Array.from(
          { length: count },
          (_, k) => doc.spawnPoints[pattern[k % pattern.length]].id,
        );
        const actual = groups
          .filter((g) => g.enemyType === type)
          .flatMap((g) => Array(g.count).fill(g.spawnId));
        expect(actual.sort()).toEqual(expected.sort());
        total += actual.length;
      }
    }
  }
  expect(total).toBe(954);
});
