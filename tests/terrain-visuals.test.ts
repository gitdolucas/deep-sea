import { BoxGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import type { TerrainRegion } from "../src/game/map-types.js";
import type { MapTileModels } from "../src/render/map-tile-models.js";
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
