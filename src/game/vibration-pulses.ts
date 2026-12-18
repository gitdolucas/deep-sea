import { auraRadiusTiles, VIBRATION_ARMOR_DAMAGE, VIBRATION_PULSE } from "./combat-balance.js";
import { terrainGroundBarrier, terrainHeightAt, terrainRegionAt } from "./map-terrain.js";
import type { TerrainRegion } from "./map-types.js";
import type { DefenseSnapshot, GridPos } from "./types.js";

export type VibrationWave = {
  center: GridPos;
  radius: number;
  elevation: number;
  cycle: number;
  echo: 0 | 1;
  armorDamage: number;
  terrain?: readonly TerrainRegion[];
  /** Seconds until emission, relative to the start of the movement tick. */
  startSec: number;
};

const EPSILON = 1e-8;

export function vibrationElevationInRange(source = 0, target = 0): boolean {
  return Math.abs(source - target) <= VIBRATION_PULSE.verticalReach + EPSILON;
}

const terrainFloors = new WeakMap<readonly TerrainRegion[], readonly number[]>();

function floorHeights(terrain: readonly TerrainRegion[]): readonly number[] {
  let floors = terrainFloors.get(terrain);
  if (!floors) {
    floors = [...new Set([0, ...terrain.flatMap(region => [region.height, region.slope?.endHeight ?? region.height])])].sort((a, b) => a - b);
    terrainFloors.set(terrain, floors);
  }
  return floors;
}

/** Floor coordinates interpolate along ramps and count distinct terrain levels. */
function floorCoordinate(floors: readonly number[], height: number): number {
  const upper = floors.findIndex(floor => floor >= height);
  if (upper <= 0) return upper === 0 ? 0 : floors.length - 1;
  const lower = floors[upper - 1]!;
  return upper - 1 + (height - lower) / (floors[upper]! - lower);
}

/** Physical heights reachable from the source's floor and its adjacent floors. */
export function vibrationTerrainHeightRange(terrain: readonly TerrainRegion[], from: GridPos): readonly [number, number] {
  const floors = floorHeights(terrain);
  const source = floorCoordinate(floors, terrainHeightAt(terrain, from));
  const heightAt = (coordinate: number) => {
    const lower = Math.max(0, Math.min(floors.length - 1, Math.floor(coordinate)));
    const upper = Math.min(floors.length - 1, lower + 1);
    const fraction = Math.max(0, Math.min(1, coordinate - lower));
    return floors[lower]! + fraction * (floors[upper]! - floors[lower]!);
  };
  return [heightAt(source - VIBRATION_PULSE.verticalReach), heightAt(source + VIBRATION_PULSE.verticalReach)];
}

/** A direct tall ledge connects two floors even if intermediate heights exist elsewhere. */
export function vibrationTerrainInRange(terrain: readonly TerrainRegion[] | undefined, from: GridPos, to: GridPos): boolean {
  if (!terrain?.length) return true;
  const targetHeight = terrainHeightAt(terrain, to);
  const [min, max] = vibrationTerrainHeightRange(terrain, from);
  if (targetHeight >= min - EPSILON && targetHeight <= max + EPSILON) return true;
  if (terrainRegionAt(terrain, from)?.slope || terrainRegionAt(terrain, to)?.slope) return false;
  const sourceHeight = terrainHeightAt(terrain, from);
  const wall = terrainGroundBarrier(terrain, from, to);
  return !!wall && Math.abs(wall.lowHeight - Math.min(sourceHeight, targetHeight)) <= EPSILON &&
    Math.abs(wall.highHeight - Math.max(sourceHeight, targetHeight)) <= EPSILON;
}

export function vibrationPulseAge(elapsedSec: number): number {
  return (elapsedSec - VIBRATION_PULSE.stompSec) % VIBRATION_PULSE.cycleSec;
}

/** Wavefront arrival at a cell or enemy, shared with the floor tremor. */
export function vibrationArrivalSec(distance: number, radius: number): number {
  const { startRadius, contactMargin, travelSec } = VIBRATION_PULSE;
  return Math.max(0, distance - startRadius - contactMargin) / (radius - startRadius) * travelSec;
}

export function vibrationWavesInTick(
  defenses: readonly DefenseSnapshot[], elapsedSec: number, dt: number,
  terrain?: readonly TerrainRegion[],
): VibrationWave[] {
  const { cycleSec, stompSec, travelSec, echoDelaySec } = VIBRATION_PULSE;
  const first = Math.max(0, Math.floor((elapsedSec - stompSec) / cycleSec));
  const last = Math.floor((elapsedSec + dt - stompSec) / cycleSec);
  const waves: VibrationWave[] = [];
  for (let cycle = first; cycle <= last; cycle++) {
    for (const echo of [0, 1] as const) {
      const startSec = stompSec + cycle * cycleSec + echo * echoDelaySec - elapsedSec;
      if (startSec > dt || startSec + travelSec < 0) continue;
      for (const defense of defenses) {
        if (defense.type !== "vibration_zone") continue;
        waves.push({ center: defense.position, radius: auraRadiusTiles(defense.type, defense.level),
          elevation: defense.elevation ?? 0, cycle, echo, startSec,
          armorDamage: VIBRATION_ARMOR_DAMAGE[defense.level], terrain });
      }
    }
  }
  return waves;
}

/** Earliest intersection of a moving enemy segment with an expanding wavefront. */
export function vibrationWaveContact(
  wave: VibrationWave, from: GridPos, to: GridPos, fromSec: number, toSec: number, enemyElevation = 0,
): number | undefined {
  if (!wave.terrain?.length && !vibrationElevationInRange(wave.elevation, enemyElevation)) return;
  const { startRadius, contactMargin, travelSec } = VIBRATION_PULSE;
  const initialRadius = Math.min(wave.radius, startRadius + contactMargin);
  const speed = (wave.radius - startRadius) / travelSec;
  const start = Math.max(fromSec, wave.startSec);
  const end = Math.min(toSec, wave.startSec + vibrationArrivalSec(wave.radius, wave.radius));
  if (end < start || toSec <= fromSec || speed <= 0) return;

  const duration = toSec - fromSec;
  const vx = (to[0] - from[0]) / duration;
  const vz = (to[1] - from[1]) / duration;
  const reaches = (time: number) => vibrationTerrainInRange(wave.terrain, wave.center, [
    from[0] + vx * (time - fromSec), from[1] + vz * (time - fromSec),
  ]);
  const x = from[0] - wave.center[0] + vx * (start - fromSec);
  const z = from[1] - wave.center[1] + vz * (start - fromSec);
  const radius = initialRadius + speed * (start - wave.startSec);
  const c = x * x + z * z - radius * radius;
  // The initial disk hits immediately; afterward only contact with the moving front counts.
  if (((start === wave.startSec && c <= 0) || Math.abs(c) <= EPSILON) && reaches(start)) return start;

  const a = vx * vx + vz * vz - speed * speed;
  const b = 2 * (x * vx + z * vz - radius * speed);
  const remaining = end - start;
  if (Math.abs(a) <= EPSILON) {
    if (Math.abs(b) <= EPSILON) return;
    const t = -c / b;
    return t >= 0 && t <= remaining && reaches(start + t) ? start + t : undefined;
  }
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return;
  const root = Math.sqrt(discriminant);
  const t1 = (-b - root) / (2 * a);
  const t2 = (-b + root) / (2 * a);
  const first = Math.min(t1, t2);
  const last = Math.max(t1, t2);
  if (first >= 0 && first <= remaining && reaches(start + first)) return start + first;
  if (last >= 0 && last <= remaining && reaches(start + last)) return start + last;
}
