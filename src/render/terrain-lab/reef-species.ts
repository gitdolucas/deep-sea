import * as T from "three";
import { currentGLSL, tentacleGLSL } from "./habitat-flow.js";
import { reliefGLSL, rockGLSL, type ReliefUniforms } from "./surface-relief.js";
import { randomSequence } from "./surface.js";

const tau = Math.PI * 2;
type Ring = [
  x: number,
  y: number,
  z: number,
  radius: number,
  color: number,
  joint?: number,
  phase?: number,
];

// Each profile is swept from root to tip. The final rings can turn back
// inside the sweep to model an open sponge with a recessed, dark interior.
class Colony {
  positions: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  joints: number[] = [];
  vertex(x: number, y: number, z: number, color: number, joint = 0, phase = 0) {
    this.joints.push(joint, phase);
    this.positions.push(x, y, z);
    this.colors.push(...new T.Color(color).toArray());
  }
  tube(path: Ring[], sides = 4, aspect = 1, angle = 0) {
    for (const [i, [x, y, z, r, c, joint, phase]] of path.entries()) {
      const first = this.positions.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides;
        const u = Math.cos(a) * r,
          v = Math.sin(a) * r * aspect;
        this.vertex(
          x + u * Math.cos(angle) - v * Math.sin(angle),
          y,
          z + u * Math.sin(angle) + v * Math.cos(angle),
          c,
          joint,
          phase,
        );
        if (i) {
          const b = first + j,
            d = first + ((j + 1) % sides);
          this.indices.push(b - sides, b, d, d, d - sides, b - sides);
        }
      }
    }
    const k = this.positions.length / 3 - sides;
    for (let j = 1; j < sides - 1; j++) this.indices.push(k, k + j + 1, k + j);
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    if (this.joints.some(Boolean))
      g.setAttribute("joint", new T.Float32BufferAttribute(this.joints, 2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }
}

export function staghorn() {
  const m = new Colony(),
    rand = randomSequence(103);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const r = i === 0 ? 0.08 : 0.39 + rand() * 0.23,
      h = 0.61 + rand() * 0.38;
    m.tube([
      [0, -0.08, 0, 0.11, 0x673a36],
      [x * r * 0.96, h * 0.48, z * r * 0.96, 0.059, 0xff9878],
      [x * r, h * 0.95, z * r, 0.047, 0xffbc83],
      [x * r, h, z * r, 0.019, 0xfff5bf],
    ]);
    for (const side of [-1, 1]) {
      const t = side < 0 ? 0.33 : 0.46;
      const dx = x * r * t * 2,
        dz = z * r * t * 2;
      const bx = dx - z * 0.26 * side + x * 0.13,
        bz = dz + x * 0.26 * side + z * 0.13;
      const y = h * (t + 0.32 + rand() * 0.23);
      m.tube(
        [
          [dx, t * h, dz, 0.055, 0xe57c56],
          [bx, y - 0.12, bz, 0.036, 0xffab78],
          [bx + 0.025 * x, y, bz + 0.025 * z, 0.019, 0xffffcc],
        ],
        3,
      );
    }
  }
  return m.geometry();
}

export function fireCoral() {
  const m = new Colony();
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const r = i === 0 ? 0.06 : 0.36,
      h = 0.73 + 0.24 * Math.sin(i * 4.7);
    m.tube(
      [
        [0, -0.12, 0, 0.15, 0x8d3b15],
        [x * r * 0.82, h * 0.46, z * r * 0.82, 0.27, 0xf37821],
        [x * r, h * 0.9, z * r, 0.22, 0xffc02d],
        [x * r * 1.12, h, z * r * 1.12, 0.135, 0xfff197],
      ],
      6,
      0.23,
      a + 1.36,
    );
  }
  return m.geometry();
}

