import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BUBBLE_BURST_DIRECT_DAMAGE } from "../../game/combat-balance.js";
import type { Height } from "./shoal-paths.js";

export const GUN = { x: 8, z: 3, pivot: 0.76, muzzle: 0.49, bore: 0.053 };
export const gunTiers = [
  { level: 1, neon: 0x248aff, barrels: 2, scale: 0.74, burst: 96 },
  { level: 2, neon: 0xffd214, barrels: 4, scale: 0.87, burst: 132 },
  {
    level: 3,
    neon: 0xff2518,
    barrels: 6,
    scale: 1,
    burst: 6 * BUBBLE_BURST_DIRECT_DAMAGE[3],
  },
] as const;
export type GunTier = (typeof gunTiers)[number];

// Stage is continuous. Only fully extended pairs can fire.
export function deployment(stage: number) {
  const cells = T.MathUtils.smoothstep(stage, 1, 2);
  const armor = T.MathUtils.smoothstep(stage, 2, 3);
  const scale = T.MathUtils.lerp(
    T.MathUtils.lerp(gunTiers[0].scale, gunTiers[1].scale, cells),
    gunTiers[2].scale,
    armor,
  );
  return { stage, cells, armor, scale, tier: gunTiers[Math.floor(stage) - 1] };
}
export type Deployment = ReturnType<typeof deployment>;

// The second pair moves from 90° to 60° to make room for the third pair.
export function boreAngle(index: number, pose: Deployment) {
  const { barrels } = pose.tier;
  return (
    (index * 2 * Math.PI) / barrels -
    (barrels === 4 && index % 2 ? (pose.armor * Math.PI) / 6 : 0)
  );
}

