import * as THREE from "three";
import { expect, it } from "vitest";
import { createPreviewEel } from "../src/landing/preview-eel.js";

it("steers from the nose and keeps the tail on the traveled path through a turn", () => {
  const group = new THREE.Group();
  const model = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, 0, 0, 0, 1], 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const skin = new THREE.SkinnedMesh(geometry);
  model.add(skin);
  group.add(model);
  const eel = createPreviewEel(model, group.position)!;
  const body = model.children.find((object) => object instanceof THREE.Mesh && object !== skin) as THREE.Mesh;

  const drive = new THREE.Vector2();
  eel.steer(0, -1, 0.1, 1 / 60, 0, false, drive);
  expect(drive.y).toBeGreaterThan(0);

  for (let i = 1; i <= 6; i++) {
    group.position.z = i / 10;
    eel.track(group.position);
  }
  for (let i = 1; i <= 6; i++) {
    group.position.x = i / 10;
    eel.track(group.position);
  }
  eel.pose(0);
  const vertices = body.geometry.getAttribute("position");
  const nose = body.localToWorld(new THREE.Vector3().fromBufferAttribute(vertices, 2));
  const tail = body.localToWorld(new THREE.Vector3().fromBufferAttribute(vertices, 0));

  expect(nose.x).toBeCloseTo(0.6);
  expect(nose.z).toBeCloseTo(0.6);
  expect(tail.x).toBeCloseTo(0);
  expect(tail.z).toBeLessThan(-0.6);
  eel.dispose();
  geometry.dispose();
});
