import { Relic, Skin, tau, type XYZ } from "./relic-geometry.js";

const zinc = 0xc9d3d4,
  rim = 0xf1eddf,
  rubber = 0x212627,
  iron = 0x743c22;
function lid(m: Relic) {
  m.grid(
    4,
    40,
    (u, v) => {
      const i = Math.round(4 * u),
        a = v * tau,
        r = [0.332, 0.332, 0.28, 0.24, 0][i];
      return [
        r * Math.cos(a),
        [0, 0.044, 0.062, 0.081, 0.083][i],
        r * Math.sin(a),
      ];
    },
    zinc,
    Skin.Zinc,
  );
  for (const r of [0.33, 0.257, 0.202])
    m.ring([0, r > 0.3 ? 0.022 : 0.08, 0], r, 0.009, rim, Skin.Zinc);
  m.tube(
    [
      [-0.081, 0.076, 0],
      [-0.073, 0.141, 0],
      [0.073, 0.141, 0],
      [0.081, 0.076, 0],
    ],
    0.014,
    zinc,
    Skin.Zinc,
  );
}
function bin(m: Relic) {
  const n = 100;
  m.grid(
    10,
    n,
    (u, v) => {
      const a = v * tau;
      const dent =
        Math.max(0, Math.sin(a * 2 + 0.7)) ** 7 * Math.sin(u * 3.14) ** 4;
      const r =
        0.254 +
        0.055 * u +
        0.012 * Math.cos(25 * a) * Math.min(1, 5 * u, 5 - 5 * u) -
        0.029 * dent;
      return [r * Math.cos(a), u * 0.842, r * Math.sin(a)];
    },
    zinc,
    Skin.Zinc,
  );
  m.grid(
    1,
    n,
    (t, v) => [
      0.255 * t * Math.cos(v * tau),
      0.018,
      0.255 * t * Math.sin(v * tau),
    ],
    0x566468,
    Skin.Zinc,
  );
  for (const y of [0.018, 0.075, 0.735, 0.82, 0.843])
    m.ring(
      [0, y, 0],
      0.26 + 0.063 * y,
      y > 0.8 ? 0.014 : 0.009,
      rim,
      Skin.Zinc,
      false,
      36,
    );
  for (const s of [-1, 1]) {
    m.box([0.306 * s, 0.68, 0], [0.021, 0.092, 0.164], 0x7a8179, Skin.Zinc);
    m.tube(
      [
        [0.31 * s, 0.7, -0.07],
        [0.38 * s, 0.63, -0.08],
        [0.38 * s, 0.62, 0.08],
        [0.31 * s, 0.7, 0.07],
      ],
      0.013,
      rim,
      Skin.Zinc,
    );
  }
}
function sack(m: Relic, phase: number) {
  const profile = [
    0.13, 0.274, 0.307, 0.287, 0.239, 0.137, 0.043, 0.039, 0.093, 0.01,
  ];
  m.grid(
    9,
    38,
    (u, v) => {
      const a = tau * v,
        i = Math.round(u * 9);
      const fold =
        0.1 * Math.sin(9 * a + u * 3) +
        0.08 * Math.sin(6 * a - 4 * u) +
        0.04 * Math.sin(a * 17) +
        0.06 * Math.sin(a * 3 + phase);
      const r = profile[i] * (1 + fold);
      return [
        Math.cos(a) * r + 0.075 * u,
        0.71 * u + 0.027 * u * Math.sin(3 * a),
        Math.sin(a) * r * 0.91,
      ];
    },
    0x16191d,
    Skin.Plastic,
  );
  m.ring([0.055, 0.512, 0], 0.049, 0.01, 0x967644, Skin.Rubber);
  for (const s of [-1, 1])
    m.tube(
      [
        [0.06, 0.55, 0],
        [0.06 + s * 0.084, 0.61, 0.03],
        [0.06 + s * 0.131, 0.65, 0.005],
        [0.06 + s * 0.076, 0.67, -0.018],
        [0.056, 0.55, 0],
      ],
      0.018,
      0x202229,
      Skin.Plastic,
    );
}
function bike(m: Relic, paint: number) {
  const rear: XYZ = [-0.56, 0.34, 0],
    front: XYZ = [0.56, 0.34, 0],
    crank: XYZ = [-0.136, 0.292, 0],
    seat: XYZ = [-0.251, 0.775, 0],
    stem: XYZ = [0.37, 0.747, 0],
    head: XYZ = [0.405, 0.61, 0];
  for (const [x, y] of [front, rear]) {
    m.ring([x, y, 0], 0.324, 0.025, rubber, Skin.Rubber, true, 40);
    m.ring([x, y, 0], 0.295, 0.014, 0xa29e85, Skin.Zinc, true, 36);
    for (let j = 0; j < 26; j++) {
      if ((x < 0 && j === 5) || j === 15) continue;
      const a = (tau * j) / 26;
      m.tube(
        [
          [
            x + 0.026 * Math.cos(a + 0.65),
            y + 0.026 * Math.sin(a + 0.65),
            j % 2 ? 0.029 : -0.029,
          ],
          [x + 0.296 * Math.cos(a), y + 0.296 * Math.sin(a), 0],
        ],
        0.0033,
        0x95846d,
        Skin.Iron,
        3,
      );
    }
    m.tube(
      [
        [x, y, -0.074],
        [x, y, 0.074],
      ],
      0.028,
      iron,
      Skin.Iron,
      9,
    );
    m.oval([x, y, 0.073], [0.019, 0.019, 0.012], 0xc39961, Skin.Iron, 6);
  }
  m.tube([crank, seat, stem, head, crank], 0.023, paint);
  m.tube([seat, [-0.289, 0.92, 0]], 0.017, zinc, Skin.Zinc);
  m.oval([-0.277, 0.929, 0], [0.129, 0.041, 0.075], 0x512d20, Skin.Rubber, 12);
  m.tube([head, [0.34, 0.876, 0], [0.43, 0.919, 0]], 0.021, iron, Skin.Iron);
  for (const s of [-1, 1]) {
    m.tube(
      [head, [0.49, 0.42, s * 0.062], [front[0], 0.34, 0.062 * s]],
      0.014,
      paint,
    );
    m.tube([crank, [-0.56, 0.34, 0.058 * s], seat], 0.013, paint);
    m.tube(
      [
        [0.43, 0.919, 0],
        [0.439, 0.933, 0.18 * s],
        [0.417, 0.979, 0.245 * s],
        [0.267, 0.982, 0.282 * s],
      ],
      0.014,
      zinc,
      Skin.Zinc,
    );
    m.tube(
      [
        [0.384, 0.98, 0.251 * s],
        [0.264, 0.982, 0.282 * s],
      ],
      0.024,
      rubber,
      Skin.Rubber,
    );
    m.tube(
      [
        [-0.136, 0.292, 0.091 * s],
        [-0.136 + 0.121 * s, 0.292 - 0.09 * s, 0.091 * s],
      ],
      0.015,
      iron,
      Skin.Iron,
    );
    m.box(
      [-0.136 + 0.121 * s, 0.292 - 0.09 * s, 0.142 * s],
      [0.072, 0.025, 0.112],
      rubber,
      Skin.Rubber,
    );
  }
  m.ring([-0.136, 0.292, 0.077], 0.098, 0.013, iron, Skin.Iron, true);
  m.ring([-0.56, 0.34, 0.077], 0.048, 0.012, iron, Skin.Iron, true, 14);
  m.tube(
    [
      [-0.56, 0.395, 0.079],
      [-0.14, 0.397, 0.079],
    ],
    0.007,
    0x452a21,
    Skin.Iron,
  );
  m.tube(
    [
      [-0.56, 0.286, 0.079],
      [-0.39, 0.211, 0.079],
      [-0.136, 0.185, 0.079],
    ],
    0.007,
    0x452a21,
    Skin.Iron,
  );
  for (let j = 0; j < 5; j++)
    m.tube(
      [
        [-0.136, 0.292, 0.078],
        [
          -0.136 + 0.1 * Math.cos((j * tau) / 5),
          0.292 + 0.1 * Math.sin((j * tau) / 5),
          0.078,
        ],
      ],
      0.009,
      iron,
      Skin.Iron,
    );
  m.tube(
    [
      [0.295, 0.99, 0.265],
      [0.46, 0.875, 0.16],
      [0.521, 0.739, 0.12],
      [0.43, 0.574, 0.072],
      [0.4, 0.6, 0.03],
    ],
    0.005,
    rubber,
    Skin.Rubber,
  );
  m.tube(
    [
      [-0.82, 0.72, 0],
      [-0.42, 0.72, 0],
      [-0.251, 0.757, 0],
    ],
    0.013,
    iron,
    Skin.Iron,
  );
  m.tube(
    [
      [-0.56, 0.34, 0.066],
      [-0.753, 0.72, 0.064],
      [-0.42, 0.72, 0.064],
      [-0.56, 0.34, 0.066],
    ],
    0.009,
    iron,
    Skin.Iron,
  );
}

