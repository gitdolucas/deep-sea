import * as T from "three";
import type { Mutation } from "./mob-mutations.js";
import { support, type Shift, type Height } from "./shoal-paths.js";
import { POSES, type Rig } from "./shoal-rig.js";
import type { FootTargets } from "./stoneclaw-ik.js";

type Level = Mutation["level"];
const tau = Math.PI * 2;
const rotation = new T.Euler();
// Juveniles take nearly six steps a second. Let them stumble every other step.
export const stumblePeriod = (level: Level) => (level === 1 ? 2 : 1);

// The broken plate marks the weak side. Buckle quickly under load, then
// spend the rest of the stride levering the thorax back up on the good legs.
export function stagger(
  root: T.Matrix4,
  scratch: T.Matrix4,
  cycle: number,
  level: Level,
) {
  const side = level === 2 ? 1 : -1;
  const phase = (tau * cycle) / stumblePeriod(level);
  const buckle = (0.5 + 0.5 * Math.sin(phase)) ** 3;
  const catchUp = Math.sin(phase - 0.72 * buckle);
  rotation.set(
    0.035 + 0.053 * buckle + 0.027 * Math.sin(2 * phase + 0.8),
    side * 0.078 * catchUp,
    -side *
      (0.026 + (0.097 + 0.014 * level) * buckle - 0.043 * Math.cos(phase)),
    "ZXY",
  );
  root.multiply(
    scratch
      .makeRotationFromEuler(rotation)
      .setPosition(-0.94 * catchUp, -0.63 * buckle, 0.54 * Math.cos(phase)),
  );
}

export function drags(index: number, level: Level) {
  return level === 2
    ? index === 4 || index === 6
    : index === 0 || index === level;
}

// In the level frame the damaged toes trail behind the hip even during
// recovery. Their small inward scrape replaces the usual high swing.
export function scrape(
  target: T.Vector3,
  toe: T.Vector3,
  spread: number,
  cycle: number,
  index: number,
) {
  const a = tau * cycle + index * 0.7;
  target.copy(toe).multiplyScalar(spread);
  target.x -= (toe.x < 0 ? 2.6 : 4.8) + 1.05 * Math.cos(a);
  target.z += 1.28 * Math.sin(a) + 0.43 * Math.sin(2 * a);
  target.y = 0.13 * Math.max(0, Math.sin(a)) ** 4;
}

// One shared callback for the instanced and skeletal IK solvers. Keep the
// unbiased terrain frame separate from the tilting body.
export function draggingFeet() {
  const ground = new T.Matrix4();
  let place: FootTargets,
    level: Level,
    spread: number,
    scale: number,
    shift: Shift | undefined;
  const solve: FootTargets = (index, cycle, offset, toe, height, target) => {
    if (!drags(index, level))
      return place(index, cycle, offset, toe, height, target);
    scrape(target, toe, spread, cycle, index);
    const lift = scale * target.y;
    target.applyMatrix4(ground);
    target.y =
      height(target.x, target.z) + support(shift, target.x, target.z) + lift;
  };
  return (
    root: T.Matrix4,
    normal: FootTargets,
    m: Mutation,
    stance: number,
    unit: number,
    displacement?: Shift,
  ) => {
    ground.copy(root);
    place = normal;
    level = m.level;
    spread = stance;
    scale = unit;
    shift = displacement;
    return solve;
  };
}

// Reuse the same two-bone solver on flat ground for recorded playback.
export function bakeStagger(
  rig: Rig,
  data: Float32Array,
  start: number,
  level: Level,
  step: number,
  spread: number,
) {
  const flat: Height = () => 0;
  const root = new T.Matrix4(),
    scratch = new T.Matrix4();
  const place: FootTargets = (index, cycle, offset, toe, _height, target) => {
    if (drags(index, level)) return scrape(target, toe, spread, cycle, index);
    const phase = (cycle + offset) % 1;
    const swing = Math.max(0, (phase - 0.6) / 0.4);
    target.copy(toe).multiplyScalar(spread);
    target.x += step * (0.3 - phase + swing * swing * (3 - 2 * swing));
    target.y = 1.68 * Math.sin(swing * Math.PI) ** 2;
  };
  for (let i = 0; i < POSES * stumblePeriod(level); i++) {
    const cycle = i / POSES;
    stagger(root.identity(), scratch, cycle, level);
    rig.solve(data, start + i, root, cycle, flat, place);
  }
}

// Roll onto the damaged flank, then kick the tail late to recover.
// Deform only the render spine. Targeting keeps the simulation's path.
export function listAngle(beat: number, level: Level) {
  const side = level === 2 ? -1 : 1;
  return (
    side * (0.15 + 0.37 * (0.5 + 0.5 * Math.sin(beat)) ** 3) +
    0.115 * Math.sin(beat * 2 + 0.4)
  );
}
export function limpSwim(
  p: T.Vector3,
  u: number,
  length: number,
  beat: number,
  side: T.Vector3,
) {
  const sag = (0.5 + 0.5 * Math.sin(beat - 0.6)) ** 3;
  const tail = T.MathUtils.smoothstep(u, 0.38, 1);
  const wave = beat * 2 - 3.2 * u;
  p.y +=
    length *
    ((0.42 - u) * (0.14 * sag - 0.045) -
      tail * (0.08 + 0.052 * Math.sin(wave)));
  const recoil = Math.sin(wave - 0.82 * Math.cos(wave));
  p.addScaledVector(side, length * tail * (0.064 * recoil - 0.036 * sag));
}
