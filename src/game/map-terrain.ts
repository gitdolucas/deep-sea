import type { TerrainRegion } from "./map-types.js";
import type { GridPos } from "./types.js";

export function terrainRegionAt(
  terrain: readonly TerrainRegion[] | undefined,
  [x, z]: GridPos,
): TerrainRegion | undefined {
  return terrain?.find(({ position: [rx, rz], size: [w, d] }) =>
    x >= rx - 0.5 && x < rx + w - 0.5 && z >= rz - 0.5 && z < rz + d - 0.5);
}

/** Sample a known surface, including its outer edges. */
export function regionHeightAt(region: TerrainRegion, x: number, z: number): number {
  if (!region.slope) return region.height;
  const axis = region.slope.axis === "x" ? 0 : 1;
  const coordinate = axis === 0 ? x : z;
  const fraction = (coordinate - region.position[axis] + 0.5) / region.size[axis];
  return region.height + (region.slope.endHeight - region.height) * fraction;
}

export function terrainHeightAt(terrain: readonly TerrainRegion[] | undefined, pos: GridPos): number {
  const region = terrainRegionAt(terrain, pos);
  return region ? regionHeightAt(region, ...pos) : 0;
}

/** Rise per tile along X and Z. Flat cells have no slope. */
export function terrainSlopeAt(terrain: readonly TerrainRegion[] | undefined, pos: GridPos): GridPos | undefined {
  const region = terrainRegionAt(terrain, pos);
  if (!region?.slope) return;
  const { axis, endHeight } = region.slope;
  const rise = endHeight - region.height;
  return axis === "x" ? [rise / region.size[0], 0] : [0, rise / region.size[1]];
}

export function terrainHeightBounds(terrain?: readonly TerrainRegion[]): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const region of terrain ?? []) {
    const endHeight = region.slope?.endHeight ?? region.height;
    min = Math.min(min, region.height, endHeight);
    max = Math.max(max, region.height, endHeight);
  }
  return { min, max };
}

function visitSegmentCells<T>(
  from: GridPos,
  to: GridPos,
  visit: (cellX: number, cellZ: number, enter: number, leave: number) => T | undefined,
): T | undefined {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const stepX = Math.sign(dx);
  const stepZ = Math.sign(dz);
  let cellX = Math.floor(from[0] + 0.5);
  let cellZ = Math.floor(from[1] + 0.5);
  const intervalX = dx === 0 ? Infinity : 1 / Math.abs(dx);
  const intervalZ = dz === 0 ? Infinity : 1 / Math.abs(dz);
  let edgeX = dx === 0 ? Infinity : (cellX + 0.5 * stepX - from[0]) / dx;
  let edgeZ = dz === 0 ? Infinity : (cellZ + 0.5 * stepZ - from[1]) / dz;
  let enter = 0;

  while (enter < 1) {
    const leave = Math.min(edgeX, edgeZ, 1);
    if (leave > enter) {
      const result = visit(cellX, cellZ, enter, leave);
      if (result !== undefined) return result;
    }
    if (edgeX === leave) {
      cellX += stepX;
      edgeX += intervalX;
    }
    if (edgeZ === leave) {
      cellZ += stepZ;
      edgeZ += intervalZ;
    }
    enter = leave;
  }
}

export interface GroundBarrier {
  fraction: number;
  position: GridPos;
  lowHeight: number;
  highHeight: number;
  /** Horizontal normal pointing into the lower side of the wall. */
  outward: GridPos;
}

/** Follow the surface along the segment until a discontinuity, including a drop-off. */
export function terrainGroundBarrier(
  terrain: readonly TerrainRegion[] | undefined,
  from: GridPos,
  to: GridPos,
): GroundBarrier | undefined {
  if (!terrain?.length) return;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  let previousHeight = terrainHeightAt(terrain, from);

  function wallAt(fraction: number, height: number): GroundBarrier | undefined {
    if (Math.abs(height - previousHeight) < 1e-7) return;
    const x = from[0] + dx * fraction;
    const z = from[1] + dz * fraction;
    const direction = height > previousHeight ? -1 : 1;
    const crossesX = dx !== 0 && Math.abs(x + 0.5 - Math.round(x + 0.5)) < 1e-7;
    return {
      fraction,
      position: [x, z],
      lowHeight: Math.min(height, previousHeight),
      highHeight: Math.max(height, previousHeight),
      outward: crossesX ? [direction * Math.sign(dx), 0] : [0, direction * Math.sign(dz)],
    };
  }

  const contact = visitSegmentCells(from, to, (cellX, cellZ, enter, leave) => {
    // Ignore cells touched only at a corner, including roundoff at diagonal crossings.
    if (leave - enter < 1e-10) return;
    const region = terrainRegionAt(terrain, [cellX, cellZ]);
    const surfaceAt = (t: number) => region
      ? regionHeightAt(region, from[0] + dx * t, from[1] + dz * t)
      : 0;
    const wall = wallAt(enter, surfaceAt(enter));
    previousHeight = surfaceAt(leave);
    return wall;
  });
  return contact ?? wallAt(1, terrainHeightAt(terrain, to));
}

/** First terrain contact along a straight path or an arc raised by arcLift × t × (1 − t). */
export function terrainImpactFraction(
  terrain: readonly TerrainRegion[],
  from: GridPos,
  fromY: number,
  to: GridPos,
  toY: number,
  arcLift = 0,
): number | undefined {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const dy = toY - fromY;
  const flightHeight = (t: number) => fromY + t * dy + arcLift * t * (1 - t);
  const impact = visitSegmentCells(from, to, (cellX, cellZ, enter, leave) => {
    // Visit implicit sea floor too: a beam leaving a trench can hit a height-zero bank.
    const region = terrainRegionAt(terrain, [cellX, cellZ]);
    const surfaceAt = (t: number) => region
      ? regionHeightAt(region, from[0] + t * dx, from[1] + t * dz)
      : 0;
    const entryDepth = surfaceAt(enter) - flightHeight(enter);
    if (entryDepth > 0) return enter;
    const exitDepth = surfaceAt(leave) - flightHeight(leave);
    // A descending arc and a linear surface can cross once after entering above it.
    if (exitDepth > 0) {
      if (arcLift === 0) return enter - entryDepth * (leave - enter) / (exitDepth - entryDepth);
      let clear = enter;
      let solid = leave;
      for (let i = 0; i < 24; i++) {
        const middle = (clear + solid) / 2;
        if (surfaceAt(middle) > flightHeight(middle)) solid = middle;
        else clear = middle;
      }
      return solid;
    }
  });

  return impact ?? (terrainHeightAt(terrain, to) > toY ? 1 : undefined);
}

export function terrainBlocksSegment(
  terrain: readonly TerrainRegion[],
  from: GridPos,
  fromY: number,
  to: GridPos,
  toY: number,
): boolean {
  return terrainImpactFraction(terrain, from, fromY, to, toY) !== undefined;
}
