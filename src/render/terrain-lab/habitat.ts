import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import { randomSequence, type Field } from "./surface.js";

import { surfaceSampler } from "./stoneclaw-ground.js";
import {
  chimneyMaterial,
  coralMaterial,
  grassMaterial,
  reefShape,
  seagrass,
} from "./reef-geometry.js";
import { ventBubbles } from "./vent-bubbles.js";

import type { makeMaps } from "./seabed.js";
const tau = Math.PI * 2;

// One batch per shape. Keep the same placement when only tessellation changes.
export function habitat(
  doc: MapDocument,
  field: Field,
  seed: number,
  { shade, detail }: Pick<ReturnType<typeof makeMaps>, "shade" | "detail">,
  surface: T.BufferGeometry,
) {
  const group = new T.Group(),
    rand = randomSequence(seed);
  const { w, h, distance, edge } = field;
  const { height } = surfaceSampler(surface, 1);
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
  ) {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, yaw, tilt, "YXZ");
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
    colors.push(new T.Color(color).multiplyScalar(0.65 + rand() * 0.6));
  }
  function batch(
    shape: T.BufferGeometry,
    material: T.Material = new T.MeshLambertMaterial({ flatShading: true }),
  ) {
    const mesh = new T.InstancedMesh(shape, material, matrices.length);
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colors[i]!);
    });
    group.add(mesh);
    matrices.length = colors.length = 0;
    return mesh;
  }
  function stone(x: number, y: number, z: number, r: number, ry: number) {
    const color = rand() < 0.55 ? 0x244657 : rand() < 0.7 ? 0x376064 : 0x213445;
    place(
      x,
      y,
      z,
      r,
      ry,
      r * (0.58 + rand() * 0.5),
      color,
      rand() * 0.47 - 0.23,
    );
    shade(x, z, r);
  }
  const colonies: number[][] = [];
  for (const { x, z, kind } of field.cells) {
    if (kind !== "decoration") continue;
    if (anchors.get(x + w * z) !== "vent_bubble") colonies.push([x, z]);
    for (let i = 0; i < 3; i++) {
      const px = x + (rand() - 0.5) * 0.57,
        pz = z + (rand() - 0.5) * 0.57;
      const r = 0.035 + 0.063 * rand();
      stone(px, height(px, pz), pz, r, r * (0.62 + rand()));
    }
  }
  for (let i = 0; i < 150; i++) {
    const x = rand() * (w + 7) - 4,
      z = rand() * (h + 7) - 4;
    if (edge(x, z) < 0.45 || distance(x, z) < 1.3) continue;
    colonies.push([x, z]);
    for (let j = 0; j < 4; j++) {
      const px = x + rand() * 1.5 - 0.75,
        pz = z + rand() * 1.5 - 0.75;
      const r = rand() * 0.19 + 0.04;
      if (edge(px, pz) > r && distance(px, pz) > r + 0.6)
        stone(px, height(px, pz) - 0.02, pz, r, r * (0.46 + rand() * 1.55));
    }
  }
  for (let i = 0; i < 500; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5,
      d = distance(x, z);
    if (d < 0.49 || (d > 1.07 && rand() < 0.8)) continue;
    const r = 0.009 + rand() * 0.036;
    stone(x, height(x, z), z, r, r * 0.8);
  }
  batch(new T.IcosahedronGeometry(1));
  // Tapered fronds, with clusters of orange and turquoise polyps.
  for (const [x, z] of colonies) {
    const base = height(x, z);
    const tint = rand() < 0.65 ? 0x1afad8 : 0xff744f;
    const type = edge(x, z) < 0 ? anchors.get(x + w * z) : undefined;
    const bloom =
      type === "coral_fan" || type === "coral_branch"
        ? 0
        : type === "anemone"
          ? 1
          : type === "kelp_cluster"
            ? 0.45
            : rand();
    if (bloom < 0.33) {
      const yaw = rand() * tau;
      // Branching sea fans grow in a shared plane.
      function branch(
        px: number,
        py: number,
        pz: number,
        angle: number,
        length: number,
        depth: number,
      ) {
        const reach = length * Math.sin(angle),
          dx = reach * Math.cos(yaw),
          dz = -reach * Math.sin(yaw);
        const dy = length * Math.cos(angle);
        place(
          px + dx / 2,
          py + dy / 2,
          pz + dz / 2,
          0.009 * depth,
          length * 1.09,
          0.008 * depth,
          0xff6954,
          -angle,
          yaw,
        );
        if (depth > 1) {
          for (const dir of [-1, 1])
            branch(
              px + dx,
              py + dy,
              pz + dz,
              angle + dir * (0.35 + rand() * 0.55),
              length * 0.74,
              depth - 1,
            );
        } else glow(px + dx, py + dy, pz + dz, 0xff7b58, 0.18);
      }
      branch(x, base, z, 0, 0.14, 4);
      continue;
    }
    for (let i = 0; i < 8; i++) {
      const a = rand() * tau,
        l = (0.09 + rand() * 0.24) * (type === "kelp_cluster" ? 1.75 : 1),
        r = rand() * 0.24;
      const px = x + Math.cos(a) * r,
        pz = z - Math.sin(a) * r;
      const root = height(px, pz);
      const bend = rand() * 0.6;
      const bulb = i < 4 && bloom > 0.58;
      place(
        px,
        root + l * 0.38,
        pz,
        bulb ? 0.018 : 0.022,
        l,
        0.016,
        bulb ? tint : rand() < 0.5 ? 0x14847f : 0x376d60,
        -bend,
        a,
      );
      if (bulb)
        glow(
          px + Math.cos(a) * l * 0.5 * Math.sin(bend),
          root + l * (0.38 + 0.5 * Math.cos(bend)),
          pz - Math.sin(a) * l * 0.5 * Math.sin(bend),
          tint,
          0.19,
        );
    }
    if (bloom > 0.58) glow(x, base + 0.18, z, tint, 1.43);
  }
  batch(new T.CylinderGeometry(0.12, 1, 1, 4, 1, true));
  // Scalloped shelves interlock along the eroded faces. Keep every foot
  // anchored to the actual triangles, including the coarse 2x preview.

  const incline = (x: number, z: number) =>
    Math.hypot(
      field.height(x + 0.08, z) - field.height(x - 0.08, z),
      ((field.height(x, z + 0.08) - field.height(x, z - 0.08)) * h) / w,
    ) / 0.16;
  let shelves = 0;
  for (let i = 0; i < 1600 && shelves < 80; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5;
    if (distance(x, z) < 0.85 || incline(x, z) < 0.72) continue;
    const tint = rand() < 0.36 ? 0xffaf63 : rand() < 0.5 ? 0xf26851 : 0xd64978;
    for (let j = 0; j < 5 && shelves < 80; j++) {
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
  const tissue = coralMaterial();
  const plates = batch(reefShape(false), tissue);
  plates.name = "plate-corals";
  plates.onBeforeRender = () => {
    tissue.uniforms.time.value = performance.now() * 0.001;
  };

  // Same low-frequency field as the shader's meadow mask. Leave the middle
  // of build pads and the full channel free, including the blades' sway.
  let tufts = 0;
  for (let i = 0; i < 1200 && tufts < 460; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5;
    if (field.noise(0.44 * x, 0.44 * z) < 0.59 || distance(x, z) < 0.88)
      continue;
    const tint = rand() < 0.57 ? 0x609847 : 0x279573;
    for (let j = 0; j < 16 && tufts < 460; j++) {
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
      place(px, height(px, pz), pz, r, r * 1.32, r, tint);
      shade(px, pz, r * 0.42);
      tufts++;
    }
  }
  // Long blades shelter the bases of the existing anemones and kelp.
  const leaf = randomSequence(seed + 38);
  for (const {
    type,
    position: [u, , v],
  } of doc.decorations) {
    if (type !== "kelp_cluster" && type !== "anemone" && type !== "coral_fan")
      continue;
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4,
        radius = 0.08 + leaf() * 0.18;
      const x = Math.floor(u) + Math.cos(angle) * radius,
        z = Math.floor(v) + Math.sin(angle) * radius;
      const length =
        (type === "kelp_cluster" ? 0.61 : 0.25) * (0.6 + leaf() * 0.64);
      place(
        x,
        height(x, z),
        z,
        0.18,
        length,
        0.18,
        leaf() < 0.52 ? 0x149572 : 0x5d9947,
        0,
        angle,
      );
      shade(x, z, 0.08);
    }
  }
  const current = grassMaterial();
  const grass = batch(seagrass(), current);
  grass.name = "seagrass";
  grass.onBeforeRender = () => {
    current.uniforms.time.value = performance.now() * 0.001;
  };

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
  group.add(ventBubbles(mouths, seed));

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
      0.7 + rand() * 0.58,
      0.1,
      0xf2b45b,
      -0.25,
      a,
    );
  }
  batch(new T.ConeGeometry(1, 1, 5));
  place(cx, cy + 1, cz, 0.32, 0.35, 0.32, 0xffefad);
  glow(cx, cy + 1, cz, 0xffb050, 3.8);
  for (const {
    position: [x, z],
  } of doc.spawnPoints) {
    const y = height(x, z);
    for (let i = 0; i < 14; i++) {
      const a = (i * tau) / 14;
      place(
        x + 0.37 * Math.cos(a),
        y + 0.05,
        z + 0.37 * Math.sin(a),
        0.063,
        0.11,
        0.063,
        0x45ffea,
      );
    }
    glow(x, y + 0.2, z, 0x00ffe3, 2.7);
  }
  batch(new T.IcosahedronGeometry(1), new T.MeshBasicMaterial());
  for (let i = 0; i < 850; i++)
    glow(
      rand() * (w + 9) - 5,
      rand() * 6,
      rand() * (h + 9) - 5,
      0xadfaff,
      rand() * 0.07 + 0.02,
    );
  const dots = new T.BufferGeometry();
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
      uniform float scale,time;
      varying vec3 tint;
      void main(){
        vec3 p=position;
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
  points.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.scale!.value =
      renderer.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
    material.uniforms.time!.value = performance.now() * 0.001;
  };
  group.add(points);
  return group;
}
