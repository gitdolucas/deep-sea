import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import { randomSequence, type Field } from "./surface.js";
import type { Height } from "./shoal-paths.js";

// Distances in the burrow frame are world units. Convert back to the
// stretched terrain grid only once, including on the north ramp.
export function entrances(doc: MapDocument) {
  const scale = doc.gridSize[0] / doc.gridSize[1];
  return doc.spawnPoints.map(({ position: [x, z], pathIds }) => {
    const path = doc.paths.find((p) => pathIds.includes(p.id))!;
    const [tx, tz] = path.waypoints.find(([a, b]) => a !== x || b !== z)!;
    const dir = new T.Vector2(tx - x, (tz - z) * scale).normalize();
    const at = (forward: number, side: number) => ({
      x: x + dir.x * forward + dir.y * side,
      z: z + (dir.y * forward - dir.x * side) / scale,
    });
    return { at, dir };
  });
}

// Sweep the outside of a half arch up from below the bed, roll around
// the lip, then follow the inside back down into the throat.
export function burrows(
  doc: MapDocument,
  height: Height,
  noise: Field["noise"],
  detailed: boolean,
) {
  const vertices: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const divisions = detailed ? 48 : 12,
    bend = detailed ? 24 : 5,
    rim = detailed ? 10 : 2;
  const block = new T.IcosahedronGeometry(1, detailed ? 1 : 0);
  const colonies: T.Vector3[] = [];
  const half = Math.PI / 2;
  const rock = new T.Color(0x39494f),
    algae = new T.Color(0x254634),
    ochre = new T.Color(0x713e34);
  for (const [id, { at }] of entrances(doc).entries()) {
    const level = (d: number) => {
      const { x, z } = at(d, 0);
      return height(x, z);
    };
    const base = level(0);
    // Use the same eroded surface for the arch and its attached ledges.
    function surface(a: number, angle: number, roll: number) {
      const outer = (1 + Math.cos(roll)) / 2;
      const crown = Math.cos(a),
        lateral = Math.sin(a);
      const grit = noise(8 * a + id, angle * 7 + id);
      const vein = noise(3 * a + id, angle * 2 + id);
      const erosion = noise(5 * a + 11 * id, 3 * angle + 7) - 0.5;
      const weather =
        (vein - 0.5) * 0.18 +
        (grit - 0.5) * 0.08 +
        outer * (0.42 * erosion + 0.12 * Math.sin(9 * a + id));
      const shelf = 1 - T.MathUtils.smoothstep(crown, 0, 0.78);
      const thickness =
        0.22 + 0.39 * vein + shelf * (0.25 + 0.4 * noise(a + id, angle));
      const s =
        -lateral *
          (1.04 + outer * (thickness - 0.11) + weather + 0.065 * (1 - crown)) +
        0.05 * Math.sin(id * 5 + a * 3 + angle * 2);
      const rise =
        crown * (2.02 + outer * thickness + weather + 0.13 * lateral * lateral);
      // Overhang shelters the first full body length of the white shark.
      const mouth =
        1.04 +
        0.58 * crown +
        0.18 * Math.sin(a * 4 + id * 3) +
        weather +
        0.44 * erosion * Math.abs(lateral);
      const radius = 1.16 + rise;
      const d =
        mouth -
        (radius + 0.64) * Math.sin(angle) +
        0.5 * thickness * Math.sin(roll);
      const { x, z } = at(d, s);
      const grade = Math.max(0, level(Math.max(0, d)) - base);
      const foot = 1 - T.MathUtils.smoothstep(crown, 0, 0.34);
      const seat = Math.min(0, height(x, z) - base - grade);
      const y =
        base +
        radius * Math.cos(angle) +
        0.21 * crown * Math.sin(2 * angle) -
        1.16 +
        grade +
        seat * Math.max(foot, T.MathUtils.smoothstep(angle, 1.1, half));
      const light = outer + (1 - outer) * 0.58 * Math.exp(-6 * angle);
      const tint = rock
        .clone()
        .lerp(ochre, T.MathUtils.smoothstep(vein, 0.48, 0.9))
        .lerp(
          algae,
          T.MathUtils.smoothstep(grit + 0.22 * crown, 0.61, 1) * outer,
        );
      tint.multiplyScalar((0.68 + 0.58 * grit) * light + 0.008);
      return { x, y, z, tint, d, s };
    }
    for (let row = 0; row <= bend * 2 + rim; row++) {
      const roll = Math.PI * T.MathUtils.clamp((row - bend) / rim, 0, 1);
      const angle = (half * Math.max(0, bend - row, row - bend - rim)) / bend;
      for (let i = 0; i <= divisions; i++) {
        const a = (i / divisions - 0.5) * (Math.PI + 0.46);
        const { x, y, z, tint } = surface(a, angle, roll);
        vertices.push(x, y, z);
        colors.push(tint.r, tint.g, tint.b);
        if (row && i) {
          const k = vertices.length / 3 - 1,
            j = k - divisions - 1;
          indices.push(j - 1, j, k, j - 1, k, k - 1);
        }
      }
    }

    // Grow a broken ridge on one shoulder, with much smaller fragments
    // between the large ledges. Keep the same primary blocks at map scale.
    const rng = randomSequence(803 + id * 173);
    const lean = id === 1 ? -1 : 1;
    const points = block.getAttribute("position");
    const stone = new T.Color();
    const top = new T.Vector3();
    function outcrop(a: number, angle: number, r: number, front: boolean) {
      const anchor = surface(a * lean, angle, front ? 0.91 : 0);
      const slope = (rng() - 0.5) * 0.82;
      const phase = rng() * 7;
      const width = r * (0.85 + rng() * 0.48),
        depth = r * (0.92 + 0.6 * rng());
      const tall = r * (0.44 + 0.48 * rng());
      const ledge = Math.sin(a * lean);
      const tone = new T.Color(
        [0x48515c, 0x586264, 0x3e5351, 0x634638, 0x45535b][
          Math.floor(rng() * 5)
        ],
      );
      let best = -Infinity;
      for (let j = 0; j < points.count; j++) {
        const x = points.getX(j),
          y = points.getY(j),
          z = points.getZ(j);
        const fold =
          1 +
          0.16 * Math.sin(phase + 5 * x + z * 4) * Math.cos(y * 4 + phase) +
          0.09 * Math.sin(7 * y + 3 * z);
        const side = x * fold * width + 0.14 * r * y;
        const forward = z * depth * fold + 0.16 * y * r;
        const h =
          T.MathUtils.clamp(y * fold, -0.72, 0.65) + 0.15 * x - 0.11 * z;
        const point = at(
          anchor.d + forward,
          anchor.s + side - ledge * r * 0.12,
        );
        const py = anchor.y + tall * h + slope * side;
        const score = h + 0.56 * z - 0.45 * ledge * x;
        if (score > best) {
          best = score;
          top.set(point.x, py, point.z);
        }
        stone
          .copy(tone)
          .lerp(algae, Math.max(0, h) * noise(anchor.d + x, anchor.s + z));
        stone.multiplyScalar((0.66 + 0.53 * h) * (0.84 + 0.2 * fold));
        colors.push(stone.r, stone.g, stone.b);
        indices.push(vertices.length / 3);
        vertices.push(point.x, py, point.z);
      }
      if (r <= 0.16) return;
      if (detailed) colonies.push(top.clone());
      else {
        // At map scale keep just the coloured silhouette of each patch
        // in the rock draw. Reuse the phase to preserve the random sequence.
        const tips =
          phase > 4.4 ? new T.Color(0xf16b45) : new T.Color(0x5ead5c);
        for (let i = 0; i < 4; i++) {
          const angle = phase + i * 2.4;
          const dx = Math.cos(angle),
            dz = Math.sin(angle);
          const k = vertices.length / 3;
          vertices.push(
            top.x - 0.056 * dz,
            top.y - 0.04,
            top.z + 0.056 * dx,
            top.x + 0.056 * dz,
            top.y - 0.04,
            top.z - 0.056 * dx,
            top.x + 0.16 * dx,
            top.y + 0.17 + 0.13 * r,
            top.z + 0.16 * dz,
          );
          colors.push(
            0.03,
            0.08,
            0.04,
            0.04,
            0.1,
            0.07,
            tips.r,
            tips.g,
            tips.b,
          );
          indices.push(k, k + 1, k + 2);
        }
      }
    }
    for (const [a, angle, r] of [
      [-1.47, 0, 0.46],
      [-1.13, 0.04, 0.35],
      [-0.79, 0, 0.44],
      [-0.37, 0.03, 0.33],
      [0.08, 0, 0.46],
      [0.53, 0.05, 0.31],
      [0.93, 0, 0.47],
      [1.33, 0.03, 0.51],
      [-1.35, 0.46, 0.68],
      [-1.03, 0.44, 0.47],
      [0.37, 0.33, 0.64],
      [1.18, 0.41, 0.61],
      [1.5, 0.73, 0.54],
      [-0.45, 0.83, 0.54],
    ])
      outcrop(
        a + 0.12 * (rng() - 0.5),
        angle,
        r * (0.68 + 0.34 * rng()),
        angle < 0.1,
      );
    if (detailed) {
      for (let i = 0; i < 72; i++) {
        const a = (rng() - 0.5) * 3.04;
        const front = i % 3 === 0;
        outcrop(
          a,
          front ? 0.04 * rng() : 0.14 + 0.92 * rng(),
          0.086 + 0.31 * rng() ** 2,
          front,
        );
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  block.dispose();
  return { geometry, colonies };
}

// Thin overlapping sections attenuate everything in the tunnel, including
// animated meshes and grass. Only visible at close range, in one draw.
export function throatShadow(doc: MapDocument, height: Height) {
  const vertices: number[] = [],
    indices: number[] = [];
  for (const { at } of entrances(doc)) {
    for (let j = 0; j < 32; j++) {
      const depth = j / 31;
      const d = -0.26 + 1.44 * depth * depth;
      const center = at(d, 0);
      const y = height(center.x, center.z);
      const pivot = vertices.length / 3;
      vertices.push(center.x, y - 0.32, center.z);
      for (let i = 0; i <= 16; i++) {
        const a = (i * Math.PI) / 16;
        const { x, z } = at(d, Math.cos(a) * 0.98);
        vertices.push(x, y - 0.32 + (2.13 + 0.31 * depth) * Math.sin(a), z);
        if (i) indices.push(pivot, pivot + i, pivot + i + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const shadow = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      color: 0x010705,
      transparent: true,
      opacity: 0.115,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  shadow.material.forceSinglePass = true;
  // Composite the drifting fog over the dark rear of the passage.
  shadow.renderOrder = -2;
  shadow.name = "burrow-shadow";
  shadow.visible = false;
  return shadow;
}
