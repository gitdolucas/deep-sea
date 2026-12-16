import * as THREE from "three";
import { MAP_SAND_BORDER } from "./constants.js";
import type { MapTileModels } from "./map-tile-models.js";

const FALLBACK_HEIGHT = MAP_SAND_BORDER.drop + 0.07;
const FALLBACK_STONE = {
  geometry: new THREE.BoxGeometry(0.99, FALLBACK_HEIGHT, 0.99).translate(0, FALLBACK_HEIGHT / 2, 0),
  material: new THREE.MeshStandardMaterial({ color: 0x657579, roughness: 0.91 }),
};

/** Instances occupy one row outside the playable grid, including its four corners. */
export function createMapStoneBorder(
  [width, depth]: readonly [number, number],
  surfaceY: number,
  models?: MapTileModels,
): THREE.Group {
  const model = models?.get("border-stone");
  const parts = model?.floor ?? [FALLBACK_STONE];
  const baseY = surfaceY - (model?.surfaceY ?? FALLBACK_HEIGHT);
  const halfX = (width - 1) / 2;
  const halfZ = (depth - 1) / 2;
  const count = 2 * (width + depth) + 4;
  const batches = parts.map(({ geometry, material }) => new THREE.InstancedMesh(geometry, material, count));
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  let index = 0;

  function addStone(gx: number, gz: number): void {
    const hash = Math.imul(gx + 3, 0x8da6b343) ^ Math.imul(gz + 3, 0xd8163841);
    const yaw = ((hash >>> 8) & 3) * Math.PI / 2;
    matrix.makeRotationY(yaw).setPosition(gx - halfX, baseY, gz - halfZ);
    tint.setScalar(0.84 + ((hash >>> 16) & 15) / 100);
    for (const batch of batches) {
      batch.setMatrixAt(index, matrix);
      batch.setColorAt(index, tint);
    }
    index++;
  }

  for (let gx = -1; gx <= width; gx++) {
    addStone(gx, -1);
    addStone(gx, depth);
  }
  for (let gz = 0; gz < depth; gz++) {
    addStone(-1, gz);
    addStone(width, gz);
  }

  const border = new THREE.Group();
  border.name = "map_stone_border";
  for (const stones of batches) {
    stones.raycast = () => {};
    border.add(stones);
  }
  return border;
}
