import { MathUtils, Vector3, type OrthographicCamera } from "three";
import { attackRangeTiles, auraRadiusTiles } from "../game/combat-balance.js";
import { distanceSqPointToSegment, tileDistance } from "../game/spatial.js";
import type { DefenseSnapshot, GridPos } from "../game/types.js";

const MAX_WAVE_ZOOM = 5.2;
const FRAME_PADDING = 1.45;
const EDGE_PADDING = 0.5;
const FRAME_TRANSITION_SEC = 1;
// A critically damped spring settles about 90% of the way to a static target in this time.
const FRAME_RESPONSE_RATE = 4 / FRAME_TRANSITION_SEC;
const MAX_CAMERA_STEP_SEC = 1 / 30;
const MAX_PAN_SCREEN_HEIGHTS_PER_SEC = 1.5;
const MAX_ZOOM_RATIO_PER_SEC = 3;

/** The usable screen rectangle in normalized device coordinates. */
export interface WaveCameraArea {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export interface RemainingWavePath {
  waypoints: readonly GridPos[];
  /** Progress of the last living enemy; zero while other enemies still have to spawn on this path. */
  progress: number;
}

/** Trim the path at the rear-most enemy, using the same distance-based progress as enemy movement. */
function remainingWaypoints({ waypoints, progress }: RemainingWavePath): readonly GridPos[] {
  if (waypoints.length < 2) return [];
  const lengths = waypoints.slice(1).map((point, i) => tileDistance(waypoints[i]!, point));
  let distance = MathUtils.clamp(progress, 0, 1) * lengths.reduce((total, length) => total + length, 0);
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (distance > length && i < lengths.length - 1) {
      distance -= length;
      continue;
    }
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    const t = length > 0 ? MathUtils.clamp(distance / length, 0, 1) : 1;
    return [[MathUtils.lerp(a[0], b[0], t), MathUtils.lerp(a[1], b[1], t)], ...waypoints.slice(i + 1)];
  }
  return [];
}

/** Keep a defense framed as long as an unreleased or living enemy can still pass through its range. */
export function waveReachableDefenses(
  defenses: readonly DefenseSnapshot[],
  paths: readonly RemainingWavePath[],
): readonly DefenseSnapshot[] {
  const remainingPaths = paths.map(remainingWaypoints);
  return defenses.filter((defense) => {
    const radius = defense.type === "vibration_zone" || defense.type === "ink_veil"
      ? auraRadiusTiles(defense.type, defense.level)
      : attackRangeTiles(defense.type, defense.level);
    const [x, z] = defense.position;
    return remainingPaths.some((waypoints) => waypoints.slice(1).some(([bx, bz], i) => {
      const [ax, az] = waypoints[i]!;
      return distanceSqPointToSegment(x, z, ax, az, bx, bz) <= radius ** 2;
    }));
  });
}

/** Fits subjects in screen space, preserving the board's fixed isometric viewing angle. */
export class WaveCamera {
  readonly pivot = new Vector3();
  zoom = 1;
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly normal = new Vector3();
  private readonly center = new Vector3();
  private readonly pivotVelocity = new Vector3();
  private readonly pivotError = new Vector3();
  private readonly pivotTerm = new Vector3();
  private readonly pivotDelta = new Vector3();
  private zoomVelocity = 0;
  private holdFirstFrame = false;

  reset(pivot: Vector3, zoom: number): void {
    this.pivot.copy(pivot);
    this.zoom = zoom;
    this.pivotVelocity.set(0, 0, 0);
    this.zoomVelocity = 0;
    this.holdFirstFrame = true;
  }

