import * as T from "three";
import { cuticle, horn } from "./mutation-shell.js";
import type { Height } from "./shoal-paths.js";
import type { Shark } from "./shark-school.js";

// A flake of tissue with a torn underside and a broken ivory tip. The same
// geometry is stretched into slivers at release, all in one instanced draw.
function fragment() {
  const { add, finish } = cuticle();
  // Broken lip with a curled tip and two torn strips of differing lengths.
  add(
    horn(
      [
        [-1.32, 0.39, -0.29, 0],
        [-0.61, 0.12, 0, 0.74],
        [0.12, 0.06, 0.12, 0.94],
        [0.74, 0.22, -0.06, 0.58],
        [1.15, 0.68, -0.19, 0],
      ],
      7,
    ).scale(1, 0.43, 0.78),
    0x53643b,
    0xbbba72,
  );
  add(
    horn(
      [
        [1, 0.18, -0.18, 0],
        [0.41, -0.17, -0.05, 0.54],
        [-0.36, -0.23, 0.02, 0.66],
        [-0.92, -0.03, -0.13, 0.23],
        [-1.17, 0.08, -0.36, 0],
      ],
      6,
    ).scale(1, 0.73, 0.84),
    0x642036,
    0xc2494a,
  );
  add(
    horn(
      [
        [0.47, -0.22, 0.03, 0.21],
        [0.64, -0.73, 0.31, 0.12],
        [0.97, -0.96, 0.28, 0],
      ],
      4,
    ),
    0x802338,
    0xdd8565,
  );
  add(
    horn(
      [
        [0.12, 0.12, 0.1, 0.51],
        [0.2, 0.74, -0.19, 0.31],
        [-0.44, 1.32, -0.41, 0],
      ],
      5,
    ),
    0xa97556,
    0xffefb6,
  );
  add(
    horn(
      [
        [-0.41, 0, 0.13, 0.31],
        [-0.48, -0.63, 0.23, 0.18],
        [-0.1, -1.34, 0.06, 0],
      ],
      4,
    ),
    0x8a2740,
    0xdf7055,
  );
  return finish();
}

const limit = 256;
export function shedding(height: Height) {
  const mesh = new T.InstancedMesh(
    fragment(),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    limit * 3,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const released = Array.from({ length: limit }, () => ({
    birth: -Infinity,
    radius: 0,
    origin: new T.Vector3(),
    velocity: new T.Vector3(),
    spin: new T.Quaternion(),
  }));
  const position = new T.Vector3(),
    drift = new T.Vector3(),
    axis = new T.Vector3();
  const scale = new T.Vector3(),
    rotation = new T.Quaternion(),
    angles = new T.Euler();
  const transform = new T.Matrix4();
  const rotationDelta = new T.Quaternion();
  let time = 0,
    previous = 0,
    cursor = 0,
    enabled = false;
  function begin(now: number, active: boolean) {
    previous = time;
    if (now < time || active !== enabled) {
      for (const item of released) item.birth = -Infinity;
      previous = now;
    }
    time = now;
    enabled = active;
    mesh.count = 0;
    mesh.visible = false;
  }

  const interval = (seed: number) =>
    1.36 + 0.48 * (0.5 + 0.5 * Math.sin(seed * 17));
  // The flake lifts from under the skin, hinges out, then leaves the
  // animated frame. Record only crossings, never emit twice while paused.
  function peel(seed: number, r: number, side: number, speed = 0) {
    const period = interval(seed);
    const local = (time + seed * period) % period;
    const age = local - 0.56;
    if (age < 0) {
      if (local === 0) return;
      const open = T.MathUtils.smoothstep(local, 0.02, 0.56);
      position.addScaledVector(drift, -r * (1 - open));
      rotation.setFromEuler(
        angles.set(0.4 * open, seed, side * (0.12 - open * 0.85)),
      );
      scale.setScalar(r * T.MathUtils.smoothstep(local, 0, 0.19));
      mesh.setMatrixAt(
        mesh.count++,
        transform.compose(position, rotation, scale),
      );
    } else if (age < time - previous) {
      const part = released[cursor++ % limit];
      part.birth = time - age;
      part.origin.copy(position);
      part.radius = r;
      part.spin.setFromEuler(angles.set(0.4, seed, -side * 0.73));
      part.velocity.copy(drift).multiplyScalar((speed ? 8 : 13) * r);
      // The spine runs towards the tail. Shed scales keep some forward momentum.
      if (speed) part.velocity.addScaledVector(axis, -speed * 0.36);
      part.velocity.y += 4 * r;
    }
  }
  function crab(thorax: T.Matrix4, level: number, seed: number, unit: number) {
    if (!enabled || mesh.count >= limit) return;
    const s = level === 2 ? 1 : -1;
    const z = 2.2 + 2 * Math.sin(seed * 27);
    position
      .set(
        s * (level === 1 ? 7.4 : level === 2 ? 9.4 : 11),
        level === 3 ? 12.2 : 10.7,
        z,
      )
      .applyMatrix4(thorax);
    drift.set(s, 0.21, 0.47).transformDirection(thorax);
    peel(seed, unit * 2.03, s);
  }
  function shark(e: Shark, data: Float32Array, offset: number, bank: number) {
    if (!enabled || mesh.count >= limit) return;
    // Match the shader's rolling cross-section halfway along the spine.
    position.fromArray(data, offset);
    axis
      .fromArray(data, offset + 4)
      .sub(drift.fromArray(data, offset - 4))
      .normalize();
    const seed = e.phase + 0.23 * e.mutation.level;
    const s = Math.floor(time / interval(seed) + seed) % 2 ? -1 : 1;
    drift
      .set(axis.z, 0, -axis.x)
      .normalize()
      .applyAxisAngle(axis, bank)
      .multiplyScalar(s);
    position.addScaledVector(
      drift,
      e.bodyLength * (e.mutation.level === 3 ? 0.06 : 0.046),
    );
    position.y += 0.038 * e.bodyLength;
    peel(seed, e.bodyLength * 0.037, s, e.speed);
  }
  function end() {
    if (!enabled) return;
    for (const part of released) {
      const age = time - part.birth;
      if (age >= 1.28) continue;
      const fade = 1 - T.MathUtils.smoothstep(age, 0.82, 1.28);
      for (let i = 0; i < 2; i++) {
        const radius = part.radius * fade * (i ? 0.53 : 1);
        // Water drag quickly bleeds off the outward impulse. Let gravity
        // settle both chips against the live seabed before they dissolve.
        const travel = (1 - Math.exp(-1.65 * age)) * (i ? 0.43 : 0.67);
        position.copy(part.origin).addScaledVector(part.velocity, travel);
        position.x += part.radius * age * Math.sin(age * 5 + i * 3);
        const floor = height(position.x, position.z) + radius * 0.46;
        position.y -= part.radius * (i ? 13 : 10) * age * age;
        const spin = Math.min(
          age,
          Math.sqrt(
            Math.max(0, part.origin.y - floor) / (part.radius * (i ? 13 : 10)),
          ),
        );
        position.y = Math.max(floor, position.y);
        rotation
          .copy(part.spin)
          .multiply(
            rotationDelta.setFromEuler(
              angles.set(spin * 5, spin * (i ? -7 : 3), spin * 4),
            ),
          );
        scale.set(radius, radius * (i ? 1.52 : 1), radius * (i ? 0.49 : 1));
        mesh.setMatrixAt(
          mesh.count++,
          transform.compose(position, rotation, scale),
        );
      }
    }
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = mesh.visible;
  }
  return { mesh, begin, crab, shark, end };
}
export type Shedding = ReturnType<typeof shedding>;
