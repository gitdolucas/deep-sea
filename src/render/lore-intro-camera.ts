import { MathUtils, type PerspectiveCamera, type Vector2, type Vector3 } from "three";
import { LORE_CAMERA_KEYS, LORE_EEL_FOLLOW_START, LORE_END, LORE_FREEZE_CUE } from "./lore-intro-timeline.js";

const times = LORE_CAMERA_KEYS.map(({ time }) => time);

/** Time-weighted Hermite tangents. Limit each channel to its neighboring key values. */
function makeChannel(values: readonly number[]) {
  const slopes = values.slice(1).map((value, i) => (value - values[i]!) / (times[i + 1]! - times[i]!));
  const tangents = values.map((_, i) => {
    if (i === 0 || i === values.length - 1) return 0;
    const left = slopes[i - 1]!;
    const right = slopes[i]!;
    if (left * right <= 0) return 0;
    const before = times[i]! - times[i - 1]!;
    const after = times[i + 1]! - times[i]!;
    const leftWeight = 2 * after + before;
    const rightWeight = after + 2 * before;
    return (leftWeight + rightWeight) / (leftWeight / left + rightWeight / right);
  });
  return (i: number, u: number, duration: number) => {
    const from = values[i]!;
    const to = values[i + 1]!;
    return MathUtils.lerp(from, to, MathUtils.smoothstep(u, 0, 1)) +
      duration * u * (1 - u) * ((1 - u) * tangents[i]! - u * tangents[i + 1]!);
  };
}

const x = makeChannel(LORE_CAMERA_KEYS.map(({ position }) => position[0]));
const y = makeChannel(LORE_CAMERA_KEYS.map(({ position }) => position[1]));
const z = makeChannel(LORE_CAMERA_KEYS.map(({ position }) => position[2]));
const fov = makeChannel(LORE_CAMERA_KEYS.map((key) => key.fov));
const zoom = makeChannel(LORE_CAMERA_KEYS.map((key) => key.zoom));
const shotZoom = makeChannel(LORE_CAMERA_KEYS.map((key) => key.shotZoom ?? 1));
const roll = makeChannel(LORE_CAMERA_KEYS.map((key) => key.roll));

const headings = LORE_CAMERA_KEYS.map(({ position, target }) => {
  const dx = target[0] - position[0];
  const dy = target[1] - position[1];
  const dz = target[2] - position[2];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
});
const unwrappedYaw: number[] = [];
for (const { yaw } of headings) {
  const previous = unwrappedYaw.at(-1) ?? yaw;
  const delta = yaw - previous;
  unwrappedYaw.push(previous + Math.atan2(Math.sin(delta), Math.cos(delta)));
}
const yaw = makeChannel(unwrappedYaw);
const pitch = makeChannel(headings.map((heading) => heading.pitch));

export function sampleLoreCamera(camera: PerspectiveCamera, origin: Vector3, seconds: number, eel?: Vector2): void {
  const time = MathUtils.clamp(seconds, 0, LORE_END);
  const index = times.findIndex((key) => key > time);
  const i = index < 0 ? times.length - 2 : index - 1;
  const duration = times[i + 1]! - times[i]!;
  const u = (time - times[i]!) / duration;

  camera.position.set(x(i, u, duration), y(i, u, duration), z(i, u, duration)).sub(origin);
  if (eel) {
    const follow = MathUtils.smoothstep(time, LORE_EEL_FOLLOW_START, LORE_EEL_FOLLOW_START + .32) *
      (1 - MathUtils.smoothstep(time, LORE_FREEZE_CUE.time + .52, LORE_FREEZE_CUE.time + 1.25));
    // Keep the rail's composition while correcting for the eel's exact position along the lane.
    const stagedX = MathUtils.lerp(0, 2.9, MathUtils.clamp((time - LORE_EEL_FOLLOW_START) /
      (LORE_FREEZE_CUE.time - LORE_EEL_FOLLOW_START), 0, 1));
    camera.position.x += (eel.x - stagedX) * follow;
    camera.position.z += (eel.y - 8) * follow;
  }
  camera.rotation.set(pitch(i, u, duration), yaw(i, u, duration), roll(i, u, duration), "YXZ");
  const baseZoom = zoom(i, u, duration);

  const lens = fov(i, u, duration);
  const halfHeight = Math.tan(MathUtils.degToRad(lens / 2)) / baseZoom;
  const expanded = halfHeight / camera.aspect;
  const limit = Math.tan(MathUtils.degToRad(46)) * Math.max(1, .46 / camera.aspect);
  const shoulder = .16;
  const lower = limit - shoulder;
  const blend = MathUtils.clamp((expanded - lower) / (2 * shoulder), 0, 1);
  const portraitHeight = Math.min(expanded, lower) + shoulder * blend * (2 - blend);
  const portraitLens = MathUtils.radToDeg(2 * Math.atan(baseZoom * portraitHeight));
  camera.fov = MathUtils.lerp(lens, portraitLens, 1 - MathUtils.smoothstep(camera.aspect, .56, 1.1));
  // Apply the final zoom after adapting the lens so the push is visible in portrait as well.
  const zoomStrength = MathUtils.lerp(.45, 1, MathUtils.smoothstep(camera.aspect, .5, 1.1));
  camera.zoom = baseZoom * MathUtils.lerp(1, shotZoom(i, u, duration), zoomStrength);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
