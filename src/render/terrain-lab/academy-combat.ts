import { gunTiers } from "./bubble-gun.js";
import { pressLevels } from "./seismic-levels.js";
import type { bubbles } from "./bubble-water.js";
import type { simulate } from "./shoal-simulation.js";
import type { Eel } from "./razor-school.js";
import type { Levels } from "./academy-plan.js";

export function arm(
  sim: ReturnType<typeof simulate>,
  water: ReturnType<typeof bubbles>,
  from: Levels,
  to: Levels,
) {
  if (sim.combat) {
    const initial = from.arc || 1;
    Object.assign(sim.combat.stage, {
      active: initial,
      to: initial,
      requested: initial,
    });
    sim.combat.select(to.arc);
  }
  if (sim.zone) {
    sim.zone.drive.reset(pressLevels[(from.press || 1) - 1]);
    sim.zone.drive.select(pressLevels[to.press - 1], 0);
  }
  water.select(gunTiers[(from.gun || 1) - 1]);
  water.reset();
  water.select(gunTiers[(to.gun || 1) - 1]);
}
export function resolved(
  time: number,
  lastSpawn: number,
  sim: ReturnType<typeof simulate>,
  eels: Eel[],
) {
  return (
    time >= lastSpawn &&
    !sim.waiting &&
    !sim.targets.some((t) => t.hp) &&
    !eels.some((e) => e.hp)
  );
}
