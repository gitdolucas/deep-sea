import type { EnemyDazeFx } from "../enemy-daze-fx.js";
import { stunWeight } from "./seismic-combat.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bank, swim, EEL_SCALE, type Eel } from "./razor-school.js";

// Model space Z is distance behind the snout, expressed as a fraction of length.
function eelSkin(detailed: boolean) {
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, tint: number, lit = 0) {
    const pos = g.attributes.position;
    const c = new T.Color(tint);
    const attr = new T.BufferAttribute(new Float32Array(pos.count * 4), 4);
    for (let i = 0; i < pos.count; i++) attr.setXYZW(i, c.r, c.g, c.b, lit);
    g.setAttribute("pigment", attr);
    g.deleteAttribute("uv");
    parts.push(g);
  }
  const n = detailed ? 40 : 16,
    m = detailed ? 12 : 6,
    xyz: number[] = [],
    cells: number[] = [];
  const radius = (u: number) =>
    0.052 *
    Math.pow(Math.max(0.001, 1 - u), 0.7) *
    (0.18 + 0.82 * Math.min(1, Math.sqrt(u * 9))) *
    (1 + 0.12 * Math.exp(-((u - 0.135) ** 2) / 0.003));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    for (let j = 0; j < m; j++) {
      const theta = (j / m) * Math.PI * 2,
        r = radius(u);
      xyz.push(r * 0.88 * Math.cos(theta), r * Math.sin(theta), u);
      if (i === n) continue;
      const a = i * m + j,
        b = i * m + ((j + 1) % m);
      cells.push(a, b, a + m, b, b + m, a + m);
    }
  }
  const body = new T.BufferGeometry();
  body.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  body.setIndex(cells);
  body.computeVertexNormals();
  add(body, 0x113e54, -1);
  function oval(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    color: number,
    glow = 0,
  ) {
    add(
      new T.SphereGeometry(1, detailed ? 10 : 5, detailed ? 7 : 3)
        .scale(rx, ry, rz)
        .translate(x, y, z),
      color,
      glow,
    );
  }
  oval(0, 0.008, 0.05, 0.033, 0.022, 0.05, 0x165268);
  oval(0, -0.009, 0.049, 0.035, 0.006, 0.055, 0x041322);
  oval(0, -0.017, 0.049, 0.033, 0.012, 0.054, 0x7eaca8);
  function blade(vertices: number[], color: number, glow = 0) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    add(g, color, glow);
  }
  for (const s of [-1, 1]) {
    oval(0.039 * s, 0.014, 0.096, 0.01, 0.013, 0.032, 0x06132a);
    oval(0.045 * s, 0.016, 0.095, 0.006, 0.008, 0.015, 0xffb427, 1.5);
    oval(0.05 * s, 0.016, 0.095, 0.002, 0.006, 0.004, 0x100822);
    if (detailed)
      for (let i = 0; i < 4; i++) {
        const z = 0.014 + 0.016 * i;
        add(
          new T.ConeGeometry(0.0028, 0.011, 5)
            .rotateX(Math.PI)
            .translate(s * (0.026 + i * 0.0037), -0.009, z),
          0xe7ffef,
        );
      }
    blade(
      [
        s * 0.038,
        0,
        0.18,
        s * 0.089,
        -0.013,
        0.283,
        s * 0.051,
        -0.009,
        0.272,
        s * 0.032,
        0,
        0.25,
      ],
      0x0f7693,
    );
    blade(
      [
        s * 0.038,
        0,
        0.18,
        s * 0.089,
        -0.013,
        0.283,
        s * 0.079,
        -0.011,
        0.277,
        s * 0.034,
        0.002,
        0.19,
      ],
      0x6afaff,
      0.9,
    );
    for (let j = 0; j < 3; j++) {
      const z = 0.148 + 0.022 * j;
      blade(
        [
          s * 0.039,
          0.024,
          z,
          s * 0.049,
          0.006,
          z + 0.008,
          s * 0.045,
          -0.023,
          z + 0.02,
          s * 0.043,
          0.005,
          z + 0.016,
        ],
        0x60f4fe,
        1,
      );
    }
  }
  // Stitch both membranes to shared edge samples as the tail tapers.
  for (const side of [1, -1]) {
    const start = side === 1 ? 0.18 : 0.58;
    const steps = detailed ? 42 : 14;
    const rim = (u: number) => {
      const t = (u - start) / (1 - start);
      const flare =
        Math.sin(t * Math.PI) * (0.016 + 0.004 * Math.sin(50 * u)) +
        0.033 * Math.exp(-((u - 0.94) ** 2) / 0.0016);
      return side * (radius(u) + flare);
    };
    for (let j = 0; j < steps; j++) {
      const u = start + ((1 - start) * j) / steps,
        v = start + ((1 - start) * (j + 1)) / steps;
      const x = rim(u),
        y = rim(v);
      blade(
        [
          0,
          side * radius(u) * 0.82,
          u,
          0,
          x,
          u,
          0,
          y,
          v,
          0,
          side * radius(v) * 0.82,
          v,
        ],
        j % 2 ? 0x127799 : 0x126582,
        0.12,
      );
      blade(
        [0, x - 0.002 * side, u, 0, x, u, 0, y, v, 0, y - 0.002 * side, v],
        0x53eefd,
        0.65,
      );
    }
  }
  return mergeGeometries(parts);
}
const segments = 19;
export function eelModel(eels: Eel[]) {
  const data = new Float32Array(eels.length * segments * 4);
  const spine = new T.DataTexture(
    data,
    segments,
    eels.length,
    T.RGBAFormat,
    T.FloatType,
  );
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { spine: { value: spine }, bodyScale: { value: EEL_SCALE } },
    vertexShader: `
      uniform highp sampler2D spine;
      uniform float bodyScale;
      attribute vec4 pigment;
      attribute vec2 roll;
      varying vec4 tint;
      varying vec3 N,P;
      varying float flash;
      vec4 at(int i){return texelFetch(spine,ivec2(clamp(i,0,18),gl_InstanceID),0);}
      void main(){
        float k=clamp(position.z,0.,1.)*18.;
        int i=min(int(k),17);
        vec4 pivot=mix(at(i),at(i+1),k-float(i));
        vec3 dir=normalize(mix(at(i+1).xyz-at(i-1).xyz,at(i+2).xyz-at(i).xyz,k-float(i)));
        vec3 side=normalize(cross(vec3(0.,1.,0.),dir));
        vec3 up=cross(dir,side);
        mat3 frame=mat3(side*roll.x+up*roll.y,up*roll.x-side*roll.y,dir);
        N=normalize(frame*normal);P=position;tint=pigment;flash=pivot.w;
        vec3 p=pivot.xyz+frame*vec3(position.xy*bodyScale,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec4 tint;
      varying vec3 N,P;
      varying float flash;
      void main(){
        vec3 n=normalize(N);
        vec3 base=tint.rgb;
        float emit=max(tint.a,0.);
        if(tint.a<0.){
          float v=P.y/(.052*pow(max(.01,1.-P.z),.7));
          float bar=sin(95.*P.z+2.6*v);
          base=mix(vec3(.29,.58,.55),vec3(.012,.092,.134),smoothstep(-.78,-.12,v));
          base*=.82+.18*bar;
          float line=1.-smoothstep(.055,.15,abs(v-.26-.12*sin(P.z*30.)));
          float spot=smoothstep(.72,.98,bar)*(1.-smoothstep(.05,.19,abs(v-.62)));
          emit=(line+.95*spot)*smoothstep(.12,.22,P.z);
          base+=vec3(.04,.84,1.)*emit;
        }
        float light=max(0.,dot(n,normalize(vec3(-.45,1.,.48))));
        vec3 c=base*(.43+light*.77+emit)+vec3(.24,.51,.64)*pow(light,19.);
        gl_FragColor=vec4(c+flash*vec3(.5,.9,1.),1.);
        #include <colorspace_fragment>
      }`,
  });
  const near = eelSkin(true),
    far = eelSkin(false);
  const roll = new T.InstancedBufferAttribute(
    new Float32Array(eels.length * 2),
    2,
  ).setUsage(T.DynamicDrawUsage);
  near.setAttribute("roll", roll);
  far.setAttribute("roll", roll);
  const mesh = new T.InstancedMesh(near, material, eels.length);
  mesh.frustumCulled = false;
  const p = new T.Vector3();
  function update(
    time: number,
    fx: boolean,
    camera: T.OrthographicCamera,
    stars?: EnemyDazeFx,
  ) {
    mesh.geometry = camera.zoom > 3 ? near : far;
    let row = 0;
    for (const e of eels) {
      if (!e.hp) continue;
      const angle = bank(e, time);
      const weight = stunWeight(e.daze, time);
      if (stars && weight) {
        swim(e, time, 0.14, p);
        p.y += 0.076;
        stars.recordAt(
          p,
          "razoreel",
          time - e.daze.start,
          0.2,
          e.phase,
          weight,
        );
      }
      roll.setXY(row, Math.cos(angle), Math.sin(angle));
      for (let i = 0; i < segments; i++) {
        swim(e, time, i / (segments - 1), p);
        const k = (row * segments + i) * 4;
        p.toArray(data, k);
        data[k + 3] = fx ? Math.max(0, 0.3 - (time - e.hit) * 6) : 0;
      }
      row++;
    }
    mesh.count = row;
    roll.needsUpdate = spine.needsUpdate = true;
  }
  return { mesh, update };
}
