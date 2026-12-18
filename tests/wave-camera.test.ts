import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { WaveCamera, waveReachableDefenses, type WaveCameraArea } from "../src/render/wave-camera.js";
import type { DefenseSnapshot } from "../src/game/types.js";
import type { TerrainRegion } from "../src/game/map-types.js";

const offset = new Vector3(6, 14, 12);
const rest = new Vector3();
const area: WaveCameraArea = { left: -0.52, right: 0.52, bottom: -0.84, top: 0.84 };

function step(camera: OrthographicCamera, framing: WaveCamera, points: Vector3[], frames: number): void {
  for (let frame = 0; frame < frames; frame++) {
    framing.step(1 / 60, camera, offset, points, area, rest, 1);
  }
  camera.position.copy(framing.pivot).add(offset);
  camera.lookAt(framing.pivot);
  camera.zoom = framing.zoom;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

describe("WaveCamera", () => {
  it("fits both fronts inside the usable screen and closes in as they converge", () => {
    const camera = new OrthographicCamera(-22, 22, 14, -14, 0.1, 200);
    const framing = new WaveCamera();
    const far = [new Vector3(-7, 0, -5), new Vector3(7, 1, -3)];
    step(camera, framing, far, 240);
    const wideZoom = framing.zoom;
    for (const point of far) {
      const projected = point.clone().project(camera);
      expect(Math.abs(projected.x)).toBeLessThan(area.right);
      expect(Math.abs(projected.y)).toBeLessThan(area.top);
    }

    const near = [new Vector3(-1, 0, 5), new Vector3(1, 1, 5)];
    step(camera, framing, near, 240);
    expect(framing.zoom).toBeGreaterThan(wideZoom);
    expect(framing.pivot.z).toBeGreaterThan(4);
  });

  it("widens continuously for an outlier and reaches the wider framing", () => {
    const camera = new OrthographicCamera(-22, 22, 14, -14, 0.1, 200);
    const framing = new WaveCamera();
    const first = new Vector3(-7, 0, -5);
    step(camera, framing, [first], 240);
    const tightZoom = framing.zoom;
    const outlier = new Vector3(9, 1, 3);
    step(camera, framing, [first, outlier], 1);
    expect(framing.zoom).toBeLessThan(tightZoom);
    expect(framing.zoom).toBeGreaterThan(tightZoom * 0.96);
    step(camera, framing, [first, outlier], 240);
    expect(Math.abs(outlier.clone().project(camera).x)).toBeLessThan(area.right);
    expect(Math.abs(outlier.clone().project(camera).y)).toBeLessThan(area.top);
  });

  it("eases a change in the active front over roughly one second", () => {
    const camera = new OrthographicCamera(-22, 22, 14, -14, 0.1, 200);
    const framing = new WaveCamera();
    const startPoints = [new Vector3(-3, 0, 0), new Vector3(3, 0, 0)];
    const nextPoints = startPoints.map(point => point.clone().add(new Vector3(0, 0, 3)));
    step(camera, framing, startPoints, 240);
    const start = framing.pivot.clone();
    const settled = new WaveCamera();
    step(camera, settled, nextPoints, 240);
    const distance = start.distanceTo(settled.pivot);
    step(camera, framing, nextPoints, 6);
    expect(framing.pivot.distanceTo(start) / distance).toBeLessThan(0.12);
    step(camera, framing, nextPoints, 24);
    expect(framing.pivot.distanceTo(start) / distance).toBeGreaterThan(0.4);
    expect(framing.pivot.distanceTo(start) / distance).toBeLessThan(0.8);
    step(camera, framing, nextPoints, 30);
    expect(framing.pivot.distanceTo(settled.pivot) / distance).toBeLessThan(0.1);
  });

  it("absorbs a short engagement instead of jumping to its full framing and back", () => {
    const camera = new OrthographicCamera(-22, 22, 14, -14, 0.1, 200);
    const framing = new WaveCamera();
    const enemies = [new Vector3(-2, 0, 0), new Vector3(2, 0, 0)];
    const engaged = [...enemies, new Vector3(7, 1, -1)];
    step(camera, framing, enemies, 240);
    const start = framing.pivot.clone();
    const startZoom = framing.zoom;
    const settled = new WaveCamera();
    step(camera, settled, engaged, 240);
    const fullPan = start.distanceTo(settled.pivot);
    const fullZoomChange = Math.abs(Math.log(startZoom / settled.zoom));
    let peakPan = 0;
    let peakZoomChange = 0;
    for (let frame = 0; frame < 60; frame++) {
      // A tower briefly intersects the wave, then ceases contributing.
      step(camera, framing, frame < 6 ? engaged : enemies, 1);
      peakPan = Math.max(peakPan, framing.pivot.distanceTo(start));
      peakZoomChange = Math.max(peakZoomChange, Math.abs(Math.log(startZoom / framing.zoom)));
    }
    expect(peakPan).toBeLessThan(fullPan * 0.3);
    expect(peakZoomChange).toBeLessThan(fullZoomChange * 0.3);
    expect(framing.pivot.distanceTo(start)).toBeLessThan(fullPan * 0.08);
    step(camera, framing, enemies, 120);
    expect(framing.zoom).toBeCloseTo(startZoom, 2);
  });

  it("does not oscillate between full frames when engagement repeatedly flickers", () => {
    const camera = new OrthographicCamera(-22, 22, 14, -14, 0.1, 200);
    const framing = new WaveCamera();
    const enemies = [new Vector3(-2, 0, 0), new Vector3(2, 0, 0)];
    const engaged = [...enemies, new Vector3(7, 1, -1)];
    step(camera, framing, enemies, 240);
    const start = framing.pivot.clone();
    const startZoom = framing.zoom;
    const settled = new WaveCamera();
    step(camera, settled, engaged, 240);
    const fullPan = start.distanceTo(settled.pivot);
    const fullZoom = Math.abs(Math.log(settled.zoom / startZoom));
    const pan: number[] = [];
    const zoom: number[] = [];
    for (let frame = 0; frame < 360; frame++) {
      step(camera, framing, frame % 30 < 15 ? engaged : enemies, 1);
      if (frame >= 180) {
        pan.push(framing.pivot.distanceTo(start));
        zoom.push(Math.log(framing.zoom / startZoom));
      }
    }
    expect(Math.max(...pan) - Math.min(...pan)).toBeLessThan(fullPan * 0.25);
    expect(Math.max(...zoom) - Math.min(...zoom)).toBeLessThan(fullZoom * 0.25);
  });

  it("resumes exactly from the manual pose and eases pan and zoom towards the wave", () => {
    const camera = new OrthographicCamera(-22, 22, 14, -14, 0.1, 200);
    const framing = new WaveCamera();
    const manualPivot = new Vector3(9, 2, 8);
    const manualZoom = 15;
    framing.reset(manualPivot, manualZoom);
    const points = [new Vector3(-7, 0, -5), new Vector3(7, 1, -3)];

    step(camera, framing, points, 1);
    expect(framing.pivot.equals(manualPivot)).toBe(true);
    expect(framing.zoom).toBe(manualZoom);
    step(camera, framing, points, 1);
    expect(framing.pivot.distanceTo(manualPivot)).toBeLessThan(0.05);
    expect(framing.zoom).toBeGreaterThan(manualZoom * 0.99);
    expect(framing.zoom).toBeLessThan(manualZoom);
    step(camera, framing, points, 300);
    for (const point of points) {
      const projected = point.clone().project(camera);
      expect(Math.abs(projected.x)).toBeLessThan(area.right);
      expect(Math.abs(projected.y)).toBeLessThan(area.top);
    }
  });
});

describe("waveReachableDefenses", () => {
  const defenses: DefenseSnapshot[] = [
    { id: "early", type: "vibration_zone", position: [2, 2], level: 1, targetMode: "first" },
    { id: "late", type: "arc_spine", position: [9, 2], level: 1, targetMode: "last" },
    { id: "idle", type: "current_cannon", position: [20, 2], level: 1, targetMode: "first" },
  ];

  it("keeps defenses on the remaining route, including between enemies and before they arrive", () => {
    const waypoints = [[0, 2], [14, 2]] as const;
    expect(waveReachableDefenses(defenses, [{ waypoints, progress: 0 }]).map(({ id }) => id)).toEqual(["early", "late"]);
    expect(waveReachableDefenses(defenses, [{ waypoints, progress: 0.2 }]).map(({ id }) => id)).toEqual(["early", "late"]);
    expect(waveReachableDefenses(defenses, [{ waypoints, progress: 0.35 }]).map(({ id }) => id)).toEqual(["late"]);
    expect(waveReachableDefenses(defenses, [{ waypoints, progress: 0.95 }])).toEqual([]);
    expect(waveReachableDefenses(defenses, [])).toEqual([]);
  });

  it("retains a defense for a later pass on a looping path", () => {
    const waypoints = [[0, 2], [12, 2], [12, 6], [2, 6], [2, 2]] as const;
    expect(waveReachableDefenses(defenses, [{ waypoints, progress: 0.7 }]).map(({ id }) => id)).toContain("early");
  });

  it("excludes terrain-blocked routes and keeps valid coverage on the same terrain", () => {
    const defense: DefenseSnapshot = { id: "laser", type: "arc_spine", position: [1, 1], level: 1, targetMode: "first" };
    const terrain: TerrainRegion[] = [
      { position: [1, 1], size: [2, 2], height: -1 },
      { position: [4, 1], size: [1, 2], height: -1 },
    ];
    const hidden = { waypoints: [[4, 1], [4, 2]] as const, progress: 0 };
    const visible = { waypoints: [[1, 1], [2, 1]] as const, progress: 0 };
    expect(waveReachableDefenses([defense], [hidden])).toEqual([defense]);
    expect(waveReachableDefenses([defense], [hidden], terrain)).toEqual([]);
    expect(waveReachableDefenses([defense], [visible, hidden], terrain)).toEqual([defense]);
  });

  it("keeps defenses reachable by groups that have yet to spawn on another path", () => {
    const clearedFront = [[0, 2], [14, 2]] as const;
    const pendingFront = [[19, 0], [19, 5]] as const;
    expect(waveReachableDefenses(defenses, [
      { waypoints: clearedFront, progress: 0.95 }, { waypoints: pendingFront, progress: 0 },
    ]).map(({ id }) => id)).toEqual(["idle"]);
    expect(waveReachableDefenses(defenses, [{ waypoints: clearedFront, progress: 0.95 }])).toEqual([]);
  });
});
