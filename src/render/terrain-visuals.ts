import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { regionHeightAt } from "../game/map-terrain.js";
import type { MapDocument, TerrainRegion } from "../game/map-types.js";
import type { MapTileModels, MapTilePart } from "./map-tile-models.js";
import type { GridPos } from "../game/types.js";
import { createRampTreadMaterial, tileRampTread } from "./ramp-tread.js";

const CLIFF_COLOR = new THREE.Color(0x345970);
const ROCK_COLOR = new THREE.Color(0x304251);
const WALL_TOP_INSET = 0.02;
const TERRAIN_EDGES: readonly GridPos[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export function makeRampTop(region: TerrainRegion): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const vertices = geo.getAttribute("position");
  const [cx, cz] = region.position;
  const center = regionHeightAt(region, cx, cz);
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, regionHeightAt(region, cx + vertices.getX(i), cz + vertices.getZ(i)) - center);
  }
  geo.computeVertexNormals();
  return geo;
}

type Vertex = [number, number, number];

type WallFace = {
  lowA: Vertex;
  lowB: Vertex;
  highA: Vertex;
  highB: Vertex;
  outward: GridPos;
  hasFlatTop: boolean;
  region?: TerrainRegion;
};

/** Exposed faces between adjacent cells, including the sides of ramps. */
export function makeTerrainWalls(
  terrain: readonly TerrainRegion[],
  gridSize: GridPos,
  baseY: number,
  addFace?: (face: WallFace) => void,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const positions: number[] = [];
  const colors: number[] = [];
  const ox = (gridSize[0] - 1) / 2;
  const oz = (gridSize[1] - 1) / 2;

  const [width, depth] = gridSize;
  const regions = Array.from({ length: width }, () => new Array<TerrainRegion | undefined>(depth));
  for (const region of terrain) {
    const [left, top] = region.position;
    const [w, d] = region.size;
    for (let x = Math.max(0, left); x < Math.min(width, left + w); x++) {
      regions[x]!.fill(region, Math.max(0, top), Math.max(0, Math.min(depth, top + d)));
    }
  }

  // Include a rim of implicit sea floor so trenches can meet the map border.
  for (let x = -1; x <= width; x++) {
    for (let z = -1; z <= depth; z++) {
      const region = regions[x]?.[z];
      const hasFlatTop = x >= 0 && x < width && z >= 0 && z < depth && !region?.slope;
      for (const [dx, dz] of TERRAIN_EDGES) {
        const neighbor = regions[x + dx]?.[z + dz];
        if (neighbor === region) continue;
        const ax = x + (dx - dz) * 0.5;
        const az = z + (dz + dx) * 0.5;
        const bx = x + (dx + dz) * 0.5;
        const bz = z + (dz - dx) * 0.5;
        const aTop = region ? regionHeightAt(region, ax, az) : 0;
        const bTop = region ? regionHeightAt(region, bx, bz) : 0;
        const aBottom = neighbor ? regionHeightAt(neighbor, ax, az) : 0;
        const bBottom = neighbor ? regionHeightAt(neighbor, bx, bz) : 0;
        const riseAtA = aTop - aBottom;
        const riseAtB = bTop - bBottom;
        if (riseAtA <= 0 && riseAtB <= 0) continue;

        // Adjacent ramps can cross. Clip this face at their shared height.
        const cross = riseAtA / (riseAtA - riseAtB);
        const t0 = riseAtA < 0 ? cross : 0;
        const t1 = riseAtB < 0 ? cross : 1;
        const vertex = (t: number, a: number, b: number): Vertex => [
          ax + (bx - ax) * t - ox,
          baseY + a + (b - a) * t,
          az + (bz - az) * t - oz,
        ];
        const lowA = vertex(t0, aBottom, bBottom);
        const lowB = vertex(t1, aBottom, bBottom);
        const highA = vertex(t0, aTop, bTop);
        const highB = vertex(t1, aTop, bTop);
        positions.push(...lowA, ...highB, ...lowB, ...lowA, ...highA, ...highB);
        addFace?.({ lowA, lowB, highA, highB, outward: [dx, dz], hasFlatTop, region });
        const tone = 0.8 + ((x * 7 + z * 3) % 5) * 0.08;
        const upper = (region?.rock ? ROCK_COLOR : CLIFF_COLOR).clone().multiplyScalar(tone);
        const lower = upper.clone().multiplyScalar(0.52);
        for (const color of [lower, upper, lower, lower, upper, upper]) colors.push(color.r, color.g, color.b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, material);
}

/** Widen the sandy tread while keeping the rocks and corals at their authored size. */
function widenRamp(geometry: THREE.BufferGeometry, width: number): void {
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const shoulder = 0.34;
  const extension = (width - 1) / 2;
  const treadScale = 1 + extension / shoulder;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const onTread = Math.abs(x) < shoulder;
    positions.setX(i, onTread ? x * treadScale : x + Math.sign(x) * extension);
    if (onTread) {
      const nx = normals.getX(i) / treadScale;
      const ny = normals.getY(i);
      const nz = normals.getZ(i);
      const length = Math.hypot(nx, ny, nz) || 1;
      normals.setXYZ(i, nx / length, ny / length, nz / length);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

function fitRamp(
  region: TerrainRegion,
  part: MapTilePart,
  modelRun: number,
  material: THREE.MeshStandardMaterial,
  gridSize: GridPos,
  baseY: number,
): THREE.Mesh {
  const slope = region.slope!;
  const along = slope.axis === "x" ? 0 : 1;
  const across = along === 0 ? 1 : 0;
  const ascending = slope.endHeight > region.height;
  const run = region.size[along];
  const rise = Math.abs(slope.endHeight - region.height);
  const lowEdge = region.position[along] - 0.5 + (ascending ? 0 : run);
  const center = region.position[across] + (region.size[across] - 1) / 2;
  const geometry = part.geometry.clone();
  if (region.size[across] > 1) widenRamp(geometry, region.size[across]);
  // Match the grid slope before mapping one sand swatch to each cell.
  geometry.scale(1, rise, run / modelRun);
  tileRampTread(geometry, region.size[across], run);
  const ramp = new THREE.Mesh(geometry, material);
  const x = along === 0 ? lowEdge : center;
  const z = along === 1 ? lowEdge : center;
  ramp.position.set(x - (gridSize[0] - 1) / 2, baseY + Math.min(region.height, slope.endHeight), z - (gridSize[1] - 1) / 2);
  // The authored ramp climbs toward local -Z.
  ramp.rotation.y = along === 0 ? (ascending ? -Math.PI / 2 : Math.PI / 2) : (ascending ? Math.PI : 0);
  ramp.name = "terrain_ramp_glb";
  ramp.raycast = () => {};
  return ramp;
}

function appendWallCourses(
  faces: THREE.BufferGeometry[],
  part: MapTilePart,
  wall: WallFace,
  coveredAbove: number,
): void {
  const { lowA, lowB, highA, highB, outward } = wall;
  const [dx, dz] = outward;
  const riseA = Math.min(highA[1], coveredAbove) - lowA[1];
  const riseB = Math.min(highB[1], coveredAbove) - lowB[1];
  const tallest = Math.max(riseA, riseB);
  if (tallest < 0.00001) return;
  const first = riseA < 0 ? riseA / (riseA - riseB) : 0;
  const last = riseB < 0 ? riseA / (riseA - riseB) : 1;
  const courses = Math.ceil(tallest - 0.00001);
  const front = part.geometry.boundingBox!.max.z;
  // Recess the wall cap below the cell top. Courses capped by a ramp already meet its underside.
  const topInset = coveredAbove === Infinity ? WALL_TOP_INSET : 0;

  for (let course = 0; course < courses; course++) {
    const geo = part.geometry.clone();
    const stoneUv = geo.getAttribute("uv1");
    if (stoneUv) {
      // The secondary UV set colors the sand lip as shale on covered courses.
      if (!wall.hasFlatTop || course < courses - 1) geo.setAttribute("uv", stoneUv);
      geo.deleteAttribute("uv1");
    }
    const points = geo.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const t = THREE.MathUtils.lerp(first, last, points.getX(i) + 0.5);
      const lower = THREE.MathUtils.lerp(lowA[1], lowB[1], t);
      const rise = Math.max(0, THREE.MathUtils.lerp(riseA, riseB, t));
      const visibleRise = rise - Math.min(topInset, rise * 0.5);
      const y = lower + visibleRise * (course + points.getY(i)) / courses;
      // Recess the stone relief into the solid side, leaving the toe of the wall on the grid edge.
      const relief = (points.getZ(i) - front) * 0.45;
      points.setXYZ(i, THREE.MathUtils.lerp(lowA[0], lowB[0], t) + dx * relief, y,
        THREE.MathUtils.lerp(lowA[2], lowB[2], t) + dz * relief);
    }
    geo.computeVertexNormals();
    faces.push(geo);
  }
}

/** Layer the GLBs over the original grid geometry used for picking. */
export function makeTerrainKit(
  doc: Pick<MapDocument, "terrain" | "gridSize">,
  baseY: number,
  models?: MapTileModels,
) {
  const straight = models?.get("terrain-wall-straight")?.floor[0];
  const short = models?.get("terrain-ramp-2")?.floor[0];
  const long = models?.get("terrain-ramp-3")?.floor[0];
  if (!straight || !doc.terrain?.length) return;
  straight.geometry.computeBoundingBox();
  const root = new THREE.Group();
  root.name = "terrain_glb_kit";
  const rampRegions = new Set<TerrainRegion>();
  const rampBases = new Map<TerrainRegion, number>();
  const rampMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  for (const region of doc.terrain) {
    const { slope } = region;
    if (!slope) continue;
    const run = region.size[slope.axis === "x" ? 0 : 1];
    const useShort = short !== undefined && (run <= 2 || long === undefined);
    const part = useShort ? short : long;
    if (!part) continue;
    let material = rampMaterials.get(part.material);
    if (!material) {
      material = createRampTreadMaterial(part.material);
      rampMaterials.set(part.material, material);
    }
    const ramp = fitRamp(region, part, useShort ? 2 : 3, material, doc.gridSize, baseY);
    rampRegions.add(region);
    rampBases.set(region, ramp.position.y);
    root.add(ramp);
  }

  const courses: THREE.BufferGeometry[] = [];
  const terrainWalls = makeTerrainWalls(doc.terrain, doc.gridSize, baseY, (face) => {
    appendWallCourses(courses, straight, face, face.region ? (rampBases.get(face.region) ?? Infinity) : Infinity);
  });
  terrainWalls.material.visible = false;
  if (courses.length) {
    const geometry = mergeGeometries(courses)!;
    for (const course of courses) course.dispose();
    const wall = new THREE.Mesh(geometry, straight.material);
    wall.name = "terrain_wall_glb";
    wall.raycast = () => {};
    root.add(wall);
  }
  return { root, rampRegions, terrainWalls, rampMaterials: [...rampMaterials.values()] };
}
