import type { Page } from "@playwright/test";
import firstSpark from "../../tutorial/01-first-spark.json" with { type: "json" };
import splitCurrent from "../../tutorial/02-split-current.json" with { type: "json" };
import bubbleNarrows from "../../tutorial/03-bubble-narrows.json" with { type: "json" };
import resonantBend from "../../tutorial/04-resonant-bend.json" with { type: "json" };
import tideheartReach from "../../tutorial/05-tideheart-reach.json" with { type: "json" };
import citadelCrossroads from "../../tutorial/06-citadel-crossroads.json" with { type: "json" };

export const tutorialMissionIds = [
  firstSpark, splitCurrent, bubbleNarrows, resonantBend, tideheartReach, citadelCrossroads,
].map(({ id }) => id);

export async function seedTutorialProgress(page: Page, cleared = tutorialMissionIds): Promise<void> {
  await page.addInitScript((complete) => {
    const key = "deepSeaClearedMissions";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(complete));
  }, cleared);
}
