import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { VIBRATION_TRAIL_FX } from "../src/render/constants.js";
import { VibrationEnemyTrails } from "../src/render/vibration-enemy-trails.js";

describe("vibration enemy trails", () => {
  it("keeps earlier marks on the traversed path after the enemy turns", () => {
    const scene = new THREE.Scene();
    const trails = new VibrationEnemyTrails(scene);
    const mesh = scene.getObjectByName("vibration_enemy_trails") as THREE.Mesh<THREE.InstancedBufferGeometry>;
    const center = new THREE.Vector3();
    const straight = { dx: 1, dz: 0 };
    const turn = { dx: 0, dz: 1 };

    trails.record("enemy", center.set(0, 0, 0), straight, "stoneclaw", 0);
    trails.update(0);
    trails.record("enemy", center.set(0.25, 0, 0), straight, "stoneclaw", 0.25);
    trails.update(0.2);
    trails.record("enemy", center.set(0.25, 0, 0.25), turn, "stoneclaw", 0.5);
    trails.update(0.4);

    const marks = mesh.geometry.getAttribute("aOriginHeading");
    const centers = () => Array.from({ length: mesh.geometry.instanceCount }, (_, i) => [
      marks.getX(i), marks.getY(i),
    ]);
    const visited = [[0.25, 0.25], [0.25, 0], [0, 0]];
    expect(centers()).toEqual(visited);

    // A stationary enemy doesn't add marks or shift the existing ones.
    trails.record("enemy", center, turn, "stoneclaw", 0.5);
    trails.update(0.6);
    expect(centers()).toEqual(visited);

    trails.update(0.7);
    trails.update(0.7 + VIBRATION_TRAIL_FX.fadeSec / 2);
    expect(centers()).toEqual(visited);
    expect(mesh.geometry.getAttribute("aFadeSize").getX(0)).toBeCloseTo(0.5);
    trails.update(0.71 + VIBRATION_TRAIL_FX.fadeSec);
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
    trails.dispose();
  });
});
