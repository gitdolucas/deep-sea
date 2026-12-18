import { locale, tr } from "../i18n/runtime.js";
import type { MapDocument } from "../game/map-types.js";
import { regionHeightAt, terrainHeightAt } from "../game/map-terrain.js";
import { countEnemyVariants, type EnemyVariantCount } from "../game/enemy-variant-counts.js";
import { MVP_STARTING_SHELLS } from "../game/mvp-constants.js";
import { cellsAlongSegment, pathCellConnectionMasks } from "../game/path-cells.js";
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
  { id: "shallows", name: tr("Sunlit Shallows", "Águas Rasas Iluminadas"), numeral: "I", startDepth: 0, endDepth: 200 },
  { id: "twilight", name: tr("Twilight Reef", "Recife Crepuscular"), numeral: "II", startDepth: 200, endDepth: 1000 },
  { id: "midnight", name: tr("Midnight Trench", "Fossa da Meia-Noite"), numeral: "III", startDepth: 1000, endDepth: 4000 },
  { id: "abyss", name: tr("The Abyss", "O Abismo"), numeral: "IV", startDepth: 4000, endDepth: 8000 },
];

export interface MissionDepth {
  /** Meters below the surface, rounded to 10 m. */
  depth: number;
  zoneIndex: number;
}

/**
 * Spreads `count` missions over the selected number of starting zones
 * and places each mission evenly inside its zone's depth range.
 */
export function missionDepths(count: number, zones = DESCENT_ZONES.length): MissionDepth[] {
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
  return `${depth.toLocaleString(locale)} m`;
}

export interface MissionBriefing {
  waves: number;
  bossWaves: number;
  startingShells: number;
  citadelHp: number;
  spawnCount: number;
  pathCount: number;
  /** Total spawns per enemy variant, in order of first appearance. */
  threats: EnemyVariantCount[];
}

export function summarizeMission(doc: MapDocument): MissionBriefing {
  return {
    waves: doc.waves.length,
    bossWaves: doc.waves.filter((wave) => wave.isBoss).length,
    startingShells: doc.startingShells ?? MVP_STARTING_SHELLS,
    citadelHp: doc.castle.hp,
    spawnCount: doc.spawnPoints.length,
    pathCount: doc.paths.length,
    threats: countEnemyVariants(doc.waves.flatMap((wave) => wave.groups)),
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
  pathMasks: ReadonlyMap<string, number>;
  terrain: NonNullable<MapDocument["terrain"]>;
  paths: MapDocument["paths"];
  spawns: { x: number; z: number }[];
  castle: { x: number; y: number; w: number; h: number };
}

const [camX, camY, camZ] = MAP_CAMERA_OFFSET;
export const PREVIEW_YAW = Math.atan2(camX, camZ);
export const PREVIEW_PITCH = Math.atan2(camY, Math.hypot(camX, camZ));

/** Keep the top faces visible even when dragging all the way to the horizon. */
export function clampPreviewPitch(pitch: number): number {
  return Math.max(Math.PI / 18, Math.min(Math.PI / 2, pitch));
}

export type PreviewProjection = Pick<MapPreviewGeometry, "axes" | "verticalScale" | "viewBox">;

/** Orbit the grid center at a fixed scale, including when a diagonal faces the viewer. */
export function previewProjection(
  width: number, depth: number, yaw = PREVIEW_YAW, pitch = PREVIEW_PITCH,
): PreviewProjection {
  const elevation = clampPreviewPitch(pitch);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const downX = -rightZ * Math.sin(elevation);
  const downZ = rightX * Math.sin(elevation);
  const verticalScale = Math.cos(elevation);
  const size = Math.hypot(width, depth) + 1;
  const cx = (rightX * width + rightZ * depth) / 2;
  const cy = (downX * width + downZ * depth - verticalScale) / 2;
  return {
    axes: [rightX, downX, rightZ, downZ],
    verticalScale,
    viewBox: `${cx - size / 2} ${cy - size / 2} ${size} ${size}`,
  };
}

export function mapPreviewGeometry(doc: MapDocument): MapPreviewGeometry {
  const [w, d] = doc.gridSize;
  const pathD = doc.paths
    .filter((p) => p.waypoints.length > 0)
    .map((p) =>
      p.waypoints
        .map(([x, z], k) => `${k === 0 ? "M" : "L"}${x + 0.5} ${z + 0.5}`)
        .join(" "),
    )
    .join(" ");
  const pathMasks = pathCellConnectionMasks(doc.paths);
  const pathCellsD = [...pathMasks.keys()]
    .map((key) => `M${key.replace(",", " ")}h1v1h-1z`)
    .join(" ");
  const [cx, cz] = doc.castle.position;
  const [cw, ch] = doc.castle.size;
  return {
    width: w,
    depth: d,
    ...previewProjection(w, d),
    pathD,
    pathCellsD,
    pathMasks,
    terrain: doc.terrain ?? [],
    paths: doc.paths,
    spawns: doc.spawnPoints.map(({ position: [x, z] }) => ({ x, z })),
    castle: { x: cx, y: cz, w: cw, h: ch },
  };
}

/** Sample only the selected mission. Ramp direction and height relative to zero are independent. */
export function previewRelief(terrain: MapPreviewGeometry["terrain"]) {
  const levels = new Set([0]);
  const cells: { x: number; z: number; height: number }[] = [];
  for (const region of terrain) {
    const { position: [x0, z0], size: [width, depth], height, slope } = region;
    levels.add(height);
    if (slope) levels.add(slope.endHeight);
    for (let z = z0; z < z0 + depth; z++) {
      for (let x = x0; x < x0 + width; x++) {
        const center = regionHeightAt(region, x, z);
        if (center !== 0) cells.push({ x, z, height: center });
      }
    }
  }
  return { levels: [...levels].sort((a, b) => a - b), cells };
}

/** Compress only the rise so steps remain readable from the board camera. */
export const PREVIEW_LEVEL_HEIGHT = 0.75;

/** Project the flow line at each cell center, including ramps between sparse waypoints. */
export function reliefPathD(geo: MapPreviewGeometry): string {
  const [rightX, downX, rightZ, downZ] = geo.axes;
  const points: string[] = [];
  for (const { waypoints } of geo.paths) {
    for (let i = 1; i < waypoints.length; i++) {
      const start = waypoints[i - 1]!;
      const segment = cellsAlongSegment(start, waypoints[i]!);
      // Axis-aligned segments are returned in coordinate order.
      if (segment[0]![0] !== start[0] || segment[0]![1] !== start[1]) segment.reverse();
      for (let j = i === 1 ? 0 : 1; j < segment.length; j++) {
        const cell = segment[j]!;
        const [x, z] = [cell[0] + 0.5, cell[1] + 0.5];
        const rise = terrainHeightAt(geo.terrain, cell) * PREVIEW_LEVEL_HEIGHT * geo.verticalScale;
        points.push(`${j === 0 ? "M" : "L"}${rightX * x + rightZ * z} ${downX * x + downZ * z - rise}`);
      }
    }
  }
  return points.join(" ");
}
