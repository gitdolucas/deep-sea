import { Relic, Skin, tau, type XYZ } from "./relic-geometry.js";

const iron = 0x7e4029,
  cream = 0xe7d6ad,
  dark = 0x28272b,
  wood = 0x826046;

// Open freight box with structural posts, corrugated panels and swing doors.
function container(m: Relic, paint: number, open: boolean) {
  const w = 1.21,
    top = 2.52;
  const panel = (u: number) => 0.036 * Math.cos(tau * u * 19);
  m.box([0, 0.06, 0], [6, 0.12, 2 * w], 0x644633, Skin.Iron);
  m.box([-2.976, 1.26, 0], [0.055, top, 2 * w], paint);
  for (const sign of [-1, 1]) {
    m.grid(1, 76, (v, u) => [u * 6 - 3, top * v, sign * (w + panel(u))], paint);
    for (const y of [0.076, top])
      m.box([0, y, sign * w], [6, 0.16, 0.13], paint);
    for (const x of [-2.94, 2.94]) {
      m.box([x, 1.28, sign * w], [0.156, top, 0.13], paint);
      for (const y of [0.075, top]) {
        m.box([x, y, sign * w], [0.19, 0.167, 0.167], iron, Skin.Iron);
        m.box(
          [x, y, sign * (w + 0.085)],
          [0.084, 0.058, 0.009],
          dark,
          Skin.Rubber,
        );
      }
    }
    m.at([3, 0, sign * w], [0, open && sign === 1 ? -1.92 : 0, 0], 1, () => {
      m.box([0, 1.28, -sign * 0.595], [0.074, 2.38, 1.19], paint);
      for (const y of [0.27, 0.79, 1.58, 2.24]) {
        m.box([0.048, y, -sign * 0.595], [0.088, 0.21, 1.04], paint);
        m.box([0.069, y, -sign * 0.079], [0.098, 0.085, 0.24], iron, Skin.Iron);
      }
      for (const z of [0.286, 0.913]) {
        m.tube(
          [
            [0.124, 0.09, -sign * z],
            [0.124, 2.44, -sign * z],
          ],
          0.034,
          0xa19776,
          Skin.Zinc,
        );
        for (const y of [0.1, 0.58, 1.35, 1.97, 2.463])
          m.box([0.126, y, -sign * z], [0.102, 0.072, 0.132], iron, Skin.Iron);
        m.box(
          [0.164, 0.93, -sign * (z + 0.103)],
          [0.066, 0.076, 0.39],
          cream,
          Skin.Zinc,
        );
      }
    });
  }
  m.grid(1, 76, (v, u) => [u * 6 - 3, top + panel(u), w * (v * 2 - 1)], paint);
  for (const x of [-2.92, 2.92]) m.box([x, top, 0], [0.16, 0.14, w * 2], paint);
  for (const x of [-2.66, -2.17, -0.25, 0.33, 0.12, 1.59, 2.83]) {
    m.fringe([x, top + 0.059, w], 0.48 + m.rand() * 0.71, true);
    m.fringe([x, top + 0.012, w - 0.13], 0.23 + m.rand() * 0.36);
  }
  m.sponge([-1.287, top + 0.043, w - 0.19], 1.27);
  m.sponge([2.591, top + 0.02, -0.932], 1.04);
  m.sponge([2.65, 0.1, 1.24], 1.47);
  // Faded shipping marks and a hazard placard.
  for (let i = 0; i < 3; i++)
    m.at([-1.86 + i * 0.42, 1.62, w + 0.048], [0, 0, -0.32], 1, () =>
      m.box([0, 0, 0], [0.251, 0.78, 0.016], cream),
    );
  m.at([2.41, 1.7, w + 0.045], [0, 0, 0.785], 1, () =>
    m.box([0, 0, 0], [0.341, 0.341, 0.022], 0xebbb48),
  );
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 10; i++)
      m.box(
        [1.83 + i * 0.088, 2.19 - j * 0.155, w + 0.044],
        [i % 3 ? 0.046 : 0.066, 0.086, 0.012],
        cream,
      );
}
export function cargo(m: Relic) {
  m.at([-0.61, -0.29, 0.907], [0.081, 0.14, -0.067], 1, () =>
    container(m, 0xb84728, true),
  );
  m.at([0.87, -0.061, -1.846], [-0.21, -0.26, 0.121], 0.97, () =>
    container(m, 0x2b8380, false),
  );
}

