import type { DefenseSnapshot, DefenseTypeKey, GridPos } from "./types.js";

type TutorialTarget = {
  wave: number;
  defense: DefenseTypeKey;
  position: GridPos;
};

export type TutorialObjective = TutorialTarget & (
  | { action: "build" }
  | { action: "upgrade"; level: 2 | 3 }
);

function isAt(objective: TutorialObjective, position: GridPos): boolean {
  return objective.position[0] === position[0] && objective.position[1] === position[1];
}

/** A checklist belongs to one run. Only successful defense actions earn checks. */
export class TutorialObjectives {
  private readonly completed = new Set<TutorialObjective>();

  constructor(readonly objectives: readonly TutorialObjective[]) {}

  get next(): TutorialObjective | undefined {
    return this.objectives.find((objective) => !this.isDone(objective));
  }

  get remaining(): number {
    return this.objectives.length - this.completed.size;
  }

  isDone(objective: TutorialObjective): boolean {
    return this.completed.has(objective);
  }

  due(wave: number): TutorialObjective | undefined {
    const objective = this.next;
    return objective && objective.wave <= wave ? objective : undefined;
  }

  matches(objective: TutorialObjective, type: DefenseTypeKey, position: GridPos): boolean {
    return objective.defense === type && isAt(objective, position);
  }

  record(action: TutorialObjective["action"], defense: DefenseSnapshot): void {
    const objective = this.next;
    if (!objective || objective.action !== action || !this.matches(objective, defense.type, defense.position)) return;
    if (objective.action === "upgrade" && defense.level < objective.level) return;
    this.completed.add(objective);
  }
}
