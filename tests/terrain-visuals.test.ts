import { Box3, BoxGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import type { TerrainRegion } from "../src/game/map-types.js";
import type { MapTileModels } from "../src/render/map-tile-models.js";
import { tileRampTread } from "../src/render/ramp-tread.js";
import { makeTerrainKit } from "../src/render/terrain-visuals.js";

describe("terrain kit wall cap", () => {
  it.each([2, -1])("sits below the cell top beside level %i without shifting the picking wall", (height) => {
    const part = {
      geometry: new BoxGeometry(1, 1, 0.2).translate(0, 0.5, 0.1),
      material: new MeshStandardMaterial(),
    };
    const model = { floor: [part], props: [], surfaceY: 0, pathRotations: new Map<string, number>() };
    const models: MapTileModels = new Map(["terrain-wall-straight", "terrain-ramp-2", "terrain-ramp-3"]
      .map((name) => [name, model]));
    const baseY = 0.057;
    const kit = makeTerrainKit({
      gridSize: [3, 3],
      terrain: [{ position: [1, 1], size: [1, 1], height }],
    }, baseY, models)!;
    const wall = kit.root.getObjectByName("terrain_wall_glb") as Mesh;
    const highY = baseY + Math.max(0, height);
    const lowY = baseY + Math.min(0, height);

    wall.geometry.computeBoundingBox();
    kit.terrainWalls.geometry.computeBoundingBox();
    expect(wall.geometry.boundingBox!.max.y).toBeLessThan(highY - 0.01);
    expect(wall.geometry.boundingBox!.min.y).toBeCloseTo(lowY);
    expect(kit.terrainWalls.geometry.boundingBox!.max.y).toBeCloseTo(highY);
    expect(kit.terrainWalls.geometry.boundingBox!.min.y).toBeCloseTo(lowY);

    wall.geometry.dispose();
    kit.terrainWalls.geometry.dispose();
    kit.terrainWalls.material.dispose();
    part.geometry.dispose();
    part.material.dispose();
  });
});

describe("terrain kit sand lip", () => {
  const baseY = 0.057;

  function sandCourses(region: TerrainRegion): boolean[] {
    const geometry = new BoxGeometry(1, 1, 0.2).translate(0, 0.5, 0.1);
    const verticesPerCourse = geometry.getAttribute("position").count;
    geometry.setAttribute("uv", new Float32BufferAttribute(new Array(verticesPerCourse * 2).fill(1), 2));
    geometry.setAttribute("uv1", new Float32BufferAttribute(new Array(verticesPerCourse * 2).fill(0), 2));
    const material = new MeshStandardMaterial();
    const model = { floor: [{ geometry, material }], props: [], surfaceY: 0, pathRotations: new Map<string, number>() };
    const models: MapTileModels = new Map(["terrain-wall-straight", "terrain-ramp-2", "terrain-ramp-3"]
      .map((name) => [name, model]));
    const kit = makeTerrainKit({ gridSize: [5, 5], terrain: [region] }, baseY, models)!;
    const wall = kit.root.getObjectByName("terrain_wall_glb") as Mesh;
    const uv = wall.geometry.getAttribute("uv");
    const courses = Array.from({ length: uv.count / verticesPerCourse }, (_, course) =>
      uv.getX(course * verticesPerCourse) === 1);

    for (const piece of kit.root.children) (piece as Mesh).geometry.dispose();
    for (const rampMaterial of kit.rampMaterials) rampMaterial.dispose();
    kit.terrainWalls.geometry.dispose();
    kit.terrainWalls.material.dispose();
    geometry.dispose();
    material.dispose();
    return courses;
  }

  it("keeps sand only at the top of a two-course pillar", () => {
    expect(sandCourses({ position: [1, 1], size: [1, 1], height: 2, rock: true }))
      .toEqual([false, true, false, true, false, true, false, true]);
  });

  it.each([1, 2])("uses stone under a ramp of length %i", (length) => {
    const courses = sandCourses({
      position: [1, 1], size: [length, 1], height: 2, slope: { axis: "x", endHeight: 1 },
    });
    expect(courses.length).toBeGreaterThan(0);
    expect(courses).not.toContain(true);
  });
});

describe("ramp tread tiles", () => {
  it.each<TerrainRegion>([
    { position: [1, 2], size: [1, 2], height: 1.5, slope: { axis: "x", endHeight: 0.75 } },
    { position: [2, 1], size: [2, 4], height: -1, slope: { axis: "z", endHeight: 1 } },
  ])("fits the shared ramp to the grid and height range of $slope.axis", (region) => {
    const source = new PlaneGeometry(1, 2).rotateX(-Math.PI / 2).translate(0, 0, -1);
    const positions = source.getAttribute("position");
    const uv = source.getAttribute("uv");
    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, -positions.getZ(i) / 2);
      uv.setXY(i, 0.5, 0.4);
    }
    source.computeVertexNormals();
    const wallGeometry = new BoxGeometry(1, 1, 0.2).translate(0, 0.5, 0.1);
    const material = new MeshStandardMaterial();
    const model = (geometry: BoxGeometry | PlaneGeometry) => ({
      floor: [{ geometry, material }], props: [], surfaceY: 0, pathRotations: new Map<string, number>(),
    });
    const models: MapTileModels = new Map([
      ["terrain-wall-straight", model(wallGeometry)],
      ["terrain-ramp-2", model(source)],
    ]);
    const baseY = 0.057;
    const kit = makeTerrainKit({ gridSize: [7, 7], terrain: [region] }, baseY, models)!;
    const ramp = kit.root.getObjectByName("terrain_ramp_glb") as Mesh;
    const bounds = new Box3().setFromObject(ramp);
    const [x, z] = region.position;
    const [width, depth] = region.size;
    const end = region.slope!.endHeight;
    expect(kit.rampRegions.has(region)).toBe(true);
    expect(bounds.min.x).toBeCloseTo(x - 3.5);
    expect(bounds.max.x).toBeCloseTo(x + width - 3.5);
    expect(bounds.min.z).toBeCloseTo(z - 3.5);
    expect(bounds.max.z).toBeCloseTo(z + depth - 3.5);
    expect(bounds.min.y).toBeCloseTo(baseY + Math.min(region.height, end));
    expect(bounds.max.y).toBeCloseTo(baseY + Math.max(region.height, end));
    expect(kit.terrainWalls.material.visible).toBe(false);

    for (const piece of kit.root.children) (piece as Mesh).geometry.dispose();
    for (const rampMaterial of kit.rampMaterials) rampMaterial.dispose();
    kit.terrainWalls.geometry.dispose();
    kit.terrainWalls.material.dispose();
    wallGeometry.dispose();
    source.dispose();
    material.dispose();
  });

  it("covers each grid cell separately while preserving the continuous incline", () => {
    const width = 3;
    const run = 2;
    const geometry = new PlaneGeometry(width, run).rotateX(-Math.PI / 2).translate(0, 0, -run / 2);
    const slope = geometry.getAttribute("position");
    const rampUv = geometry.getAttribute("uv");
    for (let i = 0; i < slope.count; i++) {
      slope.setY(i, -slope.getZ(i) / run);
      rampUv.setXY(i, 0.5, 0.648);
    }
    geometry.computeVertexNormals();
    tileRampTread(geometry, width, run);

    const points = geometry.getAttribute("position");
    const colors = geometry.getAttribute("color");
    const area = Array.from({ length: run }, () => Array<number>(width).fill(0));
    for (let i = 0; i < points.count; i += 3) {
      const xs = [points.getX(i), points.getX(i + 1), points.getX(i + 2)];
      const zs = [points.getZ(i), points.getZ(i + 1), points.getZ(i + 2)];
      const column = Math.floor((xs[0]! + xs[1]! + xs[2]!) / 3 + width / 2);
      const row = Math.floor(-(zs[0]! + zs[1]! + zs[2]!) / 3);
      const left = column - width / 2;
      for (let j = 0; j < 3; j++) {
        expect(xs[j]).toBeGreaterThanOrEqual(left);
        expect(xs[j]).toBeLessThanOrEqual(left + 1);
        expect(zs[j]).toBeGreaterThanOrEqual(-row - 1);
        expect(zs[j]).toBeLessThanOrEqual(-row);
        expect(points.getY(i + j)).toBeCloseTo(-zs[j]! / run);
        expect(colors.getX(i + j) < 0.9).toBe((column + row) % 2 === 1);
      }
      const twiceArea = (xs[1]! - xs[0]!) * (zs[2]! - zs[0]!) - (xs[2]! - xs[0]!) * (zs[1]! - zs[0]!);
      area[row]![column]! += Math.abs(twiceArea) / 2;
    }
    for (const row of area) for (const cell of row) expect(cell).toBeCloseTo(1);
    geometry.dispose();
  });
});
