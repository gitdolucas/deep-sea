import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { crewDisplay } from "../src/render/terrain-lab/crew.js";

// Exercise the actual exported mesh bounds without a WebGL context or WebP decoder.
function readBounds(url: string) {
  const bytes = readFileSync(new URL(url));
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const glb = JSON.parse(
    bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
  );
  const scene = new T.Group();
  for (const node of glb.nodes) {
    const primitive = glb.meshes[node.mesh].primitives[0];
    const { min, max } = glb.accessors[primitive.attributes.POSITION];
    expect(min[1]).toBeCloseTo(0, 3);
    const box = new T.Box3(new T.Vector3(...min), new T.Vector3(...max));
    const geo = new T.BufferGeometry();
    geo.boundingBox = box;
    const mesh = new T.Mesh(geo);
    mesh.position.fromArray(node.translation);
    mesh.name = node.name;
    scene.add(mesh);
  }
  return { scene } as GLTF;
}

it("loads the two crew models once and frames the selected figures with their gear", async () => {
  const load = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockImplementation(async (url) => readBounds(url));
  try {
    const crew = crewDisplay((x, z) => 0.01 * (x + z));
    const status = { textContent: "" } as HTMLElement;
    await crew.show(false, status);
    expect(load).not.toHaveBeenCalled();
    await crew.show(true, status);
    expect(status.textContent).toBe("");
    const captain = ["Captain", "Lantern", "Sabre"];
    const gunner = ["Gunner", "Cannon"];
    for (const [choice, names] of [
      [...captain, ...gunner],
      captain,
      gunner,
    ].entries()) {
      for (const aspect of [0.5, 1.6, 2.2]) {
        const camera = new T.OrthographicCamera(
          -12 * aspect,
          12 * aspect,
          12,
          -12,
          0.01,
          120,
        );
        const target = new T.Vector3();
        crew.frame(camera, target, choice);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        crew.group.updateMatrixWorld();
        const visible: string[] = [];
        crew.group.traverseVisible((obj) => {
          if (!(obj instanceof T.Mesh) || !obj.name) return;
          visible.push(obj.name);
          const box = new T.Box3().setFromObject(obj);
          const { x, z } = box.getCenter(new T.Vector3());
          expect(box.min.y).toBeCloseTo(0.01 * (x + z), 3);
          box
            .applyMatrix4(camera.matrixWorldInverse)
            .applyMatrix4(camera.projectionMatrix);
          expect(
            new T.Box3(
              new T.Vector3(-1, -1, -1),
              new T.Vector3(1, 1, 1),
            ).containsBox(box),
          ).toBe(true);
        });
        expect(visible).toEqual(names);
      }
    }
    await crew.show(false, status);
    expect(crew.group.visible).toBe(false);
    await crew.show(true, status);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    load.mockRestore();
  }
});
