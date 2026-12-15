import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { worldFromGrid } from "../src/render/board.js";
import {
  MAP_BOARD_INTRO_PROJECT_Y,
  compareGridCellsScreenOrder,
} from "../src/render/map-board-intro.js";
import type { MapDocument } from "../src/game/map-types.js";

function orthoCameraLikeGameApp(): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-14, 14, 14, -14, 0.1, 200);
  const pivot = new THREE.Vector3(0, 0, 0);
  const offset = new THREE.Vector3(6, 14, 12);
  cam.position.copy(pivot).add(offset);
  cam.lookAt(pivot);
  cam.updateMatrixWorld(true);
  return cam;
}

function projectedNdcs(
  doc: MapDocument,
  gx: number,
  gz: number,
  camera: THREE.Camera,
  scratch: THREE.Vector3,
): { x: number; y: number } {
  scratch.copy(worldFromGrid(gx, gz, doc, MAP_BOARD_INTRO_PROJECT_Y));
  scratch.project(camera);
  return { x: scratch.x, y: scratch.y };
}

describe("compareGridCellsScreenOrder", () => {
  const doc = { gridSize: [5, 7] } as unknown as MapDocument;
  const camera = orthoCameraLikeGameApp();
  const sa = new THREE.Vector3();
  const sb = new THREE.Vector3();

  it("is antisymmetric", () => {
    const a = { gx: 1, gz: 2 };
    const b = { gx: 3, gz: 4 };
    const ab = compareGridCellsScreenOrder(a, b, doc, camera, sa, sb);
    const ba = compareGridCellsScreenOrder(b, a, doc, camera, sa, sb);
    expect(ab).toBe(-ba);
  });

  it("orders tiles by descending NDC y then ascending NDC x", () => {
    const cells: { gx: number; gz: number }[] = [];
    const [gw, gd] = doc.gridSize;
    for (let gx = 0; gx < gw; gx++) {
      for (let gz = 0; gz < gd; gz++) {
        cells.push({ gx, gz });
      }
    }
    cells.sort((p, q) =>
      compareGridCellsScreenOrder(p, q, doc, camera, sa, sb),
    );
    const sc = new THREE.Vector3();
    for (let i = 0; i < cells.length - 1; i++) {
      const p0 = projectedNdcs(doc, cells[i]!.gx, cells[i]!.gz, camera, sc);
      const p1 = projectedNdcs(doc, cells[i + 1]!.gx, cells[i + 1]!.gz, camera, sc);
      expect(
        p0.y > p1.y - 1e-5 ||
          (Math.abs(p0.y - p1.y) <= 1e-5 && p0.x <= p1.x + 1e-5),
      ).toBe(true);
    }
  });
});
