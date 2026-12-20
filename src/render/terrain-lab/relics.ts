import { currentGLSL } from "./habitat-flow.js";
import * as T from "three";
import { Relic, Skin, type XYZ } from "./relic-geometry.js";
import { litter } from "./relic-litter.js";
import { boat, cargo, whale } from "./relic-wrecks.js";
import type { Field } from "./surface.js";

type Site = {
  label: string;
  kind: "boat" | "cargo" | "whale" | "litter" | "dinghy" | "cycle";
  x: number;
  z: number;
  scale: number;
  yaw: number;
  half: number;
  tilt: number;
  side: number;
  colonies: number;
};
export const sites: Site[] = [
  {
    label: "Pesqueiro",
    kind: "boat",
    side: 0.079,
    x: 6.94,
    z: 10.87,
    scale: 0.226,
    yaw: -0.135,
    half: 1.34,
    tilt: 0.616,
    colonies: 215,
  },
  {
    label: "Carga",
    kind: "cargo",
    side: 0.49,
    x: 18.84,
    z: 4.85,
    scale: 0.216,
    yaw: 0.51,
    half: 1.22,
    tilt: 0.57,
    colonies: 190,
  },
  {
    label: "Ossada",
    kind: "whale",
    side: 0.42,
    x: 12.89,
    z: 9.64,
    scale: 0.224,
    yaw: 0.34,
    half: 1.73,
    tilt: 0.88,
    colonies: 156,
  },
  {
    label: "Bicicleta",
    kind: "litter",
    side: 0.42,
    x: 2.41,
    z: 5.94,
    scale: 0.374,
    yaw: -0.11,
    half: 0.868,
    tilt: 0.47,
    colonies: 95,
  },
  {
    label: "Bote",
    kind: "dinghy",
    side: 0.42,
    x: 18.23,
    z: 12.26,
    scale: 0.151,
    yaw: 0.36,
    half: 0.89,
    tilt: 0.72,
    colonies: 112,
  },
  {
    label: "Sucata",
    kind: "cycle",
    side: -0.18,
    x: 2.73,
    z: 2.26,
    scale: 0.315,
    yaw: 0.12,
    half: 0.57,
    tilt: 0.91,
    colonies: 42,
  },
];

function model(site: Site, seed: number) {
  const m = new Relic(seed);
  switch (site.kind) {
    case "boat":
      m.at([-0.32, -0.242, 0], [0.137, 0, 0.014], 1, () => boat(m));
      break;
    case "dinghy":
      m.at([-0.32, -0.285, 0], [-0.25, 0, -0.034], 1, () => boat(m, true));
      break;
    case "whale":
      whale(m);
      break;
    case "cargo":
      cargo(m);
      break;
    default:
      litter(m, site.kind === "cycle");
  }
  m.colonize(
    site.colonies,
    site.kind === "litter" || site.kind === "cycle" ? 0.88 : 1.92,
  );
  return m.geometry();
}