export function boat(m: Relic, dinghy = false) {
  // Bow to starboard on screen. Taper the forefoot and raise the sheer.
  const sections = [
    [-3.88, 1.09, 1.58],
    [-3.17, 1.36, 1.5],
    [-1.72, 1.49, 1.42],
    [0.3, 1.49, 1.41],
    [1.89, 1.32, 1.55],
    [3.21, 0.932, 1.831],
    [4.18, 0.521, 2.156],
    [4.98, 0.018, 2.463],
  ];
  const plank = dinghy ? 0x9a6038 : 0x2f7779;
  const hull = (i: number, t: number, s: number): XYZ => {
    const [x, w, h] = sections[i];
    return [
      x * (0.862 + 0.138 * t),
      h * t,
      w * s * (0.18 + 0.82 * Math.pow(t, 0.39)),
    ];
  };
  const rail = (s: number, y: number) =>
    sections.map(([x, w, h]): XYZ => [x, h + y, s * w]);
  const band = (s: number, a: number, b: number, c: number, k = Skin.Painted) =>
    m.grid(7, 1, (u, t) => hull(Math.round(u * 7), a + (b - a) * t, s), c, k);
  for (const s of [-1, 1]) {
    band(s, 0, 0.4, 0x883c24);
    band(s, 0.4, 0.84, plank);
    band(s, 0.84, 0.92, cream);
    band(s, 0.92, 1, plank);
    m.tube(rail(s, 0), 0.076, 0x433327, Skin.Wood, 7);
    for (const t of [0.42, 0.59, 0.77, 0.92])
      m.tube(
        sections.map((_, i) => hull(i, t, s)),
        0.022,
        t === 0.92 ? cream : wood,
        Skin.Wood,
      );
    for (let i = 0; i < 7; i++)
      m.tube(
        [
          hull(i, 0.14, s * 0.92),
          hull(i, 0.65, s * 0.94),
          hull(i, 1, s * 0.97),
        ],
        0.072,
        wood,
        Skin.Wood,
      );
    if (dinghy) continue;
    for (const [x, w, h] of sections.slice(2, 7))
      m.tube(
        [
          [x, h, s * w],
          [x, h + 0.46, s * w],
        ],
        0.032,
        iron,
        Skin.Iron,
      );
    m.tube(rail(s, 0.46).slice(2), 0.023, iron, Skin.Iron);
    for (const x of [-2.96, -1.4, -0.39, 1.04]) {
      const z = (x < -2 ? 1.415 : 1.508) * s;
      m.tube(
        [
          [x, 1.46, z],
          [x + 0.08, 0.98, z + s * 0.075],
        ],
        0.024,
        wood,
        Skin.Wood,
      );
      m.ring(
        [x + 0.08, 0.733, z + s * 0.073],
        0.308,
        0.097,
        dark,
        Skin.Rubber,
        true,
        18,
      );
    }
  }
  m.grid(1, 3, (v, u) => hull(0, u, v * 2 - 1), plank);
  m.grid(
    7,
    1,
    (u, v) => hull(Math.round(7 * u), 0.13, v * 2 - 1),
    0x312820,
    Skin.Wood,
  );
  for (let i = 0; i < sections.length - 1; i++) {
    const [x, w, h] = sections[i],
      [nx, nw, nh] = sections[i + 1];
    for (let j = 0; j < 6; j++) {
      if (
        dinghy
          ? j !== 3 || i % 2 === 1 || i === 6
          : (i === 1 && j > 2) || (i === 2 && j < 2)
      )
        continue;
      const t = j / 6;
      const y = (h + (nh - h) * t) * (dinghy ? 0.812 : 0.895);
      m.box(
        [x + (nx - x) * t, y, 0],
        [(nx - x) / 6 - 0.012, 0.09, 1.91 * (w + (nw - w) * t)],
        j % 3 ? 0x976649 : wood,
        Skin.Wood,
      );
    }
  }
  for (const side of [-1, 1]) {
    for (const i of [1, 3, 5]) {
      const [x, w, h] = sections[i];
      m.fringe([x, h, w * side], 0.55, side === 1);
    }
  }
  if (dinghy) {
    m.sponge([-0.34, 1.16, 1.044], 1.41);
    m.tube(
      [
        [-2.91, 1.44, -0.86],
        [2.26, 1.58, 1.04],
      ],
      0.065,
      cream,
      Skin.Wood,
    );
    m.oval([2.55, 1.6, 1.16], [0.68, 0.08, 0.23], wood, Skin.Wood);
    return;
  }
  m.fringe([-0.751, 3.24, 1.14], 0.83, true);
  m.fringe([-0.266, 3.24, 1.14], 0.55, true);
  m.fringe([1.48, 3.26, 0.97], 0.47);
  m.fringe([-2.819, 1.492, 1.226], 0.774);
  m.fringe([3.944, 2.16, 0.401], 0.587);
  m.sponge([-0.513, 3.242, 0.482], 0.94);
  m.sponge([2.27, 1.453, 0.56], 1.46);
  m.sponge([-2.8, 1.393, 0.59], 1.13);
  // Broken hatch, pilothouse, dark recessed windows, handrails.
  m.box([-2.21, 1.372, 0], [1.61, 0.147, 1.55], 0x292322, Skin.Wood);
  for (const s of [-1, 1])
    m.box([-2.21, 1.476, s * 0.822], [1.76, 0.161, 0.117], wood, Skin.Wood);
  m.box([0.386, 1.856, 0], [2.36, 1.192, 2.04], cream);
  m.box([0.386, 2.786, 0], [2.266, 0.74, 1.95], 0x183538, Skin.Glass);
  for (const s of [-1, 1]) {
    for (const x of [-0.742, 0.04, 0.779, 1.518])
      m.box([x, 2.78, 0.974 * s], [0.098, 0.849, 0.135], cream);
    m.box([0.39, 2.41, 1.02 * s], [2.39, 0.107, 0.11], wood, Skin.Wood);
    for (const x of [-0.46, 0.22, 1.084]) {
      m.ring([x, 1.952, s * 1.05], 0.15, 0.031, iron, Skin.Iron, true, 15);
      m.oval(
        [x, 1.952, s * 1.026],
        [0.152, 0.152, 0.025],
        0x10232a,
        Skin.Glass,
      );
    }
    m.box([0.396, 3.166, s * 1.164], [2.842, 0.172, 0.094], plank);
    m.box([1.539, 2.78, s * 0.316], [0.088, 0.77, 0.093], cream);
    m.tube(
      [
        [-3.667, 1.48, 0.922 * s],
        [-1.874, 4.041, 0],
        [0.148, 3.26, 0.981 * s],
      ],
      0.016,
      iron,
      Skin.Iron,
      4,
    );
    m.tube(
      [
        [0.435, 3.334, s * 0.94],
        [1.127, 4.72, 0],
        [3.696, 2.086, s * 0.71],
      ],
      0.017,
      0x5c492d,
      Skin.Wood,
      4,
    );
  }
  m.box([0.386, 3.176, 0], [2.84, 0.158, 2.26], cream);
  m.tube(
    [
      [0.992, 3.21, 0],
      [1.124, 4.837, 0],
      [1.5, 5.16, 0.136],
    ],
    [0.096, 0.048, 0.016],
    iron,
    Skin.Iron,
    8,
  );
  m.tube(
    [
      [1.1, 4.32, -0.88],
      [1.1, 4.32, 0.88],
    ],
    0.055,
    cream,
  );
  m.tube(
    [
      [-0.292, 3.214, -0.46],
      [-0.292, 3.974, -0.46],
      [-0.457, 4.124, -0.46],
    ],
    0.173,
    iron,
    Skin.Iron,
    12,
  );
  m.tube(
    [
      [-1.315, 1.087, 0],
      [-1.93, 4.23, 0],
    ],
    0.083,
    iron,
    Skin.Iron,
  );
  m.tube(
    [
      [-1.874, 4.041, 0],
      [-3.94, 2.42, -0.08],
    ],
    0.064,
    iron,
    Skin.Iron,
  );
  m.tube(
    [
      [-1.854, 4.12, 0],
      [-0.23, 3.954, 0],
      [1.12, 4.81, 0],
    ],
    0.017,
    dark,
    Skin.Rubber,
  );
  m.tube(
    [
      [4.74, 2.255, 0.156],
      [4.715, 1.891, 0.32],
      [4.014, 0.97, 0.716],
      [4.077, 0.12, 0.94],
    ],
    0.045,
    iron,
    Skin.Iron,
  );
}

