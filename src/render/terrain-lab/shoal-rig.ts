import * as T from "three";
import { createWalker, type FootTargets } from "./stoneclaw-ik.js";
import type { Height } from "./shoal-paths.js";

export const POSES = 48;
export function rigData(
  actor: T.Group,
  skin: T.SkinnedMesh,
  clip: T.AnimationClip,
) {
  const walker = createWalker(actor, skin, clip);
  const bones = skin.skeleton.bones;
  const index = (name: string) => bones.findIndex((b) => b.name === name);
  const rest = (name: string) =>
    bones[index(name)].getWorldPosition(new T.Vector3());
  const legs = walker.legs.map((leg) => ({
    ...leg,
    hip: leg.hip.clone(),
    knee: leg.knee.clone(),
    u: bones.indexOf(leg.upper),
    l: bones.indexOf(leg.lower),
  }));
  const body = index("Thorax");
  const width = bones.length * 16;
  const cache = new Float32Array(width * POSES);
  const flat = () => 0;
  for (let i = 0; i < POSES; i++) {
    walker.update(i / POSES, flat);
    actor.updateMatrixWorld(true);
    skin.skeleton.update();
    cache.set(skin.skeleton.boneMatrices!, width * i);
  }
  skin.skeleton.pose();
  actor.updateMatrixWorld(true);
  const rootInverse = new T.Matrix4(),
    torso = new T.Matrix4(),
    matrix = new T.Matrix4();
  const hip = new T.Vector3(),
    knee = new T.Vector3(),
    axis = new T.Vector3(),
    pole = new T.Vector3();
  const dir = new T.Vector3(),
    rot = new T.Quaternion(),
    offset = new T.Vector3();

  // One rigid influence per vertex. Write the transform directly from bind
  // space, avoiding an Object3D tree and AnimationMixer per instance.
  function segment(
    dest: Float32Array,
    base: number,
    start: T.Vector3,
    bind: T.Vector3,
    a: T.Vector3,
    b: T.Vector3,
  ) {
    rot.setFromUnitVectors(bind, dir.subVectors(b, a).normalize());
    matrix.makeRotationFromQuaternion(rot);
    offset.copy(start).applyMatrix4(matrix).negate().add(a);
    matrix.setPosition(offset).toArray(dest, base);
  }

  function solve(
    dest: Float32Array,
    row: number,
    root: T.Matrix4,
    cycle: number,
    height: Height,
    place: FootTargets,
  ) {
    const base = width * row;
    const time = (cycle % 1) * POSES;
    const f = Math.floor(time),
      next = (f + 1) % POSES,
      t = time - f;
    rootInverse.copy(root).invert();
    let support = 0;
    for (const leg of legs) {
      place(leg.index, cycle, leg.offset, leg.toe, height, leg.target);
      leg.target.applyMatrix4(rootInverse);
      const swing = Math.max(0, (((cycle + leg.offset) % 1) - 0.6) / 0.4);
      support += leg.target.y - 1.68 * Math.sin(Math.PI * swing) ** 2;
    }
    const lift = T.MathUtils.clamp(support / 8, -1.2, 1.2);
    for (const bone of rigid) {
      for (let j = bone * 16; j < bone * 16 + 16; j++)
        dest[base + j] =
          cache[f * width + j] * (1 - t) + cache[next * width + j] * t;
      dest[base + bone * 16 + 13] += lift;
    }
    torso.fromArray(dest, base + 16 * body);
    for (const leg of legs) {
      const { target, a, b } = leg;
      hip.copy(leg.hip).applyMatrix4(torso);
      axis.subVectors(target, hip);
      const length = T.MathUtils.clamp(
        axis.length(),
        Math.abs(a - b) + 0.0001,
        a + b - 0.0001,
      );
      axis.normalize();
      pole.set(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
      const along = (a * a - b * b + length * length) / (2 * length);
      knee
        .copy(hip)
        .addScaledVector(axis, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
      target.copy(hip).addScaledVector(axis, length);
      segment(dest, base + 16 * leg.u, leg.hip, leg.femur, hip, knee);
      segment(dest, base + 16 * leg.l, leg.knee, leg.shank, knee, target);
    }
  }
  const rigid = bones
    .map((_, i) => i)
    .filter((i) => !legs.some((leg) => leg.u === i || leg.l === i));
  // Keep the original poses for adults. The fast cohort shares one
  // longer stride, baked in local space on flat ground for profiling.
  function bakeFast(step: number, spread: number) {
    const result = new Float32Array(cache.length * 2);
    result.set(cache);
    const root = new T.Matrix4();
    const place: FootTargets = (_, cycle, offset, toe, _height, target) => {
      const phase = (cycle + offset) % 1;
      const swing = Math.max(0, (phase - 0.6) / 0.4);
      target.copy(toe).multiplyScalar(spread);
      target.x += step * (0.3 - phase + swing * swing * (3 - 2 * swing));
      target.y = 1.68 * Math.sin(swing * Math.PI) ** 2;
    };
    for (let i = 0; i < POSES; i++)
      solve(result, POSES + i, root, i / POSES, flat, place);
    return result;
  }
  return {
    index,
    rest,
    width,
    cache,
    solve,
    bakeFast,
    stride: walker.stride,
    legs,
  };
}
export type Rig = ReturnType<typeof rigData>;

// A compact second mesh for the orthographic overview. Each leg has both
// segments and ends at exactly the same bind-space point as the source GLB.
export function distantMesh(rig: Rig) {
  const vertices: number[] = [],
    colors: number[] = [],
    joints: number[] = [],
    weights: number[] = [],
    indices: number[] = [];
  const color = new T.Color();
  const V = T.Vector3;
  function ring(
    owner: number,
    p: T.Vector3,
    axis: T.Vector3,
    rx: number,
    rz: number,
    n: number,
    tint: number,
  ) {
    const a = new V(0, 1, 0);
    if (Math.abs(axis.y) > 0.9) a.set(1, 0, 0);
    a.cross(axis).normalize();
    const b = new V().crossVectors(axis, a);
    const start = vertices.length / 3;
    color.setHex(tint);
    for (let i = 0; i < n; i++) {
      const t = (2 * Math.PI * i) / n;
      const q = p
        .clone()
        .addScaledVector(a, Math.cos(t) * rx)
        .addScaledVector(b, Math.sin(t) * rz);
      vertices.push(q.x, q.y, q.z);
      colors.push(color.r, color.g, color.b);
      joints.push(owner, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    return start;
  }
  function link(a: number, b: number, n: number) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (b - a === 1) indices.push(a, b + j, b + i);
      else if (b === vertices.length / 3 - 1) indices.push(a + i, a + j, b);
      else indices.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  function limb(
    owner: number,
    a: T.Vector3,
    b: T.Vector3,
    r: number,
    s: number,
    c: number,
    d: number,
    n = 3,
  ) {
    const axis = b.clone().sub(a).normalize();
    const start = ring(owner, a, axis, r, r, r ? n : 1, c);
    const end = ring(owner, b, axis, s, s, s ? n : 1, d);
    link(start, end, n);
  }
  function shell(
    owner: number,
    p: T.Vector3,
    x: number,
    y: number,
    z: number,
    c: number,
    d: number,
    n = 6,
  ) {
    const up = new V(0, 1, 0);
    const start = ring(
      owner,
      p.clone().addScaledVector(up, -y),
      up,
      0,
      0,
      1,
      c,
    );
    const mid = ring(owner, p, up, z, x, n, c);
    link(start, mid, n);
    const cap = ring(owner, p.clone().addScaledVector(up, y), up, 0, 0, 1, d);
    link(mid, cap, n);
  }
  for (const leg of rig.legs) {
    limb(leg.u, leg.hip, leg.knee, 1.55, 1.25, 0x982620, 0xff7c3b);
    limb(leg.l, leg.knee, leg.toe, 1.45, 0, 0xff6631, 0x340d22);
  }
  const body = rig.index("Thorax");
  shell(body, new V(0, 5.2, 0), 9, 4.7, 7.2, 0xdc3e22, 0xf88144, 8);
  shell(body, new V(0, 7.6, 0), 9.5, 4.8, 7.4, 0x263144, 0xa2beb7, 8);
  for (const s of [-1, 1]) {
    const id = s < 0 ? "L" : "R";
    const arm = "Cheliped_" + id,
      palm = "Propodus_" + id,
      jaw = "Dactyl_" + id;
    const wrist = rig.rest(palm);
    limb(rig.index(arm), rig.rest(arm), wrist, 1.8, 2, 0x76212a, 0xe04a21);
    shell(
      rig.index(palm),
      new V(11.6 * s, 6.2, 12),
      4,
      3.8,
      4.7,
      0xc53c1b,
      0xffb34e,
    );
    limb(
      rig.index(palm),
      new V(12 * s, 6.2, 13),
      new V(9 * s, 7, 20),
      2.6,
      0,
      0xf26928,
      0xffdd96,
    );
    limb(
      rig.index(jaw),
      rig.rest(jaw),
      new V(6 * s, 7, 19),
      2,
      0,
      0xfb7a32,
      0xffe798,
    );
    for (const z of [-3, 3])
      limb(
        body,
        new V(5 * s, 8, z),
        new V(7 * s, 13, z),
        1.7,
        0,
        0x61778a,
        0xffedbc,
      );
    shell(body, new V(3.3 * s, 8, 7.3), 1.1, 1.1, 1.1, 0xff9014, 0xffef60, 4);
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(joints, 4));
  geo.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
  geo.computeVertexNormals();
  return geo;
}