  private movePivot(target: Vector3, camera: OrthographicCamera, seconds: number): void {
    // Retain velocity as subjects enter or leave the bounds, so the pan cannot reverse abruptly.
    const rate = FRAME_RESPONSE_RATE;
    const decay = Math.exp(-rate * seconds);
    const error = this.pivotError.subVectors(this.pivot, target);
    const term = this.pivotTerm.copy(this.pivotVelocity).addScaledVector(error, rate);
    const delta = this.pivotDelta.copy(error).addScaledVector(term, seconds).multiplyScalar(decay).sub(error);
    this.pivotVelocity.addScaledVector(term, -rate * seconds).multiplyScalar(decay);
    const maxSpeed = (camera.top - camera.bottom) / this.zoom * MAX_PAN_SCREEN_HEIGHTS_PER_SEC;
    this.pivotVelocity.clampLength(0, maxSpeed);
    this.pivot.add(delta.clampLength(0, maxSpeed * seconds));
  }

  private moveZoom(target: number, seconds: number): void {
    // Spring in log space, because orthographic zoom represents magnification.
    const rate = FRAME_RESPONSE_RATE;
    const decay = Math.exp(-rate * seconds);
    const logZoom = Math.log(this.zoom);
    const error = logZoom - Math.log(target);
    const term = this.zoomVelocity + rate * error;
    const delta = (error + term * seconds) * decay - error;
    const maxSpeed = Math.log(MAX_ZOOM_RATIO_PER_SEC);
    this.zoomVelocity = MathUtils.clamp((this.zoomVelocity - rate * term * seconds) * decay, -maxSpeed, maxSpeed);
    this.zoom = Math.exp(logZoom + MathUtils.clamp(delta, -maxSpeed * seconds, maxSpeed * seconds));
  }

  step(
    dt: number,
    camera: OrthographicCamera,
    offset: Vector3,
    points: readonly Vector3[],
    area: WaveCameraArea,
    overviewPivot: Vector3,
    overviewZoom: number,
  ): void {
    const seconds = Math.min(dt, MAX_CAMERA_STEP_SEC);
    // First frame after handing over the manual camera stays exactly at its last pose.
    if (this.holdFirstFrame) {
      this.holdFirstFrame = false;
      return;
    }
    if (seconds <= 0) return;
    if (points.length === 0) {
      this.movePivot(overviewPivot, camera, seconds);
      this.moveZoom(overviewZoom, seconds);
      return;
    }

    this.normal.copy(offset).normalize();
    this.right.set(0, 1, 0).cross(this.normal).normalize();
    this.up.crossVectors(this.normal, this.right);
    this.center.set(0, 0, 0);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const point of points) {
      const x = point.dot(this.right);
      const y = point.dot(this.up);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      this.center.add(point);
    }
    this.center.divideScalar(points.length);

    const halfW = (camera.right - camera.left) / 2;
    const halfH = (camera.top - camera.bottom) / 2;
    const zoom = Math.min(
      MAX_WAVE_ZOOM,
      halfW * (area.right - area.left) / (maxX - minX + FRAME_PADDING * 2),
      halfH * (area.top - area.bottom) / (maxY - minY + FRAME_PADDING * 2),
    );
    const screenCenterX = (area.left + area.right) / 2;
    const screenCenterY = (area.bottom + area.top) / 2;
    this.center.addScaledVector(this.right, (minX + maxX) / 2 - this.center.dot(this.right) - screenCenterX * halfW / zoom);
    this.center.addScaledVector(this.up, (minY + maxY) / 2 - this.center.dot(this.up) - screenCenterY * halfH / zoom);
    this.movePivot(this.center, camera, seconds);

    // Account for pan lag in the target zoom, then approach that target continuously.
    const currentX = this.pivot.dot(this.right);
    const currentY = this.pivot.dot(this.up);
    const maxVisibleZoom = Math.min(
      halfW * 0.96 / (Math.max(Math.abs(minX - currentX), Math.abs(maxX - currentX)) + EDGE_PADDING),
      halfH * 0.96 / (Math.max(Math.abs(minY - currentY), Math.abs(maxY - currentY)) + EDGE_PADDING),
    );
    this.moveZoom(Math.min(zoom, maxVisibleZoom), seconds);
  }
}
