import * as THREE from "three";
import { expect, test } from "vitest";
import { makePreviewAttack, type PreviewShot } from "../src/landing/defense-preview-attack.js";

test("Nautilus previews use the game's helix and one vortex at the chosen target", () => {
  const scene = new THREE.Scene();
  const target = new THREE.Vector3(0.6, 0.42, 1.3);
  const shots = ([1, 2, 3] as const).map((level): PreviewShot => ({
    level,
    center: new THREE.Vector3(level - 2, 0, 0),
    origins: [new THREE.Vector3(level - 2 + 0.12, 0.58, 0.28)],
  }));
  const attack = makePreviewAttack(scene, new THREE.Camera(), "current_cannon", shots, target);

  attack.update(0.16);
  const helices: THREE.Object3D[] = [];
  scene.traverseVisible((object) => {
    if (object.name === "Nautilus segmented helix") helices.push(object);
  });
  expect(helices).toHaveLength(3);
  helices.forEach((helix, index) => {
    const { x, z } = helix.getWorldPosition(new THREE.Vector3());
    expect(x).toBeCloseTo(shots[index]!.origins[0]!.x);
    expect(z).toBeCloseTo(shots[index]!.origins[0]!.z);
  });

  attack.update(attack.stillFrame);
  const fields: THREE.Object3D[] = [];
  scene.traverseVisible((object) => {
    if (object.name === "Nautilus vortex field") fields.push(object);
  });
  expect(helices.every((helix) => !helix.visible)).toBe(true);
  expect(fields).toHaveLength(1);
  expect(fields[0]!.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-8);

  attack.dispose();
  expect(scene.children).toHaveLength(0);
});
