import { expect, it } from "vitest";
import * as T from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import {
  createField,
  makeSurface,
  MAP_METRES,
} from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import { stoneclawTrack } from "../src/render/terrain-lab/stoneclaw-track.js";

const doc = source as unknown as MapDocument;
const stride = 6.3926;
const track = stoneclawTrack(doc, stride);

it("advances one physical stride along the incline each cycle", () => {
  const start = track.at(0);
  const end = track.at(track.cycles);
  expect(
    (Math.hypot(end.y - start.y, end.z - start.z) * MAP_METRES) /
      doc.gridSize[0],
  ).toBeCloseTo(stride * track.cycles, 6);
});

it("places the feet on the rendered triangles and restores the original ramp", () => {
  const geo = makeSurface(createField(doc, 42), 4);
  const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  mesh.scale.z = track.scaleZ;
  mesh.updateMatrixWorld();
  const ground = walkingSurface(geo, track.scaleZ, track.at(0).x);
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
  const pos = geo.getAttribute("position");
  const normals = geo.getAttribute("normal");
  const before = pos.array.slice();
  const originalNormals = normals.array.slice();
  for (const moving of [false, true]) {
    ground.move(0.47, moving);
    for (let step = 0; step <= track.cycles; step++) {
      const p = track.at(step);
      const x = p.x + 0.32 * Math.cos(step * 3.7),
        z = p.z + 0.073;
      ray.ray.origin.set(x, 10, z);
      const hit = ray.intersectObject(mesh, false)[0]!;
      expect(ground.height(x, z)).toBeCloseTo(hit.point.y, 7);
    }
  }
  expect(pos.array.some((v, i) => before[i] !== v)).toBe(true);
  ground.move(0.73, false);
  expect(pos.array.every((v, i) => before[i] === v)).toBe(true);
  expect(normals.array.every((v, i) => originalNormals[i] === v)).toBe(true);
});
