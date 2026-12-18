import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { MapDocument } from "../src/game/map-types.js";
import { worldFromGrid } from "../src/render/board.js";
import {
  effectiveLookAtWorld,
  fitPlayableBoardFrame,
  placementCinematicPivotForCellWorld,
  playableBoardFramePoints,
} from "../src/render/placement-camera-math.js";

/** Matches {@link DEFENSE_FOCUS_LOOK_AT_Y} in GameApp (placement / defense framing). */
const FOCUS_Y = 0.35;

function tinyMapDoc(): MapDocument {
  return {
    id: "t",
    name: "T",
    difficulty: "normal",
    gridSize: [8, 6],
    castle: { position: [4, 5], hp: 20, size: [1, 1] },
    spawnPoints: [{ id: "s1", position: [0, 0], pathIds: ["p1"] }],
    paths: [
      {
        id: "p1",
        waypoints: [
          [0, 0],
          [7, 0],
        ],
      },
    ],
    defenses: [],
    waves: [
      {
        wave: 1,
        prepTime: 10,
        isBoss: false,
        groups: [
          {
            enemyType: "stoneclaw",
            count: 1,
            spawnId: "s1",
            pathId: "p1",
            interval: 1,
            delay: 0,
            hpMultiplier: 1,
            speedMultiplier: 1,
          },
        ],
      },
    ],
    decorations: [],
  };
}

describe("placementCinematicPivotForCellWorld / pan invariant", () => {
  it("round-trip: cinematic + pan equals cell world (regression: camera was centering cell+pan)", () => {
    const cellWorld = new THREE.Vector3(12.5, FOCUS_Y, -3.25);
    const pan = new THREE.Vector3(2, 0, -1);
    const cinematic = new THREE.Vector3();
    placementCinematicPivotForCellWorld(cellWorld, pan, cinematic);
    const effective = effectiveLookAtWorld(cinematic, pan, new THREE.Vector3());
    expect(effective.x).toBeCloseTo(cellWorld.x, 6);
    expect(effective.y).toBeCloseTo(cellWorld.y, 6);
    expect(effective.z).toBeCloseTo(cellWorld.z, 6);
  });

  it("zero pan: cinematic equals cell world (baseline)", () => {
    const cellWorld = new THREE.Vector3(-2, FOCUS_Y, 4.5);
    const pan = new THREE.Vector3(0, 0, 0);
    const cinematic = new THREE.Vector3();
    placementCinematicPivotForCellWorld(cellWorld, pan, cinematic);
    expect(cinematic.equals(cellWorld)).toBe(true);
  });

  it("large pan drift still locks effective look-at to board cell", () => {
    const pan = new THREE.Vector3(40, 0, -35);
    const cellWorld = new THREE.Vector3(5, FOCUS_Y, 8);
    const cinematic = new THREE.Vector3();
    placementCinematicPivotForCellWorld(cellWorld, pan, cinematic);
    expect(cinematic.x).toBe(cellWorld.x - pan.x);
    expect(cinematic.z).toBe(cellWorld.z - pan.z);
    expect(
      effectiveLookAtWorld(cinematic, pan, new THREE.Vector3()).distanceTo(
        cellWorld,
      ),
    ).toBeLessThan(1e-9);
  });
});

describe("defense focus uses same pivot+pan rule (syncDefenseFocusCamera)", () => {
  it("tower world position + pan → cinematic yields correct effective look-at", () => {
    const doc = tinyMapDoc();
    const pan = new THREE.Vector3(-0.5, 0, 2);
    const cellWorld = worldFromGrid(5, 2, doc, FOCUS_Y);
    const cinematic = new THREE.Vector3();
    placementCinematicPivotForCellWorld(cellWorld, pan, cinematic);
    expect(
      effectiveLookAtWorld(cinematic, pan, new THREE.Vector3()).distanceTo(
        cellWorld,
      ),
    ).toBeLessThan(1e-9);
  });
});

describe("placement pivot with real grid → world mapping", () => {
  it("arbitrary grid cell + non-zero pan: effective look-at matches worldFromGrid", () => {
    const doc = tinyMapDoc();
    const gx = 3;
    const gz = 4;
    const cellWorld = worldFromGrid(gx, gz, doc, FOCUS_Y);
    const pan = new THREE.Vector3(1.25, 0, -2.5);
    const cinematic = new THREE.Vector3();
    placementCinematicPivotForCellWorld(cellWorld, pan, cinematic);
    const eff = effectiveLookAtWorld(cinematic, pan, new THREE.Vector3());
    expect(eff.distanceTo(cellWorld)).toBeLessThan(1e-9);
  });

  it("covers multiple cells on same map with same pan", () => {
    const doc = tinyMapDoc();
    const pan = new THREE.Vector3(0.75, 0, 0.5);
    for (const [gx, gz] of [
      [0, 0],
      [7, 5],
      [4, 2],
    ] as const) {
      const cellWorld = worldFromGrid(gx, gz, doc, FOCUS_Y);
      const cinematic = new THREE.Vector3();
      placementCinematicPivotForCellWorld(cellWorld, pan, cinematic);
      const eff = effectiveLookAtWorld(cinematic, pan, new THREE.Vector3());
      expect(eff.distanceTo(cellWorld)).toBeLessThan(1e-9);
    }
  });
});


describe("fitPlayableBoardFrame", () => {
  it("frames the actual stone border and terrain above the construction dock", () => {
    const points = playableBoardFramePoints({ gridSize: [24, 20], terrain: [
      { position: [9, 4], size: [5, 5], height: 4 },
      { position: [16, 12], size: [5, 3], height: -2, slope: { axis: "x", endHeight: 0 } },
    ] }, 0.057, 1);
    const camera = new THREE.OrthographicCamera(-24, 24, 14, -14, 0.1, 200);
    const offset = new THREE.Vector3(6, 14, 12).setLength(40);
    const pivot = new THREE.Vector3();
    const area = { left: -0.94, right: 0.94, bottom: -0.4, top: 0.94 };
    camera.zoom = fitPlayableBoardFrame(points, camera, offset, area, pivot, 20);
    camera.position.copy(pivot).add(offset);
    camera.lookAt(pivot);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const projected = points.map(point => point.clone().project(camera));
    for (const point of projected) {
      expect(point.x).toBeGreaterThan(area.left);
      expect(point.x).toBeLessThan(area.right);
      expect(point.y).toBeGreaterThan(area.bottom);
      expect(point.y).toBeLessThan(area.top);
    }
    const ySpan = Math.max(...projected.map(point => point.y)) - Math.min(...projected.map(point => point.y));
    expect(ySpan).toBeGreaterThan((area.top - area.bottom) * 0.9);
  });
});