// The map-scale batch only carries silhouettes. Small hardware, polyps and
// spokes become visible as the camera approaches a single patch of bottom.
function silhouette(m: Relic, kind: Site["kind"]) {
  if (kind === "cargo") {
    m.at([-0.61, 1, 0.907], [0.081, 0.14, -0.067], 1, () =>
      m.box([0, 0, 0], [6, 2.5, 2.42], 0x944426),
    );
    m.at([0.87, 1.3, -1.846], [-0.21, -0.26, 0.121], 1, () =>
      m.box([0, 0, 0], [6, 2.5, 2.42], 0x366b65),
    );
    return;
  }
  if (kind === "whale") {
    const bone = 0xcebb90;
    m.tube(
      [
        [-6.63, 0.1, -0.268],
        [-3.33, 0.443, 0.98],
        [-1.28, 0.343, 0.34],
        [1.25, 0.21, 0],
        [5.4, 0.1, 0.98],
      ],
      [0.12, 0.63, 0.27, 0.25, 0.09],
      bone,
      Skin.Bone,
    );
    for (let i = 0; i < 10; i++) {
      const x = -2.33 + i * 0.395,
        z = 0.057 * (x - 1.3) ** 2;
      for (const s of [-1, 1])
        m.tube(
          [
            [x, 0.25, z],
            [x + 0.25, 0.973, z + s * 1.31],
            [x + 0.3, 1.45, z + s * 0.74],
          ],
          0.072,
          bone,
          Skin.Bone,
          4,
        );
    }
    return;
  }
  if (kind === "boat" || kind === "dinghy") {
    const big = kind === "boat";
    for (const s of [-1, 1]) {
      m.tube(
        [
          [-4.2, 0.97, 1.16 * s],
          [-1, 1.03, 1.37 * s],
          [1.48, 1.12, 1.24 * s],
          [4.61, 1.91, 0],
        ],
        0.163,
        0x735539,
      );
      m.grid(
        3,
        1,
        (u, v) => [
          [-4.2, -1, 1.48, 4.61][u * 3],
          v * (0.98 + u ** 3),
          s * (0.68 + 0.59 * v) * (1 - u ** 6),
        ],
        big ? 0x366a66 : 0x755037,
      );
    }
    m.box([-0.96, 0.529, 0], [6.51, 0.976, 2.16], 0x6c4c36);
    if (big) {
      m.box([0.08, 1.73, 0], [2.4, 1.9, 2.02], 0xc0aa7d);
      m.box([0.08, 2.26, 0], [2.47, 0.48, 2.09], 0x203631);
      m.tube(
        [
          [0.8, 2.5, 0],
          [1, 4.53, 0],
        ],
        0.08,
        0x582d1d,
      );
    }
    return;
  }
  const center = kind === "cycle" ? 0 : -0.74;
  for (const x of [-0.56, 0.56])
    m.tube(
      Array.from({ length: 10 }, (_, i): XYZ => [
        center + x + 0.34 * Math.cos(0.6283 * i),
        0.32 + 0.31 * Math.sin(0.6283 * i),
        0.1,
      ]),
      0.04,
      0x252824,
      Skin.Rubber,
      4,
      true,
    );
  m.tube(
    [
      [center - 0.56, 0.32, 0.1],
      [center - 0.2, 0.82, 0.1],
      [center + 0.401, 0.76, 0.1],
      [center + 0.56, 0.32, 0.1],
    ],
    0.038,
    0x805639,
  );
  if (kind === "litter") {
    m.tube(
      [
        [0.44, 0, -0.4],
        [0.4, 0.83, -0.4],
      ],
      [0.26, 0.31],
      0xb6c7c4,
      Skin.Zinc,
      9,
    );
    m.oval([0.62, 0.26, 0.21], [0.31, 0.32, 0.3], 0x1c1f22, Skin.Plastic, 6);
    m.tube(
      [
        [1.2, 0.21, 0.24],
        [0.88, 0.21, 0.84],
      ],
      0.25,
      0xb6c7c4,
      Skin.Zinc,
      8,
    );
  }
}

