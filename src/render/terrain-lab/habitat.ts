import { burrows, entrances, throatShadow } from "./burrows.js";
import { relics } from "./relics.js";
import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import { randomSequence, type Field } from "./surface.js";

import { bindPulse, currentGLSL, tentacleGLSL } from "./habitat-flow.js";
import { fullPress } from "./seismic-levels.js";
import { shortGrass } from "./meadow.js";
import { surfaceSampler } from "./stoneclaw-ground.js";
import {
  chimneyMaterial,
  coralMaterial,
  grassMaterial,
  reefShape,
  seagrass,
} from "./reef-geometry.js";
import {
  staghorn,
  fireCoral,
  sponge,
  anemone,
  tubeWorm,
  giantKelp,
  speciesMaterial,
} from "./reef-species.js";
import { ventBubbles, ventPlumes } from "./vent-bubbles.js";

import type { makeMaps } from "./seabed.js";
const tau = Math.PI * 2;

// One batch per shape. Keep the same placement when only tessellation changes.
export function habitat(
  doc: MapDocument,
  field: Field,
  seed: number,
  {
    shade,
    detail,
    encrust,
    relief,
  }: Pick<
    ReturnType<typeof makeMaps>,
    "shade" | "detail" | "encrust" | "relief"
  >,
  surface: T.BufferGeometry,
) {
  const group = new T.Group(),
    rand = randomSequence(seed);
  const { w, h, distance, edge } = field;
  const sampler = surfaceSampler(surface, 1);
  const { height } = sampler;
  const anchors = new Map(
    doc.decorations.map(({ type, position: [x, , z] }) => [
      Math.floor(x) + Math.floor(z) * w,
      type,
    ]),
  );
  const dummy = new T.Object3D();
  const matrices: T.Matrix4[] = [],
    colors: T.Color[] = [];
  const vertices: number[] = [],
    hues: number[] = [],
    sizes: number[] = [];
  function glow(x: number, y: number, z: number, tint: number, r: number) {
    vertices.push(x, y, z);
    hues.push(...new T.Color(tint).toArray());
    sizes.push(r);
  }
  function place(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: number,
    tilt = 0,
    yaw = rand() * tau,
    brightness = 0.65 + rand() * 0.6,
  ) {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, yaw, tilt, "YXZ");
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
    colors.push(new T.Color(color).multiplyScalar(brightness));
  }
  function batch<M extends T.Material>(shape: T.BufferGeometry, material: M) {
    const mesh = new T.InstancedMesh(shape, material, matrices.length);
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colors[i]!);
    });
    group.add(mesh);
    matrices.length = colors.length = 0;
    return mesh;
  }
  const iron = 0xad533a,
    slate = 0x969da3;
  const ironRich = (x: number, z: number) => (x + Math.floor(z / 3)) % 2 === 1;
  function stone(
    x: number,
    y: number,
    z: number,
    r: number,
    ry: number,
    tint?: number,
  ) {
    const color = rand() < 0.55 ? 0x79838a : rand() < 0.7 ? 0xae533b : 0x354855;
    place(
      x,
      y,
      z,
      r,
      ry,
      r * (0.58 + rand() * 0.5),
      tint ?? color,
      rand() * 0.47 - 0.23,
    );
    shade(x, z, r);
  }

  for (const { x, z, kind } of field.cells) {
    if (kind !== "decoration") continue;
    const pair = anchors.get(x + z * w) === "rock_large";
    const px = x + (pair ? 0.234 : 0) + (rand() - 0.5) * (pair ? 0.061 : 0.57),
      pz = z + (rand() - 0.5) * (pair ? 0.23 : 0.57);
    const r = (pair ? 0.164 : 0.035) + 0.063 * rand();
    const tint = pair ? (ironRich(x, z) ? slate : iron) : undefined;
    stone(px, height(px, pz), pz, r, r * (0.62 + rand()), tint);
  }
  for (let i = 0; i < 62; i++) {
    const x = rand() * (w + 7) - 4,
      z = rand() * (h + 7) - 4;
    if (edge(x, z) < 0.45 || distance(x, z) < 1.3) continue;
    if (rand() < 0.45) glow(x, height(x, z) + 0.11, z, 0x25cdb8, 0.85);
    for (let j = 0; j < 2; j++) {
      const px = x + rand() * 1.5 - 0.75,
        pz = z + rand() * 1.5 - 0.75;
      const r = rand() * 0.19 + 0.04;
      if (edge(px, pz) > r && distance(px, pz) > r + 0.6)
        stone(px, height(px, pz) - 0.02, pz, r, r * (0.46 + rand() * 1.55));
    }
  }
  for (let i = 0; i < 230; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5,
      d = distance(x, z);
    if (d < 0.49 || (d > 1.07 && rand() < 0.8)) continue;
    const r = 0.009 + rand() * 0.036;
    stone(x, height(x, z), z, r, r * 0.8);
  }
  // Sample at the same Float32 coordinates on creation and after each pulse.
  function seatPlants(plants: T.InstancedMesh) {
    const m = plants.instanceMatrix.array;
    for (let k = 12; k < m.length; k += 16) m[k + 1] = height(m[k], m[k + 2]);
    plants.instanceMatrix.needsUpdate = true;
  }
  function species(
    name: string,
    geometry: T.BufferGeometry,
    kind: Parameters<typeof speciesMaterial>[1],
  ) {
    const material = speciesMaterial(detail, kind, relief);
    const mesh = batch(geometry, material);
    if (kind === "kelp" || kind === "anemone") seatPlants(mesh);
    mesh.name = name;
    if (kind === "soft")
      mesh.onBeforeRender = () => {
        material.uniforms.time.value = performance.now() * 0.001;
      };
    return mesh;
  }
  const mouthsOfPaths = entrances(doc);
  species("basalt", new T.IcosahedronGeometry(1), "rock");

  // Use the map's decoration plots as reef gardens. Local offsets mix the
  // silhouettes while keeping the channel and buildable cells clear.
  const plots = (type: string) =>
    doc.decorations
      .filter((d) => d.type === type)
      .map(({ position: [x, , z] }) => [Math.floor(x), Math.floor(z)]);
  const gardens = [
    [14, 4],
    [15, 4],
    [16, 4],
    [16, 15],
    [17, 15],
    [18, 15],
    [1, 16],
    [5, 1],
  ];
  function root(x: number, z: number, r: number, h: number, tint: number) {
    place(x, height(x, z), z, r, h, r, tint);
    shade(x, z, Math.min(0.31, r * 1.24));
  }
  // Offset each plot independently of tessellation and random scatter.
  const scatter = randomSequence(seed + 110);
  const jitter = (span: number) => (scatter() - 0.5) * span;
  for (const [x, z] of gardens) {
    encrust(x, z, 0.69);
    const size = 0.175 + 0.12 * rand(),
      offset = rand() * 0.23;
    root(
      x - 0.09 - offset * 0.4 + jitter(0.23),
      z + offset + jitter(0.37),
      size,
      size * 0.91,
      x % 2 ? 0xe7b26c : 0x7ec7ae,
    );
    root(
      x + 0.16 + jitter(0.15),
      z + 0.31 - offset + jitter(0.23),
      0.12,
      0.094,
      x % 2 ? 0x83bec0 : 0xd49372,
    );
  }
  species("brain-coral", new T.IcosahedronGeometry(1, 2), "brain");
  for (const [x, z] of [
    ...plots("coral_branch"),
    ...gardens.filter((_, i) => i % 2 === 1),
  ]) {
    root(
      x + 0.08 + jitter(0.25),
      z - 0.21 + jitter(0.18),
      0.43 + jitter(0.18),
      0.46 + rand() * 0.18,
      0xffe8dd,
    );
  }
  species("staghorn", staghorn(), "tissue");
  for (const [x, z] of [
    ...plots("coral_fan"),
    ...gardens.filter((_, i) => i % 2 === 0),
  ]) {
    root(
      x + 0.16 + jitter(0.17),
      z - 0.14 + jitter(0.25),
      0.41 + jitter(0.14),
      0.39 + rand() * 0.24,
      0xfff3cc,
    );
  }
  species("fire-coral", fireCoral(), "tissue");
  for (const [x, z] of [
    [14, 3],
    [15, 3],
    [16, 3],
    [14, 4],
    [16, 4],
    [16, 14],
    [17, 14],
    [18, 14],
    [2, 16],
    [5, 0],
  ]) {
    const dx = jitter(0.35),
      dz = jitter(0.46);
    encrust(x + dx - 0.14, z + dz, 0.43);
    for (let j = 0; j < 4; j++) {
      const a = j * 2.4;
      root(
        x - 0.14 + dx + Math.cos(a) * 0.136,
        z - 0.06 + dz + Math.sin(a) * 0.136,
        0.055 + rand() * 0.038,
        0.21 + rand() * 0.26,
        j % 2 ? 0xffdbcc : 0xcb97ff,
      );
    }
  }
  species("tube-sponges", sponge(), "sponge");
  for (const [x, z] of [...plots("anemone"), [15.32, 4.08], [17.32, 15.08]]) {
    encrust(x, z, 0.39);
    root(x, z, 0.285, 0.29, 0xffefff);
  }
  // Small mixed colony on the lip beside the vent. Fixed rotations keep
  // the map's seeded scatter independent from the demo by the press.
  place(
    10.16,
    height(10.16, 7.17),
    7.17,
    0.31,
    0.33,
    0.31,
    0xffefff,
    0,
    1.7,
    1,
  );
  shade(10.16, 7.17, 0.29);
  encrust(10.16, 7.17, 0.34);
  const anemones = species("anemones", anemone(), "anemone");

  // Pick actual tip vertices. Their halos follow the same phase, pulse
  // and moving floor as the tentacle instead of hovering at rest height.
  const joints = anemones.geometry.getAttribute("joint");
  const tips: number[] = [];
  for (let k = 0; k < joints.count; k++)
    if (joints.getX(k) === 1 && joints.getX(k - 1) !== 1) tips.push(k);
  const firstTip = sizes.length;
  const tipCount = 7;
  const tipPosition = new T.Vector3();
  const anchorData: number[] = [];
  const baseHeights: number[] = [];
  for (let i = 0; i < anemones.count; i++) {
    anemones.getMatrixAt(i, dummy.matrix);
    const e = dummy.matrix.elements;
    baseHeights.push(e[13]);
    for (let j = 0; j < tipCount; j++) {
      const k = tips[Math.floor((j * tips.length) / tipCount)];
      anchorData.push(e[12], e[13], e[14], 1 + joints.getY(k));
      tipPosition
        .fromBufferAttribute(anemones.geometry.getAttribute("position"), k)
        .applyMatrix4(dummy.matrix);
      glow(
        tipPosition.x,
        tipPosition.y,
        tipPosition.z,
        j ? 0xff967e : 0xff5e89,
        j ? 0.105 : 0.75,
      );
    }
  }
  for (const [x, z] of plots("kelp_cluster")) {
    const density = z >= 17 ? 8 : z === 6 ? 3 : 4;
    for (let j = 0; j < density; j++) {
      const a = j * 2.4;
      root(
        x + (0.2 + rand() * 0.18) * Math.sin(a),
        z + (0.19 + rand() * 0.18) * Math.cos(a),
        0.64 + rand() * 0.31,
        1.08 + rand() * (z >= 17 ? 1.82 : 1.07),
        j % 2 ? 0xffd685 : 0xa6f393,
      );
    }
  }
  place(
    10.25,
    height(10.25, 6.62),
    6.62,
    0.65,
    1.31,
    0.65,
    0xa6f393,
    0,
    2.2,
    1,
  );
  place(
    10.39,
    height(10.39, 6.86),
    6.86,
    0.52,
    0.94,
    0.52,
    0xffd685,
    0,
    0.7,
    1,
  );
  shade(10.27, 6.71, 0.24);
  const kelp = species("giant-kelp", giantKelp(), "kelp");

  // Low, irregular pink nodules in contiguous beds between larger colonies.
  for (const [x, z] of [
    ...plots("shell_pile"),
    [14, 4],
    [15, 4],
    [16, 4],
    [17, 15],
  ]) {
    for (let j = 0; j < 16; j++) {
      const a = j * 2.4,
        r = 0.39 * Math.sqrt(j / 16);
      const px = x + r * Math.cos(a) + jitter(0.11),
        pz = z + 0.19 + r * 0.56 * Math.sin(a) + jitter(0.09);
      const size = 0.039 + rand() * 0.074;
      encrust(px, pz, size * 2.9);
      root(
        px,
        pz,
        size,
        size * (0.63 + rand() * 0.52),
        [0xff99ae, 0xd3588b, 0xf8c2c3, 0xb66595][j % 4],
      );
    }
  }
  species("rhodoliths", new T.IcosahedronGeometry(1), "rock");

  // Scalloped shelves interlock along the eroded faces. Keep every foot
  // anchored to the actual triangles, including the coarse 2x preview.

  const incline = (x: number, z: number) =>
    Math.hypot(
      field.height(x + 0.08, z) - field.height(x - 0.08, z),
      ((field.height(x, z + 0.08) - field.height(x, z - 0.08)) * h) / w,
    ) / 0.16;
  // Guarantee a visible shelf at the eastern wall across all seeds.
  for (let j = 0; j < 12; j++) {
    const x = 14.5 + rand() * 1.65,
      z = 5.26 + rand() * 0.46;
    const r = 0.12 + rand() * 0.16;
    root(x, z, r, r * 0.48, j % 2 ? 0xf76a52 : 0xe65184);
  }
  let shelves = 12;
  for (let i = 0; i < 1600 && shelves < 48; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5;
    if (distance(x, z) < 0.85 || incline(x, z) < 0.72) continue;
    const tint = rand() < 0.36 ? 0xffaf63 : rand() < 0.5 ? 0xf26851 : 0xd64978;
    for (let j = 0; j < 5 && shelves < 48; j++) {
      const px = x + (rand() - 0.5) * 0.55,
        pz = z + (rand() - 0.5) * 0.55;
      if (distance(px, pz) < 0.75 || incline(px, pz) < 0.46) continue;
      const r = 0.11 + rand() * 0.16;
      place(
        px,
        height(px, pz),
        pz,
        r,
        r * 0.49,
        r * (0.65 + 0.36 * rand()),
        tint,
        rand() * 0.34 - 0.17,
      );
      shade(px, pz, r * 0.85);
      shelves++;
    }
  }
  const tissue = coralMaterial(detail);
  const plates = batch(reefShape(false), tissue);
  plates.name = "plate-corals";
  plates.onBeforeRender = () => {
    tissue.uniforms.time.value = performance.now() * 0.001;
  };

  // Same low-frequency field as the shader's meadow mask. Leave the middle
  // of build pads and the full channel free, including the blades' sway.
  // Preserve each random sample, but put the roots outside the rock pair.
  function grassZ(x: number, z: number) {
    const row = Math.round(z);
    if (anchors.get(Math.round(x) + row * w) !== "rock_large") return z;
    return row + (z < row ? -1 : 1) * (0.405 + 0.17 * Math.abs(z - row));
  }
  let tufts = 0;
  for (let i = 0; i < 1200 && tufts < 116; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5;
    if (field.noise(0.44 * x, 0.44 * z) < 0.59 || distance(x, z) < 0.88)
      continue;
    const tint = rand() < 0.57 ? 0x609847 : 0x279573;
    for (let j = 0; j < 16 && tufts < 116; j++) {
      const px = x + (rand() - 0.5) * 1.14,
        pz = z + (rand() - 0.5) * 0.76;
      if (
        edge(px, pz) > 0 ||
        distance(px, pz) < 0.73 ||
        Math.max(Math.abs(px - Math.round(px)), Math.abs(pz - Math.round(pz))) <
          0.31 ||
        incline(px, pz) > 0.48 ||
        field.noise(0.44 * px, 0.44 * pz) < 0.51
      )
        continue;
      const r = 0.07 + 0.103 * rand();
      const baseZ = grassZ(px, pz);
      place(px, height(px, baseZ), baseZ, r, r * 1.32, r, tint);
      shade(px, baseZ, r * 0.42);
      tufts++;
    }
  }
  function meadow(name: string, needle: boolean) {
    const current = grassMaterial(relief);
    const grass = batch(seagrass(needle), current);
    grass.name = name;
    return grass;
  }
  for (const [x, z] of [
    [14, 9],
    [16, 16],
    [17, 16],
    [18, 16],
    [1, 17],
    [2, 17],
  ]) {
    for (let i = 0; i < 10; i++) {
      const px = x - 0.33 + rand() * 0.58,
        pz = z + (rand() - 0.5) * 0.58;
      root(px, pz, 0.11, 0.14 + 0.12 * rand(), 0x39955e);
    }
  }
  const turtle = meadow("seagrass", false);
  for (const [x, z] of [
    [14, 9],
    [16, 16],
    [17, 16],
    [18, 16],
    [1, 17],
    [2, 17],
    [15, 8],
    [12, 12],
  ]) {
    for (let i = 0; i < 16; i++) {
      const px = x - 0.12 + rand() * 0.54,
        pz = z + (rand() - 0.5) * 0.69;
      root(px, grassZ(px, pz), 0.1, 0.19 + 0.15 * rand(), 0x95ba48);
    }
  }
  const needle = meadow("needle-grass", true);

  const mouths: T.Vector3[] = [];
  for (const { x, z, kind } of field.cells) {
    if (kind !== "decoration" || anchors.get(x + w * z) !== "vent_bubble")
      continue;
    for (let j = 0; j < 4; j++) {
      const a = j * 2.1,
        px = x + (j ? 0.19 : 0) * Math.cos(a),
        pz = z + (j ? 0.19 : 0) * Math.sin(a);
      const y = height(px, pz),
        r = j ? 0.067 : 0.146,
        l = j ? 0.12 + rand() * 0.17 : 0.39;
      place(px, y, pz, r, l, r, 0x466366);
      shade(px, pz, r * 1.25);
      if (!j) {
        mouths.push(new T.Vector3(px, y + l, pz));
        glow(px, y + l, pz, 0x4dceff, 0.51);
      }
    }
  }
  batch(reefShape(true), chimneyMaterial(detail)).name = "vent-chimneys";
  const seeps = mouthsOfPaths.flatMap(({ at }) =>
    [
      [-0.53, 0.26, 2.47],
      [0.55, 0.29, 2.25],
      [-0.46, 1.12, 1.58],
      [0.42, 1.32, 1.44],
      [0, 0.7, 0.77],
    ].map(([side, lift, reach]) => {
      const a = at(0.53, side),
        b = at(0.53 + reach, side * 1.36);
      const origin = new T.Vector3(a.x, height(a.x, a.z) + lift, a.z);
      const travel = new T.Vector3(
        b.x,
        height(b.x, b.z) + lift + 0.16,
        b.z,
      ).sub(origin);
      return { origin, travel, luminous: side !== 0 };
    }),
  );
  const plumes = ventPlumes(mouths, detail, seed, seeps);
  group.add(ventBubbles(mouths, seed), plumes);
  for (const { x, z } of mouths) {
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        d = 0.22 + rand() * 0.1;
      const px = x + Math.sin(a) * d,
        pz = z + Math.cos(a) * d;
      shade(px, pz, 0.058);
      place(
        px,
        height(px, pz),
        pz,
        0.31,
        0.24 + rand() * 0.38,
        0.31,
        0xfffaff,
        0,
        a,
      );
    }
  }
  species("tube-worms", tubeWorm(), "soft");

  // Use the authored large rock plots for raised outcrops. Keep the
  // original scatter stream independent of this layer.
  const mineral = randomSequence(seed + 402);
  for (const [x, z] of plots("rock_large")) {
    const r = 0.24 + 0.085 * mineral();
    const tint = ironRich(x, z) ? iron : slate;
    place(
      x - 0.116,
      height(x - 0.116, z) - 0.025,
      z,
      r,
      r * (0.84 + 0.42 * mineral()),
      r * 0.81,
      tint,
      -0.15,
      tau * mineral(),
      1,
    );
    shade(x - 0.116, z, r * 1.14);
  }
  species("outcrops", new T.IcosahedronGeometry(1, 1), "rock");

  if (doc.castle.size[0] === 1) {
    // A bright pearl in a crown of spires at the end of the three channels.
    const [cx, cz] = doc.castle.position,
      cy = height(cx, cz);
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      place(
        cx + 0.32 * Math.cos(a),
        cy + 0.38,
        cz - 0.32 * Math.sin(a),
        0.09,
        0.35 + rand() * 0.29,
        0.1,
        0xf2b45b,
        -0.25,
        a,
      );
    }
    // The spires and pearl share one draw, leaving one for the arches.
    place(cx, cy + 1, cz, 0.32, 0.35, 0.32, 0xffefad, 0, 0, 1.42);
    batch(
      new T.IcosahedronGeometry(1),
      new T.MeshLambertMaterial({ flatShading: true }),
    );
    glow(cx, cy + 1, cz, 0xffb050, 3.8);
  }
  for (const { at } of mouthsOfPaths) {
    for (const d of [-0.69, -0.2, 0.18, 0.56, 0.88]) {
      const { x, z } = at(d, 0);
      shade(x, z, 1.13);
    }
    for (const side of [-1, 1]) {
      const { x, z } = at(1.12, side * 1.05);
      encrust(x, z, 0.69);
      glow(x, height(x, z) + 0.27, z, 0x9aff52, 0.65);
    }
  }
  const throat = throatShadow(doc, height);
  group.add(throat);
  const shell = speciesMaterial(detail, "rock", relief);
  shell.vertexColors = true;
  const near = burrows(doc, height, field.noise, true);
  const far = burrows(doc, height, field.noise, false);
  const [caves, farCaves] = [true, false].map((close) => {
    const mesh = new T.Mesh(close ? near.geometry : far.geometry, shell);
    mesh.name = close ? "spawn-burrows" : "spawn-burrows-distant";
    mesh.visible = !close;
    group.add(mesh);
    return mesh;
  });
  // The reef takes root directly on exposed faces, clear of the channel.
  const overgrowth = randomSequence(seed + 712);
  const coralPatches = near.colonies.filter((_, i) => i % 3 === 0);
  for (const { x, y, z } of coralPatches) {
    const size = 0.16 + 0.28 * overgrowth();
    place(
      x,
      y,
      z,
      size,
      size * (0.8 + 0.5 * overgrowth()),
      size,
      overgrowth() < 0.48 ? 0xea857e : 0xf5bea9,
      overgrowth() - 0.5,
      overgrowth() * tau,
      1.15,
    );
  }
  const branches = species("burrow-corals", staghorn(), "tissue");
  for (const [i, { x, y, z }] of near.colonies.entries()) {
    if (i % 5 !== 1) continue;
    const r = 0.1 + 0.13 * overgrowth();
    for (let j = 0; j < 3; j++) {
      const size = r * (1 - 0.24 * j);
      place(
        x + 0.025 * j,
        y - 0.055 + 0.057 * j,
        z,
        size,
        0.067,
        size * 0.8,
        i % 2 ? 0x9c426d : 0xc47447,
        0.26 * overgrowth() - 0.13,
        overgrowth() * tau,
        0.8,
      );
    }
  }
  const ledges = batch(reefShape(false), coralMaterial(detail));
  ledges.name = "burrow-plates";
  for (const { x, y, z } of near.colonies) {
    for (let i = 0; i < 3; i++) {
      const h = 0.14 + 0.43 * overgrowth() ** 1.6;
      place(
        x,
        y - 0.018,
        z,
        h * 0.53,
        h,
        h * 0.58,
        i % 2 ? 0x456f37 : 0x186053,
        overgrowth() * 2.1 - 1.05,
        tau * overgrowth(),
        0.88 + overgrowth() * 0.46,
      );
    }
  }
  const fronds = meadow("burrow-algae", false);
  const bendFronds = bindPulse(
    doc.terrain,
    fronds.geometry,
    fronds.instanceMatrix,
  );
  ledges.visible = branches.visible = fronds.visible = false;
  for (let i = 0; i < 850; i++)
    glow(
      rand() * (w + 9) - 5,
      rand() * 6,
      rand() * (h + 9) - 5,
      0xadfaff,
      rand() * 0.07 + 0.02,
    );
  const dots = new T.BufferGeometry();
  const tipAnchor = new T.BufferAttribute(
    new Float32Array(sizes.length * 4),
    4,
  );
  tipAnchor.array.set(anchorData, firstTip * 4);
  const tipMotion = new T.BufferAttribute(
    new Float32Array(sizes.length * 2),
    2,
  ).setUsage(T.DynamicDrawUsage);
  dots.setAttribute("tipAnchor", tipAnchor);
  dots.setAttribute("tipMotion", tipMotion);
  dots.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  dots.setAttribute("hue", new T.Float32BufferAttribute(hues, 3));
  dots.setAttribute("radius", new T.Float32BufferAttribute(sizes, 1));
  const material = new T.ShaderMaterial({
    uniforms: { scale: { value: 1 }, time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 hue;
      attribute float radius;
      ${currentGLSL}
      ${tentacleGLSL}
      uniform float scale;
      attribute vec4 tipAnchor;
      attribute vec2 tipMotion;
      varying vec3 tint;
      void main(){
        vec3 p=position;
        if(tipAnchor.w>0.){
          p.y+=tipMotion.y;
          vec3 base=tipAnchor.xyz+vec3(0.,tipMotion.y,0.);
          p=tentacle(p,base,vec2(1.,tipAnchor.w-1.),tipMotion.x);
        }
        if(radius<.1) p+=.22*sin(vec3(.64,.37,.29)*time+position.zxy);
        float pulse=.72+.28*sin(2.2*time+position.x*2.+position.z);
        tint=hue*(radius>1.? .37:.82);
        if(radius>.1 && radius<1.5) tint*=pulse;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=max(1.,scale*radius);
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(tint,pow(max(0.,1.-r),2.6));
      }`,
  });
  const points = new T.Points(dots, material);
  points.name = "habitat-glow";
  points.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.scale!.value =
      renderer.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
  };
  const { mesh, distant, updateMeadow } = shortGrass(
    field,
    seed,
    relief,
    sampler,
    [turtle, needle],
    doc.terrain,
  );
  const debris = relics(field, seed, height, shade);
  group.add(points, mesh, distant, ...debris.meshes);
  const colonies = [kelp, anemones].map((plants) => ({
    plants,
    pulse: bindPulse(
      doc.terrain,
      plants.geometry,
      plants.instanceMatrix,
      plants === kelp ? "kelp" : "anemone",
    ),
  }));
  const pressure = anemones.geometry.getAttribute(
    "pressure",
  ) as T.InstancedBufferAttribute;
  let floorVersion = sampler.pos.version;
  function updateFlow(
    camera: T.OrthographicCamera,
    time = 0,
    age = -1,
    tier = fullPress,
    cutaway = false,
  ) {
    // Keep the subject visible when a tracking camera crosses the roof.
    const close = (camera.top - camera.bottom) / camera.zoom < 13;
    throat.visible = caves.visible = !cutaway && close;
    farCaves.visible = !cutaway && !close;
    plumes.material.uniforms.time.value = time;
    plumes.material.uniforms.cutaway.value = cutaway;
    ledges.visible = branches.visible = fronds.visible = caves.visible;
    if (fronds.visible) {
      ledges.material.uniforms.time.value =
        fronds.material.uniforms.time.value = time;
      bendFronds(age, tier);
    }
    updateMeadow(camera, time, age, tier);
    material.uniforms.time.value = time;
    const lifted = floorVersion !== sampler.pos.version;
    debris.update(camera, time, lifted);
    const previous = pressure.version;
    for (const { plants, pulse } of colonies) {
      plants.material.uniforms.time.value = time;
      pulse(age, tier);
      if (lifted) seatPlants(plants);
    }
    floorVersion = sampler.pos.version;
    if (!lifted && previous === pressure.version) return;
    for (let i = 0; i < anemones.count; i++) {
      const dy = anemones.instanceMatrix.array[16 * i + 13] - baseHeights[i];
      for (let j = 0; j < tipCount; j++)
        tipMotion.setXY(firstTip + i * tipCount + j, pressure.getX(i), dy);
    }
    tipMotion.clearUpdateRanges();
    tipMotion.addUpdateRange(firstTip * 2, anemones.count * tipCount * 2);
    tipMotion.needsUpdate = true;
  }
  return Object.assign(group, { updateFlow });
}
