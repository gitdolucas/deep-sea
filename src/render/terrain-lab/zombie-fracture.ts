import * as T from "three";
import { horn } from "./mutation-shell.js";
import { Part } from "./shark-skin.js";
import type { Mutation } from "./mob-mutations.js";

type Level = Mutation["level"];
const ivory = 0xffe2a0;
const skin = [0x82863e, 0x568572, 0x426858];

// Keep the original triangles, including the eyes, teeth and torn edges.
// Each rigid fragment gets a centroid and a seed shared by all its vertices.
// Work in body lengths, with the origin inside the thorax or mid-spine.
export function fracture(
  parts: T.BufferGeometry[],
  level: Level,
  shark: boolean,
) {
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    pivots: number[] = [];
  const chunks = new Map<number, number[]>();
  const color = new T.Color();
  function append(g: T.BufferGeometry, bone = 0) {
    const { position: p, normal, mark, color: tint, skinIndex } = g.attributes;
    const index = g.index!;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
      // Both triangles between adjacent rings must land in the same piece.
      const z =
        (Math.min(p.getZ(a), p.getZ(b), p.getZ(c)) +
          Math.max(p.getZ(a), p.getZ(b), p.getZ(c))) /
        2;
      const side = Number(x > 0);
      let key: number;
      if (bone) {
        key = 200 + bone;
        color.setHex(ivory);
      } else if (shark) {
        const part = mark.getX(a);
        // Keep the hammer and snout intact. Peel both fins off the trunk.
        key = z < 0.23 ? 0 : z > 0.72 ? 1 : z > 0.48 ? 2 : 3 + side;
        if (part === Part.Pectoral) key = 5 + side;
        if (part === Part.Fin && z < 0.64) key = 7;
        if (part === Part.Bone) key = 8 + side;
        if (part === Part.Tooth || part === Part.Bone) color.setHex(ivory);
        else if (part === Part.Sclera || part === Part.Glint)
          color.setHex(0xe3ffa0);
        else if (part === Part.Eye || part === Part.Iris)
          color.setHex(0x171122);
        else if (
          part === Part.Skin ||
          part === Part.Fin ||
          part === Part.Pectoral
        )
          color.setHex(p.getY(a) < -0.035 ? 0xc1b77b : skin[level - 1]);
        else color.setHex(0x662133);
      } else {
        // Separate bound limbs, shell quadrants, eye stalks and pincers.
        // The largest mutation already carries detailed pincers.
        if (skinIndex && level === 3 && z > 9) continue;
        key = skinIndex
          ? 20 + skinIndex.getX(a)
          : side + (z < 0 ? 0 : z < 8 ? 2 : Math.abs(x) < 7 ? 4 : 6);
      }
      if (!chunks.has(key)) chunks.set(key, []);
      const group = chunks.get(key)!;
      for (let j = i; j < i + 3; j++) {
        const v = index.getX(j);
        group.push(positions.length / 3);
        normals.push(normal.getX(v), normal.getY(v), normal.getZ(v));
        if (bone) positions.push(p.getX(v), p.getY(v), p.getZ(v));
        else if (shark) positions.push(p.getX(v), p.getY(v), p.getZ(v) - 0.48);
        else {
          positions.push(
            p.getX(v) / 40.6,
            (p.getY(v) - 8) / 40.6,
            p.getZ(v) / 40.6,
          );
          color.fromBufferAttribute(tint, v);
          if (skinIndex) color.setHex(color.r > 0.58 ? 0x96a44e : 0x415332);
        }
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  for (const part of parts) append(part);
  // Curved ribs with a thick joint at the spine and a snapped tip.
  for (let i = 0; i < 4 + level; i++) {
    const s = i % 2 ? -1 : 1;
    const z = (i - 3) * 0.04;
    append(
      horn([
        [0, 0.01, z, 0.019],
        [s * 0.028, 0.043, z, 0.012],
        [s * 0.076, 0.014, z, 0.01],
        [s * 0.082, -0.052, z + 0.016, 0.009],
        [s * 0.066, -0.086, z + 0.022, 0],
      ]),
      i + 1,
    );
  }
  const center = new T.Vector3();
  for (const [id, group] of chunks) {
    center.set(0, 0, 0);
    for (const i of group) {
      center.x += positions[3 * i];
      center.y += positions[3 * i + 1];
      center.z += positions[3 * i + 2];
    }
    center.divideScalar(group.length);
    for (const i of group) {
      center.toArray(pivots, 4 * i);
      pivots[4 * i + 3] = id + 1;
    }
  }
  return new T.BufferGeometry()
    .setAttribute("position", new T.Float32BufferAttribute(positions, 3))
    .setAttribute("normal", new T.Float32BufferAttribute(normals, 3))
    .setAttribute("color", new T.Float32BufferAttribute(colors, 3))
    .setAttribute("pivot", new T.Float32BufferAttribute(pivots, 4));
}
