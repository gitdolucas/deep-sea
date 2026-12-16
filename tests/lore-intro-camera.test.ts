import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { sampleLoreCamera } from "../src/render/lore-intro-camera.js";
import { LORE_MAP } from "../src/render/lore-intro-scenario.js";
import {
  LORE_BEATS, LORE_CAMERA_KEYS, LORE_DEFENSE_CUES, LORE_DEFENSE_DIVE_START,
  LORE_DEFENSE_RISE_SEC, LORE_END, LORE_WAVE_START,
} from "../src/render/lore-intro-timeline.js";

const STEP = .0001;
const [width, depth] = LORE_MAP.gridSize;
const origin = new Vector3((width - 1) / 2, 0, (depth - 1) / 2);
const junctions = new Set([
  ...LORE_CAMERA_KEYS.map(({ time }) => time),
  ...LORE_BEATS.map(({ end }) => end),
]);

describe("lore camera rail", () => {
  it.each([16 / 9, 390 / 844])("preserves camera and lens velocity at junctions (aspect %f)", (aspect) => {
    const sample = (time: number) => {
      const camera = new PerspectiveCamera(50, aspect);
      sampleLoreCamera(camera, origin, time);
      return camera;
    };

    for (const time of junctions) {
      if (time <= 0 || time >= LORE_END) continue;
      const before = sample(time - STEP);
      const at = sample(time);
      const after = sample(time + STEP);
      const positionDelta = before.position.clone().add(after.position).addScaledVector(at.position, -2);
      expect(positionDelta.length() / STEP, `position at ${time}s`).toBeLessThan(.015);

      // The forward and up vectors together cover pitch, yaw and bank without Euler wraparound.
      for (const axis of [new Vector3(0, 0, -1), new Vector3(0, 1, 0)]) {
        const delta = axis.clone().applyQuaternion(before.quaternion)
          .add(axis.clone().applyQuaternion(after.quaternion))
          .addScaledVector(axis.clone().applyQuaternion(at.quaternion), -2);
        expect(delta.length() / STEP, `rotation at ${time}s`).toBeLessThan(.015);
      }

      for (const property of ["fov", "zoom"] as const) {
        const delta = Math.abs(before[property] + after[property] - 2 * at[property]) / STEP;
        expect(delta, `${property} at ${time}s`).toBeLessThan(.035);
      }
    }
  });

  it.each([16 / 9, 390 / 844])("frames all towers overhead and passes each before the wave (aspect %f)", (aspect) => {
    const camera = new PerspectiveCamera(50, aspect);
    const towers = LORE_MAP.defenses.map(({ id, position: [x, z] }) => ({
      id,
      center: new Vector3(x, .55, z).sub(origin),
    }));
    const erectedAt = LORE_DEFENSE_CUES.at(-1)!.start + LORE_DEFENSE_RISE_SEC;
    expect(LORE_DEFENSE_DIVE_START - erectedAt).toBeGreaterThan(1);
    const centerOfOverview = (erectedAt + LORE_DEFENSE_DIVE_START) / 2;
    sampleLoreCamera(camera, origin, centerOfOverview);
    expect(camera.getWorldDirection(new Vector3()).y).toBeLessThan(-.98);

    for (const { id, center } of towers) {
      const point = center.clone().project(camera);
      expect(Math.abs(point.x), id).toBeLessThan(.78);
      expect(Math.abs(point.y), id).toBeLessThan(.65);
    }

    const visited = new Set<string>();
    const point = new Vector3();
    for (let time = LORE_DEFENSE_DIVE_START; time < LORE_WAVE_START; time += 1 / 30) {
      sampleLoreCamera(camera, origin, time);
      for (const { id, center } of towers) {
        if (camera.position.distanceTo(center) > 2.3) continue;
        point.copy(center).project(camera);
        if (Math.abs(point.x) < .35 && Math.abs(point.y) < .4 && Math.abs(point.z) < 1) visited.add(id);
      }
    }
    expect([...visited]).toEqual(["promo-vibration", "promo-bubble", "promo-laser", "promo-cannon", "promo-arc"]);
  });
});
