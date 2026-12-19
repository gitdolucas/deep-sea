import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BUBBLE_BURST_DIRECT_DAMAGE } from "../../game/combat-balance.js";
import type { Height } from "./shoal-paths.js";

export const GUN = { x: 8, z: 3, pivot: 0.76, muzzle: 0.49, bore: 0.053 };
export const sight = new T.Vector3(0, 0.176, 0.19);
export const gunTiers = [
  { level: 1, barrels: 2, scale: 0.74, burst: 96 },
  { level: 2, barrels: 4, scale: 0.87, burst: 132 },
  { level: 3, barrels: 6, scale: 1, burst: 6 * BUBBLE_BURST_DIRECT_DAMAGE[3] },
] as const;
export type GunTier = (typeof gunTiers)[number];

export function machineGun(scaleZ: number, height: Height) {
  const group = new T.Group(),
    head = new T.Group(),
    rotor = new T.Group();
  const x = GUN.x,
    z = GUN.z * scaleZ;
  group.position.set(x, height(x, z), z);
  group.add(head);
  head.position.y = GUN.pivot;
  head.add(rotor);
  const parts: T.BufferGeometry[] = [];
  const shell = 0xe7e0bb,
    black = 0x122638,
    metal = 0x526f7b,
    brass = 0xed9733,
    light = 0x46ffe9,
    orange = 0xe45823;
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    shininess: 37,
    specular: 0x83a3ad,
  });
  function part(g: T.BufferGeometry, tint: number) {
    const c = new T.Color(tint),
      n = g.attributes.position.count;
    if (tint === light) c.multiplyScalar(2);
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
  // Armoured swivel base with hydraulic outriggers.
  disk(0.03, 0.32, 0.37, 0.16, black, 12);
  disk(0.109, 0.294, 0.323, 0.035, metal, 12);
  disk(0.14, 0.244, 0.288, 0.052, brass, 12);
  disk(0.174, 0.214, 0.235, 0.048, black);
  disk(0.203, 0.208, 0.208, 0.019, light);
  disk(0.238, 0.167, 0.225, 0.064, metal);
  disk(0.39, 0.113, 0.156, 0.27, black);
  for (let i = 0; i < 8; i++) {
    const theta = (i * Math.PI) / 4;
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
  disk(0.48, 0.154, 0.16, 0.06, shell);
  disk(0.52, 0.175, 0.15, 0.03, black);
  disk(0.545, 0.166, 0.166, 0.016, light);
  disk(0.575, 0.142, 0.185, 0.05, metal);
  disk(0.65, 0.105, 0.126, 0.17, black);
  const base = bake(group);
  // Turret in local +Z. Two high-pressure cells and an articulated yoke.
  shaft(0, 0, -0.076, 0.163, 0.368, black);
  shaft(0, 0, -0.063, 0.174, 0.26, shell);
  for (let i = 0; i < 4; i++)
    shaft(0, 0, -0.266 + i * 0.024, 0.169, 0.012, metal);
  shaft(0, 0, -0.285, 0.12, 0.04, orange);
  ring(0, 0, -0.309, 0.087, 0.012, light);
  // Rear turbine and concentric intake grille.
  shaft(0, 0, -0.313, 0.086, 0.012, black);
  shaft(0, 0, -0.326, 0.026, 0.022, brass);
  for (let j = 0; j < 10; j++)
    part(
      new T.BoxGeometry(0.013, 0.057, 0.009)
        .rotateZ(-0.47)
        .translate(0, 0.05, -0.323)
        .rotateZ((j * Math.PI) / 5),
      metal,
    );
  ring(0, 0, -0.325, 0.083, 0.007, light);
  ring(0, 0, -0.319, 0.109, 0.009, brass);
  shaft(0, 0, 0.067, 0.18, 0.043, orange);
  shaft(0, 0, 0.108, 0.159, 0.043, metal);
  ring(0, 0, 0.132, 0.139, 0.008, brass);
  ring(0, 0, 0.133, 0.11, 0.006, light);
  for (const side of [-1, 1]) {
    const x = side * 0.19;
    part(new T.BoxGeometry(0.048, 0.22, 0.102).translate(x, -0.108, 0), black);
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
  // Optical sight above the barrel cluster, independent of bore rotation.
  part(
    new T.BoxGeometry(0.075, 0.064, 0.124).translate(0, 0.151, 0.093),
    black,
  );
  shaft(0, sight.y, 0.133, 0.034, 0.101, metal);
  ring(0, sight.y, 0.182, 0.03, 0.006, brass);
  shaft(0, sight.y, 0.186, 0.022, 0.008, 0x85ff4c);
  bake(head);
  for (const side of [-1, 1]) {
    const cx = side * 0.136,
      cy = 0.125;
    shaft(cx, cy, -0.119, 0.067, 0.292, black);
    shaft(cx, cy, -0.119, 0.07, 0.224, 0x0ea4ab);
    for (const dz of [-0.247, 0.004]) {
      shaft(cx, cy, dz, 0.077, 0.052, brass);
      ring(cx, cy, dz + 0.018, 0.073, 0.006, shell);
    }
    for (let i = 0; i < 5; i++)
      shaft(cx, cy, -0.196 + i * 0.038, 0.072, 0.012, light);
    for (const a of [-0.92, 0.92]) {
      part(
        new T.BoxGeometry(0.018, 0.016, 0.246).translate(
          cx + 0.069 * Math.sin(a),
          cy + 0.069 * Math.cos(a),
          -0.119,
        ),
        black,
      );
    }
    part(
      new T.BoxGeometry(0.033, 0.034, 0.175).translate(
        side * 0.066,
        0.162,
        -0.066,
      ),
      metal,
    );
  }
  const cells = bake(head);
  // Twin plated shoulders and cooling vanes appear on the heavy version.
  for (const side of [-1, 1]) {
    const x = 0.218 * side;
    part(
      new T.BoxGeometry(0.065, 0.16, 0.36).translate(x, 0.125, -0.079),
      black,
    );
    part(
      new T.BoxGeometry(0.072, 0.12, 0.33).translate(x, 0.15, -0.074),
      shell,
    );
    for (let j = 0; j < 4; j++) {
      part(
        new T.BoxGeometry(0.084, 0.095, 0.022)
          .rotateX(-0.24)
          .translate(x, 0.175, -0.19 + 0.058 * j),
        metal,
      );
      part(
        new T.BoxGeometry(0.088, 0.015, 0.022)
          .rotateX(-0.24)
          .translate(x, 0.222, -0.201 + 0.058 * j),
        light,
      );
    }
    part(
      new T.BoxGeometry(0.084, 0.148, 0.044).translate(x, 0.144, 0.077),
      orange,
    );
    shaft(x, 0.155, 0.102, 0.029, 0.022, black);
    ring(x, 0.155, 0.115, 0.021, 0.005, light);
  }
  const armor = bake(head);
  const drums = gunTiers.map((tier) => {
    const step = (2 * Math.PI) / tier.barrels;
    shaft(0, 0, 0.304, 0.029, 0.357, brass);
    for (let j = 0; j < tier.barrels; j++) {
      const x = -Math.sin(j * step) * GUN.bore,
        y = Math.cos(j * step) * GUN.bore;
      shaft(x, y, 0.302, 0.022, 0.35, black, 12);
      shaft(x, y, 0.295, 0.019, 0.34, metal, 12);
      shaft(x, y, 0.46, 0.025, 0.053, brass, 12);
      shaft(x, y, 0.488, 0.02, 0.004, black, 12);
      ring(x, y, 0.49, 0.015, 0.003, light);
    }
    for (const z of [0.172, 0.366, 0.414]) {
      shaft(0, 0, z, 0.092, 0.032, metal);
      ring(0, 0, z + 0.011, 0.089, 0.006, z === 0.366 ? light : brass);
    }
    return bake(rotor);
  });
  function configure(tier: GunTier) {
    head.scale.setScalar(tier.scale);
    base.scale.set(tier.scale, 1, tier.scale);
    cells.visible = tier.level >= 2;
    armor.visible = tier.level === 3;
    drums.forEach((drum, i) => (drum.visible = i + 1 === tier.level));
  }
  configure(gunTiers[2]);
  const pivot = group.position.clone().add(head.position);
  function aim(yaw: number, pitch: number, spin: number) {
    head.rotation.set(pitch, yaw, 0, "YXZ");
    rotor.rotation.z = spin;
  }
  aim(0.75, 0.42, 0);
  return { group, pivot, aim, configure, head };
}
