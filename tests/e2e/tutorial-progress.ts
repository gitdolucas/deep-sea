import type { Page } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import bubbleNarrows from "../../tutorial/03-bubble-narrows.json" with { type: "json" };
import tideheartReach from "../../tutorial/05-tideheart-reach.json" with { type: "json" };
import citadelCrossroads from "../../tutorial/06-citadel-crossroads.json" with { type: "json" };
import normalBuilds from "../fixtures/normal-builds.json" with { type: "json" };
import hardBuilds from "../fixtures/hard-builds.json" with { type: "json" };

export const tutorialMissionIds = [
  firstSpark, bubbleNarrows, tideheartReach, citadelCrossroads,
].map(({ id }) => id);

export const normalMissionIds = Object.keys(normalBuilds);
export const hardMissionIds = Object.keys(hardBuilds);

export async function seedTutorialProgress(page: Page, cleared = tutorialMissionIds): Promise<void> {
  await page.addInitScript((complete) => {
    const key = "deepSeaClearedMissions";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(complete));
  }, cleared);
}

export async function seedHardProgress(page: Page): Promise<void> {
  await page.addInitScript((complete) => {
    const key = "deepSeaClearedMissions";
    const cleared = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    localStorage.setItem(key, JSON.stringify([...new Set([...cleared, ...complete])]));
  }, [...tutorialMissionIds, ...normalMissionIds, ...hardMissionIds]);
}
