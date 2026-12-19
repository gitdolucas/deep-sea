import { mutations } from "./mob-mutations.js";
import { horn } from "./mutation-shell.js";
import type { EnemyDazeFx } from "../enemy-daze-fx.js";
import { stunWeight } from "./seismic-combat.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bank, swim, EEL_SCALE, type Eel } from "./razor-school.js";

// Z is the fraction along the spine, measured from the snout. Model the
// two lips as separate sections of the same loft, welded behind the gape.
export function eelSkin(detailed: boolean, level: 1 | 2 | 3) {
  const mass = [1, 1.18, 1.39][level - 1];
  const parts: T.BufferGeometry[] = [];
  const smooth = (lo: number, hi: number, u: number) =>
    T.MathUtils.smoothstep(u, lo, hi);
  const n = (detailed ? 44 : 19) + level * (detailed ? 8 : 2);
  const sides = (detailed ? 8 : 3) + level;
  const jawEnd = 0.128 + 0.009 * level;
  function add(g: T.BufferGeometry, color: number, kind = 0) {
    const c = new T.Color(color);
    const pos = g.attributes.position;
    const pigment = new T.BufferAttribute(new Float32Array(pos.count * 4), 4);
    for (let i = 0; i < pos.count; i++) pigment.setXYZW(i, c.r, c.g, c.b, kind);
    g.setAttribute("pigment", pigment);
    g.deleteAttribute("uv");
    parts.push(g);
  }
  function surface(
    rows: number,
    cols: number,
    at: (i: number, j: number) => number[],
    color: number,
    kind: number,
  ) {
    const xyz: number[] = [],
      indices: number[] = [];
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        xyz.push(...at(i, j));
        if (i && j) {
          const b = i * (cols + 1) + j,
            a = b - cols - 1;
          indices.push(a - 1, a, b - 1, b - 1, a, b);
        }
      }
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geo.computeVertexNormals();
    add(geo, color, kind);
  }
  function oval(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    kind = 0,
  ) {
    add(
      new T.SphereGeometry(1, detailed ? 12 : 7, detailed ? 8 : 4)
        .scale(w, h, d)
        .translate(x, y, z),
      color,
      kind,
    );
  }
  const swell = (v: number) => Math.exp(-v * v);
  const profile = (u: number) =>
    0.053 *
    mass *
    Math.pow(Math.max(0.0001, 1 - u), 0.63) *
    (0.8 + 0.32 * smooth(0, 0.163, u) + 0.15 * swell((u - 0.185) / 0.083)) *
    Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, u / 0.05)) ** 2));
  const width = (u: number) => profile(u) * (0.85 - 0.47 * smooth(0.34, 1, u));
  const gape = (u: number) => 1 - smooth(0.012, jawEnd, u);
  const lip = (u: number, top: boolean) =>
    mass *
    (-0.009 * (1 - smooth(0.08, 0.23, u)) +
      (top ? 0.011 : -0.011 - 0.004 * level) * gape(u));
  // More samples around the muzzle, where the cross section changes rapidly.
  const along = (i: number) => 0.42 * (i / n) + 0.58 * (i / n) ** 2;
  for (const top of [true, false]) {
    surface(
      n,
      sides,
      (i, j) => {
        const u = along(i),
          a = Math.PI * (j / sides + (top ? 0 : 1));
        const rise = top
          ? 1 + 0.16 * swell((u - 0.108) / 0.05)
          : 0.89 - 0.47 * gape(u);
        return [
          width(u) * Math.cos(a),
          lip(u, top) + rise * profile(u) * Math.sin(a),
          u,
        ];
      },
      0x665744,
      top ? -1 : -2,
    );
    surface(
      16,
      3,
      (i, j) => {
        const u = (i * jawEnd) / 16;
        return [width(u) * ((2 * j) / 3 - 1), lip(u, top), u];
      },
      0x431d17,
      top ? 0 : 2,
    );
  }
  // The dark inner tissue recedes between the teeth towards the hinge.
  surface(
    12,
    6,
    (i, j) => {
      const a = (i / 12 - 0.5) * Math.PI,
        v = j / 6;
      const u = 0.078 + 0.056 * Math.cos(a);
      return [
        width(u) * Math.sin(a),
        T.MathUtils.lerp(lip(u, false), lip(u, true), v),
        u,
      ];
    },
    0x210f0f,
    1,
  );
  // Interpolate the lower jaw weight across the back of the mouth.
  const lining = parts.at(-1)!.getAttribute("pigment");
  for (let i = 0; i < lining.count; i++) lining.setW(i, 2 - (i % 7) / 6);
  for (const s of [-1, 1]) {
    const eye = 0.082,
      x = s * width(eye) * 0.87,
      y = 0.018 * mass;
    oval(x, y, eye, 0.0068, 0.009, 0.016, 0x312b1d);
    oval(x * 1.08, y, eye, 0.005, 0.0067, 0.011, 0x997742);
    oval(x * 1.135, y, eye, 0.0044, 0.005, 0.0085, 0x090f0c);
    oval(x * 1.19, y + 0.0018, eye - 0.003, 0.0012, 0.0013, 0.002, 0xbee1cc);
    if (detailed || level > 1) {
      // A short tube above the lip and the gill opening behind the jaw.
      add(
        horn(
          [
            [s * 0.017 * mass, 0.016 * mass, 0.027, 0.0032],
            [s * 0.019 * mass, 0.021 * mass, 0.014, 0.0027],
            [s * 0.02 * mass, 0.023 * mass, 0.006, 0.002],
          ],
          6,
        ),
        0x5f543d,
      );
      const gill = width(0.209) * s;
      oval(gill, -0.003, 0.209, 0.002, 0.014 * mass, 0.007, 0x201c15);
      const teeth = (detailed ? 6 : 2) + level;
      for (let i = 0; i < teeth; i++) {
        const u = 0.014 + (0.1 * i) / teeth;
        for (const top of [true, false]) {
          const z = u + (top ? 0 : 0.005);
          const x = width(z) * s * 0.92,
            y = lip(z, top),
            sign = top ? -1 : 1;
          const r = (0.0027 - (0.001 * i) / teeth) * mass;
          const len =
            (i === 1 ? 0.017 : 0.01 + 0.002 * Math.sin(4.1 * i + s)) *
            mass *
            gape(z) *
            (top ? 1 : 0.82);
          add(
            horn(
              [
                [x, y - sign * r, z, r],
                [x * 0.97, y + sign * len * 0.53, z + 0.001, r * 0.59],
                [x * 0.9, y + sign * len, z + 0.006, 0],
              ],
              5,
            ),
            0xe3d4ad,
            top ? 0 : 2,
          );
        }
      }
    }
  }
  // A continuous dorsal fold and a lower caudal fold trail the tail.
  for (const top of [true, false]) {
    const start = top ? 0.13 : 0.53;
    surface(
      n,
      3,
      (i, j) => {
        const t = i / n,
          u = start + (1 - start) * t,
          v = j / 3;
        const flare =
          Math.pow(Math.sin(t * Math.PI), 0.55) *
            (0.019 + 0.005 * level + 0.003 * Math.sin(u * 61)) +
          0.018 * swell((u - 0.93) / 0.052);
        const root = lip(u, top) + (top ? 1 : -0.89) * profile(u);
        return [
          v * v * 0.003 * Math.sin(42 * u),
          root +
            (top ? 1 : -1) * (v * flare - 0.003) * (1 - smooth(0.955, 1, u)),
          u,
        ];
      },
      0x544a35,
      4,
    );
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
    uniforms: {
      time: { value: 0 },
      spine: { value: spine },
      bodyScale: { value: EEL_SCALE },
    },
    vertexShader: `
      uniform highp sampler2D spine;
      uniform float bodyScale,time;
      attribute float breath;
      attribute vec4 pigment;
      attribute vec4 roll;
      varying vec4 tint;
      varying vec3 N,P;
      varying float flash, size;
      vec4 at(int i){return texelFetch(spine,ivec2(clamp(i,0,18),int(roll.w)),0);}
      void main(){
        float k=clamp(position.z,0.,1.)*18.;
        int i=min(int(k),17);
        vec4 pivot=mix(at(i),at(i+1),k-float(i));
        vec3 dir=normalize(mix(at(i+1).xyz-at(i-1).xyz,at(i+2).xyz-at(i).xyz,k-float(i)));
        vec3 side=normalize(cross(vec3(0.,1.,0.),dir));
        vec3 up=cross(dir,side);
        mat3 frame=mat3(side*roll.x+up*roll.y,up*roll.x-side*roll.y,dir);
        N=normalize(frame*(normal*vec3(1.,1.,1.7857)));P=position;tint=pigment;flash=pivot.w;size=roll.z;
        vec2 crossSection=position.xy;
        float gape=1.-smoothstep(0.,.14,position.z);
        float hinge=pigment.a==-2.?1.:(pigment.a>=1. && pigment.a<=2.?pigment.a-1.:0.);
        crossSection.y-=hinge*gape*.009*(1.+sin(time*(3.3-.32*size)+breath));
        vec3 p=pivot.xyz+frame*vec3(crossSection*bodyScale*roll.z,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec4 tint;
      varying vec3 N,P;
      varying float flash, size;
      float hash(vec3 p){
        p=fract(p*.1031);
        p+=dot(p,p.yxz+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float mottling(vec3 p){
        vec3 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec2 s=vec2(0.,1.);
        return mix(mix(mix(hash(i),hash(i+s.yxx),f.x),mix(hash(i+s.xyx),hash(i+s.yyx),f.x),f.y),
                   mix(mix(hash(i+s.xxy),hash(i+s.yxy),f.x),mix(hash(i+s.xyy),hash(i+1.),f.x),f.y),f.z);
      }
      void main(){
        vec3 n=normalize(N);
        vec3 q=P*vec3(1.,1.,.56);
        float patches=mottling(q*36.);
        float detail=mottling(q*144.);
        float grain=mottling(q*390.);
        vec3 base=tint.rgb;
        if(tint.a<0. || tint.a>3.5){
          float v=P.y/(.053*pow(max(.01,1.-P.z),.63));
          float mask=smoothstep(-.8,.18,v);
          vec3 dorsal=size>3.?vec3(.092,.089,.054):size>1.?vec3(.158,.121,.059):vec3(.027,.095,.115);
          vec3 belly=vec3(.41,.365,.24);
          base=mix(belly,dorsal,mask);
          float broke=patches+.33*(detail-.5)+.14*(grain-.5);
          float spot=smoothstep(.57,.68,broke);
          float rim=smoothstep(.48,.57,broke)-spot;
          base=mix(base,base*.19,spot*(.54+.44*mask));
          base+=vec3(.066,.059,.034)*rim;
          base*=.77+.44*detail+.32*(grain-.5);
          float seam=1.-smoothstep(.0,.006,abs(P.y-.002));
          base=mix(base,vec3(.31,.244,.136),seam*(1.-smoothstep(.08,.141,P.z))*.46);
          if(tint.a>3.5){
            float ray=pow(abs(sin(348.*P.z-158.*P.y)),9.);
            base=base*.62+vec3(.066,.055,.027)*ray;
          }
        }
        vec3 sun=normalize(vec3(-.43,.86,.38));
        vec3 eye=normalize((vec4(0.,0.,1.,0.)*viewMatrix).xyz);
        vec3 halfVec=normalize(eye+sun);
        float spec=pow(max(0.,dot(n,halfVec)),39.);
        float sheen=pow(max(0.,1.-abs(dot(n,eye))),3.);
        vec3 c=base*(.39+.93*max(0.,dot(n,sun)))+vec3(.6,.83,.87)*(.22*spec*(.4+detail)+.073*sheen);
        gl_FragColor=vec4(c+flash*vec3(.5,.9,1.),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Group();
  let count = 0;
  // Compact each level independently; roll.w retains the shared spine row.
  const batches = mutations.map(({ level }) => {
    const capacity = eels.filter((e) => e.mutation.level === level).length;
    const roll = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 4),
      4,
    ).setUsage(T.DynamicDrawUsage);
    const near = eelSkin(true, level),
      far = eelSkin(false, level);
    const breath = new T.InstancedBufferAttribute(
      new Float32Array(capacity),
      1,
    ).setUsage(T.DynamicDrawUsage);
    near.setAttribute("breath", breath);
    far.setAttribute("breath", breath);
    near.setAttribute("roll", roll);
    far.setAttribute("roll", roll);
    const batch = new T.InstancedMesh(near, material, capacity);
    batch.frustumCulled = false;
    mesh.add(batch);
    return { batch, near, far, roll, breath };
  });
  const p = new T.Vector3();
  function update(
    time: number,
    fx: boolean,
    camera: T.OrthographicCamera,
    stars?: EnemyDazeFx,
  ) {
    material.uniforms.time.value = time;
    for (const { batch, near, far } of batches) {
      batch.geometry = camera.zoom > 3 ? near : far;
      batch.count = 0;
    }
    let row = 0;
    for (const e of eels) {
      if (!e.hp) continue;
      const angle = bank(e, time);
      const weight = stunWeight(e.daze, time);
      if (stars && weight) {
        swim(e, time, 0.14, p);
        p.y += 0.076 * e.mutation.size;
        stars.recordAt(
          p,
          "razoreel",
          time - e.daze.start,
          0.2 * e.mutation.size,
          e.phase,
          weight,
        );
      }
      const { roll, batch, breath } = batches[e.mutation.level - 1];
      breath.setX(batch.count, e.phase);
      roll.setXYZW(
        batch.count++,
        Math.cos(angle),
        Math.sin(angle),
        e.mutation.size,
        row,
      );
      for (let i = 0; i < segments; i++) {
        swim(e, time, i / (segments - 1), p);
        const k = (row * segments + i) * 4;
        p.toArray(data, k);
        data[k + 3] = fx ? Math.max(0, 0.3 - (time - e.hit) * 6) : 0;
      }
      row++;
    }
    count = row;
    for (const { roll, breath } of batches)
      roll.needsUpdate = breath.needsUpdate = true;
    spine.needsUpdate = true;
  }
  return {
    mesh,
    update,
    get count() {
      return count;
    },
  };
}
