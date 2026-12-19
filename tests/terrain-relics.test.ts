import * as T from "three";
import { describe, it, expect } from "vitest";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { siegeTerrace } from "../src/render/terrain-lab/citadel-siege.js";
import { relics, sites } from "../src/render/terrain-lab/relics.js";
import { Skin } from "../src/render/terrain-lab/relic-geometry.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";
import { surfaceSampler } from "../src/render/terrain-lab/stoneclaw-ground.js";

const doc = source as unknown as MapDocument;
function build(map: MapDocument) {
  const field = createField(map, 42);
  const floor = makeSurface(field, 4);
  const { height } = surfaceSampler(floor, 1);
  let rise = 0;
  const props = relics(
    field,
    42,
    (x, z) => height(x, z) + rise,
    () => {},
  );
  return {
    ...props,
    field,
    height,
    lift: () => {
      rise = 0.1;
    },
  };
}
describe("Drowned Terrace debris", () => {
  for (const [label, map] of [
    ["terrain", doc],
    ["siege", siegeTerrace(doc)],
  ] as const) {
    it(
      "keeps all six colonies on the seabed outside the " + label + " lanes",
      () => {
        const { field, meshes, height } = build(map);
        const [far, ...details] = meshes;
        expect(details.map((m) => m.name)).toEqual(
          sites.map((s) => "relic-" + s.kind),
        );
        expect(details).toHaveLength(6);
        const point = new T.Vector3();
        for (const mesh of meshes) {
          const { position, finish } = mesh.geometry.attributes;
          expect(
            mesh.geometry.index!.array.every((i) => i < position.count),
          ).toBe(true);
          expect(finish.count).toBe(position.count);
          let gap = Infinity,
            buried = Infinity,
            top = -Infinity;
          let flexible = 0,
            hardGrowth = 0;
          for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix);
            gap = Math.min(gap, field.distance(point.x, point.z));
            const offset = point.y - height(point.x, point.z);
            buried = Math.min(buried, offset);
            top = Math.max(top, offset);
            if (finish.getX(i) === Skin.Growth) {
              if (finish.getY(i) > 0) flexible++;
              else hardGrowth++;
            }
          }
          expect(gap, mesh.name).toBeGreaterThan(0.5);
          if (mesh === far) continue;
          expect(buried, mesh.name).toBeLessThan(0);
          expect(top, mesh.name).toBeGreaterThan(0.12);
          expect(flexible).toBeGreaterThan(0);
          expect(hardGrowth).toBeGreaterThan(0);
        }
      },
    );
  }
  it("switches all sites together, keeping growth time and raised ground in sync", () => {
    const { meshes, update, lift } = build(doc);
    const [far, ...details] = meshes;
    const camera = new T.OrthographicCamera(-14, 14, 14, -14);
    update(camera, 0, false);
    expect(meshes.filter((m) => m.visible)).toEqual([far]);
    expect(far.geometry.index!.count / 3).toBeLessThan(1500);
    const y = far.geometry.attributes.position.getY(0);
    const initial = details.map((m) => m.matrix.elements[13]);
    lift();
    camera.zoom = 12;
    camera.updateProjectionMatrix();
    update(camera, 4.5, true);
    update(camera, 4.6, true);
    expect(far.visible).toBe(false);
    expect(far.geometry.attributes.position.getY(0)).toBeCloseTo(y + 0.1);
    details.forEach((m, i) => {
      expect(m.visible).toBe(true);
      expect(m.matrix.elements[13]).toBeCloseTo(initial[i] + 0.1);
      expect(m.material.uniforms.time.value).toBe(4.6);
    });
  });
});
