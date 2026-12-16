import { gridCellKey } from "./path-cells.js";
import type { GridPos } from "./types.js";

const LARGE_DECORATION_LABELS = {
  shipwreck: "Embarcação naufragada",
  plane_wreck: "Avião naufragado",
  submarine_wreck: "Submarino naufragado",
  whale_fall: "Carcaça de baleia",
  subsea_christmas_tree: "Árvore de Natal submarina",
  coral_reef: "Recife de corais",
  sunken_treasures: "Tesouros submersos",
  sunken_barrel_cluster: "Barris afundados",
  black_garbage_bags: "Sacos pretos de lixo",
  old_bicycles: "Bicicletas velhas",
  lost_toys: "Brinquedos perdidos",
  discarded_bottles: "Garrafas descartadas",
  metal_trash_cans: "Lixeiras metálicas com tampas",
  buried_shipping_container: "Contêiner soterrado",
};

export const DECORATION_LABELS = {
  coral_branch: "Coral ramificado",
  coral_fan: "Coral-leque",
  kelp_cluster: "Algas",
  rock_small: "Rocha pequena",
  rock_large: "Rocha grande",
  shell_pile: "Pilha de conchas",
  vent_bubble: "Fonte de bolhas",
  trench_edge: "Borda de trincheira",
  anemone: "Anêmona",
  skull: "Crânio",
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