export function sponge() {
  const m = new Colony();
  m.tube(
    [
      [0, -0.1, 0, 0.73, 0x4a1b39],
      [0.14, 0.54, 0.04, 0.89, 0xc84777],
      [0.36, 0.95, 0.07, 1, 0xff9654],
      [0.37, 1, 0.08, 0.68, 0xffcf83],
      [0.27, 0.76, 0.06, 0.58, 0x631637],
      [0.15, 0.36, 0, 0.33, 0x150b1f],
    ],
    8,
  );
  return m.geometry();
}

export function anemone() {
  const m = new Colony();
  m.tube(
    [
      [0, -0.15, 0, 0.27, 0x5a1541],
      [0, 0.29, 0, 0.5, 0xcd366f],
      [0, 0.34, 0, 0.14, 0xffad8d],
    ],
    9,
  );
  for (let i = 0; i < 21; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const d = 0.62 * Math.sqrt((i + 1) / 21),
      h = 0.72 + 0.15 * Math.cos(a * 3) + 0.18 * (1 - d);
    const tentacle: Ring[] = [];
    // Sample the curved shaft more closely at its rounded, luminous tip.
    const sections = [
      [0, 0.069, 0xa82e65],
      [0.19, 0.058, 0xc62e61],
      [0.4, 0.05, 0xdb3862],
      [0.61, 0.044, 0xfb588c],
      [0.79, 0.043, 0xff85a6],
      [0.92, 0.059, 0xffb4ce],
      [1, 0.021, 0xfff6d7],
    ];
    for (const [u, r, color] of sections) {
      const radius = d * (0.56 + 0.46 * u + 0.34 * Math.sin(Math.PI * u));
      tentacle.push([
        x * radius + 0.08 * u,
        0.23 + (h - 0.23) * u,
        z * radius,
        r,
        color,
        u,
        a,
      ]);
    }
    m.tube(tentacle);
  }
  return m.geometry();
}

export function tubeWorm() {
  const m = new Colony();
  m.tube(
    [
      [0, -0.07, 0, 0.069, 0x91605b],
      [0.11, 0.38, 0.035, 0.052, 0xc5ab95],
      [0.14, 0.77, 0.018, 0.047, 0xfff6d7],
      [0.14, 0.8, 0.02, 0.055, 0xffffff],
    ],
    4,
  );
  m.tube(
    [
      [0.14, 0.79, 0.02, 0.03, 0x85152d],
      [0.15, 0.93, 0.04, 0.086, 0xfe2635],
      [0.21, 1, 0.04, 0.03, 0xff6252],
    ],
    4,
    0.56,
  );
  return m.geometry();
}

export function giantKelp() {
  const m = new Colony();
  const stem: Ring[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = 0.094 * Math.sin(t * 6) + t * 0.15,
      z = 0.075 * Math.sin(t * 8);
    stem.push([x, t - 0.04, z, 0.024 - 0.011 * t, 0x8a9635, t]);
    if (!i) continue;
    // Air bladder at the junction of each blade and stipe.
    if (i % 2)
      m.tube(
        [
          [x, t - 0.057, z, 0.014, 0x635814, t],
          [x, t - 0.036, z, 0.033, 0xffcd46, t],
          [x, t - 0.009, z, 0.008, 0xc1a43b, t],
        ],
        3,
      );
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a);
    const length = 0.19 + 0.2 * Math.sin(t * 2.6);
    const k = m.positions.length / 3;
    for (let j = 0; j <= 4; j++) {
      const u = j / 4,
        width = 0.006 + 0.071 * Math.sin(u * 2.99);
      for (const side of [-1, 1]) {
        const twist = side * width;
        m.vertex(
          x + dx * length * u - dz * twist,
          t -
            0.04 +
            0.082 * u +
            0.032 * u * Math.sin(u * 5 + i * 0.46) +
            twist * 0.36,
          z + dz * length * u + dx * twist,
          j === 0 ? 0x7d8021 : j === 4 ? 0xe9cf55 : 0xacc337,
          t,
          u,
        );
      }
      if (j) {
        const p = k + j * 2;
        m.indices.push(p - 2, p - 1, p, p, p - 1, p + 1);
      }
    }
  }
  m.tube(stem, 3);
  return m.geometry();
}

