import { randomSequence } from "./surface.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Sweep a tapered spine through a short chain of cross-sections. Reuse the
// previous tangent frame so the chitin ridges stay continuous around bends.
type Ring = [number, number, number, number];
export function horn(rings: Ring[], sides = 6) {
  const vertices: number[] = [],
    indices: number[] = [];
  const points = rings.map(([x, y, z]) => new T.Vector3(x, y, z));
  const axis = new T.Vector3(),
    u = new T.Vector3(0, 1, 0),
    v = new T.Vector3();
  for (let i = 0; i < rings.length; i++) {
    axis
      .subVectors(
        points[Math.min(i + 1, points.length - 1)],
        points[Math.max(i - 1, 0)],
      )
      .normalize();
    if (Math.abs(u.dot(axis)) > 0.99) u.set(1, 0, 0);
    v.crossVectors(axis, u).normalize();
    u.crossVectors(v, axis).normalize();
    const r = rings[i][3];
    for (let j = 0; j < sides; j++) {
      const a = (j * 2 * Math.PI) / sides;
      const p = points[i]
        .clone()
        .addScaledVector(u, r * Math.cos(a))
        .addScaledVector(v, r * Math.sin(a));
      vertices.push(p.x, p.y, p.z);
      if (!i) continue;
      const k = i * sides + j,
        l = i * sides + ((j + 1) % sides);
      indices.push(k - sides, l - sides, k);
      if (r > 0) indices.push(k, l - sides, l);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Use the original bind frame (+Z faces the mouth, +X is the walking
// direction). Pigment is baked once and shared by every animal in a batch.
export function cuticle() {
  const pieces: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, color: number, tip?: number) {
    const pos = g.attributes.position;
    const tint = new T.BufferAttribute(new Float32Array(3 * pos.count), 3);
    const root = new T.Color(color),
      end = new T.Color(tip ?? color),
      c = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      c.copy(root).lerp(end, Math.pow(i / (pos.count - 1), 1.65));
      tint.setXYZ(i, c.r, c.g, c.b);
    }
    g.deleteAttribute("uv");
    g.setAttribute("color", tint);
    pieces.push(g);
  }
  function lobe(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    n = 10,
  ) {
    add(
      new T.SphereGeometry(1, n, Math.floor(n * 0.65))
        .scale(w, h, d)
        .translate(x, y, z),
      c,
    );
  }
  return { add, lobe, pieces, finish: () => mergeGeometries(pieces) };
}

// Broad branchial chambers, a raised centre and shallow channels between
// them. Surface growths are placed on this same relief, not a sphere.
export function carapace(level: 2 | 3, zombie = false) {
  const { add, lobe, finish } = cuticle();
  const large = level === 3,
    random = randomSequence(level * 139);
  const w = large ? 13.3 : 11.35,
    d = large ? 11 : 9.6;
  const shell = zombie
      ? large
        ? 0x304e45
        : 0x626332
      : large
        ? 0x673c2c
        : 0x8b4328,
    rust = zombie ? (large ? 0x859d55 : 0xa9ac5c) : large ? 0x925138 : 0xa95d36;
  const lip = zombie ? 0xe6d8a0 : large ? 0xad7952 : 0xd39158,
    seam = 0x34231c;
  function ridge(x: number, z: number) {
    const a = Math.abs(x);
    const channel = a - (0.25 + 0.085 * Math.cos(z * 5) + 0.16 * z * z);
    const neck = z - 0.28 + 0.56 * a * a;
    return (
      0.83 * Math.exp(-30 * (a - 0.56) ** 2 - 2 * z * z) +
      0.72 * Math.exp(-24 * x * x - 5 * z * z) -
      0.85 * Math.exp(-260 * channel * channel) -
      0.63 * Math.exp(-190 * neck * neck) +
      0.19 * Math.cos(23 * a + 2 * z) * Math.sin(15 * z)
    );
  }
  function point(a: number, r: number) {
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    const scallop =
      1 + r ** 4 * (0.033 * Math.cos(14 * a) + 0.015 * Math.cos(27 * a));
    const y =
      8.3 +
      (large ? 6.6 : 5.1) * Math.sqrt(Math.max(0, 1 - r * r)) +
      ridge(x, z);
    return new T.Vector3(
      x * w * scallop * (1 - 0.15 * z),
      y,
      z * d * scallop - 1,
    );
  }
  // The missing plate sits on opposite sides of the two adult shells.
  function breach(x: number, z: number) {
    return (
      Math.hypot(
        (x / w - (large ? -0.53 : 0.53)) / 0.37,
        (z + 1) / (d * 0.56),
      ) +
      0.085 * Math.sin(3 * x + z) +
      0.062 * Math.sin(4 * z)
    );
  }
  const n = large ? 64 : 48,
    rings = large ? 19 : 14;
  const vertices: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  for (let j = 0; j <= rings + 2; j++) {
    const r = Math.sin(Math.PI * 0.5 * Math.min(j / rings, 1));
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n,
        p = point(a, r);
      if (j > rings) {
        p.y -= j === rings + 1 ? 1.1 : 4.2;
        p.x *= j === rings + 1 ? 0.99 : 0.64;
        p.z *= j === rings + 1 ? 0.99 : 0.64;
      }
      const wound = zombie ? breach(p.x, p.z) : Infinity;
      if (wound < 1) p.y -= Math.min(2.4, (1 - wound) * 9);
      vertices.push(...p.toArray());
      const c = new T.Color(j > rings ? seam : j === rings ? lip : shell);
      if (j < rings)
        c.lerp(
          new T.Color(rust),
          T.MathUtils.clamp(
            0.3 + ridge(r * Math.cos(a), r * Math.sin(a)) * 0.5,
            0,
            1,
          ),
        );
      if (wound < 1.14)
        c.setHex(wound < 0.83 ? 0x2a101e : wound < 1 ? 0x9b3942 : 0xb88c64);
      c.multiplyScalar(0.8 + 0.26 * random());
      colors.push(c.r, c.g, c.b);
      if (j) {
        const k = j * n + i,
          b = j * n + ((i + 1) % n);
        if (j > 1) indices.push(k - n, b - n, k);
        indices.push(k, b - n, b);
      }
    }
  }
  const dome = new T.BufferGeometry();
  dome.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  dome.setIndex(indices);
  dome.computeVertexNormals();
  add(dome, shell);
  dome.setAttribute("color", new T.Float32BufferAttribute(colors, 3));

  function barb(a: number, r: number, h: number, width: number, sweep: number) {
    const p = point(a, r);
    if (zombie && breach(p.x, p.z) < 1.04) return;
    const x = Math.cos(a) * sweep,
      z = Math.sin(a) * sweep - 0.24;
    add(
      horn(
        [
          [p.x, p.y - width * 0.8, p.z, width * 1.18],
          [
            p.x + x * h * 0.26,
            p.y + 0.21 * h,
            p.z + z * h * 0.26,
            width * 0.82,
          ],
          [
            p.x + x * h * 0.64,
            p.y + h * 0.66,
            p.z + z * h * 0.64,
            width * 0.34,
          ],
          [p.x + x * h, p.y + h, p.z + z * h, 0],
        ],
        7,
      ),
      random() < 0.4 ? rust : shell,
      lip,
    );
  }
  // Broken lateral rims and worn tips, sparse on the younger shell.
  for (let s of [-1, 1]) {
    for (let j = 0; j < 9; j++) {
      const a = (j - 4) * 0.291;
      const h =
        (large ? 3.5 : 2.25) * (0.47 + 0.4 * Math.cos(a * 2) + 0.28 * random());
      barb(s === 1 ? a : Math.PI - a, 0.94, h, 0.62 + h * 0.22, 1.12);
    }
    for (let j = 0; j < (large ? 5 : 3); j++) {
      const a = (j - 2) * 0.45;
      barb(
        s === 1 ? a : Math.PI - a,
        0.57 + random() * 0.12,
        (large ? 3.35 : 1.95) * (0.6 + 0.65 * random()),
        1.04,
        0.47,
      );
    }
    if (zombie) continue;
    // Short stalks with a dark cornea, buried beneath the orbital rim.
    lobe(4.1 * s, 9.2, 8.1, 2.6, 2.25, 2.55, seam);
    add(
      horn([
        [3 * s, 8.8, 8, 1.1],
        [4.45 * s, 10.4, 10, 0.73],
        [4.6 * s, 10.5, 10.55, 0.56],
      ]),
      rust,
      lip,
    );
    lobe(4.6 * s, 10.5, 10.63, 0.72, 0.71, 0.8, 0x0e1617, 12);
    lobe(4.72 * s, 10.94, 11.08, 0.2, 0.14, 0.14, 0xabcac2, 6);
    add(
      horn([
        [1.7 * s, 9.6, 7, 1.45],
        [1.4 * s, 10.2, 10, 0.8],
        [1.2 * s, 10.6, 12.25, 0],
      ]),
      rust,
      lip,
    );
    add(
      horn(
        [
          [2 * s, 8, 9, 0.25],
          [3 * s, 8.6, 12, 0.18],
          [5.3 * s, 9.7, 16, 0.09],
          [8 * s, 10.5, 19, 0],
        ],
        5,
      ),
      rust,
      lip,
    );
    for (let i = 0; i < 3; i++)
      lobe(
        (1.3 + i * 0.86) * s,
        6.2,
        9.8 - i * 0.62,
        0.78,
        1.48,
        1.1,
        i === 1 ? lip : rust,
      );
  }
  for (let i = 0; i < (large ? 84 : 39); i++) {
    const a = random() * Math.PI * 2,
      r = 0.14 + 0.74 * Math.sqrt(random());
    const h = 0.22 + random() ** 2 * (large ? 1.5 : 1.04);
    barb(a, r, h, 0.19 + 0.24 * h, 0.25 * r);
  }
  if (zombie) {
    // Splintered arches bridge the recessed branchial chamber.
    const s = large ? -1 : 1;
    lobe(
      s * w * 0.51,
      large ? 11.4 : 10.85,
      -1,
      w * 0.33,
      1.52,
      d * 0.49,
      0x591d34,
      14,
    );
    for (let j = -2; j <= 2; j++) {
      const z = j * d * 0.19 - 1;
      const y = (large ? 14.9 : 13.4) - 0.21 * j * j;
      add(
        horn(
          [
            [s * w * 0.21, y - 0.95, z - 0.4, 0.55],
            [s * w * 0.34, y + 0.48, z, 0.47],
            [s * w * 0.58, y + 0.11, z + 0.52, 0.36],
            [
              s * w * (j === 1 ? 0.67 : 0.84),
              y - (j === 1 ? 0.15 : 2.1),
              z + 0.28,
              j === 1 ? 0.14 : 0.39,
            ],
            [s * w * (j === 1 ? 0.71 : 0.86), y - (j === 1 ? 0.33 : 3.7), z, 0],
          ],
          7,
        ),
        0xffefc0,
        0x9e6754,
      );
    }
    // Torn scar on the intact half.
    for (let i = 0; i < 2; i++) {
      const scar: Ring[] = [];
      for (let j = 0; j <= 14; j++) {
        const x = -s * (0.24 + 0.038 * j + 0.105 * i),
          z = 0.44 - 0.05 * j + 0.025 * Math.sin(j * 2);
        const p = point(Math.atan2(z, x), Math.hypot(x, z));
        scar.push([p.x, p.y + 0.11, p.z, 0.22 * Math.sin((Math.PI * j) / 14)]);
      }
      add(horn(scar, 5), 0x621b33, 0xd78165);
    }
  }
  return finish();
}

// The larger crusher and the narrower cutting claw pivot independently.
// A dark biting edge follows the animated dactyl on each side.
export function chela(s: number, finger: boolean, zombie = false) {
  const { add, lobe, finish } = cuticle();
  const umber = zombie ? 0x3f4933 : 0x48241d,
    black = zombie ? 0xe5d3a0 : 0x171c1d,
    ochre = zombie ? 0x999f52 : 0xb47045;
  if (finger) {
    add(
      horn(
        [
          [s * 10, 6.8, 12, 1.95],
          [s * 8.5, 7, 14, 1.93],
          [s * 6.9, 7.2, 16.8, 1.52],
          [s * 6.6, 7.3, 18.3, 1.12],
          [s * 7.25, 7.35, 20, 0.66],
          [s * 8, 7.32, 20.65, 0],
        ],
        10,
      ),
      umber,
      black,
    );
    for (let i = 0; i < 4; i++)
      lobe(
        s * (10.1 - i * 0.65),
        7.1,
        14.4 + i * 1.3,
        0.59,
        0.58,
        0.56,
        0xd2ae78,
        7,
      );
  } else {
    const mass = s === 1 ? 1 : 0.88;
    lobe(
      s * 12.25,
      6.52,
      12.42,
      5.1 * mass,
      4.32 * mass,
      5.25,
      zombie ? 0x546941 : 0x8d4229,
      18,
    );
    add(
      horn(
        [
          [s * 13, 6.4, 12, 3.7 * mass],
          [s * 13.2, 6.45, 15.4, 3.28 * mass],
          [s * 12.2, 6.6, 18.2, 1.95],
          [s * 10.55, 7, 20.28, 1.1],
          [s * 8.2, 7.35, 20.9, 0],
        ],
        12,
      ),
      zombie ? 0x495539 : 0x90432a,
      black,
    );
    for (let i = 0; i < 5; i++) {
      const x = s * (12 + i * 0.93),
        z = 9.3 + i * 1.54;
      add(
        horn([
          [x, 8, z, 0.97],
          [x + s * 0.58, 9.56 - i * 0.28, z, 0.73],
          [x + s * 1.3, 10.54 - i * 0.36, z - 0.52, 0],
        ]),
        umber,
        ochre,
      );
    }
    for (let i = 0; i < 8; i++)
      lobe(
        s * (10.7 + 1.3 * Math.sin(i * 1.9)),
        6.52 + 4.05 * mass,
        10 + i * 0.61,
        0.4,
        0.47,
        0.48,
        ochre,
        6,
      );
  }
  return finish();
}

// Sample in bind space so the mineral flecks and growth lines stay fixed
// on the plates through the walk cycle, impacts and changes of camera.
export function shellMaterial() {
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    shininess: 44,
    specular: 0x42413b,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 shellPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nshellPoint=position;",
      );
    shader.fragmentShader =
      `
      varying vec3 shellPoint;
      float grain(vec3 p){
        p=fract(p*.1031);
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float fleck(vec3 p){
        vec3 c=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec2 i=vec2(1.,0.);
        return mix(mix(mix(grain(c),grain(c+i.xyy),f.x),
                       mix(grain(c+i.yxy),grain(c+i.xxy),f.x),f.y),
                   mix(mix(grain(c+i.yyx),grain(c+i.xyx),f.x),
                       mix(grain(c+i.yxx),grain(c+1.),f.x),f.y),f.z);
      }
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      float detail=1.-smoothstep(.3,1.2,length(fwidth(shellPoint)));
      float rough=fleck(shellPoint*2.3);
      float mineral=fleck(shellPoint*.52);
      float grainMask=smoothstep(.58,.87,fleck(shellPoint*1.06));
      float crust=smoothstep(.55,.79,mineral+.24*(rough-.5));
      float wear=smoothstep(8.,15.,shellPoint.y);
      diffuseColor.rgb*=.73+.42*mineral+detail*(.32*(rough-.5)-.22*grainMask);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.41,.32,.2),crust*wear*.43);
      diffuseColor.rgb+=detail*vec3(.094,.07,.038)*smoothstep(.72,.86,rough);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      vec3 grainNormal=cross(dFdx(vViewPosition),dFdy(vViewPosition));
      float slope=detail*.00055;
      vec3 perturbation=dFdx(rough)*cross(dFdy(vViewPosition),normal)
                       +dFdy(rough)*cross(normal,dFdx(vViewPosition));
      normal=normalize(normal+perturbation*slope/max(length(grainNormal),.00001));
    `,
        );
  };
  return material;
}
