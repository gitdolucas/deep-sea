import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import { randomSequence, type Field } from "./surface.js";

type Shade = (x: number, z: number, r: number) => void;
const tau = Math.PI * 2;

// One batch per shape. Keep the same placement when only tessellation changes.
export function habitat(
  doc: MapDocument,
  field: Field,
  seed: number,
  shade: Shade,
) {
  const group = new T.Group(),
    rand = randomSequence(seed);
  const { w, h, height, distance, edge } = field;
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
  function batch(shape: T.BufferGeometry, emissive = false) {
    const mat = emissive
      ? new T.MeshBasicMaterial()
      : new T.MeshLambertMaterial({ flatShading: true });
    const mesh = new T.InstancedMesh(shape, mat, matrices.length);
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colors[i]!);
    });
    group.add(mesh);
    matrices.length = colors.length = 0;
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
  // Broken basalt against the exposed sides of terraces.
  for (const { x, z } of field.cells)
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
    ] as const) {
      for (let i = 0; i < 4; i++) {
        const px = x + dx * 0.5 + dz * (i / 4 - 0.375),
          pz = z + dz * 0.5 + dx * (i / 4 - 0.375);
        const a = height(px, pz, x, z),
          b = height(px, pz, x + dx, z + dz);
        if (Math.abs(a - b) < 0.18 || distance(px, pz) < 0.49) continue;
        const span = Math.abs(a - b);
        stone(
          px,
          (a + b) / 2,
          pz,
          Math.min(0.24 + rand() * 0.11, distance(px, pz) - 0.32),
          span * (0.53 + rand() * 0.21),
        );
      }
    }
  const colonies: number[][] = [];
  for (const { x, z, kind } of field.cells) {
    if (kind !== "decoration") continue;
    colonies.push([x, z]);
    for (let i = 0; i < 5; i++) {
      const px = x + (rand() - 0.5) * 0.57,
        pz = z + (rand() - 0.5) * 0.57;
      const r = 0.09 + 0.15 * rand();
      stone(px, height(px, pz), pz, r, r * (0.62 + rand()));
    }
  }
  for (let i = 0; i < 150; i++) {
    const x = rand() * (w + 7) - 4,
      z = rand() * (h + 7) - 4;
    if (edge(x, z) < 0.45 || distance(x, z) < 1.3) continue;
    colonies.push([x, z]);
    for (let j = 0; j < 10; j++) {
      const px = x + rand() * 1.5 - 0.75,
        pz = z + rand() * 1.5 - 0.75;
      const r = rand() * 0.74 + 0.18;
      if (edge(px, pz) > r && distance(px, pz) > r + 0.6)
        stone(px, height(px, pz) - 0.08, pz, r, r * (0.46 + rand() * 1.55));
    }
  }
  for (let i = 0; i < 680; i++) {
    const x = rand() * w - 0.5,
      z = rand() * h - 0.5,
      d = distance(x, z);
    if (d < 0.49 || (d > 1.07 && rand() < 0.8)) continue;
    const r = 0.025 + rand() * 0.073;
    stone(x, height(x, z), z, r, r * 0.8);
  }
  batch(new T.DodecahedronGeometry(1));
  // Tapered fronds, with clusters of orange and turquoise polyps.
  for (const [x, z] of colonies) {
    const base = height(x, z);
    const tint = rand() < 0.65 ? 0x1afad8 : 0xff744f;
    const bloom = rand();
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
          0.024 * depth,
          length * 1.09,
          0.021 * depth,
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
        } else glow(px + dx, py + dy, pz + dz, 0xff7b58, 0.37);
      }
      branch(x, base, z, 0, 0.34, 4);
      continue;
    }
    for (let i = 0; i < 12; i++) {
      const a = rand() * tau,
        l = 0.28 + rand() * 0.71,
        r = rand() * 0.24;
      const px = x + Math.cos(a) * r,
        pz = z - Math.sin(a) * r;
      const bend = rand() * 0.6;
      const bulb = i < 4 && bloom > 0.58;
      place(
        px,
        base + l * 0.38,
        pz,
        bulb ? 0.053 : 0.063,
        l,
        0.043,
        bulb ? tint : rand() < 0.5 ? 0x14847f : 0x376d60,
        -bend,
        a,
      );
      if (bulb)
        glow(
          px + Math.cos(a) * l * 0.5 * Math.sin(bend),
          base + l * (0.38 + 0.5 * Math.cos(bend)),
          pz - Math.sin(a) * l * 0.5 * Math.sin(bend),
          tint,
          0.45,
        );
    }
    if (bloom > 0.58) glow(x, base + 0.43, z, tint, 2.25);
  }
  batch(new T.CylinderGeometry(0.12, 1, 1, 4, 1, true));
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
  batch(new T.IcosahedronGeometry(1, 1), true);
  for (let i = 0; i < 850; i++)
    glow(
      rand() * (w + 9) - 5,
      rand() * 6,
      rand() * (h + 9) - 5,
      0xadfaff,
      rand() * 0.12 + 0.03,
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
        if(radius<.2) p+=.22*sin(vec3(.64,.37,.29)*time+position.zxy);
        tint=hue*(radius>1.? .37:.82);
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
