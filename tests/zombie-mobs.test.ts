import { describe, expect, it } from "vitest";
import {
  type BufferGeometry,
  type InstancedMesh,
  OrthographicCamera,
} from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { siegeTerrace } from "../src/render/terrain-lab/citadel-siege.js";
import { mutations } from "../src/render/terrain-lab/mob-mutations.js";
import {
  distantZombieFace,
  zombieShell,
} from "../src/render/terrain-lab/zombie-stoneclaw.js";
import { chela } from "../src/render/terrain-lab/mutation-shell.js";
import { sharkSkin, Part } from "../src/render/terrain-lab/shark-skin.js";
import { sharkModel } from "../src/render/terrain-lab/shark-model.js";
import { school } from "../src/render/terrain-lab/shark-school.js";

function checkMesh(g: BufferGeometry) {
  const n = g.attributes.position.count;
  expect(g.index!.count).toBeGreaterThan(0);
  expect(g.index!.array.every((i) => i < n)).toBe(true);
  for (const attr of Object.values(g.attributes)) {
    expect(attr.count).toBe(n);
    expect(attr.array.every(Number.isFinite)).toBe(true);
  }
}

describe("Zombie appearance in the v2 horde", () => {
  it("keeps the juvenile face cheap and the three thorax silhouettes distinct", () => {
    const faces = [
      distantZombieFace(),
      ...mutations.map((m) => zombieShell(m.level)),
    ];
    let previous = 0;
    for (const face of faces) {
      checkMesh(face);
      expect(face.index!.count).toBeGreaterThan(previous);
      previous = face.index!.count;
      face.dispose();
    }
    expect(faces[0].index!.count / 3).toBeLessThan(80);
    for (const s of [-1, 1])
      for (const finger of [false, true]) {
        const claw = chela(s, finger, true);
        checkMesh(claw);
        const normal = chela(s, finger);
        expect(claw.attributes.position.array).toEqual(
          normal.attributes.position.array,
        );
        expect(claw.attributes.color.array).not.toEqual(
          normal.attributes.color.array,
        );
        normal.dispose();
        claw.dispose();
      }
  });

  it.each(mutations)(
    "keeps the level $level shark's exposed ribs, eyes and teeth on the swimming spine",
    ({ level }) => {
      for (const detailed of [false, true]) {
        const g = sharkSkin(detailed, level, true);
        checkMesh(g);
        const { mark, position } = g.attributes;
        const parts = new Set<number>();
        let outside = false;
        for (let i = 0; i < mark.count; i++) {
          parts.add(mark.getX(i));
          const z = position.getZ(i);
          if (z < 0 || z > 1) outside = true;
        }
        expect(outside).toBe(false);
        for (const part of [
          Part.Bone,
          Part.Tooth,
          Part.Sclera,
          Part.Eye,
          Part.Gills,
        ])
          expect(parts.has(part)).toBe(true);
        g.dispose();
      }
    },
  );

  it("swaps both detail levels and restores the school after solo inspection", () => {
    const doc = siegeTerrace(source as unknown as MapDocument);
    const sharks = school(doc, () => 0);
    const hp = sharks.map((s) => s.hp);
    const model = sharkModel(sharks);
    const camera = new OrthographicCamera();
    const batches = model.mesh.children as InstancedMesh[];
    for (const zoom of [1, 6]) {
      camera.zoom = zoom;
      model.update(0, false, camera);
      const originals = batches.map((b) => b.geometry);
      model.setZombie(true);
      for (const m of mutations) {
        const specimen = sharks.find((s) => s.mutation === m)!;
        expect(specimen).toBeDefined();
        model.update(0, false, camera, undefined, specimen);
        expect(model.count).toBe(1);
        const batch = batches[m.level - 1];
        expect(batch.count).toBe(1);
        expect(batch.geometry).not.toBe(originals[m.level - 1]);
        expect(batch.geometry.attributes.roll.getW(0)).toBe(0);
      }
      model.setZombie(false);
      model.update(0, false, camera);
      expect(model.count).toBe(sharks.length);
      batches.forEach((b, i) => expect(b.geometry).toBe(originals[i]));
      expect(sharks.map((s) => s.hp)).toEqual(hp);
    }
  });
});
