import * as THREE from "three";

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
