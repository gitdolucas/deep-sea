import { gridCellKey } from "./path-cells.js";
import type { GridPos } from "./types.js";

const LARGE_DECORATION_LABELS = {
  shipwreck: "Shipwreck",
  plane_wreck: "Plane wreck",
  submarine_wreck: "Submarine wreck",
  whale_fall: "Whale fall",
  subsea_christmas_tree: "Subsea Christmas tree",
  coral_reef: "Coral reef",
  sunken_treasures: "Sunken treasure",
  sunken_barrel_cluster: "Sunken barrels",
  black_garbage_bags: "Black trash bags",
  old_bicycles: "Old bicycles",
  lost_toys: "Lost toys",
  discarded_bottles: "Discarded bottles",
  metal_trash_cans: "Metal trash cans with lids",
  buried_shipping_container: "Buried shipping container",
};

export const DECORATION_LABELS = {
  coral_branch: "Branching coral",
  coral_fan: "Sea fan",
  kelp_cluster: "Kelp cluster",
  rock_small: "Small rock",
  rock_large: "Large rock",
  shell_pile: "Shell pile",
  vent_bubble: "Bubble vent",
  trench_edge: "Trench edge",
  anemone: "Anemone",
  skull: "Skull",
  ...LARGE_DECORATION_LABELS,
};

export type LargeDecorationTypeKey = keyof typeof LARGE_DECORATION_LABELS;
export type DecorationTypeKey = keyof typeof DECORATION_LABELS;
export type LargeDecorationSize = 2 | 3;

export function isLargeDecorationType(type: unknown): type is LargeDecorationTypeKey {
  return typeof type === "string" && Object.hasOwn(LARGE_DECORATION_LABELS, type);
}

type DecorationAnchor = {
  type: unknown;
  position: readonly [number, number, number];
  size?: unknown;
};

/** Large decorations default to 2×2. Existing props always use one tile. */
export function decorationSide({ type, size }: Omit<DecorationAnchor, "position">): 1 | LargeDecorationSize {
  if (!isLargeDecorationType(type)) return 1;
  return size === 3 ? 3 : 2;
}

export function decorationCells(decoration: DecorationAnchor): GridPos[] {
  const [x, , z] = decoration.position;
  const anchorX = Math.floor(x);
  const anchorZ = Math.floor(z);
  const side = decorationSide(decoration);
  const cells: GridPos[] = [];
  for (let dz = 0; dz < side; dz++) {
    for (let dx = 0; dx < side; dx++) {
      cells.push([anchorX + dx, anchorZ + dz]);
    }
  }
  return cells;
}

export function decorationCellKeys(decorations: readonly DecorationAnchor[]): Set<string> {
  return new Set(decorations.flatMap((decoration) =>
    decorationCells(decoration).map(([x, z]) => gridCellKey(x, z))));
}
