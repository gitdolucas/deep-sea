import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { MapDocument } from "../src/game/map-types.js";
import { buildCitadelVisual, citadelStage, type CitadelStage } from "../src/render/citadel-models.js";

describe("Citadel damage models", () => {
  it.each([
    [20, 100], [16, 100], [15, 75], [11, 75], [10, 50], [6, 50], [5, 25], [1, 25], [0, 0],
  ])("selects %i HP as the %i%% model on a 20 HP Citadel", (hp, stage) => {
    expect(citadelStage(hp, 20)).toBe(stage);
  });

  it("uses the real max HP on maps where a threshold falls between HP units", () => {
    expect(citadelStage(8, 15)).toBe(75);
    expect(citadelStage(7, 15)).toBe(50);
    expect(citadelStage(4, 15)).toBe(50);
    expect(citadelStage(3, 15)).toBe(25);
  });

  it("shows one model at a time through damage, repairs and destruction", () => {
    const doc: MapDocument = {
      id: "test", name: "Test", difficulty: "normal", gridSize: [3, 3],
      castle: { position: [2, 1], hp: 20, size: [1, 1] },
      paths: [{ id: "lane", waypoints: [[0, 1], [2, 1]] }],
      spawnPoints: [], defenses: [], waves: [], decorations: [],
    };
    const stages = [100, 75, 50, 25, 0] as const;
    const models = new Map<CitadelStage, THREE.Object3D>(stages.map((stage) => {
      const node = new THREE.Group();
      node.name = `Citadel${stage}`;
      return [stage, node];
    }));
    const citadel = buildCitadelVisual(doc, models);
    const visible = () => citadel.root.children
      .filter((node) => node.visible && node.name.startsWith("Citadel"))
      .map((node) => node.name);
    expect(visible()).toEqual(["Citadel100"]);
    expect(citadel.root.rotation.y).toBe(-Math.PI / 2);
    citadel.setHealth(15, 20);
    citadel.update(0.05);
    expect(visible()).toEqual(["Citadel100"]);
    citadel.update(0.07);
    expect(visible()).toEqual(["Citadel75"]);
    citadel.update(0.12);
    const stones = citadel.root.getObjectByName("falling_stones") as THREE.InstancedMesh;
    const shards = citadel.root.getObjectByName("crystal_shards") as THREE.InstancedMesh;
    expect(stones.count).toBeGreaterThan(0);
    expect(shards.count).toBe(0);
    expect(citadel.isFinalCollapsePlaying()).toBe(false);

    citadel.setHealth(4, 20);
    citadel.update(0.12);
    expect(visible()).toEqual(["Citadel25"]);
    citadel.setHealth(10, 20);
    expect(visible()).toEqual(["Citadel50"]);

    citadel.setHealth(0, 20);
    expect(citadel.isFinalCollapsePlaying()).toBe(true);
    for (let i = 0; i < 6; i++) citadel.update(0.1, true);
    expect(visible()).toEqual(["Citadel50"]);
    expect(shards.count).toBe(0);
    expect(citadel.isFinalCollapsePlaying()).toBe(true);
    citadel.update(0.12);
    citadel.update(0.10);
    expect(visible()).toEqual(["Citadel0"]);
    expect(shards.count).toBeGreaterThan(0);
    for (let i = 0; i < 24; i++) citadel.update(0.1);
    expect(citadel.isFinalCollapsePlaying()).toBe(false);
    expect(shards.count).toBe(0);
    expect(visible()).toEqual(["Citadel0"]);
    citadel.dispose();
    expect(citadel.root.getObjectByName("citadel_destruction")).toBeUndefined();
  });
});
