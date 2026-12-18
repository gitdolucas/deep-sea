import * as THREE from "three";
import { regionHeightAt, terrainGroundBarrier, terrainRegionAt, type GroundBarrier } from "../game/map-terrain.js";
import type { TerrainRegion } from "../game/map-types.js";
import type { GridPos } from "../game/types.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { VIBRATION_RIPPLE, VIBRATION_TILE_SHAKE } from "./constants.js";

const WAVE_LIFT = MAP_TILE_SURFACE_Y + VIBRATION_TILE_SHAKE.amplitude + VIBRATION_RIPPLE.floorClearance;
const RAYS = 64;
const TAU = 2 * Math.PI;
const CORNER_EPSILON = 1e-5;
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

/** Bake a visible fan, clipped to each tile so every triangle lies on one surface plane. */
export function buildVibrationWaveSurface(
  terrain: readonly TerrainRegion[], from: GridPos, radius: number,
): { geometry: THREE.BufferGeometry; wallHits: WaveWallHit[] } {
  const [x, z] = from;
  const angles = Array.from({ length: RAYS }, (_, i) => i * TAU / RAYS);
  // Sample both sides of grid corners, where the first visible wall can change abruptly.
  for (let cx = Math.ceil(x - radius - 0.5) + 0.5; cx <= x + radius; cx++) {
    for (let cz = Math.ceil(z - radius - 0.5) + 0.5; cz <= z + radius; cz++) {
      if (Math.hypot(cx - x, cz - z) > radius) continue;
      const angle = Math.atan2(cz - z, cx - x);
      angles.push((angle - CORNER_EPSILON + TAU) % TAU, (angle + CORNER_EPSILON + TAU) % TAU);
    }
  }
  angles.sort((a, b) => a - b);
  const hitsByFace = new Map<string, WaveWallHit>();
  const contour = angles.map((angle): GridPos => {
    const edge: GridPos = [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
    const barrier = terrainGroundBarrier(terrain, from, edge);
    if (!barrier) return edge;

    const [bx, bz] = barrier.position;
    const [nx, nz] = barrier.outward;
    const face = nx
      ? `${Math.round(bx + 0.5)},${Math.floor(bz + 0.5)},${nx},0`
      : `${Math.floor(bx + 0.5)},${Math.round(bz + 0.5)},0,${nz}`;
    const distance = radius * barrier.fraction;
    const existing = hitsByFace.get(face);
    if (!existing || distance < existing.distance) hitsByFace.set(face, { barrier, angle, distance });
    return barrier.position;
  });

  const vertices: number[] = [];
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i]!;
    const b = contour[(i + 1) % contour.length]!;
    const minX = Math.floor(Math.min(x, a[0], b[0]) + 0.5);
    const maxX = Math.floor(Math.max(x, a[0], b[0]) + 0.5);
    const minZ = Math.floor(Math.min(z, a[1], b[1]) + 0.5);
    const maxZ = Math.floor(Math.max(z, a[1], b[1]) + 0.5);
    for (let tx = minX; tx <= maxX; tx++) {
      for (let tz = minZ; tz <= maxZ; tz++) {
        let polygon = clipPolygon([from, a, b], 0, tx - 0.5, 1);
        polygon = clipPolygon(polygon, 0, tx + 0.5, -1);
        polygon = clipPolygon(polygon, 1, tz - 0.5, 1);
        polygon = clipPolygon(polygon, 1, tz + 0.5, -1);
        if (polygon.length < 3) continue;
        const region = terrainRegionAt(terrain, [tx, tz]);
        for (let j = 1; j < polygon.length - 1; j++) {
          for (const [px, pz] of [polygon[0]!, polygon[j]!, polygon[j + 1]!]) {
            const height = region ? regionHeightAt(region, px, pz) : 0;
            vertices.push(px - x, height + WAVE_LIFT, pz - z);
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  return { geometry, wallHits: [...hitsByFace.values()] };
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
