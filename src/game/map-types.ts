import type { DefenseSnapshot, DefenseTypeKey, EnemyTypeKey, GridPos } from "./types.js";
import type { EnemyVariantKey } from "./enemy-variants.js";
import type { TutorialObjective } from "./tutorial-objectives.js";
import type { DecorationTypeKey, LargeDecorationSize } from "./map-decorations.js";

export type { DecorationTypeKey } from "./map-decorations.js";

export type MapDifficulty = "normal" | "hard" | "nightmare";

export interface CastleDefinition {
  position: GridPos;
  hp: number;
  size: readonly [number, number];
}

export interface SpawnPointDefinition {
  id: string;
  position: GridPos;
  pathIds: readonly string[];
}

export interface PathDefinition {
  id: string;
  waypoints: readonly GridPos[];
}

/** One rectangular terrain surface. Heights are in tile units. */
export interface TerrainRegion {
  position: GridPos;
  size: GridPos;
  height: number;
  /** Height at the positive edge of the given axis. `height` is the negative edge. */
  slope?: { axis: "x" | "z"; endHeight: number };
  /** Solid rock excludes enemy routes. Its flat top accepts defenses. */
  rock?: true;
}

export interface WaveGroupDefinition {
  enemyType: EnemyTypeKey;
  variant?: EnemyVariantKey;
  armored?: boolean;
  count: number;
  spawnId: string;
  pathId: string;
  interval: number;
  delay: number;
  hpMultiplier: number;
  speedMultiplier: number;
}

export interface WaveDefinition {
  wave: number;
  prepTime: number;
  isBoss: boolean;
  /** Total kill rewards for a full clear. Defaults to the flat reward per kill. */
  shellBudget?: number;
  groups: readonly WaveGroupDefinition[];
}

export interface DecorationDefinition {
  type: DecorationTypeKey;
  position: readonly [number, number, number];
  rotation: number;
  scale: number;
  /** Side length in tiles for a large decoration. Defaults to 2. */
  size?: LargeDecorationSize;
}

/** Top-level map JSON (docs/map-schema.md); `saveState` is optional for runtime saves. */
export interface MapDocument {
  id: string;
  name: string;
  /** Mission briefing, also shown as the tip on maps with a custom armory. */
  description?: string;
  difficulty: MapDifficulty;
  /** Starting shell balance; defaults to `MVP_STARTING_SHELLS` when omitted. */
  startingShells?: number;
  /** Purchasable defenses in hotbar order. Omit for the standard armory. */
  availableDefenses?: readonly DefenseTypeKey[];
  /** Guided actions in checklist order, with the wave each action is due. */
  tutorialObjectives?: readonly TutorialObjective[];
  gridSize: readonly [number, number];
  terrain?: readonly TerrainRegion[];
  castle: CastleDefinition;
  spawnPoints: readonly SpawnPointDefinition[];
  paths: readonly PathDefinition[];
  defenses: readonly DefenseSnapshot[];
  waves: readonly WaveDefinition[];
  decorations: readonly DecorationDefinition[];
}
