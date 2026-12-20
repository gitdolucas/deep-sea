import * as T from "three";
import type { Mutation } from "./mob-mutations.js";

type Level = Mutation["level"];
type Vec = [number, number, number];
type Section = [
  x: number,
  y: number,
  leading: number,
  trailing: number,
  thickness: number,
];
const tau = 2 * Math.PI;

// All axes in body lengths. Z runs from the snout (0) to the caudal tip (1).
// The last two columns of each body section are the height and centreline.
const trunk: Record<Level, [number, number, number, number][]> = {
  1: [
    [0, 0.001, 0.001, 0.012],
    [0.012, 0.034, 0.016, 0.01],
    [0.045, 0.053, 0.036, 0.004],
    [0.102, 0.067, 0.054, 0],
    [0.19, 0.074, 0.072, 0],
    [0.29, 0.076, 0.081, 0.001],
    [0.414, 0.065, 0.074, 0],
    [0.535, 0.049, 0.057, 0],
    [0.665, 0.029, 0.037, 0],
    [0.775, 0.015, 0.021, 0],
    [0.81, 0.017, 0.023, 0.003],
    [0.855, 0.006, 0.008, 0.016],
  ],
  2: [
    [0, 0.001, 0.001, 0.007],
    [0.014, 0.036, 0.014, 0.005],
    [0.044, 0.049, 0.024, 0.002],
    [0.095, 0.045, 0.034, 0],
    [0.178, 0.046, 0.05, 0],
    [0.294, 0.052, 0.064, 0],
    [0.398, 0.047, 0.06, 0.002],
    [0.53, 0.038, 0.049, 0],
    [0.66, 0.025, 0.034, 0],
    [0.765, 0.014, 0.02, 0],
    [0.806, 0.013, 0.021, 0.004],
    [0.86, 0.003, 0.007, 0.022],
  ],
  3: [
    [0, 0.001, 0.001, 0.011],
    [0.019, 0.025, 0.015, 0.008],
    [0.06, 0.045, 0.034, 0.003],
    [0.118, 0.063, 0.055, 0],
    [0.21, 0.085, 0.085, -0.002],
    [0.32, 0.092, 0.101, -0.002],
    [0.43, 0.084, 0.097, 0],
    [0.57, 0.065, 0.074, 0.003],
    [0.694, 0.038, 0.045, 0.004],
    [0.793, 0.02, 0.023, 0.004],
    [0.829, 0.023, 0.027, 0.005],
    [0.878, 0.005, 0.007, 0.006],
  ],
};

// Shared by the skin, the recessed gill marks and the bubble hit probes.
// Hermite tangents are in physical length units despite uneven station spacing.
export function section(level: Level, z: number) {
  const rings = trunk[level];
  let i = 0;
  while (i < rings.length - 2 && z > rings[i + 1][0]) i++;
  const a = rings[Math.max(0, i - 1)],
    b = rings[i],
    c = rings[i + 1],
    d = rings[Math.min(i + 2, rings.length - 1)];
  const len = c[0] - b[0],
    t = T.MathUtils.clamp((z - b[0]) / len, 0, 1);
  const sample = (k: number) => {
    const bSlope = (c[k] - a[k]) / (c[0] - a[0]),
      cSlope = (d[k] - b[k]) / (d[0] - b[0]);
    return (
      T.MathUtils.lerp(b[k], c[k], t * t * (3 - 2 * t)) +
      t * (1 - t) * len * ((1 - t) * bSlope - t * cSlope)
    );
  };
  return { width: sample(1), height: sample(2), center: sample(3) };
}

