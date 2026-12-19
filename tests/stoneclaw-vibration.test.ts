import { describe, it, expect } from "vitest";
import { Box3 } from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { vibrationArrivalSec } from "../src/game/vibration-pulses.js";
import { makeSurface, createField } from "../src/render/terrain-lab/surface.js";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.js";
import {
  foot,
  radius,
  seismicBed,
  stroke,
} from "../src/render/terrain-lab/seismic-bed.js";
import { vibrationZone } from "../src/render/terrain-lab/vibration-zone.js";

const doc = source as unknown as MapDocument;
const scale = doc.gridSize[0] / doc.gridSize[1];
const { stompSec, cycleSec, echoDelaySec } = VIBRATION_PULSE;
const field = createField(doc, 42);
function setup() {
  const geo = makeSurface(field, 4);
  const ground = walkingSurface(geo, scale, 10);
  const bed = seismicBed(geo, doc);
  return { geo, ground, bed };
}
describe("Vibration Zone on Drowned Terrace", () => {
  it("lands the moving weight on the anvil at the campaign stomp, then rebounds", () => {
    const { ground } = setup();
    const tower = vibrationZone(doc, ground.height);
    const { hammer, anvilY } = tower;
    const clearance = () => {
      tower.scene.updateMatrixWorld(true);
      return new Box3().setFromObject(hammer).min.y - anvilY;
    };
    tower.update(stompSec - 0.2, true, true);
    expect(clearance()).toBeGreaterThan(0.45);
    tower.update(stompSec, true, true);
    expect(clearance()).toBeCloseTo(0, 5);
    tower.update(stompSec + 0.04, true, true);
    expect(clearance()).toBeGreaterThan(0.04);
    expect(stroke(stompSec + cycleSec).travel).toBeCloseTo(0);
    tower.update(1, false, true);
    expect(tower.scene.visible).toBe(false);
  });
  it("propagates two crests across the walking surface without moving the grid or the ballistics reference", () => {
    const { geo, bed, ground } = setup();
    const { position, normal } = geo.attributes;
    const original = position.array.slice(),
      normals = normal.array.slice();
    const [x, z] = foot;
    const pathY = (d: number) => ground.height(x - d, z * scale);
    const base = pathY(1),
      far = pathY(3);
    const peak = vibrationArrivalSec(1, radius) + 0.055;
    bed.update(peak, true);
    expect(pathY(1) - base).toBeGreaterThan(0.085);
    expect(ground.restingHeight(x - 1, z * scale)).toBe(base);
    expect(pathY(3)).toBe(far);
    expect(ground.height(x, z * scale)).toBe(
      ground.restingHeight(x, z * scale),
    );
    const first = pathY(1) - base;
    bed.update(peak, true);
    expect(pathY(1) - base).toBe(first);
    bed.update(peak + 0.125, true);
    expect(pathY(1)).toBeLessThan(base);
    bed.update(vibrationArrivalSec(3, radius) + 0.055, true);
    expect(pathY(3)).toBeGreaterThan(far);
    bed.update(peak + echoDelaySec, true);
    expect(pathY(1) - base).toBeCloseTo(first * 0.62, 5);
    expect(
      position.array.every((v, i) => i % 3 === 1 || v === original[i]),
    ).toBe(true);
    expect(normal.array.every(Number.isFinite)).toBe(true);
    for (const enabled of [false, true]) {
      bed.update(peak, true);
      bed.update(enabled ? cycleSec : peak, enabled);
      expect(position.array.every((v, i) => v === original[i])).toBe(true);
      expect(normal.array.every((v, i) => v === normals[i])).toBe(true);
    }
  });
  it("leaves the independent ramp motion intact when the pulse is disabled", () => {
    const { ground, bed } = setup();
    ground.move(0.5, true);
    const before = ground.height(10, 1.5 * scale);
    expect(before).not.toBe(ground.restingHeight(10, 1.5 * scale));
    bed.update(0.33, true);
    bed.update(0.33, false);
    expect(ground.height(10, 1.5 * scale)).toBe(before);
  });
});
