import type {
  CastleDefinition,
  DecorationDefinition,
  MapDifficulty,
  MapDocument,
  PathDefinition,
  SpawnPointDefinition,
  TerrainRegion,
  WaveDefinition,
} from "./map-types.js";
import { gridCellKey, pathCellKeySetUnion } from "./path-cells.js";
import { decorationCellKeys } from "./map-decorations.js";
import { terrainRegionAt } from "./map-terrain.js";
import type {
  DefenseLevel,
  DefenseSnapshot,
  GridPos,
  TargetMode,
} from "./types.js";

function cloneDefense(d: DefenseSnapshot): DefenseSnapshot {
  return {
    ...d,
    position: [d.position[0], d.position[1]],
  };
}

/** All grid cells covered by the citadel footprint (origin = front-left of `castle.position`). */
function castleOccupiedCellKeys(castle: CastleDefinition): Set<string> {
  const set = new Set<string>();
  const [cx, cz] = castle.position;
  const [cw, ch] = castle.size;
  for (let x = cx; x < cx + cw; x++) {
    for (let z = cz; z < cz + ch; z++) {
      set.add(gridCellKey(x, z));
    }
  }
  return set;
}

export type TowerTileBlockReason = "outside" | "route" | "decoration" | "citadel" | "slope";

/**
 * Level layout + wave data from map JSON. Defenses are mutable runtime state;
 * geometry, paths, and waves are treated as fixed for the map.
 */
export class MapController {
  readonly id: string;
  readonly name: string;
  readonly difficulty: MapDifficulty;
  readonly gridSize: readonly [number, number];
  readonly castle: CastleDefinition;
  readonly terrain: readonly TerrainRegion[] | undefined;

  private readonly spawnPoints: readonly SpawnPointDefinition[];
  private readonly pathsById: ReadonlyMap<string, PathDefinition>;
  /** Grid cells occupied by enemy paths; towers may not be built here. */
  private readonly pathOccupiedCellKeys: ReadonlySet<string>;
  /** Grid cells with a decoration; towers may not be built here. */
  private readonly decorationOccupiedCellKeys: ReadonlySet<string>;
  /** Citadel footprint; towers may not be built here. */
  private readonly castleOccupiedCellKeys: ReadonlySet<string>;
  private defenses: DefenseSnapshot[];
  private readonly waves: readonly WaveDefinition[];
  private readonly decorations: readonly DecorationDefinition[];

  constructor(doc: MapDocument) {
    this.id = doc.id;
    this.name = doc.name;
    this.difficulty = doc.difficulty;
    this.gridSize = doc.gridSize;
    this.castle = doc.castle;
    this.terrain = doc.terrain;
    this.spawnPoints = doc.spawnPoints;
    this.pathsById = new Map(doc.paths.map((p) => [p.id, p]));
    this.pathOccupiedCellKeys = pathCellKeySetUnion(doc.paths);
    this.decorationOccupiedCellKeys = decorationCellKeys(doc.decorations);
    this.castleOccupiedCellKeys = castleOccupiedCellKeys(doc.castle);
    this.defenses = doc.defenses.map(cloneDefense);
    this.waves = doc.waves;
    this.decorations = doc.decorations;
  }

  getSpawnPoints(): readonly SpawnPointDefinition[] {
    return this.spawnPoints;
  }

  getSpawnPoint(id: string): SpawnPointDefinition | undefined {
    return this.spawnPoints.find((s) => s.id === id);
  }

  getPath(pathId: string): PathDefinition | undefined {
    return this.pathsById.get(pathId);
  }

  getPathWaypoints(pathId: string): readonly GridPos[] | undefined {
    return this.pathsById.get(pathId)?.waypoints;
  }

  getDefenses(): readonly DefenseSnapshot[] {
    return this.defenses;
  }

  getWaves(): readonly WaveDefinition[] {
    return this.waves;
  }

  getWaveIndex(waveNumber: number): number {
    return this.waves.findIndex((w) => w.wave === waveNumber);
  }

  getDecorations(): readonly DecorationDefinition[] {
    return this.decorations;
  }

  positionInBounds(pos: GridPos): boolean {
    const [gw, gd] = this.gridSize;
    const x = pos[0];
    const z = pos[1];
    return x >= 0 && z >= 0 && x < gw && z < gd;
  }

  /**
   * Checks the map's static placement rules (`docs/map-schema.md` — tower placement).
   */
  isLegalTowerTile(pos: GridPos): boolean {
    return this.getTowerTileBlockReason(pos) === null;
  }

  getTowerTileBlockReason(pos: GridPos): TowerTileBlockReason | null {
    if (!this.positionInBounds(pos)) return "outside";
    const key = this.posKeyFromGrid(pos);
    if (this.pathOccupiedCellKeys.has(key)) return "route";
    if (this.decorationOccupiedCellKeys.has(key)) return "decoration";
    if (this.castleOccupiedCellKeys.has(key)) return "citadel";
    return terrainRegionAt(this.terrain, pos)?.slope ? "slope" : null;
  }

  getDefenseAt(pos: GridPos): DefenseSnapshot | undefined {
    return this.defenses.find((d) => this.positionsEqual(d.position, pos));
  }

  /**
   * Places a tower if the tile is a legal placement and not already occupied.
   */
  placeDefense(snapshot: DefenseSnapshot): boolean {
    if (!this.isLegalTowerTile(snapshot.position)) return false;
    if (this.getDefenseAt(snapshot.position) !== undefined) return false;
    this.defenses.push(cloneDefense(snapshot));
    return true;
  }

  removeDefense(defenseId: string): boolean {
    const i = this.defenses.findIndex((d) => d.id === defenseId);
    if (i < 0) return false;
    this.defenses.splice(i, 1);
    return true;
  }

  /**
   * Increments defense tier (1→2→3) in place. Does nothing if missing or already L3.
   */
  tryIncrementDefenseLevel(defenseId: string): boolean {
    const d = this.defenses.find((x) => x.id === defenseId);
    if (!d || d.level >= 3) return false;
    const next = (d.level + 1) as DefenseLevel;
    d.level = next;
    return true;
  }

  /** Decrements defense tier (3→2→1) in place. Does nothing if missing or already L1. */
  tryDecrementDefenseLevel(defenseId: string): boolean {
    const d = this.defenses.find((x) => x.id === defenseId);
    if (!d || d.level <= 1) return false;
    d.level = (d.level - 1) as DefenseLevel;
    return true;
  }

  /**
   * Moves an existing defense to another legal empty tile.
   */
  tryMoveDefenseTo(defenseId: string, newPos: GridPos): boolean {
    const d = this.defenses.find((x) => x.id === defenseId);
    if (!d) return false;
    if (this.positionsEqual(d.position, newPos)) return false;
    if (!this.isLegalTowerTile(newPos)) return false;
    if (this.getDefenseAt(newPos) !== undefined) return false;
    d.position = [newPos[0], newPos[1]];
    return true;
  }

  trySetDefenseTargetMode(defenseId: string, mode: TargetMode): boolean {
    const d = this.defenses.find((x) => x.id === defenseId);
    if (!d) return false;
    d.targetMode = mode;
    return true;
  }

  /** Serializable defenses list for save/export. */
  snapshotDefenses(): DefenseSnapshot[] {
    return this.defenses.map(cloneDefense);
  }

  private posKeyFromGrid(pos: GridPos): string {
    return `${pos[0]},${pos[1]}`;
  }

  private positionsEqual(a: GridPos, b: GridPos): boolean {
    return a[0] === b[0] && a[1] === b[1];
  }
}
