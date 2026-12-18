import { buildCostL1 } from "./defense-build-costs.js";
import { DefenseController } from "./defense-controller.js";
import type { TutorialObjectives } from "./tutorial-objectives.js";
import type { DefenseLevel, DefenseSnapshot, DefenseTypeKey, GridPos } from "./types.js";

export type TutorialShellReserve = { wave: number; shells: number };
type PlannedDefense = { type: DefenseTypeKey; level: DefenseLevel };
export type TutorialBudgetAction = { action: "build" | "upgrade"; defense: DefenseTypeKey; position: GridPos; level: DefenseLevel };

/** Cost of the next unfinished tutorial wave, without assuming future kill rewards. */
export function tutorialShellReserve(
  tutorial: TutorialObjectives | undefined,
  currentWave: number,
  defenses: readonly DefenseSnapshot[],
  action?: TutorialBudgetAction,
): TutorialShellReserve | undefined {
  if (!tutorial?.remaining) return;
  const objectives = tutorial.objectives.filter((objective) => !tutorial.isDone(objective));
  const wave = Math.min(...objectives.filter((objective) => objective.wave > currentWave).map((objective) => objective.wave));
  if (!Number.isFinite(wave)) return;
  const key = (position: GridPos) => `${position[0]}:${position[1]}`;
  const planned = new Map<string, PlannedDefense>(defenses.map((defense) => [key(defense.position), { type: defense.type, level: defense.level }]));
  if (action) planned.set(key(action.position), { type: action.defense, level: action.level });
  let shells = 0;
  for (const objective of objectives) {
    if (objective.wave > wave) continue;
    const position = key(objective.position);
    let defense = planned.get(position);
    if (!defense || defense.type !== objective.defense) {
      if (objective.wave === wave) shells += buildCostL1(objective.defense);
      defense = { type: objective.defense, level: 1 };
      planned.set(position, defense);
    }
    if (objective.action !== "upgrade") continue;
    while (defense.level < objective.level) {
      const cost = DefenseController.upgradeShellCost(defense.level, buildCostL1(defense.type));
      if (objective.wave === wave && cost !== null) shells += cost;
      defense.level = (defense.level + 1) as DefenseLevel;
    }
  }
  return { wave, shells };
}

/** A future required action may spend its own reserved shells, even when the balance is short. */
export function tutorialBudgetBlocked(
  balance: number, cost: number, before: TutorialShellReserve | undefined, after: TutorialShellReserve | undefined,
): boolean {
  if (!before || before.shells <= 0) return false;
  const free = Math.max(0, balance - before.shells);
  const released = Math.max(0, before.shells - (after?.shells ?? 0));
  return cost > free + released;
}
