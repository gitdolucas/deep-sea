import * as T from "three";
import { randomSequence } from "./surface.js";

export type XYZ = [number, number, number];
export const tau = Math.PI * 2;
export const enum Skin {
  Painted,
  Zinc,
  Rubber,
  Bone,
  Wood,
  Growth,
  Glass,
  Iron,
  Plastic,
}
const up = new T.Vector3(0, 1, 0);
const rgb = new T.Color();

// Static parts share one indexed draw per site, including the growth on
// their surfaces. Coordinates in the modelling routines are in metres.
export class Relic {
  xyz: number[] = [];
  rgb: number[] = [];
  finish: number[] = [];
  indices: number[] = [];
  basis = new T.Matrix4();
  rand: () => number;
  constructor(seed: number) {
    this.rand = randomSequence(seed);
  }

  at(p: XYZ, angles: XYZ, scale: number, build: () => void) {
    const old = this.basis;
    this.basis = old.clone().multiply(
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(...angles, "YXZ"))
        .scale(new T.Vector3().setScalar(scale))
        .setPosition(...p),
    );
    build();
    this.basis = old;
  }
  vertex(p: XYZ, c: number, k: Skin, flex = 0) {
    const v = new T.Vector3(...p).applyMatrix4(this.basis);
    this.xyz.push(v.x, v.y, v.z);
    this.rgb.push(...rgb.setHex(c).toArray());
    this.finish.push(k, flex);
  }
  grid(
    m: number,
    n: number,
    fn: (u: number, v: number) => XYZ,
    c: number,
    k = Skin.Painted,
    flex = 0,
  ) {
    const start = this.xyz.length / 3;
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        this.vertex(fn(i / m, j / n), c, k, (flex * i) / m);
        if (i && j) {
          const a = start + i * (n + 1) + j,
            b = a - n - 1;
          this.indices.push(b - 1, b, a, a, a - 1, b - 1);
        }
      }
  }
  box(p: XYZ, size: XYZ, c: number, k = Skin.Painted) {
    const start = this.xyz.length / 3;
    for (let i = 0; i < 8; i++)
      this.vertex(
        [
          p[0] + (i & 1 ? 0.5 : -0.5) * size[0],
          p[1] + (i & 2 ? 0.5 : -0.5) * size[1],
          p[2] + (i & 4 ? 0.5 : -0.5) * size[2],
        ],
        c,
        k,
      );
    for (const [a, b, d, e] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
      [2, 6, 7, 3],
      [0, 1, 5, 4],
    ])
      this.indices.push(
        start + a,
        start + b,
        start + d,
        start + d,
        start + e,
        start + a,
      );
  }
  oval(p: XYZ, size: XYZ, c: number, k = Skin.Painted, n = 10) {
    this.grid(
      Math.ceil(n / 2),
      n,
      (u, v) => {
        const r = Math.sin(u * Math.PI);
        return [
          p[0] + size[0] * r * Math.cos(v * tau),
          p[1] + size[1] * Math.cos(u * Math.PI),
          p[2] + size[2] * r * Math.sin(v * tau),
        ];
      },
      c,
      k,
    );
  }
  // Transport the section along the centre line to avoid seams at bends.
  tube(
    points: XYZ[],
    r: number | number[],
    c: number,
    k = Skin.Painted,
    n = 6,
    closed = false,
  ) {
    const line = points.map((p) => new T.Vector3(...p));
    const count = line.length;
    const start = this.xyz.length / 3;
    const axis = new T.Vector3(),
      side = new T.Vector3(),
      v = new T.Vector3(),
      p = new T.Vector3();
    for (let i = 0; i < count; i++) {
      axis
        .subVectors(
          line[closed ? (i + 1) % count : Math.min(count - 1, i + 1)],
          line[closed ? (i + count - 1) % count : Math.max(0, i - 1)],
        )
        .normalize();
      if (!i) side.copy(Math.abs(axis.y) < 0.96 ? up : new T.Vector3(1, 0, 0));
      v.crossVectors(axis, side).normalize();
      side.crossVectors(v, axis).normalize();
      const radius = typeof r === "number" ? r : r[i];
      for (let j = 0; j < n; j++) {
        const a = (j * tau) / n;
        p.copy(line[i])
          .addScaledVector(side, radius * Math.cos(a))
          .addScaledVector(v, radius * Math.sin(a));
        this.vertex([p.x, p.y, p.z], c, k);
        if (i || closed) {
          const h = start + i * n,
            l = start + ((i + count - 1) % count) * n,
            b = (j + 1) % n;
          this.indices.push(l + j, l + b, h + b, h + b, h + j, l + j);
        }
      }
    }
  }
  ring(
    p: XYZ,
    r: number,
    t: number,
    c: number,
    k = Skin.Painted,
    vertical = false,
    n = 24,
  ) {
    this.tube(
      Array.from({ length: n }, (_, i): XYZ => {
        const a = (tau * i) / n;
        return [
          p[0] + r * Math.cos(a),
          p[1] + (vertical ? r * Math.sin(a) : 0),
          p[2] + (vertical ? 0 : r * Math.sin(a)),
        ];
      }),
      t,
      c,
      k,
      6,
      true,
    );
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute("finish", new T.Float32BufferAttribute(this.finish, 2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }

  // Long fronds creep over exposed edges. Shorter golden blades
  // grow between them, with a stiffer root attached to the substrate.
  fringe(p: XYZ, length: number, hang = false) {
    const rand = this.rand;
    this.at(p, [0, rand() * 0.72, 0], 1, () => {
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4,
          dx = Math.cos(a),
          dz = Math.sin(a);
        const h = length * (0.44 + rand() * 0.68),
          w = h * (0.052 + rand() * 0.06);
        const green = [0x385425, 0x657830, 0xb6a445, 0x627537, 0x486333];
        this.grid(
          9,
          2,
          (t, s) => {
            const r = t * (0.11 + h * 0.46) + h * 0.092 * Math.sin(5 * t);
            const y =
              (hang ? -1 : 1) *
              (h * t * (1 - 0.28 * t) + 0.034 * Math.sin(6 * t));
            const u =
              (s - 0.5) *
              w *
              2 *
              Math.sin(3.05 * t) ** 0.6 *
              (1 + 0.24 * Math.sin(34 * t));
            return [
              r * dx + u * dz,
              y - 0.03 * Math.abs(s - 0.5),
              r * dz - u * dx + (hang ? 0.123 * t : 0),
            ];
          },
          green[i % 5],
          Skin.Growth,
          h * 0.78,
        );
      }
    });
  }
  sponge(p: XYZ, size: number) {
    this.at(p, [0, this.rand() * tau, 0], size, () => {
      for (let j = 0; j < 6; j++) {
        const a = j * 2.4,
          h = 0.18 + this.rand() * 0.32,
          r = 0.052 + 0.047 * this.rand(),
          x = 0.167 * Math.cos(a),
          z = 0.167 * Math.sin(a);
        this.at([x, -0.042, z], [z, 0, -x], 1, () => {
          this.grid(
            4,
            10,
            (t, s) => {
              const w =
                r *
                [0.7, 1, 0.96, 1.14, 0.71][4 * t] *
                (1 + 0.12 * Math.sin(tau * s * 3));
              return [
                Math.cos(tau * s) * w,
                h * Math.min(1, t * 1.33),
                Math.sin(tau * s) * w,
              ];
            },
            j % 2 ? 0xf18928 : 0xc14a20,
            Skin.Growth,
          );
          this.grid(
            1,
            10,
            (t, s) => [
              r * 0.71 * (1 - t) * Math.cos(tau * s),
              h - 0.115 * t,
              r * 0.71 * (1 - t) * Math.sin(tau * s),
            ],
            0x632615,
            Skin.Growth,
          );
        });
      }
    });
  }

  // Choose roots by triangle area, before adding any soft tissue.
  colonize(patches: number, growth: number) {
    const a = new T.Vector3(),
      b = a.clone(),
      c = a.clone(),
      face = new T.Triangle(a, b, c);
    const surface: number[] = [],
      normal = a.clone();
    const read = (i: number) => {
      a.fromArray(this.xyz, 3 * this.indices[i]);
      b.fromArray(this.xyz, 3 * this.indices[i + 1]);
      c.fromArray(this.xyz, 3 * this.indices[i + 2]);
    };
    let area = 0;
    for (let i = 0; i < this.indices.length; i += 3) {
      read(i);
      const open = face.getNormal(normal).y;
      area += face.getArea() * (0.23 + 0.77 * Math.abs(open));
      surface.push(area);
    }
    const rand = this.rand;
    for (let i = 0; i < patches; i++) {
      const sample = rand() * area;
      let lo = 0,
        hi = surface.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (surface[mid] < sample) lo = mid + 1;
        else hi = mid;
      }
      read(lo * 3);
      const u = Math.sqrt(rand()),
        v = rand();
      const root = a
        .clone()
        .multiplyScalar(1 - u)
        .addScaledVector(b, u * (1 - v))
        .addScaledVector(c, u * v);
      if (root.y < 0.025) continue;
      face.getNormal(normal);
      if (normal.y < -0.1) normal.negate();
      const mat = this.basis;
      this.basis = new T.Matrix4()
        .makeRotationFromQuaternion(
          new T.Quaternion().setFromUnitVectors(up, normal),
        )
        .setPosition(root);
      const choice = rand(),
        scale = growth * (0.6 + rand() * 0.8);
      if (choice < 0.49) {
        for (let j = 0; j < 5; j++) {
          const angle = rand() * tau,
            dx = Math.cos(angle),
            dz = Math.sin(angle);
          const h = (0.055 + rand() * 0.21) * scale,
            w = (0.007 + rand() * 0.018) * scale;
          this.grid(
            5,
            1,
            (t, s) => {
              const r = 0.012 + t * t * h * 0.57;
              const blade =
                (s - 0.5) * 2 * w * (0.1 + Math.sin(t * 2.96)) +
                0.013 * Math.sin(t * 6 + angle);
              return [dx * r + dz * blade, h * t - 0.009, dz * r - dx * blade];
            },
            [0x65792d, 0x365839, 0x9b9933, 0x48844b][j % 4],
            Skin.Growth,
            h,
          );
        }
      } else {
        const sponge = choice > 0.84;
        const tint = sponge
          ? rand() > 0.48
            ? 0xc55c2f
            : 0xdb932a
          : rand() < 0.2
            ? 0xad6570
            : 0xcbbf99;
        for (let j = 0; j < (sponge ? 3 : 5); j++) {
          const r = (0.013 + rand() * 0.024) * scale,
            h = r * (sponge ? 2.9 : 1.12),
            x = r * Math.cos(2.4 * j) * 1.45,
            z = r * Math.sin(2.4 * j) * 1.45;
          const ring = (t: number, s: number): XYZ => {
            const i = Math.round(t * 3),
              a = s * tau;
            const radius =
              [1.28, 0.87, 0.54, 0.36][i] * r * (1 + 0.11 * Math.sin(a * 3));
            return [
              x + radius * Math.cos(a) + t * 0.008,
              [-0.01, h, h, h * 0.48][i],
              z + radius * Math.sin(a),
            ];
          };
          this.grid(2, 7, (t, s) => ring((t * 2) / 3, s), tint, Skin.Growth);
          this.grid(
            1,
            7,
            (t, s) => ring((2 + t) / 3, s),
            0x472e29,
            Skin.Growth,
          );
          this.grid(
            1,
            7,
            (t, s) => (t ? [x + 0.008, h * 0.48, z] : ring(1, s)),
            0x251e1e,
            Skin.Growth,
          );
        }
      }
      this.basis = mat;
    }
  }
}