// A partially collapsed whale fall. Individual centra follow the curved
// spine. Paired arches stop short of the sternum, with broken ribs in sand.
export function whale(m: Relic) {
  const bone = 0xddc999,
    tip = 0xf0deae,
    core = 0x997451;
  const z = (x: number) => 0.13 * Math.sin(x * 1.4) + 0.058 * (x - 1.3) ** 2;
  for (let i = 0; i < 30; i++) {
    const t = i / 29,
      x = -2.663 + 9.44 * t - 1.45 * t * t,
      r = 0.246 * (1 - 0.7 * t * t);
    const y = 0.06 + 0.18 * (1 - t) + 0.055 * Math.cos(2 * x);
    const w = r * (i < 16 ? 1.6 : 1.97);
    m.at(
      [x, y, z(x)],
      [0.19 * Math.sin(i * 1.7), 0.17 * Math.cos(i * 0.53), 0.08 * Math.sin(i)],
      1,
      () => {
        m.tube(
          [
            [-r * 0.689, 0, 0],
            [-r * 0.454, 0, 0],
            [0, 0, 0],
            [r * 0.48, 0, 0],
            [r * 0.66, 0, 0],
          ],
          [r, r, 0.84 * r, r, r],
          bone,
          Skin.Bone,
          10,
        );
        m.oval([0, 0, 0], [r * 0.68, r * 0.94, r * 0.92], core, Skin.Bone, 8);
        for (const s of [-1, 1])
          m.tube(
            [
              [0, 0.027, 0],
              [0, 0.088, s * w * 0.671],
              [-0.04, 0.134, s * w],
            ],
            [r * 0.51, r * 0.35, r * 0.204],
            bone,
            Skin.Bone,
          );
        m.tube(
          [
            [0, 0.07, 0],
            [0, r * 1.43, 0],
            [r * 0.47, r * 2.15, 0],
          ],
          [r * 0.61, r * 0.374, r * 0.139],
          tip,
          Skin.Bone,
        );
      },
    );
    if (i > 13 || i === 0) continue;
    for (const s of [-1, 1]) {
      const size = 0.72 + 0.39 * Math.sin(i * 0.288) - 0.19 * (i / 13);
      const end = i === 5 && s === 1 ? 0.39 : i === 9 && s === -1 ? 0.52 : 0.98;
      const pts: XYZ[] = [],
        widths: number[] = [];
      for (let j = 0; j <= 10; j++) {
        const q = (j / 10) * end;
        pts.push([
          x + 0.37 * q + 0.17 * Math.sin(q * 3.14),
          y + size * (1.188 * q + 0.643 * Math.sin(3.3 * q)),
          z(x) + s * (0.221 + size * (0.947 * Math.sin(q * 2.76) + 0.301 * q)),
        ]);
        widths.push((0.081 - 0.032 * q) * size);
      }
      m.tube(pts, widths, i % 3 ? bone : tip, Skin.Bone, 7);
    }
  }
  // Broad occiput, paired orbits, narrowing rostrum and two long dentaries.
  m.at([-2.683, 0.02, z(-2.683)], [0.12, -0.32, -0.05], 1, () => {
    m.oval([-0.438, 0.404, 0], [0.814, 0.5, 0.832], bone, Skin.Bone, 18);
    for (const s of [-1, 1]) {
      m.oval(
        [-0.629, 0.47, 0.768 * s],
        [0.506, 0.265, 0.282],
        bone,
        Skin.Bone,
        12,
      );
      m.oval(
        [-0.769, 0.467, 1.017 * s],
        [0.249, 0.152, 0.078],
        0x50432e,
        Skin.Bone,
        12,
      );
      m.tube(
        [
          [-0.211, 0.32, 0.739 * s],
          [-1.47, 0.386, 0.588 * s],
          [-2.9, 0.208, 0.248 * s],
          [-3.967, 0.142, 0.083 * s],
        ],
        [0.237, 0.265, 0.144, 0.05],
        bone,
        Skin.Bone,
        10,
      );
      m.tube(
        [
          [0.082, 0.308, 0.875 * s],
          [-0.59, 0.125, 1.057 * s],
          [-1.65, 0.069, 1.074 * s],
          [-2.773, 0.094, 0.863 * s],
          [-3.715, 0.064, 0.534 * s],
          [-4.16, 0.124, 0.111 * s],
        ],
        [0.184, 0.142, 0.141, 0.134, 0.102, 0.057],
        tip,
        Skin.Bone,
        9,
      );
      m.oval([-0.16, 0.35, 0.84 * s], [0.162, 0.225, 0.146], bone, Skin.Bone);
    }
    m.tube(
      [
        [-0.331, 0.567, 0],
        [-1.425, 0.592, 0],
        [-2.71, 0.214, 0],
        [-4.014, 0.122, 0],
      ],
      [0.411, 0.315, 0.131, 0.053],
      tip,
      Skin.Bone,
      13,
    );
  });
  m.sponge([-2.534, 0.24, 0.369], 0.88);
  m.sponge([1.68, 0.194, 0.01], 0.71);
  m.fringe([-0.523, 0.14, 0.52], 0.56);
  m.fringe([-3.325, 0.38, 1.585], 0.28);
  m.fringe([2.864, 0.174, 0.068], 0.485);
  m.oval([-1.32, 0.098, 2.084], [0.63, 0.16, 0.418], bone, Skin.Bone);
  m.tube(
    [
      [-1.317, 0.133, 2.193],
      [-1.056, 0.149, 2.688],
      [-0.86, 0.074, 2.96],
    ],
    [0.163, 0.126, 0.174],
    bone,
    Skin.Bone,
  );
  for (const s of [-1, 1])
    m.tube(
      [
        [-0.86, 0.074, 2.96],
        [-0.5 + s * 0.084, 0.072, 3.327],
        [0.234, 0.05, 3.37 + s * 0.167],
      ],
      [0.113, 0.068, 0.098],
      tip,
      Skin.Bone,
    );
  for (let i = 0; i < 5; i++)
    m.tube(
      [
        [0.153, 0.054, 3.37],
        [0.487, 0.042, 3.41 + 0.167 * (i - 2)],
        [1 + 0.237 * Math.cos(i), 0.043, 3.617 + 0.243 * (i - 2)],
      ],
      [0.061, 0.048, 0.023],
      bone,
      Skin.Bone,
    );
}
