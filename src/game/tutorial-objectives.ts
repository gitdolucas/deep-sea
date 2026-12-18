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
    // Area spells can satisfy several upgrade objectives at once, including later ones.
    if (action === "upgrade") {
      for (const objective of this.objectives) {
        if (objective.action === "upgrade" && this.matches(objective, defense.type, defense.position) &&
            defense.level >= objective.level) this.completed.add(objective);
      }
      return;
    }
    // A player may place the right tower before its guided wave begins.
    for (const objective of this.objectives) {
      if (objective.action === "build" && !this.isDone(objective) && this.matches(objective, defense.type, defense.position)) {
        this.completed.add(objective);
        break;
      }
    }
  }
}