export function litter(m: Relic, second = false) {
  if (second) {
    m.at([0, 0.004, 0], [-0.958, 0.23, -0.082], 1, () => bike(m, 0xd09939));
    m.at([-0.88, 0.209, 0.61], [0.11, -0.6, 0.06], 1, () => lid(m));
    m.at([0.97, -0.106, -0.44], [0.1, 0.64, 0.23], 1, () => sack(m, 2));
    m.at([0.5, 0.172, 0.715], [0.065, 0.82, -0.27], 1.23, () => sack(m, 1));
    return;
  }
  m.at([-0.74, -0.022, 0.18], [-0.53, -0.22, 0.122], 1, () =>
    bike(m, 0x329a93),
  );
  m.at([0.41, -0.119, -0.411], [0.03, 0.64, 0.13], 1, () => bin(m));
  m.at([1.19, 0.131, 0.25], [1.64, -0.47, 0], 0.91, () => bin(m));
  m.at([0.105, -0.021, 0.731], [0.04, 0.64, 0.044], 1, () => lid(m));
  m.at([1.51, -0.106, -0.46], [0.08, 0.67, -0.19], 0.95, () => lid(m));
  m.at([-0.844, -0.112, 0.824], [0.16, 0.73, -0.154], 1.224, () => sack(m, 3));
  m.at([-0.37, 0.043, -0.506], [0.03, 0.2, 0.03], 1.25, () => sack(m, 1));
  m.at([0.575, -0.116, 0.24], [-0.2, 0.1, -0.043], 0.91, () => sack(m, 4));
}