function material(ratio: number) {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 color;
      attribute vec2 finish;
      ${currentGLSL}
      varying vec3 P,N,C,W;
      varying float kind;
      void main(){
        vec3 p=position;
        vec3 world=(modelMatrix*vec4(p,1.)).xyz;
        vec2 flow=vec2(0.);
        if(finish.y>0.){
          vec2 cell=world.xz/vec2(1.,${ratio.toFixed(8)});
          flow=currentAt(cell,.18,0.).xy*finish.y*.74*length(modelMatrix[0].xyz);
        }
        P=position; C=color; kind=finish.x;
        N=normalMatrix*normal;
        world.xz+=flow;
        W=(viewMatrix*vec4(world,1.)).xyz;
        gl_Position=projectionMatrix*vec4(W,1.);
      }`,
    fragmentShader: `
      varying vec3 P,N,C,W;
      varying float kind;
      float hash(vec3 p){
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise3(vec3 p){
        vec3 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        vec2 s=vec2(0.,1.);
        return mix(mix(mix(hash(i),hash(i+s.yxx),u.x),mix(hash(i+s.xyx),hash(i+s.yyx),u.x),u.y),
          mix(mix(hash(i+s.xxy),hash(i+s.yxy),u.x),mix(hash(i+s.xyy),hash(i+1.),u.x),u.y),u.z);
      }
      void main(){
        vec3 f=normalize(cross(dFdx(W),dFdy(W)));
        vec3 n=normalize(N);
        if(dot(f,n)<0.)n=-n;
        n=normalize(mix(f,n,smoothstep(.82,.99,dot(f,n))));
        float stain=noise3(P*3.85), grit=noise3(P*48.), fine=noise3(P*166.);
        float micro=smoothstep(.0,.014,length(fwidth(P)));
        float fleck=(grit-.5)*.46+(fine-.5)*(.28-.2*micro);
        float moss=smoothstep(.57,.814,stain+fleck+.1*noise3(P*16.));
        float pit=noise3(P*vec3(9.,1.8,9.))+.48*fleck;
        vec3 c=C;
        float gloss=.092,expn=20.;
        if(kind<1.5 || abs(kind-7.)<.2){
          float corrosion=kind<.5?.58:kind<1.5?.738:.37;
          float rust=smoothstep(corrosion-.065,corrosion+.05,pit+fleck*.53);
          c=mix(c, mix(vec3(.085,.026,.012),vec3(.46,.156,.038),grit), rust);
          if(kind>.5 && kind<1.5)gloss=.55*(1.-rust);
        }else if(abs(kind-4.)<.2){
          c*=.67+.57*noise3(P*vec3(3.,57.,28.));
        }else if(abs(kind-6.)<.2 || kind>7.5){
          gloss=.34;expn=56.;moss*=.28;
        }else if(abs(kind-5.)<.2)moss=0.;
        else if(abs(kind-3.)<.2)moss*=.67;
        c=mix(c,mix(vec3(.027,.073,.041),vec3(.165,.235,.052),grit),moss*.93);
        c*=.86+fleck+.19*stain;
        vec3 light=mat3(viewMatrix)*normalize(vec3(-.61,1.,.21));
        vec3 sun=normalize(light+vec3(0.,0.,1.));
        vec3 sky=mat3(viewMatrix)*vec3(0.,1.,0.);
        float diff=max(0.,dot(n,light)+fleck*.21);
        float edge=pow(clamp(1.-abs(n.z),0.,1.),3.);
        float spec=pow(clamp(dot(n,sun)+fleck*.047,0.,1.),expn);
        float ao=mix(.43,1.,smoothstep(-.025,.294,P.y));
        vec3 tone=c*(vec3(.27,.37,.397)+.26*dot(n,sky)+.85*diff);
        tone+=vec3(.67,.91,1.)*((spec+.34*edge)*gloss*(1.-moss)+.023*edge);
        gl_FragColor=vec4(tone*ao+vec3(.003,.012,.016),1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function relics(
  field: Field,
  seed: number,
  height: (x: number, z: number) => number,
  shade: (x: number, z: number, r: number) => void,
) {
  const ratio = field.w / field.h,
    shared = material(ratio),
    far = new Relic(seed);
  const detailed = sites.map((site, i) => {
    const { x, z, scale, yaw, kind } = site;
    const y = height(x, z);
    const geo = model(site, seed + 701 * i);
    const mesh = new T.Mesh(geo, shared);
    mesh.name = "relic-" + kind;
    mesh.position.set(x, y, z);
    mesh.matrixAutoUpdate = false;
    mesh.matrix
      .makeScale(1, 1, 1 / ratio)
      .multiply(new T.Matrix4().makeRotationY(yaw))
      .scale(new T.Vector3().setScalar(scale))
      .setPosition(x, y, z);
    // Loose bones follow the sand independently along the skeleton.
    if (kind === "whale") {
      const p = geo.getAttribute("position"),
        v = new T.Vector3();
      for (let j = 0; j < p.count; j++) {
        v.fromBufferAttribute(p, j).applyMatrix4(mesh.matrix);
        p.setY(j, p.getY(j) + (height(v.x, v.z) - y) / scale - 0.074);
      }
      geo.computeVertexNormals();
    }
    const start = far.xyz.length;
    far.basis.copy(mesh.matrix);
    silhouette(far, kind);
    const end = far.xyz.length;
    mesh.visible = false;
    if (kind === "litter" || kind === "cycle") {
      const roots =
        kind === "litter"
          ? [
              [-1.26, 0.07],
              [-0.2, 0.29],
              [0.6, 0.08],
              [1.16, 0.48],
              [0.23, 0.71],
              [1.5, -0.41],
            ]
          : [
              [-0.5, 0.23],
              [0.53, 0.14],
              [0.96, -0.46],
              [-0.88, 0.61],
            ];
      for (const [u, v] of roots) {
        const q = new T.Vector3(u, 0, v).applyMatrix4(mesh.matrix);
        shade(q.x, q.z, 0.254 * scale);
      }
    }
    const radius =
      site.half * (kind === "cargo" ? 0.389 : kind === "boat" ? 0.342 : 0.268);
    for (let j = -2; j <= 2; j++) {
      const u = j * site.half * 0.241;
      shade(
        x + u * Math.cos(yaw),
        z - (u * Math.sin(yaw)) / ratio,
        radius * (1 - 0.055 * j * j),
      );
    }
    return { mesh, start, end };
  });
  const distant = new T.Mesh(far.geometry(), shared);
  distant.name = "relics-distant";
  const pos = distant.geometry.getAttribute("position") as T.BufferAttribute;
  function update(camera: T.OrthographicCamera, time: number, lifted: boolean) {
    shared.uniforms.time.value = time;
    const near = camera.projectionMatrix.elements[5] > 0.173;
    distant.visible = !near;
    for (let i = 0; i < detailed.length; i++) {
      const { mesh, start, end } = detailed[i];
      mesh.visible = near;
      if (!lifted) continue;
      const { x, z } = sites[i],
        y = height(x, z),
        dy = y - mesh.position.y;
      if (!dy) continue;
      mesh.position.y = mesh.matrix.elements[13] = y;
      mesh.matrixWorldNeedsUpdate = true;
      for (let j = start / 3; j < end / 3; j++) pos.setY(j, pos.getY(j) + dy);
      pos.needsUpdate = true;
    }
  }
  return { meshes: [distant, ...detailed.map((d) => d.mesh)], update };
}
