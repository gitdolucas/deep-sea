import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import { regionHeightAt } from "../game/map-terrain.js";
import type { WaveCameraArea } from "./wave-camera.js";

/**
 * {@link GameApp.applyCameraFromPivot} centers the view on world point
 * `cameraCinematicPivot + mapPanOffset`.
 * Given a board point in world space (placement tile or defense foot), set cinematic pivot to
 * `target` so the view centers on that point (subtract residual map pan offset).
 * Used for placement cruise/lock and defense focus.
 */
export function placementCinematicPivotForCellWorld(
  cellWorld: THREE.Vector3,
  mapPanOffset: THREE.Vector3,
  target: THREE.Vector3,
): THREE.Vector3 {
  return target.copy(cellWorld).sub(mapPanOffset);
}

/** Effective orbit look-at world position from stored cinematic pivot + pan (for tests / asserts). */
export function effectiveLookAtWorld(
  cameraCinematicPivot: THREE.Vector3,
  mapPanOffset: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  return out.copy(cameraCinematicPivot).add(mapPanOffset);
}

/** Board silhouette: the outer stones and the actual corners of each terrain surface. */
export function playableBoardFramePoints(
  doc: Pick<MapDocument, "gridSize" | "terrain">,
  surfaceY: number,
  stoneBorderWidth: number,
): THREE.Vector3[] {
  const [width, depth] = doc.gridSize;
  const halfX = (width - 1) / 2;
  const halfZ = (depth - 1) / 2;
  const outerX = width / 2 + stoneBorderWidth;
  const outerZ = depth / 2 + stoneBorderWidth;
  const points: THREE.Vector3[] = [];
  for (const x of [-outerX, outerX]) {
    for (const z of [-outerZ, outerZ]) points.push(new THREE.Vector3(x, surfaceY, z));
  }
  for (const region of doc.terrain ?? []) {
    const [rx, rz] = region.position;
    const [rw, rd] = region.size;
    for (const x of [rx - 0.5, rx + rw - 0.5]) {
      for (const z of [rz - 0.5, rz + rd - 0.5]) {
        points.push(new THREE.Vector3(x - halfX, surfaceY + regionHeightAt(region, x, z), z - halfZ));
      }
    }
  }
  return points;
}

/** Largest centered orthographic shot that contains the board in the usable screen area. */
export function fitPlayableBoardFrame(
  points: readonly THREE.Vector3[],
  camera: THREE.OrthographicCamera,
  offset: THREE.Vector3,
  area: WaveCameraArea,
  pivot: THREE.Vector3,
  maxZoom: number,
): number {
  const normal = offset.clone().normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of points) {
    const x = point.dot(right);
    const y = point.dot(up);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const halfW = (camera.right - camera.left) / 2;
  const halfH = (camera.top - camera.bottom) / 2;
  const padding = 0.25;
  const zoom = Math.min(maxZoom,
    halfW * (area.right - area.left) / (maxX - minX + padding * 2),
    halfH * (area.top - area.bottom) / (maxY - minY + padding * 2),
  );
  const centerX = (area.left + area.right) / 2;
  const centerY = (area.top + area.bottom) / 2;
  pivot.copy(right).multiplyScalar((minX + maxX) / 2 - centerX * halfW / zoom)
    .addScaledVector(up, (minY + maxY) / 2 - centerY * halfH / zoom);
  return zoom;
}
