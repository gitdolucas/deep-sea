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

// Bind-space carapaces. The thornback carries paired recurved tusks.
// The final mutation has a radial, toothed maw growing out of its back.
export function carapace(level: 2 | 3) {
  const maw = level === 3;
  const plates: T.BufferGeometry[] = [];
  const ink = 0x170f28,
    scale = maw ? 0x692245 : 0x794323;
  const enamel = maw ? 0xffd1b8 : 0xffeab2,
    hot = maw ? 0xff265c : 0xffa418;
  function add(g: T.BufferGeometry, color: number, glow = 1) {
    g.deleteAttribute("uv");
    const c = new T.Color(color).multiplyScalar(glow);
    const tint = new T.BufferAttribute(
      new Float32Array(3 * g.attributes.position.count),
      3,
    );
    for (let i = 0; i < tint.count; i++) tint.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", tint);
    plates.push(g);
  }
  function bulb(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    glow = 1,
  ) {
    add(
      new T.SphereGeometry(1, 9, 6).scale(w, h, d).translate(x, y, z),
      color,
      glow,
    );
  }
  bulb(0, 9, 0, 10, 4.8, 9, scale);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = 5 - i * 5;
      const reach = maw ? 16 - i : 13 - i;
      bulb(6 * s, 10, z, 4.5, 3.3, 3.8, ink);
      add(
        horn([
          [6 * s, 10, z, 2.7],
          [10 * s, 13, z - 1, 2],
          [reach * s, maw ? 17 : 15, z - 4, 1],
          [(reach - 1) * s, maw ? 21 : 16, z - 7, 0],
        ]),
        enamel,
      );
      bulb(8 * s, 12, z, 1.35, 1.4, 1.6, hot, 2);
    }
    // Jaw hooks grow forward between the original animated pincers.
    add(
      horn([
        [s * 5, 8, 6, 2.5],
        [s * 6, 8, 11, 1.9],
        [s * 4, 6, 15, 1.2],
        [s * 2, 8, 16, 0],
      ]),
      enamel,
    );
    for (let i = 0; i < (maw ? 3 : 2); i++) {
      const x = s * (2 + i * 2.6),
        y = 10.9 - i * 0.65,
        z = 9 - i * 0.9;
      bulb(x, y, z, 1.8, 1.9, 1.6, ink);
      bulb(x, y + 0.7, z + 0.8, 1.25, 1.2, 1.15, hot, 3);
      bulb(x, y + 1, z + 1.7, 0.32, 0.95, 0.3, ink);
    }
    if (!maw) {
      add(
        horn([
          [3 * s, 11, 1, 3.3],
          [5 * s, 15, -1, 2.6],
          [6 * s, 18, -6, 1.7],
          [5 * s, 19, -11, 0.8],
          [3 * s, 19, -14, 0],
        ]),
        0xf5a32e,
      );
    }
  }
  if (maw) {
    bulb(0, 13.2, -1, 7, 1.5, 7, ink);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        x = Math.cos(a),
        z = Math.sin(a);
      bulb(6 * x, 14, 6 * z - 1, 2.05, 2, 2.05, 0xb42a50);
      add(
        horn([
          [6 * x, 15, 6 * z - 1, 1.5],
          [5.2 * x, 17, 5.2 * z - 1, 0.94],
          [2.8 * x, 16 + (i % 2), 2.8 * z - 1, 0],
        ]),
        enamel,
      );
      bulb(4 * x, 14.6, 4 * z - 1, 0.76, 0.7, 0.76, hot, 2);
    }
    bulb(0, 14.6, -1, 2.8, 1.3, 2.8, hot, 2);
    bulb(0, 15.8, -1, 0.58, 0.5, 2.2, ink);
  } else {
    for (let i = 0; i < 4; i++)
      bulb(0, 13, 6 - i * 3.5, 3.1, 1.4, 1.5, hot, 1.45);
  }
  return mergeGeometries(plates);
}

// Sample in bind space so the mineral flecks and growth lines stay fixed
// on the plates through the walk cycle, impacts and changes of camera.
export function shellMaterial() {
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    shininess: 32,
    specular: 0x736271,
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
      float rings=sin(7.*length(shellPoint-vec3(0.,7.,0.))+3.*mineral);
      float eye=step(1.1,diffuseColor.r);
      float bone=step(.46,diffuseColor.g)*(1.-eye);
      float striation=.84+.25*rough+.23*(mineral-.5)+.055*rings;
      diffuseColor.rgb*=mix(1.,striation,detail*(1.-eye));
      diffuseColor.rgb+=detail*vec3(.22,.135,.065)*smoothstep(.72,.87,rough)*(1.-eye);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.,.82,.61),bone*(1.-smoothstep(8.,18.,shellPoint.y)));
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      vec3 grainNormal=cross(dFdx(vViewPosition),dFdy(vViewPosition));
      float slope=detail*(1.-eye)*.018;
      vec3 perturbation=dFdx(rough)*cross(dFdy(vViewPosition),normal)
                       +dFdy(rough)*cross(normal,dFdx(vViewPosition));
      normal=normalize(normal+perturbation*slope/max(length(grainNormal),.00001));
    `,
        );
  };
  return material;
}