// Instance color selects the palette. Per-vertex colors describe the growing
// tips, shaded bases and hollow interiors. All species share the seabed tile.
export function speciesMaterial(
  detail: T.Texture,
  kind: "sponge" | "rock" | "brain" | "tissue" | "kelp" | "soft" | "anemone",
  relief: ReliefUniforms,
) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: kind !== "rock" && kind !== "brain",
    uniforms: { ...relief, detail: { value: detail }, time: { value: 0 } },
    defines: { [kind.toUpperCase()]: 1 },
    vertexShader: `
      #if defined(KELP) || defined(ANEMONE)
        ${currentGLSL}
        attribute vec2 joint;
        attribute float pressure;
        #ifdef ANEMONE
          ${tentacleGLSL}
        #endif
      #else
        uniform float time;
      #endif
      varying vec3 local,tint,N,metric;
      void main(){
        vec3 pos=position;
        #if defined(BRAIN) || (defined(ROCK) && defined(USE_INSTANCING))
          float fold=sin(pos.x*6.+pos.z*2.)*cos(pos.z*7.+pos.y*3.);
          pos*=1.+.11*fold+.042*cos(pos.y*11.+pos.z*6.);
          #ifdef ROCK
            pos.y=min(pos.y,.77+.21*pos.x+.074*fold);
            pos.x+=.17*pos.y;
          #endif
        #endif
        #ifdef USE_INSTANCING
          mat4 placement=instanceMatrix;
          tint=instanceColor;
        #else
          // The burrow arches are baked together in terrain coordinates.
          mat4 placement=mat4(1.);
          tint=vec3(1.);
        #endif
        vec4 p=placement*vec4(pos,1.);
        local=position;
        #ifdef USE_COLOR
          tint*=color;
        #endif
        #ifdef KELP
          // The bladder, stipe ring and leaf base share a joint. Increasing
          // lag up the stipe lets the fronds trail the moving water.
          vec3 root=instanceMatrix[3].xyz;
          float t=joint.x, u=joint.y;
          float phase=dot(root.xz,vec2(5.1,-2.6));
          float lag=.15+t*.42+.08*sin(phase);
          vec3 flow=currentAt(root.xz,lag,pressure);
          float rise=max(0.,t-.04)*length(instanceMatrix[1].xyz);
          vec3 stem=vec3(0.,rise,0.);
          p.xyz+=sweep(stem,t,flow.xy*(.53+.055*cos(phase)))-stem;
          float flutter=sin(time*2.72+phase+10.*t-3.*u);
          p.xz+=u*u*(flow.xy*.103+vec2(-flow.y,flow.x)*(.046*flutter));
          p.y+=u*u*(.048*flutter-.065*pressure);
          tint*=1.+.14*t*(flow.z-1.);
        #elif defined(ANEMONE)
          p.xyz=tentacle(p.xyz,instanceMatrix[3].xyz,joint,pressure);
        #elif defined(SOFT)
          float phase=dot(instanceMatrix[3].xz,vec2(2.,1.3))+time*1.46;
          p.xz+=smoothstep(.32,1.,position.y)*vec2(.032*sin(phase+p.z*8.),.019*cos(phase+p.x*9.));
        #endif
        metric=(modelMatrix*p).xyz;
        mat3 basis=mat3(modelMatrix*placement);
        vec3 scale2=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
        N=normalize(basis*(normal/scale2));
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 local,tint,N,metric;
      uniform sampler2D detail;
      #ifdef ROCK
        ${reliefGLSL}
        ${rockGLSL}
      #endif
      // Quarter circles join continuously across tile edges. Warp the grid
      // before choosing turns to form connected, wandering brain coral valleys.
      float maze(vec2 p){
        p+=.17*sin(p.yx*2.1)+.13*sin(p*1.84+p.yx*.71);
        vec2 cell=floor(p);
        vec2 q=fract(p);
        if(fract(sin(dot(cell,vec2(51.4,23.1)))*1517.92)<.5)q.x=1.-q.x;
        return abs(min(length(q),length(1.-q))-.5);
      }
      void main(){
        vec2 uv=vec2(local.x+.58*local.z,local.y-.49*local.z);
        vec4 tex=texture2D(detail,uv*.49);
        vec3 n=normalize(N);
        #if defined(KELP) || defined(ANEMONE)
          vec3 face=normalize(cross(dFdx(metric),dFdy(metric)));
          n=normalize(mix(n,gl_FrontFacing?face:-face,.64));
        #endif
        vec3 sun=normalize(vec3(-.65,.89,.42));
        vec3 paint=tint;
        float fill=.32;
        #ifdef BRAIN
          vec2 q=local.xz/(1.15+max(0.,local.y))*7.8;
          float d=maze(q);
          float ridges=smoothstep(.009,.15,d)*(1.-.47*smoothstep(.16,.41,d));
          float septa=sin(44.*q.x+3.2*sin(31.*q.y));
          float sharp=1.-smoothstep(.36,1.07,length(fwidth(q)));
          float bevel=clamp((dFdx(ridges)-dFdy(ridges))*.8,-.32,.38);
          paint*=mix(vec3(.64),mix(vec3(.045,.09,.08),vec3(1.18,1.06,.74),ridges)+bevel,sharp);
          paint*=.66+.4*max(0.,local.y)+.19*tex.a+.13*septa*sharp;
        #elif defined(SPONGE)
          float a=atan(local.z,local.x+.0001);
          vec2 poresUV=vec2(a/6.283185,local.y*.76);
          vec4 pits=texture2D(detail,poresUV);
          paint*=(.27+.94*smoothstep(.27,.61,pits.r))*(.74+.26*pits.g+.21*pits.a);
          paint*=.44+.68*local.y+.085*sin(a*19.+3.*tex.r);
        #elif defined(ROCK)
          vec3 weights=n*n;
          weights*=weights;
          weights/=dot(weights,vec3(1.));
          vec3 coord=metric*vec3(.31,.49,.31);
          vec4 cracks=texture2D(detail,coord.xz)*weights.y
                     +texture2D(detail,coord.zy)*weights.x
                     +texture2D(detail,coord.xy)*weights.z;
          paint*=.32+.87*smoothstep(.25,.66,cracks.r)+.32*tex.a;
          paint*=.39+.5*max(local.y,0.)+.49*cracks.r;
          vec3 fine=coord*3.66+.029*cracks.r;
          vec3 offset=rockNormalOffset(metric,n,coord,weights,.029);
          offset+=.61*rockNormalOffset(metric,n,fine,weights,.005);
          n=normalize(n+offset);
          paint*=.35+.84*cracks.r+.38*cracks.a;
        #elif defined(KELP)
          float veins=.5+.5*cos(121.*local.y+13.*sin(5.*local.x+3.*local.z));
          paint*=(.38+.51*max(local.y,0.))*(.82+.31*veins);
          fill=.48;
        #else
          vec4 micro=texture2D(detail,uv*1.67);
          float pores=smoothstep(.28,.53,micro.r);
          paint*=.42+.71*pores+.29*(micro.g-micro.b);
          paint*=.62+.56*max(0.,local.y);
          #if defined(SOFT) || defined(ANEMONE)
            paint+=vec3(.32,.12,.08)*smoothstep(.81,.96,local.y)*max(0.,tint.g-.16);
          #endif
        #endif
        float grains=.53+.59*tex.r+.27*tex.a+.48*(tex.b-tex.g);
        float light=fill+.68*max(0.,dot(n,sun));
        gl_FragColor=vec4(max(vec3(0.),paint*light*grains*vec3(.84,.97,1.)),1.);
        #include <colorspace_fragment>
      }`,
  });
}
