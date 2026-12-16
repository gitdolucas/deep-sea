import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ENEMY_TRAIL_FX } from "../src/render/constants.js";
import { EnemyTrails } from "../src/render/enemy-trails.js";

describe("enemy status trails", () => {
  it("keeps each mark at its recorded height and heading through a ramp and turn", () => {
    const scene = new THREE.Scene();
    const trails = new EnemyTrails(scene);
    const mesh = scene.getObjectByName("enemy_status_trails") as THREE.Mesh<THREE.InstancedBufferGeometry>;
    const center = new THREE.Vector3();
    const straight = { dx: 1, dz: 0 };
    const turn = { dx: 0, dz: 1 };

    trails.record("enemy", center.set(0, -1, 0), straight, "stoneclaw", 0, "slow");
    trails.update(0);
    trails.record("enemy", center.set(0.25, -0.875, 0), straight, "stoneclaw", 0.25, "slow", [0.5, 0]);
    trails.update(0.2);
    trails.record("enemy", center.set(0.25, -0.75, 0.25), turn, "stoneclaw", 0.5, "slow", [0, 0.5]);
    trails.update(0.4);

    const marks = mesh.geometry.getAttribute("aOrigin");
    const centers = () => Array.from({ length: mesh.geometry.instanceCount }, (_, i) => [
      marks.getX(i), marks.getY(i), marks.getZ(i),
    ]);
    const visited = [[0.25, -0.75, 0.25], [0.25, -0.875, 0], [0, -1, 0]];
    expect(centers()).toEqual(visited);
    const headings = mesh.geometry.getAttribute("aHeadingSlope");
    expect([0, 1, 2].map((i) => [headings.getX(i), headings.getY(i), headings.getZ(i), headings.getW(i)]))
      .toEqual([[0, 1, 0, 0.5], [1, 0, 0.5, 0], [1, 0, 0, 0]]);
    const fadeSizeTint = mesh.geometry.getAttribute("aFadeSizeTint");
    expect([0, 1, 2].map((index) => fadeSizeTint.getZ(index))).toEqual([0, 0, 0]);

    // A stationary enemy doesn't add marks or shift the existing ones.
    trails.record("enemy", center, turn, "stoneclaw", 0.5, "slow");
    trails.update(0.6);
    expect(centers()).toEqual(visited);

    trails.update(0.7);
    trails.update(0.7 + ENEMY_TRAIL_FX.fadeSec / 2);
    expect(centers()).toEqual(visited);
    expect(fadeSizeTint.getX(0)).toBeCloseTo(0.5);
    trails.update(0.71 + ENEMY_TRAIL_FX.fadeSec);
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
    trails.dispose();
  });

  it("alternates colors when both statuses apply and switches to red when slow ends", () => {
    const scene = new THREE.Scene();
    const trails = new EnemyTrails(scene);
    const mesh = scene.getObjectByName("enemy_status_trails") as THREE.Mesh<THREE.InstancedBufferGeometry>;
    const center = new THREE.Vector3();
    const heading = { dx: 1, dz: 0 };
    const tints = () => {
      const marks = mesh.geometry.getAttribute("aFadeSizeTint");
      return Array.from({ length: mesh.geometry.instanceCount }, (_, i) => marks.getZ(i));
    };

    trails.record("enemy", center, heading, "razoreel", 0, "enrage");
    trails.update(0);
    expect(tints()).toEqual([1]);

    trails.record("enemy", center.setX(0.2), heading, "razoreel", 0.2, "both");
    trails.update(0.2);
    expect(tints()).toEqual([1, 0]);

    trails.record("enemy", center.setX(0.4), heading, "razoreel", 0.4, "both");
    trails.update(0.4);
    expect(tints()).toEqual([0, 1, 0]);

    trails.record("enemy", center, heading, "razoreel", 0.4, "enrage");
    trails.update(0.6);
    expect(tints()).toEqual([1, 1, 1]);
    trails.dispose();
  });
});