export function machineGun(
  scaleZ: number,
  height: Height,
  site: readonly [number, number] = [GUN.x, GUN.z],
) {
  const group = new T.Group(),
    head = new T.Group(),
    rotor = new T.Group();
  const x = site[0],
    z = site[1] * scaleZ;
  group.position.set(x, height(x, z), z);
  group.add(head);
  head.position.y = GUN.pivot;
  head.add(rotor);
  const parts: T.BufferGeometry[] = [];
  const shell = 0xf3efdb,
    black = 0x102237,
    metal = 0x526e80,
    brass = 0xfba139,
    light = -1,
    orange = 0xe14d21;
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    shininess: 37,
    specular: 0x83a3ad,
  });
  // One shared material. Mask emission to the inlaid strips on each merged part.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float neon; varying float vNeon;\n" +
      shader.vertexShader.replace(
        "#include <color_vertex>",
        "#include <color_vertex>\n vNeon = neon;",
      );
    shader.fragmentShader =
      "varying float vNeon;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance *= vNeon;",
      );
  };
  function part(g: T.BufferGeometry, tint: number) {
    const c = new T.Color(tint === light ? 0 : tint),
      n = g.attributes.position.count;
    g.setAttribute(
      "neon",
      new T.BufferAttribute(new Uint8Array(n).fill(tint === light ? 1 : 0), 1),
    );
    const a = new T.BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) a.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", a);
    g.deleteAttribute("uv");
    parts.push(g);
  }
  function bake(parent: T.Object3D) {
    const mesh = new T.Mesh(mergeGeometries(parts), material);
    parent.add(mesh);
    parts.length = 0;
    return mesh;
  }
  function disk(
    y: number,
    top: number,
    base: number,
    h: number,
    color: number,
    n = 24,
  ) {
    part(new T.CylinderGeometry(top, base, h, n).translate(0, y, 0), color);
  }
  function shaft(
    x: number,
    y: number,
    z: number,
    r: number,
    l: number,
    color: number,
    n = 20,
  ) {
    part(
      new T.CylinderGeometry(r, r, l, n)
        .rotateX(Math.PI / 2)
        .translate(x, y, z),
      color,
    );
  }
  function ring(
    x: number,
    y: number,
    z: number,
    r: number,
    wire: number,
    color: number,
  ) {
    part(new T.TorusGeometry(r, wire, 6, 24).translate(x, y, z), color);
  }
  function hose(points: number[][], radius: number, color: number) {
    const curve = new T.CatmullRomCurve3(
      points.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    part(new T.TubeGeometry(curve, 14, radius, 7, false), color);
  }
  function cap(
    x: number,
    y: number,
    z: number,
    r: number,
    depth: number,
    color: number,
  ) {
    part(
      new T.SphereGeometry(r, 16, 8).scale(1, 1, depth).translate(x, y, z),
      color,
    );
  }
  // Armoured swivel base with hydraulic outriggers.
  disk(0.03, 0.32, 0.37, 0.16, black, 12);
  disk(0.109, 0.294, 0.323, 0.035, metal, 12);
  disk(0.14, 0.244, 0.288, 0.052, brass, 12);
  disk(0.174, 0.214, 0.235, 0.048, black);
  disk(0.203, 0.226, 0.226, 0.023, light);
  disk(0.238, 0.167, 0.225, 0.064, metal);
  disk(0.39, 0.113, 0.156, 0.27, black);
  for (let i = 0; i < 8; i++) {
    const theta = (i * Math.PI) / 4;
    // Recessed tread plates, foot lights and piston sleeves.
    part(
      new T.BoxGeometry(0.112, 0.052, 0.125)
        .translate(0, 0.018, 0.325)
        .rotateY(theta),
      black,
    );
    part(
      new T.BoxGeometry(0.072, 0.014, 0.014)
        .translate(0, 0.027, 0.386)
        .rotateY(theta),
      light,
    );
    part(
      new T.CylinderGeometry(0.032, 0.036, 0.103, 8)
        .rotateX(-0.19)
        .translate(0, 0.302, 0.156)
        .rotateY(theta),
      metal,
    );
    part(
      new T.CylinderGeometry(0.034, 0.034, 0.016, 8)
        .rotateX(-0.19)
        .translate(0, 0.349, 0.147)
        .rotateY(theta),
      shell,
    );
    part(
      new T.BoxGeometry(0.088, 0.21, 0.095)
        .rotateX(-0.46)
        .translate(0, 0.082, 0.306)
        .rotateY(theta),
      metal,
    );
    part(
      new T.BoxGeometry(0.049, 0.039, 0.015)
        .rotateX(-0.46)
        .translate(0, 0.118, 0.347)
        .rotateY(theta),
      orange,
    );
    part(
      new T.CylinderGeometry(0.019, 0.028, 0.23, 8)
        .rotateX(-0.19)
        .translate(0, 0.363, 0.145)
        .rotateY(theta),
      brass,
    );
  }
  for (let i = 0; i < 3; i++) {
    disk(0.37 + i * 0.037, 0.136, 0.138, 0.014, light);
  }
  disk(0.48, 0.154, 0.16, 0.06, shell);
  disk(0.52, 0.175, 0.15, 0.03, black);
  disk(0.545, 0.181, 0.181, 0.022, light);
  disk(0.575, 0.142, 0.185, 0.05, metal);
  disk(0.65, 0.105, 0.126, 0.17, black);
  const base = bake(group);
  // Yoke swivels with yaw, keeping the pitch bearings seated in the pedestal.
  for (const side of [-1, 1]) {
    part(
      new T.BoxGeometry(0.055, 0.217, 0.112).translate(side * 0.19, -0.098, 0),
      black,
    );
    part(
      new T.BoxGeometry(0.059, 0.081, 0.094).translate(side * 0.19, -0.137, 0),
      metal,
    );
    part(
      new T.BoxGeometry(0.062, 0.027, 0.078).translate(side * 0.19, -0.136, 0),
      brass,
    );
  }
  part(new T.BoxGeometry(0.434, 0.05, 0.112).translate(0, -0.202, 0), metal);
  const yoke = bake(group);
  yoke.position.y = GUN.pivot;
  // Turret in local +Z. Two high-pressure cells and an articulated yoke.
  shaft(0, 0, -0.076, 0.163, 0.368, black);
  shaft(0, 0, -0.063, 0.174, 0.26, metal);
  // Split ceramic jacket and recessed ribs around the compressor.
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4;
    part(
      new T.CylinderGeometry(0.183, 0.183, 0.21, 6, 1, true, a - 0.32, 0.64)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.067),
      shell,
    );
    for (let k = 0; k < 3; k++) {
      part(
        new T.BoxGeometry(0.043, 0.008, 0.012)
          .translate(0, 0.182, -0.134 + k * 0.025)
          .rotateZ(a),
        black,
      );
    }
    const x = 0.152 * Math.sin(a),
      y = 0.152 * Math.cos(a);
    shaft(x, y, 0.126, 0.011, 0.018, black, 6);
    shaft(x, y, 0.137, 0.006, 0.008, shell, 6);
  }
  // Raised dorsal pressure dial with a graduated face.
  shaft(0, 0.182, -0.04, 0.056, 0.15, black);
  shaft(0, 0.182, 0.04, 0.051, 0.022, brass);
  shaft(0, 0.182, 0.053, 0.042, 0.006, shell);
  for (let i = -3; i <= 3; i++) {
    part(
      new T.BoxGeometry(0.004, 0.011, 0.004)
        .translate(0, 0.032, 0)
        .rotateZ(i * 0.61)
        .translate(0, 0.182, 0.058),
      i === -3 ? orange : black,
    );
  }
  part(
    new T.BoxGeometry(0.005, 0.034, 0.005)
      .translate(0, 0.012, 0)
      .rotateZ(-0.8)
      .translate(0, 0.182, 0.061),
    orange,
  );
  shaft(0, 0.182, 0.063, 0.006, 0.006, black, 8);
  for (let i = 0; i < 4; i++)
    shaft(0, 0, -0.266 + i * 0.024, 0.169, 0.012, metal);
  shaft(0, 0, -0.285, 0.12, 0.04, orange);
  ring(0, 0, -0.309, 0.087, 0.012, light);
  // Rear turbine and concentric intake grille.
  shaft(0, 0, -0.313, 0.086, 0.012, black);
  ring(0, 0, -0.325, 0.083, 0.007, light);
  ring(0, 0, -0.319, 0.109, 0.009, brass);
  shaft(0, 0, 0.067, 0.18, 0.043, orange);
  shaft(0, 0, 0.108, 0.159, 0.043, metal);
  ring(0, 0, 0.132, 0.139, 0.008, brass);
  ring(0, 0, 0.133, 0.11, 0.006, light);
  for (const side of [-1, 1]) {
    // Armoured trunnion, copper circulation line and turbine bypass.
    hose(
      [
        [side * 0.109, -0.055, -0.262],
        [side * 0.179, -0.064, -0.235],
        [side * 0.224, -0.088, -0.15],
        [side * 0.205, -0.12, -0.058],
        [side * 0.196, -0.11, 0],
      ],
      0.019,
      brass,
    );
    hose(
      [
        [side * 0.102, 0.044, -0.267],
        [side * 0.194, 0.043, -0.2],
        [side * 0.209, 0.038, -0.09],
        [side * 0.193, 0.038, 0],
      ],
      0.012,
      light,
    );
    const x = side * 0.19;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      part(
        new T.CylinderGeometry(0.008, 0.008, 0.017, 6)
          .rotateZ(Math.PI / 2)
          .translate(side * 0.224, 0.074 * Math.sin(a), 0.074 * Math.cos(a)),
        shell,
      );
    }

    for (const [r, l, c] of [
      [0.086, 0.068, metal],
      [0.064, 0.078, brass],
      [0.04, 0.086, black],
      [0.025, 0.09, light],
    ]) {
      part(
        new T.CylinderGeometry(r, r, l, 16)
          .rotateZ(Math.PI / 2)
          .translate(x, 0, 0),
        c,
      );
    }
  }
  bake(head);
  for (const side of [-1, 1]) {
    const cx = side * 0.144,
      cy = 0.175;
    // Oxygen bottles with domed ends and a protective cage.
    shaft(cx, cy, -0.085, 0.076, 0.297, 0x153448);
    for (const dz of [-0.222, 0.052]) {
      cap(cx, cy, dz, 0.082, 0.86, shell);
      shaft(cx, cy, dz, 0.088, 0.037, black);
      ring(cx, cy, dz, 0.088, 0.006, brass);
    }
    shaft(cx, cy, 0.12, 0.041, 0.052, metal);
    shaft(cx, cy, 0.15, 0.033, 0.019, brass, 8);
    cap(cx, cy, 0.159, 0.024, 0.42, light);
    for (let i = 0; i < 4; i++) {
      shaft(cx, cy, -0.166 + i * 0.055, 0.078, 0.025, light);
      const a = (i * Math.PI) / 2 + 0.68;
      shaft(
        cx + 0.078 * Math.sin(a),
        cy + 0.078 * Math.cos(a),
        -0.087,
        0.008,
        0.25,
        metal,
        8,
      );
    }
    hose(
      [
        [cx, cy, -0.272],
        [cx, cy - 0.019, -0.31],
        [side * 0.114, 0.096, -0.308],
        [side * 0.094, 0.056, -0.26],
      ],
      0.016,
      brass,
    );
    part(
      new T.BoxGeometry(0.083, 0.085, 0.218).translate(cx, 0.097, -0.086),
      black,
    );
  }
  const cells = bake(head);
  // Independently hinged shields flank the tanks. Build in hinge space.
  const shields = [-1, 1].map((side) => {
    const x = side * 0.053;
    shaft(x, 0.105, 0, 0.067, 0.326, black, 10);
    shaft(x, 0.105, 0.018, 0.071, 0.264, shell, 10);
    shaft(x, 0.105, 0.14, 0.076, 0.042, orange, 10);
    shaft(x, 0.105, -0.166, 0.051, 0.027, metal, 10);
    shaft(x, 0.105, -0.184, 0.042, 0.013, black, 10);
    ring(x, 0.105, -0.192, 0.029, 0.005, brass);
    shaft(x, 0.105, -0.194, 0.016, 0.009, light, 10);
    shaft(x, 0.105, 0.16, 0.051, 0.026, black, 10);
    ring(x, 0.105, 0.177, 0.038, 0.007, brass);
    cap(x, 0.105, 0.178, 0.027, 0.38, light);
    for (let i = 0; i < 4; i++) {
      const z = -0.145 + 0.066 * i,
        h = 0.15 - 0.022 * i;
      part(
        new T.BoxGeometry(0.085, h, 0.036)
          .rotateX(-0.46)
          .translate(x, 0.134 + h / 2, z),
        metal,
      );
      part(
        new T.BoxGeometry(0.089, 0.021, 0.038)
          .rotateX(-0.46)
          .translate(x, 0.134 + h * 0.95, z - h * 0.222),
        light,
      );
      part(
        new T.BoxGeometry(0.012, 0.068, 0.033)
          .rotateX(-0.46)
          .translate(side * 0.122, 0.105, z + 0.019),
        black,
      );
    }
    part(
      new T.BoxGeometry(0.082, 0.092, 0.215).translate(0, 0.042, -0.019),
      brass,
    );
    const mesh = bake(head);
    mesh.position.set(side * 0.17, 0.027, -0.022);
    return mesh;
  });
  // Each piece is baked once. The drum and the impeller share a driveshaft.
  shaft(0, 0, -0.326, 0.026, 0.022, brass);
  for (let j = 0; j < 10; j++)
    part(
      new T.BoxGeometry(0.013, 0.057, 0.009)
        .rotateZ(-0.47)
        .translate(0, 0.05, -0.323)
        .rotateZ((j * Math.PI) / 5),
      metal,
    );
  shaft(0, 0, 0.29, 0.022, 0.329, brass, 12);
  shaft(0, 0, 0.446, 0.016, 0.034, black, 8);
  for (const z of [0.152, 0.345, 0.414]) {
    part(new T.BoxGeometry(0.024, 0.182, 0.024).translate(0, 0, z), metal);
    ring(0, 0, z, 0.093, 0.012, black);
    ring(0, 0, z + 0.012, 0.092, 0.007, z === 0.345 ? light : brass);
    for (let j = 0; j < 6; j++) {
      part(
        new T.BoxGeometry(0.041, 0.019, 0.043)
          .translate(0, 0.1, z)
          .rotateZ((j * Math.PI) / 3),
        z === 0.414 ? shell : metal,
      );
    }
  }
  const pairs = gunTiers.map(() => {
    for (const side of [-1, 1]) {
      const y = side * GUN.bore;
      shaft(0, y, 0.289, 0.023, 0.334, metal, 12);
      shaft(0, y, 0.242, 0.025, 0.112, black, 12);
      shaft(0, y, 0.305, 0.025, 0.014, brass, 12);
      shaft(0, y, 0.456, 0.026, 0.048, brass, 12);
      shaft(0, y, 0.48, 0.023, 0.018, black, 12);
      ring(0, y, GUN.muzzle - 0.003, 0.016, 0.003, light);
    }
    return bake(rotor);
  });
  const neon = gunTiers.map((tier) => new T.Color(tier.neon));
  function configure(pose: Deployment) {
    const { scale, cells: lift, armor: open, stage } = pose;
    material.emissive.copy(neon[0]).lerp(neon[1], lift).lerp(neon[2], open);
    yoke.scale.setScalar(scale);
    head.scale.setScalar(scale);
    base.scale.set(scale, 1, scale);
    cells.visible = lift > 0;
    cells.position.y = -0.15 * (1 - lift);
    cells.scale.set(0.3 + 0.7 * lift, 0.55 + 0.45 * lift, 0.7 + 0.3 * lift);
    shields.forEach((mesh, i) => {
      mesh.visible = open > 0;
      mesh.scale.setScalar(0.22 + 0.78 * open);
      mesh.position.x = (i === 0 ? -1 : 1) * (0.088 + 0.082 * open);
      mesh.rotation.z = (i === 0 ? 1 : -1) * (1.46 - 1.18 * open);
    });
    pairs[1].rotation.z = Math.PI / 2 - (open * Math.PI) / 6;
    pairs[2].rotation.z = (2 * Math.PI) / 3;
    for (let i = 1; i < 3; i++) {
      const extent = T.MathUtils.smoothstep(
        stage,
        i + (i === 2 ? 0.55 : 0.14),
        i + 1,
      );
      const pair = pairs[i];
      pair.visible = extent > 0;
      pair.position.z = -(GUN.muzzle - 0.126) * (1 - extent);
    }
  }
  configure(deployment(3));
  const pivot = group.position.clone().add(head.position);
  function aim(yaw: number, pitch: number, spin: number) {
    head.rotation.set(pitch, yaw, 0, "YXZ");
    yoke.rotation.y = yaw;
    rotor.rotation.z = spin;
  }
  aim(0.75, 0.42, 0);
  return { group, pivot, aim, configure, head, pairs };
}
