import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createModelHull, pickupTouchesCollider, previewCollision, type PreviewCollider } from "../src/landing/preview-collisions.js";

describe("enemy preview hitboxes", () => {
  it("uses the mesh silhouette and keeps it aligned when the model turns", () => {
    const model = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 0.4));
    model.add(mesh);
    const hull = createModelHull(model, model.position);
    const push = new THREE.Vector2();
    expect(previewCollision(hull, hull, 0, 0.6, 0, push)).toBe(false);
    expect(previewCollision(hull, hull, 0, 0.25, 0, push)).toBe(true);
    expect(push.y).toBeCloseTo(0.15);

    model.rotation.y = Math.PI / 2;
    hull.update();
    expect(previewCollision(hull, hull, 0, 0.6, 0, push)).toBe(true);
    expect(push.length()).toBeCloseTo(0.4);
  });

  it("checks the eel's tail and allows swimming above another eel", () => {
    const makeEel = (height: number): PreviewCollider => ({
      kind: "eel",
      radius: 1.3,
      sections: [-1, 0, 1].map((x) => ({ center: new THREE.Vector3(x, height, 0), radius: 0.3 })),
    });
    const eel = makeEel(0.2);
    const push = new THREE.Vector2();
    expect(previewCollision(eel, eel, 2.35, 0, 0, push)).toBe(true);
    expect(push.x).toBeCloseTo(0.25);
    expect(previewCollision(eel, makeEel(0.85), 2.35, 0, 0, push)).toBe(false);
    expect(pickupTouchesCollider(makeEel(0.85), -1.3, 0, 0.1)).toBe(true);
    expect(pickupTouchesCollider(eel, 0.5, 0, 0.1)).toBe(false);
  });

  it("keeps a rigid crab footprint through leg motion while following its yaw", () => {
    const model = new THREE.Group();
    const limb = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 0.4));
    model.add(limb);
    const hull = createModelHull(model, model.position, false);
    const push = new THREE.Vector2();

    limb.position.z = 1;
    hull.update();
    expect(previewCollision(hull, hull, 0, 0.6, 0, push)).toBe(false);

    model.rotation.y = Math.PI / 2;
    hull.update();
    expect(previewCollision(hull, hull, 0, 0.6, 0, push)).toBe(true);
  });
});
