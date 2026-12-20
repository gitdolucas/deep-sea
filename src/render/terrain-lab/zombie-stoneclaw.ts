import { carapace, cuticle, horn } from "./mutation-shell.js";
import type { Mutation } from "./mob-mutations.js";

// Tiny Stoneclaws dominate the overview. Keep their big eyes and tooth
// line in a separate cheap batch instead of drawing the full crest.
export function distantZombieFace() {
  const { add, finish } = cuticle();
  for (const s of [-1, 1]) {
    const y = s < 0 ? 10.8 : 9;
    add(
      horn(
        [
          [3.4 * s, 8, 5.6, 1.7],
          [3.6 * s, y, 9.5, 2.25],
          [3.6 * s, y, 11.6, 0],
        ],
        5,
      ),
      0x552433,
      0xe0ff80,
    );
  }
  add(
    horn(
      [
        [-4, 7, 9, 0],
        [0, 7, 9, 2.1],
        [4, 7, 9, 0],
      ],
      5,
    ),
    0x390f1f,
  );
  for (const x of [-2, 0, 2])
    add(
      horn(
        [
          [x, 8, 10, 1],
          [x + 0.43, 5.8, 11, 0],
        ],
        3,
      ),
      0xffedbb,
    );
  return finish();
}

// All pieces share the thorax bind frame. Keep the juvenile's original
// mineral scutes, adding only the face and a cracked crest at close range.
export function zombieShell(level: Mutation["level"]) {
  const { add, lobe, pieces, finish } = cuticle();
  const juvenile = level === 1;
  if (!juvenile) {
    pieces.push(carapace(level, true));
  } else {
    for (let j = -1; j <= 1; j++) {
      const z = j * 2.4;
      add(
        horn([
          [-1, 11.8, z, 0.6],
          [-2, 13.4, z - 0.25, 0.45],
          [-4, 12.9, z, 0.45],
          [-5.8, 11.6, z + 0.4, 0.32],
          [-7, 10.2, z + 0.4, 0],
        ]),
        0xffedb7,
        0xab6756,
      );
    }
  }
  const gum = 0x87384b,
    socket = 0x271522,
    ivory = 0xffedbb;
  const front = juvenile ? 9.2 : 11;
  for (const s of [-1, 1]) {
    const raised = s === (level === 2 ? 1 : -1);
    const x = (juvenile ? 3.55 : 4.65) * s;
    const y = (juvenile ? 9 : 10.4) + (raised ? 2.15 : -0.4);
    const r = raised ? 2.08 : 1.57;
    add(
      horn(
        [
          [x * 0.8, 8, front - 4, 2.25],
          [x, 8.8, front - 1.8, 1.82],
          [x, y, front, 1.42],
        ],
        10,
      ),
      0x38442b,
      gum,
    );
    lobe(x, y, front - 0.57, r * 1.21, r * 1.19, r * 0.91, socket, 12);
    lobe(x, y, front + 0.34, r, r, r, raised ? 0xe5f9a2 : 0xbad5b3, 16);
    const irisX = x + (raised ? -0.29 : 0.34),
      irisY = y + (raised ? 0.5 : 0.11);
    lobe(
      irisX,
      irisY,
      front + 0.34 + 0.85 * r,
      r * 0.57,
      r * 0.56,
      0.44,
      0x91c82b,
      12,
    );
    lobe(
      irisX,
      irisY,
      front + 0.34 + 0.99 * r,
      r * 0.3,
      r * 0.36,
      0.31,
      0x201126,
      12,
    );
    lobe(
      irisX - 0.16,
      irisY + 0.24,
      front + 0.61 + r,
      0.18,
      0.18,
      0.12,
      0xffffee,
      7,
    );
    for (let i = 0; i < 3; i++) {
      const a = i * 2.15 + s;
      add(
        horn(
          [0, 0.39, 0.75, 1].map((t) => [
            x + r * Math.cos(a + 0.09 * Math.sin(9 * t)) * Math.cos(t),
            y + r * Math.sin(a + 0.09 * Math.sin(9 * t)) * Math.cos(t),
            front + 0.34 + r * Math.sin(t),
            0.095 * (1 - t),
          ]),
          4,
        ),
        gum,
        0xc05048,
      );
    }
  }
  // Split lip, uneven interlocking fangs and a gap where one snapped off.
  lobe(0, 7.1, front - 0.65, 4.1, 2.51, 1.7, gum, 14);
  lobe(0, 7, front + 0.04, 3.76, 2.06, 1.33, socket, 14);
  for (const sign of [-1, 1]) {
    for (let j = -3; j <= 3; j++) {
      if (j === level - 2 && sign === 1) continue;
      const x = j + 0.21 * sign,
        y = 7 + sign * (1.73 - 0.074 * j * j);
      const z = front + 1.14 - 0.048 * j * j;
      const lean = 0.42 * Math.sin(j * 4 + level + sign);
      const length = 1.32 + 0.53 * Math.cos(j * 5 + sign * level);
      add(
        horn([
          [x, y, z - 0.55, 0.52],
          [x + lean * 0.4, y - 0.43 * sign, z + 0.18, 0.43],
          [x + lean, y - length * sign, z + 0.63, 0],
        ]),
        0xc69463,
        ivory,
      );
    }
  }
  return finish();
}