export const enum Part {
  Skin,
  Fin,
  Gills,
  Eye,
  Iris,
  Glint,
  Mouth,
  Tooth,
  Nostril,
  Pectoral,
  Bone,
  Socket,
  Sclera,
}
export function sharkSkin(detailed: boolean, level: Level, zombie = false) {
  const hammer = level === 2,
    white = level === 3;
  const vertices: number[] = [],
    mark: number[] = [],
    indices: number[] = [];
  function vertex(p: Vec, part: Part, shade: number) {
    vertices.push(...p);
    mark.push(part, shade);
  }
  // Connect closed sections without a duplicate seam. End caps are fans.
  function loft(
    n: number,
    sides: number,
    part: Part,
    at: (i: number, a: number) => Vec,
    shade: (i: number, a: number) => number = () => 0,
  ) {
    const start = vertices.length / 3;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j < sides; j++) {
        const angle = (tau * j) / sides;
        vertex(at(i, angle), part, shade(i, angle));
        if (!i) continue;
        const b = start + i * sides + j,
          c = start + i * sides + ((j + 1) % sides);
        indices.push(b - sides, c - sides, c, c, b, b - sides);
      }
    }
    const end = start + n * sides;
    for (let j = 1; j < sides - 1; j++)
      indices.push(start, start + j + 1, start + j, end, end + j, end + j + 1);
  }
  function oval(p: Vec, r: Vec, part: Part) {
    const steps = detailed ? 7 : 4;
    loft(steps, detailed ? 12 : 6, part, (i, a) => {
      const t = (i * Math.PI) / steps;
      return [
        p[0] + r[0] * Math.sin(t) * Math.cos(a),
        p[1] + r[1] * Math.sin(t) * Math.sin(a),
        p[2] - r[2] * Math.cos(t),
      ];
    });
  }
  const rings = trunk[level];
  const steps = (detailed ? 5 : 2) + (white ? 1 : 0);
  const sections = Array.from(
    { length: (rings.length - 1) * steps + 1 },
    (_, i) => {
      const j = Math.min(Math.floor(i / steps), rings.length - 2);
      const z = T.MathUtils.lerp(rings[j][0], rings[j + 1][0], i / steps - j);
      return { z, ...section(level, z) };
    },
  );
  loft(
    sections.length - 1,
    detailed ? 24 + 4 * level : 10 + 2 * level,
    Part.Skin,
    (i, a) => {
      const { width, height, center, z } = sections[i];
      // Sink the flanks beneath the remaining ribs. The shader traces the
      // torn margin in the same longitudinal / normalized height space.
      const side = Math.cos(a),
        v = Math.sin(a);
      const gap = Math.hypot(
        (z - 0.453 - 0.021 * Math.sign(side)) / 0.154,
        (v - 0.22) / 0.88,
      );
      const depth = zombie
        ? 0.53 + 0.47 * T.MathUtils.smoothstep(gap, 0.64, 1)
        : 1;
      return [width * side * depth, center + height * v, z];
    },
    (_, a) => Math.sin(a),
  );

  // A rounded leading edge and knife-thin trailing edge meet at each tip.
  function fin(rows: Section[], side = 0, part = Part.Fin) {
    loft(
      rows.length - 1,
      detailed ? 12 : 6,
      part,
      (i, a) => {
        const [x, y, front, back, w] = rows[i];
        const chord = 0.5 - 0.5 * Math.cos(a),
          foil = w * Math.sin(a) * (1.28 - 0.64 * chord);
        const z = T.MathUtils.lerp(front, back, chord);
        return side ? [side * x, y + foil, z] : [foil, y, z];
      },
      (i, a) =>
        part === Part.Pectoral
          ? Math.sin(a)
          : Math.sign(rows[i][1]) * (0.6 + (0.4 * i) / (rows.length - 1)),
    );
  }
  const peak = hammer ? 0.237 : white ? 0.195 : 0.158;
  fin([
    [0, 0.036, 0.285, 0.494, 0.017],
    [0, hammer ? 0.062 : white ? 0.099 : 0.079, 0.322, 0.478, 0.016],
    [0, peak * 0.69, 0.353, 0.43, 0.012],
    [0, peak * 0.865, 0.382, 0.427, 0.008],
    [0, peak * 0.967, 0.405, 0.435, 0.004],
    [0, peak, 0.435, 0.438, 0.0007],
  ]);
  const second = white ? 0.028 : hammer ? 0.057 : 0.046;
  fin([
    [0, 0.02, 0.622, 0.724, 0.009],
    [0, 0.039, 0.639, 0.713, 0.006],
    [0, second + 0.018, 0.678, 0.702, 0.002],
    [0, second + 0.021, 0.698, 0.703, 0.0005],
  ]);
  fin([
    [0, -0.018, 0.652, 0.726, 0.009],
    [0, -0.04, 0.669, 0.716, 0.005],
    [0, -0.061, 0.707, 0.713, 0.0006],
  ]);
  // The white has a stiff crescent and paired keels. The other two have a
  // longer, notched upper lobe and shorter lower blade.
  if (white) {
    fin([
      [0, -0.144, 0.952, 0.959, 0.001],
      [0, -0.131, 0.925, 0.95, 0.003],
      [0, -0.086, 0.867, 0.916, 0.008],
      [0, -0.041, 0.825, 0.889, 0.013],
      [0, 0.006, 0.8, 0.879, 0.018],
      [0, 0.053, 0.829, 0.891, 0.012],
      [0, 0.115, 0.884, 0.931, 0.009],
      [0, 0.164, 0.953, 0.98, 0.004],
      [0, 0.177, 0.993, 1, 0.001],
    ]);
  } else {
    fin([
      [0, -0.085, 0.913, 0.918, 0.001],
      [0, -0.066, 0.861, 0.91, 0.004],
      [0, -0.024, 0.817, 0.854, 0.01],
      [0, 0, 0.78, 0.855, 0.015],
      [0, 0.046, 0.82, 0.894, 0.012],
      [0, 0.081, 0.868, 0.949, 0.007],
      [0, 0.105, 0.904, 0.942, 0.005],
      [0, 0.118, 0.93, 0.979, 0.004],
      [0, 0.146, 0.993, 1, 0.001],
    ]);
  }

  for (const s of [-1, 1]) {
    if (zombie) {
      // Cross-sections run around the trunk. Z remains a spine coordinate,
      // so each rib flexes with its own section even through tight bends.
      const count = 4 + level;
      for (let rib = 0; rib < count; rib++) {
        const u = rib / (count - 1) - 0.5;
        const base = 0.446 + 0.021 * s + 0.221 * u;
        const steps = detailed ? 10 : 5;
        const snapped = rib === level + (s > 0 ? 1 : 0);
        loft(
          steps,
          detailed ? 7 : 4,
          Part.Bone,
          (i, a) => {
            const t = i / steps;
            const angle =
              1.4 - 0.38 * u * u - t * (snapped ? 1.22 : 2.25 - 0.76 * u * u);
            const r =
              (white ? 0.009 : hammer ? 0.006 : 0.0075) *
              (1 - 0.35 * t) *
              (snapped && i === steps ? 0.03 : 1);
            const z = base + 0.019 * Math.sin(t * 2.7) + r * Math.sin(a);
            const { width, height, center } = section(level, z);
            const inset = 0.96 + 0.085 * Math.sin(t * Math.PI);
            return [
              s * Math.cos(angle) * (width * inset + r * Math.cos(a)),
              center + Math.sin(angle) * (height * inset + r * Math.cos(a)),
              z,
            ];
          },
          (i) => i / steps,
        );
      }
    }
    const span = white ? 0.264 : hammer ? 0.211 : 0.195;
    fin(
      [
        [0.028, -0.031, 0.219, 0.381, 0.013],
        [0.083, -0.04, 0.249, 0.376, 0.015],
        [span * 0.65, -0.056, 0.304, 0.386, 0.013],
        [span * 0.84, -0.073, 0.359, 0.414, 0.008],
        [span * 0.966, -0.084, 0.414, 0.443, 0.004],
        [span, -0.085, 0.448, 0.456, 0.0008],
      ],
      s,
      Part.Pectoral,
    );
    fin(
      [
        [0.015, -0.033, 0.485, 0.592, 0.011],
        [0.061, -0.043, 0.521, 0.588, 0.009],
        [0.084, -0.056, 0.574, 0.604, 0.004],
        [0.09, -0.06, 0.601, 0.607, 0.0006],
      ],
      s,
      Part.Pectoral,
    );
    if (white)
      fin(
        [
          [0.011, 0.004, 0.682, 0.856, 0.006],
          [0.033, 0.003, 0.757, 0.828, 0.005],
          [0.036, 0.002, 0.793, 0.804, 0.0006],
        ],
        s,
      );
    if (hammer) {
      // The cephalofoil is a continuous flattened wing, flared at the eyes.
      const head: Section[] = [
        [0.001, 0.003, 0.004, 0.101, 0.023],
        [0.033, 0.003, 0.001, 0.109, 0.026],
        [0.059, 0.003, 0.006, 0.068, 0.019],
        [0.098, 0.004, 0.009, 0.055, 0.014],
        [0.133, 0.005, 0.015, 0.071, 0.017],
        [0.149, 0.006, 0.021, 0.087, 0.016],
        [0.155, 0.006, 0.032, 0.078, 0.011],
        [0.157, 0.006, 0.05, 0.063, 0.003],
      ];
      loft(
        head.length - 1,
        detailed ? 18 : 10,
        Part.Skin,
        (i, a) => {
          const [x, y, z0, z1, r] = head[i];
          return [
            s * x,
            y + r * Math.sin(a),
            T.MathUtils.lerp(z0, z1, 0.5 - 0.5 * Math.cos(a)),
          ];
        },
        (_, a) => Math.sin(a),
      );
    }
    const eyeZ = hammer ? 0.041 : white ? 0.111 : 0.089;
    const eyeX = hammer ? 0.153 : section(level, eyeZ).width * 0.98;
    const eyeY = hammer ? 0.008 : 0.011;
    const eyeR = white ? 0.009 : 0.0078;
    if (zombie) {
      const r = eyeR * (s === 1 ? 2.72 : 2.25);
      const x = eyeX + 0.004,
        y = eyeY + (s === 1 ? 0.005 : 0);
      oval(
        [s * (x - 0.006), y, eyeZ],
        [r * 0.95, r * 1.19, r * 1.35],
        Part.Socket,
      );
      oval([s * x, y, eyeZ], [r, r, r], Part.Sclera);
      oval(
        [s * (x + r * 0.76), y + 0.21 * r, eyeZ - 0.38 * r],
        [r * 0.36, r * 0.62, r * 0.57],
        Part.Iris,
      );
      oval(
        [s * (x + r * 0.97), y + 0.23 * r, eyeZ - 0.47 * r],
        [r * 0.21, r * 0.36, r * 0.28],
        Part.Eye,
      );
      if (detailed)
        oval(
          [s * (x + r * 1.13), y + 0.4 * r, eyeZ - 0.49 * r],
          [0.0028, 0.0028, 0.0028],
          Part.Glint,
        );
    } else {
      oval(
        [s * eyeX, eyeY, eyeZ],
        [eyeR * 0.61, eyeR * 1.13, eyeR * 1.21],
        Part.Iris,
      );
      oval(
        [s * (eyeX + 0.002), eyeY, eyeZ - 0.0009],
        [eyeR * 0.569, eyeR * 0.916, eyeR],
        Part.Eye,
      );
      if (detailed) {
        oval(
          [s * (eyeX + 0.006), eyeY + 0.003, eyeZ - 0.003],
          [0.0015, 0.0015, 0.00154],
          Part.Glint,
        );
      }
    }
    if (detailed) {
      const z = white ? 0.055 : 0.039;
      oval(
        [
          s * (hammer ? 0.122 : section(level, z).width * 0.69),
          hammer ? -0.002 : -0.018,
          z,
        ],
        [0.0045, 0.002, 0.006],
        Part.Nostril,
      );
    }
    // Gills follow the curved flank. Each crescent has tapered ends.
    for (let slit = 0; slit < 5; slit++) {
      const z0 = 0.177 + slit * 0.014;
      const n = detailed ? 8 : 4;
      loft(n, 4, Part.Gills, (i, a) => {
        const t = i / n;
        const z =
          z0 +
          0.007 * Math.sin(Math.PI * t) +
          0.0022 * Math.sin(a) * Math.sin(Math.PI * t);
        const { width, height, center } = section(level, z);
        const y = (t - 0.5) * (1.01 - 0.067 * slit) - 0.045;
        return [
          s * (width * Math.sqrt(1 - y * y) + 0.0003 + 0.0012 * Math.cos(a)),
          center + height * y,
          z,
        ];
      });
    }
  }
  // Curved subterminal mouth below the snout. The corners wrap up the
  // cheeks. The tooth line is embedded in the lip, clear of the eyes.
  function lip(u: number, v: number): Vec {
    const z =
      (hammer ? 0.069 : white ? 0.077 : 0.054) +
      u * u * (hammer ? 0.066 : 0.086);
    const { width, height, center } = section(level, z);
    if (zombie) {
      const angle = u * (1.68 - 0.49 * v);
      const bulge = 1.075 + 0.09 * Math.sin(v * Math.PI);
      return [
        width * Math.sin(angle) * bulge,
        center - height * (Math.cos(angle) * bulge + 0.48 * v * (1 - u * u)),
        z + 0.009 * v,
      ];
    }
    const a = u * 1.238,
      opening = (white ? 0.168 : 0.078) * (1 - 0.91 * u * u);
    const theta = a + v * opening * 0.28;
    const radius = 1.023 + v * opening;
    return [
      width * Math.sin(theta) * radius,
      center - height * Math.cos(theta) * radius,
      z + 0.015 * v * (1 - u * u),
    ];
  }
  const n = detailed ? 40 : 16;
  for (let i = 0; i <= n; i++) {
    const u = (2 * i) / n - 1;
    const j = vertices.length / 3;
    vertex(lip(u, 0), Part.Mouth, 0);
    vertex(lip(u, 1), Part.Mouth, 0);
    if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  if (zombie) {
    const teeth = detailed ? 18 : 10;
    for (let j = 0; j < teeth; j++) {
      if (j === level + 2 || j === teeth - 3) continue;
      const u = ((j + 0.5) * 2) / teeth - 1;
      const p = lip(u, 0);
      const q = lip(u + 0.089 * Math.sin(j * 7 + level), 0.8);
      q[0] += 0.005 * Math.sign(u);
      q[1] -= 0.004 + 0.011 * Math.sin(j * 4) ** 2;
      q[2] -= 0.007 + 0.006 * Math.cos(3 * j + level);
      loft(2, detailed ? 6 : 3, Part.Tooth, (i, a) => {
        const t = i * 0.5;
        const r = (detailed ? 0.0067 : 0.009) * (1 - t);
        return [
          T.MathUtils.lerp(p[0], q[0], t) + r * Math.cos(a),
          T.MathUtils.lerp(p[1], q[1], t),
          T.MathUtils.lerp(p[2], q[2], t) + r * Math.sin(a) - 0.002,
        ];
      });
    }
  } else if (detailed && white) {
    for (let i = 0; i < 20; i++) {
      const j = vertices.length / 3,
        u = (i - 9.5) / 10;
      for (const [du, v] of [
        [-0.043, 0.05],
        [0.043, 0.05],
        [0, 0.61],
      ]) {
        const p = lip(u + du, v);
        p[1] -= 0.001;
        vertex(p, Part.Tooth, 0);
      }
      indices.push(j, j + 1, j + 2);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("mark", new T.Float32BufferAttribute(mark, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
