import type { MapDocument } from "../game/map-types.js";
import type { EnemyTypeKey } from "../game/types.js";
import { MVP_STARTING_SHELLS } from "../game/mvp-constants.js";
import { pathCellKeySetUnion } from "../game/path-cells.js";
import { MAP_CAMERA_OFFSET } from "./constants.js";

/** Depth bands shown along the Descent trail (flavor only — not gameplay data). */
export interface DescentZone {
  id: "shallows" | "twilight" | "midnight" | "abyss";
  name: string;
  numeral: string;
  startDepth: number;
  endDepth: number;
}

export const DESCENT_ZONES: readonly DescentZone[] = [
  { id: "shallows", name: "Sunlit Shallows", numeral: "I", startDepth: 0, endDepth: 200 },
  { id: "twilight", name: "Twilight Reef", numeral: "II", startDepth: 200, endDepth: 1000 },
  { id: "midnight", name: "Midnight Trench", numeral: "III", startDepth: 1000, endDepth: 4000 },
  { id: "abyss", name: "The Abyss", numeral: "IV", startDepth: 4000, endDepth: 8000 },
];

export interface MissionDepth {
  /** Meters below the surface, rounded to 10 m. */
  depth: number;
  zoneIndex: number;
}

/**
 * Spreads `count` missions over the four zones in order (roughly a quarter each)
 * and places each mission evenly inside its zone's depth range.
 */
export function missionDepths(count: number): MissionDepth[] {
  const zones = DESCENT_ZONES.length;
  const zoneOf = (i: number): number =>
    Math.min(zones - 1, Math.floor((i * zones) / Math.max(1, count)));
  const perZone = new Array<number>(zones).fill(0);
  for (let i = 0; i < count; i++) perZone[zoneOf(i)]++;
  const seen = new Array<number>(zones).fill(0);
  const out: MissionDepth[] = [];
  for (let i = 0; i < count; i++) {
    const zi = zoneOf(i);
    const zone = DESCENT_ZONES[zi]!;
    const t = (seen[zi]! + 0.5) / perZone[zi]!;
    seen[zi]!++;
    const raw = zone.startDepth + (zone.endDepth - zone.startDepth) * t;
    out.push({ depth: Math.round(raw / 10) * 10, zoneIndex: zi });
  }
  return out;
}

export function zoneForDepth(depth: number): DescentZone {
  for (let i = DESCENT_ZONES.length - 1; i >= 0; i--) {
    const z = DESCENT_ZONES[i]!;
    if (depth >= z.startDepth) return z;
  }
  return DESCENT_ZONES[0]!;
}

/** Depth at a fractional mission index (0 = first mission), clamped to the trail. */
export function depthAtMissionIndex(
  depths: readonly MissionDepth[],
  f: number,
): number {
  if (depths.length === 0) return 0;
  if (f <= 0) return Math.round(depths[0]!.depth * Math.max(0, 1 + f));
  const last = depths.length - 1;
  if (f >= last) return depths[last]!.depth;
  const i = Math.floor(f);
  const t = f - i;
  return Math.round(depths[i]!.depth + (depths[i + 1]!.depth - depths[i]!.depth) * t);
}

export function formatDepth(depth: number): string {
  return `${depth.toLocaleString("en-US")} m`;
}

export interface MissionThreat {
  type: EnemyTypeKey;
  count: number;
}

export interface MissionBriefing {
  waves: number;
  bossWaves: number;
  startingShells: number;
  citadelHp: number;
  spawnCount: number;
  pathCount: number;
  /** Total spawns per enemy type, in order of first appearance. */
  threats: MissionThreat[];
}

export function summarizeMission(doc: MapDocument): MissionBriefing {
  const totals = new Map<EnemyTypeKey, number>();
  let bossWaves = 0;
  for (const wave of doc.waves) {
    if (wave.isBoss) bossWaves++;
    for (const g of wave.groups) {
      totals.set(g.enemyType, (totals.get(g.enemyType) ?? 0) + g.count);
    }
  }
  return {
    waves: doc.waves.length,
    bossWaves,
    startingShells: doc.startingShells ?? MVP_STARTING_SHELLS,
    citadelHp: doc.castle.hp,
    spawnCount: doc.spawnPoints.length,
    pathCount: doc.paths.length,
    threats: [...totals].map(([type, count]) => ({ type, count })),
  };
}

export interface MapPreviewGeometry {
  width: number;
  depth: number;
  viewBox: string;
  /** Orthographic projection from the board camera, with one SVG unit per world unit. */
  axes: readonly [rightX: number, downX: number, rightZ: number, downZ: number];
  verticalScale: number;
  /** One sub-path per route, through cell centers in travel order. */
  pathD: string;
  pathCellsD: string;
  spawns: { x: number; z: number }[];
  castle: { x: number; y: number; w: number; h: number };
}

export function mapPreviewGeometry(doc: MapDocument): MapPreviewGeometry {
  const [w, d] = doc.gridSize;
  const [camX, camY, camZ] = MAP_CAMERA_OFFSET;
  const groundLength = Math.hypot(camX, camZ);
  const cameraLength = Math.hypot(camX, camY, camZ);
  const rightX = camZ / groundLength;
  const rightZ = -camX / groundLength;
  const downX = (camX / groundLength) * (camY / cameraLength);
  const downZ = (camZ / groundLength) * (camY / cameraLength);
  const verticalScale = groundLength / cameraLength;
  const pathD = doc.paths
    .filter((p) => p.waypoints.length > 0)
    .map((p) =>
      p.waypoints
        .map(([x, z], k) => `${k === 0 ? "M" : "L"}${x + 0.5} ${z + 0.5}`)
        .join(" "),
    )
    .join(" ");
  const pathCellsD = [...pathCellKeySetUnion(doc.paths)]
    .map((key) => `M${key.replace(",", " ")}h1v1h-1z`)
    .join(" ");
  const [cx, cz] = doc.castle.position;
  const [cw, ch] = doc.castle.size;
  const pad = 0.9;
  const top = -2 * verticalScale - pad;
  return {
    width: w,
    depth: d,
    viewBox: `${rightZ * d - pad} ${top} ${rightX * w - rightZ * d + pad * 2} ${downX * w + downZ * d - top + pad + verticalScale}`,
    axes: [rightX, downX, rightZ, downZ],
    verticalScale,
    pathD,
    pathCellsD,
    spawns: doc.spawnPoints.map(({ position: [x, z] }) => ({ x, z })),
    castle: { x: cx, y: cz, w: cw, h: ch },
  };
}
