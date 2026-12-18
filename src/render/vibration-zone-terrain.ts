import * as THREE from "three";
import { regionHeightAt, terrainRegionAt, type GroundBarrier } from "../game/map-terrain.js";
import type { TerrainRegion } from "../game/map-types.js";
import type { GridPos } from "../game/types.js";
import { vibrationTerrainHeightRange, vibrationTerrainInRange } from "../game/vibration-pulses.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { VIBRATION_RIPPLE, VIBRATION_TILE_SHAKE } from "./constants.js";

const WAVE_LIFT = MAP_TILE_SURFACE_Y + VIBRATION_TILE_SHAKE.amplitude + VIBRATION_RIPPLE.floorClearance;
const RAYS = 64;
const TAU = 2 * Math.PI;
const MAX_CHIPS = 256;

export interface WaveWallHit {
  barrier: GroundBarrier;
  angle: number;
  distance: number;
}

function clipPolygon(polygon: readonly GridPos[], axis: 0 | 1, edge: number, sign: number): GridPos[] {
  const clipped: GridPos[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const aInside = sign * (a[axis] - edge) >= 0;
    const bInside = sign * (b[axis] - edge) >= 0;
    if (aInside) clipped.push(a);
    if (aInside !== bInside) {
      const t = (edge - a[axis]) / (b[axis] - a[axis]);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return clipped;
}

/** Clip a sloped tile to the same floor band used for combat contacts. */
function clipHeight(polygon: readonly GridPos[], region: TerrainRegion, height: number, sign: number): GridPos[] {
  const clipped: GridPos[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const ah = regionHeightAt(region, ...a) - height;
    const bh = regionHeightAt(region, ...b) - height;
    const aInside = sign * ah >= 0;
    const bInside = sign * bh >= 0;
    if (aInside) clipped.push(a);
    if (aInside !== bInside) {
      const t = ah / (ah - bh);
      clipped.push([THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)]);
    }
  }
  return clipped;
}

/** Ground coverage and wall faces share the engine's floor reach. */
export function buildVibrationWaveSurface(
  terrain: readonly TerrainRegion[], from: GridPos, radius: number, includeWalls = true,
): { geometry: THREE.BufferGeometry; wallHits: WaveWallHit[] } {
  const [x, z] = from;
  const [minHeight, maxHeight] = vibrationTerrainHeightRange(terrain, from);
  const disk: GridPos[] = Array.from({ length: RAYS }, (_, i) => {
    const angle = i * TAU / RAYS;
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
  });
  const minX = Math.floor(x - radius + 0.5);
  const maxX = Math.floor(x + radius + 0.5);
  const minZ = Math.floor(z - radius + 0.5);
  const maxZ = Math.floor(z + radius + 0.5);
  const vertices: number[] = [];
  const wallHits: WaveWallHit[] = [];
  for (let tx = minX; tx <= maxX; tx++) {
    for (let tz = minZ; tz <= maxZ; tz++) {
      const tile: GridPos = [tx, tz];
      const region = terrainRegionAt(terrain, tile);
      let polygon = clipPolygon(disk, 0, tx - 0.5, 1);
      polygon = clipPolygon(polygon, 0, tx + 0.5, -1);
      polygon = clipPolygon(polygon, 1, tz - 0.5, 1);
      polygon = clipPolygon(polygon, 1, tz + 0.5, -1);
      if (region?.slope) {
        polygon = clipHeight(polygon, region, minHeight, 1);
        polygon = clipHeight(polygon, region, maxHeight, -1);
      } else if (!vibrationTerrainInRange(terrain, from, tile)) {
        continue;
      }
      for (let j = 1; j < polygon.length - 1; j++) {
        for (const [px, pz] of [polygon[0]!, polygon[j]!, polygon[j + 1]!]) {
          const height = region ? regionHeightAt(region, px, pz) : 0;
          vertices.push(px - x, height + WAVE_LIFT, pz - z);
        }
      }
    }
  }

  if (includeWalls) {
    // Sample each exposed edge once, retaining particles and the ring on both sides of a cliff.
    for (let tx = minX - 1; tx <= maxX; tx++) {
      for (let tz = minZ - 1; tz <= maxZ; tz++) {
        for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
          const a: GridPos = [tx, tz];
          const b: GridPos = [tx + dx, tz + dz];
          if (!vibrationTerrainInRange(terrain, from, a) && !vibrationTerrainInRange(terrain, from, b)) continue;
          const regionA = terrainRegionAt(terrain, a);
          const regionB = terrainRegionAt(terrain, b);
          if (regionA === regionB) continue;
          const center: GridPos = [tx + dx / 2, tz + dz / 2];
          const along = THREE.MathUtils.clamp((x - center[0]) * dz + (z - center[1]) * dx, -0.5, 0.5);
          const nearest: GridPos = [center[0] + dz * along, center[1] + dx * along];
          const distance = Math.hypot(nearest[0] - x, nearest[1] - z);
          if (distance > radius) continue;
          const heightA = (t: number) => regionA ? regionHeightAt(regionA, center[0] + dz * t, center[1] + dx * t) : 0;
          const heightB = (t: number) => regionB ? regionHeightAt(regionB, center[0] + dz * t, center[1] + dx * t) : 0;
          const rise0 = heightA(-0.5) - heightB(-0.5);
          const rise1 = heightA(0.5) - heightB(0.5);
          if (Math.abs(rise0) < 1e-7 && Math.abs(rise1) < 1e-7) continue;
          const cuts = rise0 * rise1 < 0 ? [-0.5, -0.5 + rise0 / (rise0 - rise1), 0.5] : [-0.5, 0.5];
          for (let i = 1; i < cuts.length; i++) {
            const start = cuts[i - 1]!;
            const end = cuts[i]!;
            const middle = (start + end) / 2;
            const direction = heightA(middle) > heightB(middle) ? 1 : -1;
            const outward: GridPos = [dx * direction, dz * direction];
            const vertex = (t: number, top: boolean): number[] => {
              const y = top ? Math.max(heightA(t), heightB(t)) + WAVE_LIFT : Math.min(heightA(t), heightB(t)) + MAP_TILE_SURFACE_Y;
              return [center[0] + dz * t - x + outward[0] * 0.035, y, center[1] + dx * t - z + outward[1] * 0.035];
            };
            const lowA = vertex(start, false), lowB = vertex(end, false);
            const highA = vertex(start, true), highB = vertex(end, true);
            vertices.push(...lowA, ...highA, ...highB, ...lowA, ...highB, ...lowB);
            const t = THREE.MathUtils.clamp(along, start, end);
            const position: GridPos = [center[0] + dz * t, center[1] + dx * t];
            const wallDistance = Math.hypot(position[0] - x, position[1] - z);
            if (wallDistance <= radius) wallHits.push({
              barrier: { position, fraction: wallDistance / radius, lowHeight: Math.min(heightA(t), heightB(t)), highHeight: Math.max(heightA(t), heightB(t)), outward },
              angle: Math.atan2(position[1] - z, position[0] - x), distance: wallDistance,
            });
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  return { geometry, wallHits };
}

interface RockChip {
  start: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floor: number;
  size: number;
  spin: number;
}

export class VibrationWallChips {
  private readonly mesh = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xb1c4bd }), MAX_CHIPS,
  );
  private readonly chips: RockChip[] = [];
  private readonly pose = new THREE.Object3D();

  constructor(scene: THREE.Object3D) {
    this.mesh.name = "vibration_zone_wall_chips";
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  release(barrier: GroundBarrier, origin: THREE.Vector3, time: number): void {
    const [x, z] = barrier.position;
    const [nx, nz] = barrier.outward;
    for (let i = 0; i < 6 && this.chips.length < MAX_CHIPS; i++) {
      const side = (Math.random() - 0.5) * 0.17;
      const outwardSpeed = 0.18 + Math.random() * 0.33;
      this.chips.push({
        start: time,
        x: x - origin.x + nx * 0.06 - nz * side,
        z: z - origin.z + nz * 0.06 + nx * side,
        y: MAP_TILE_SURFACE_Y + THREE.MathUtils.lerp(barrier.lowHeight, barrier.highHeight, 0.5 + Math.random() * 0.43),
        vx: nx * outwardSpeed - nz * side,
        vz: nz * outwardSpeed + nx * side,
        vy: -0.14 - Math.random() * 0.28,
        floor: MAP_TILE_SURFACE_Y + barrier.lowHeight,
        size: 0.023 + Math.random() * 0.037,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  update(time: number, visible: boolean): void {
    let count = 0;
    for (const chip of this.chips) {
      const age = Math.max(0, time - chip.start);
      const y = chip.y + (chip.vy - 2.8 * age) * age;
      if (!visible || y <= chip.floor || age >= 0.75) continue;
      this.pose.position.set(chip.x + age * chip.vx, y, chip.z + age * chip.vz);
      this.pose.rotation.set(chip.spin * age, chip.spin, -chip.spin * age);
      const fade = Math.min(1, (y - chip.floor) / 0.18, (0.75 - age) / 0.15);
      this.pose.scale.setScalar(chip.size * fade);
      this.pose.updateMatrix();
      this.mesh.setMatrixAt(count, this.pose.matrix);
      this.chips[count++] = chip;
    }
    this.chips.length = count;
    this.mesh.count = count;
    if (count) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
