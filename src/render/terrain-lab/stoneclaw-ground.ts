import * as T from "three";

// The surface is an indexed, rectilinear height field with variable density.
// Only cache X/Z. Read current vertex heights on every contact query.
export function surfaceSampler(geometry: T.BufferGeometry, scaleZ: number) {
  const pos = geometry.getAttribute("position") as T.BufferAttribute;
  let columns = 1;
  while (columns < pos.count && pos.getZ(columns) === pos.getZ(0)) columns++;
  const xs = Array.from({ length: columns }, (_, i) => pos.getX(i));
  const zs = Array.from(
    { length: pos.count / columns },
    (_, j) => pos.getZ(j * columns) * scaleZ,
  );
  function interval(values: number[], v: number) {
    let low = 0,
      high = values.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (values[mid] <= v) low = mid;
      else high = mid;
    }
    return low;
  }
  // Ballistics step on a fixed clock and must not read the previous rendered
  // frame's transient displacement. Foot contacts always sample the live mesh.
  const resting = Float32Array.from({ length: pos.count }, (_, i) =>
    pos.getY(i),
  );
  function height(x: number, z: number, rest = false) {
    const i = interval(xs, x),
      j = interval(zs, z);
    const u = (x - xs[i]) / (xs[i + 1] - xs[i]);
    const v = (z - zs[j]) / (zs[j + 1] - zs[j]);
    const k = j * columns + i;
    const a = rest ? resting[k] : pos.getY(k),
      b = rest ? resting[k + 1] : pos.getY(k + 1),
      c = rest ? resting[k + columns] : pos.getY(k + columns),
      d = rest ? resting[k + columns + 1] : pos.getY(k + columns + 1);
    // Same alternating diagonals as makeSurface.
    if ((i + j) % 2)
      return u + v <= 1
        ? a + (b - a) * u + (c - a) * v
        : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return u < v
      ? a + (d - c) * u + (c - a) * v
      : a + (b - a) * u + (d - b) * v;
  }

  return { pos, columns, xs, zs, height };
}

export function walkingSurface(
  geometry: T.BufferGeometry,
  scaleZ: number,
  laneX: number,
) {
  const { pos, columns, xs, zs, height } = surfaceSampler(geometry, scaleZ);
  const normals = geometry.getAttribute("normal") as T.BufferAttribute;

  // Local moving relief for the ramp stress test. Update only the strip
  // under the animal, including neighbouring normals, without rebuilding it.
  const patch: { k: number; base: number; weight: number; phase: number }[] =
    [];
  for (let j = 1; j < zs.length - 1; j++)
    for (let i = 1; i < columns - 1; i++) {
      const dx = xs[i] - laneX,
        dz = zs[j] / scaleZ - 1.5;
      if (Math.abs(dx) > 0.82 || Math.abs(dz) > 1.16) continue;
      const k = j * columns + i;
      const weight =
        (1 - T.MathUtils.smoothstep(Math.abs(dx), 0.37, 0.66)) *
        (1 - T.MathUtils.smoothstep(Math.abs(dz), 0.75, 1));
      patch.push({ k, base: pos.getY(k), weight, phase: dx * 8 + dz * 6 });
    }
  const first = patch[0].k,
    count = patch[patch.length - 1].k - first + 1;
  const original = normals.array.slice(first * 3, (first + count) * 3);
  let active = false;
  function move(time: number, enabled: boolean) {
    if (!enabled && !active) return;
    active = enabled;
    for (const { k, base, weight, phase } of patch) {
      pos.setY(
        k,
        base +
          (enabled ? 0.045 * weight * Math.sin(phase - Math.PI * time) : 0),
      );
    }
    if (enabled) {
      for (const { k } of patch) {
        const dx =
          (pos.getY(k + 1) - pos.getY(k - 1)) /
          (pos.getX(k + 1) - pos.getX(k - 1));
        const dz =
          (pos.getY(k + columns) - pos.getY(k - columns)) /
          (pos.getZ(k + columns) - pos.getZ(k - columns));
        const s = 1 / Math.hypot(dx, 1, dz);
        normals.setXYZ(k, -dx * s, s, -dz * s);
      }
    } else normals.array.set(original, first * 3);
    for (const attribute of [pos, normals]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(first * 3, count * 3);
      attribute.needsUpdate = true;
    }
  }
  return {
    height,
    move,
    restingHeight: (x: number, z: number) => height(x, z, true),
  };
}
