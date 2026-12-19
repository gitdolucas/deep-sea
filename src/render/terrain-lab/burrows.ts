import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import type { Field } from "./surface.js";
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
  const divisions = detailed ? 44 : 14,
    bend = detailed ? 24 : 7,
    rim = detailed ? 10 : 4;
  const half = Math.PI / 2;
  const rock = new T.Color(0x596971),
    algae = new T.Color(0x265949),
    ochre = new T.Color(0x99573c);
  for (const [id, { at }] of entrances(doc).entries()) {
    const level = (d: number) => {
      const { x, z } = at(d, 0);
      return height(x, z);
    };
    const base = level(0);
    for (let row = 0; row <= bend * 2 + rim; row++) {
      const roll = Math.PI * T.MathUtils.clamp((row - bend) / rim, 0, 1);
      const outer = (1 + Math.cos(roll)) / 2;
      const angle = (half * Math.max(0, bend - row, row - bend - rim)) / bend;
      const light = outer + (1 - outer) * 0.64 * Math.exp(-6 * angle);
      for (let i = 0; i <= divisions; i++) {
        const a = (i / divisions - 0.5) * (Math.PI + 0.46);
        const crown = Math.cos(a),
          lateral = Math.sin(a);
        const grit = noise(8 * a + id, angle * 7 + id);
        const vein = noise(3 * a + id, angle * 2 + id);
        const weather = (vein - 0.5) * 0.18 + (grit - 0.5) * 0.076;
        const thickness = 0.32 + 0.2 * vein;
        const s =
          -lateral *
            (0.93 + outer * thickness + weather + 0.065 * (1 - crown)) +
          0.05 * Math.sin(id * 5 + a * 3 + angle * 2);
        const rise =
          crown *
          (2.02 + outer * thickness + weather + 0.13 * lateral * lateral);
        // Overhang shelters the first full body length of the white shark.
        const mouth =
          1.04 + 0.58 * crown + 0.084 * Math.sin(a * 4 + id * 3) + weather;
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
        vertices.push(x, y, z);
        const tint = rock
          .clone()
          .lerp(ochre, T.MathUtils.smoothstep(vein, 0.48, 0.9))
          .lerp(
            algae,
            T.MathUtils.smoothstep(grit + 0.22 * crown, 0.61, 1) * outer,
          );
        tint.multiplyScalar((0.68 + 0.58 * grit) * light + 0.008);
        colors.push(tint.r, tint.g, tint.b);
        if (row && i) {
          const k = vertices.length / 3 - 1,
            j = k - divisions - 1;
          indices.push(j - 1, j, k, j - 1, k, k - 1);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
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
      color: 0x020f17,
      transparent: true,
      opacity: 0.115,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  shadow.material.forceSinglePass = true;
  shadow.name = "burrow-shadow";
  shadow.visible = false;
  return shadow;
}
