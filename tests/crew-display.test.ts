import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { crewDisplay } from "../src/render/terrain-lab/crew.js";

// Keep the actual geometry, transforms and skin. Node needs no WebP decoder.
function loadRig(url: string) {
  const bytes = readFileSync(new URL(url));
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const end = 20 + bytes.readUInt32LE(12);
  const glb = JSON.parse(bytes.toString("utf8", 20, end));
  glb.materials = glb.materials.map(() => ({}));
  delete glb.images;
  delete glb.textures;
  delete glb.extensionsRequired;
  delete glb.extensionsUsed;
  bytes.fill(0x20, 20, end);
  bytes.write(JSON.stringify(glb), 20, "utf8");
  return new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
}

it("loads the two crew models once and frames the selected figures with their gear", async () => {
  const load = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockImplementation(loadRig);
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
    for (const [bodyName, ...props] of [captain, gunner]) {
      const mesh = crew.group.getObjectByName(bodyName) as T.SkinnedMesh;
      expect(mesh.isSkinnedMesh).toBe(true);
      const gear = props.map((name) => crew.group.getObjectByName(name)!);
      const original = gear.map((g) => g.matrixWorld.clone());
      for (const g of gear) expect(g).not.toBeInstanceOf(T.SkinnedMesh);
      const hand = mesh.skeleton.bones.find(
        (b) => b.userData.name === "Hand.L",
      )!;
      const wrist = () => hand.getWorldPosition(new T.Vector3());
      const rest = wrist();
      crew.inspect(true, true);
      crew.group.updateMatrixWorld();
      expect(wrist().y).toBeLessThan(rest.y - 0.12);
      gear.forEach((g, i) =>
        expect(g.matrixWorld.equals(original[i])).toBe(true),
      );
      crew.inspect(false, false);
      crew.group.updateMatrixWorld();
      expect(wrist().distanceTo(rest)).toBeLessThan(1e-6);
    }
    await crew.show(false, status);
    expect(crew.group.visible).toBe(false);
    await crew.show(true, status);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    load.mockRestore();
  }
});
