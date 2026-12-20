import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { MapDocument } from "../../game/map-types.js";
import type { Siege } from "./citadel-siege.js";
import type { Height } from "./shoal-paths.js";

const tau = Math.PI * 2;
const gasket = 0x101d29,
  hull = 0x354957,
  steel = 0x647d8e,
  nickel = 0xa9c0c5,
  copper = 0xbf6536,
  paint = 0xf37621,
  lamp = 0xffad39,
  gold = 0xffc851,
  ice = 0x29ebff;
function forge() {
  const parts: T.BufferGeometry[] = [];
  let yaw = 0,
    x = 0,
    z = 0;
  function add(g: T.BufferGeometry, c: number) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute("uv");
    g.rotateY(yaw).translate(x, 0, z);
    const rgb = new T.Color(c);
    const n = g.getAttribute("position").count;
    const a = new T.BufferAttribute(new Float32Array(n * 4), 4);
    const finish =
      c === ice
        ? 3
        : c === lamp || c === gold
          ? 2
          : c === gasket
            ? 0.08
            : c === paint
              ? 0.17
              : c === copper
                ? 0.64
                : 0.49;
    for (let i = 0; i < n; i++) a.setXYZW(i, rgb.r, rgb.g, rgb.b, finish);
    g.setAttribute("alloy", a);
    parts.push(g);
  }
  function box(
    w: number,
    h: number,
    d: number,
    c: number,
    u: number,
    y: number,
    v: number,
    angle = 0,
    bevel = 0,
  ) {
    const shape = bevel
      ? new RoundedBoxGeometry(w, h, d, 1, bevel)
      : new T.BoxGeometry(w, h, d);
    add(shape.translate(u, y, v).rotateY(angle), c);
  }
  function drum(y: number, r: number, h: number, c: number, top = r, n = 32) {
    add(new T.CylinderGeometry(top, r, h, n).translate(0, y, 0), c);
  }
  function bolts(y: number, r: number, count: number, w: number, c = nickel) {
    for (let j = 0; j < count; j++)
      add(
        new T.CylinderGeometry(w, w, w * 0.85, 6)
          .translate(0, y, r)
          .rotateY((j * tau) / count),
        c,
      );
  }
  function tube(coords: number[][], r: number, c: number) {
    const path = new T.CatmullRomCurve3(
      coords.map(([u, y, v]) => new T.Vector3(u, y, v)),
    );
    add(new T.TubeGeometry(path, coords.length * 3, r, 8, false), c);
  }

  // Nine individually seated foundation plates with an inset drainage seam.
  for (x = -1; x <= 1; x++)
    for (z = -1; z <= 1; z++) {
      box(0.99, 0.36, 0.99, gasket, 0, -0.125, 0, 0, 0.044);
      box(0.985, 0.125, 0.985, steel, 0, 0.058, 0, 0, 0.032);
      box(0.9, 0.034, 0.9, hull, 0, 0.125, 0, 0, 0.012);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          add(
            new T.CylinderGeometry(0.021, 0.025, 0.025, 6).translate(
              a * 0.412,
              0.146,
              b * 0.412,
            ),
            nickel,
          );
      if (!x || !z) continue;
      // Four pressure vessels. Ribbed shells, clamping bands and access lids.
      drum(0.205, 0.457, 0.14, gasket, 0.425, 16);
      drum(0.282, 0.432, 0.053, nickel, 0.412);
      drum(0.65, 0.395, 0.72, hull);
      drum(0.38, 0.408, 0.088, paint);
      drum(0.431, 0.41, 0.015, copper);
      drum(0.805, 0.411, 0.045, gasket);
      drum(0.91, 0.392, 0.145, gasket);
      drum(0.996, 0.434, 0.054, steel, 0.427, 16);
      drum(1.055, 0.414, 0.068, hull, 0.354, 16);
      drum(1.09, 0.345, 0.023, nickel, 0.342, 16);
      drum(1.12, 0.322, 0.043, gasket, 0.314, 16);
      drum(1.146, 0.282, 0.02, paint, 0.28, 16);
      drum(1.174, 0.242, 0.057, steel, 0.215, 16);
      drum(1.205, 0.176, 0.012, hull, 0.17, 16);
      bolts(1.145, 0.303, 12, 0.018);
      for (let j = 0; j < 10; j++) {
        const a = (tau * j) / 10;
        box(0.065, 0.48, 0.057, steel, 0, 0.545, 0.394, a, 0.011);
        box(0.078, 0.165, 0.066, hull, 0, 0.896, 0.389, a);
        box(0.113, 0.043, 0.025, lamp, 0, 0.9, 0.389, a + tau / 20);
        box(0.071, 0.096, 0.042, nickel, 0, 1.01, 0.406, a);
        box(0.069, 0.044, 0.038, gasket, 0, 0.25, 0.448, a);
      }
      for (let j = -2; j <= 2; j++)
        box(
          0.212 - 0.02 * Math.abs(j),
          0.009,
          0.015,
          gasket,
          0,
          1.214,
          j * 0.043,
        );
    }

  x = z = 0;
  for (let k = 0; k < 4; k++) {
    yaw = (k * tau) / 4;
    box(1.4, 0.52, 0.65, hull, 0, 0.41, 1, 0, 0.062);
    box(1.45, 0.084, 0.69, gasket, 0, 0.209, 1);
    box(1.27, 0.085, 0.69, steel, 0, 0.695, 1, 0, 0.028);
    box(1.08, 0.08, 0.34, hull, 0, 0.758, 1, 0, 0.037);
    for (const side of [-1, 1]) {
      tube(
        [
          [0.8 * side, 0.78, 0.85],
          [0.56 * side, 0.805, 0.89],
          [0.4 * side, 0.914, 0.89],
          [0.29 * side, 1.04, 0.68],
          [0.26 * side, 1.065, 0.47],
        ],
        0.054,
        copper,
      );
      tube(
        [
          [0.82 * side, 0.52, 1.24],
          [0.62 * side, 0.62, 1.377],
          [0.482 * side, 0.562, 1.4],
          [0.465 * side, 0.248, 1.4],
          [0.41 * side, 0.167, 1.385],
        ],
        0.028,
        copper,
      );
      for (let j = 0; j < 4; j++)
        box(0.105, 0.027, 0.055, steel, 0.48 * side, 0.292 + j * 0.076, 1.34);
    }
    // Sealed iris and raised trident badge on each access lock.
    function lock(r: number, d: number, v: number, c: number, n = 24) {
      add(
        new T.CylinderGeometry(r, r, d, n)
          .rotateX(Math.PI / 2)
          .translate(0, 0.48, v),
        c,
      );
    }
    lock(0.416, 0.18, 1.314, steel, 12);
    lock(0.371, 0.081, 1.41, gasket);
    lock(0.338, 0.03, 1.451, copper);
    lock(0.321, 0.022, 1.45, hull);
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12;
      add(
        new T.BoxGeometry(0.055, 0.067, 0.063)
          .translate(0, 0.378, 0)
          .rotateZ(a)
          .translate(0, 0.48, 1.421),
        j % 3 === 0 ? paint : nickel,
      );
      add(
        new T.BoxGeometry(0.008, 0.27, 0.01)
          .translate(0, 0.177, 0)
          .rotateZ(a)
          .translate(0, 0.48, 1.461),
        gasket,
      );
    }
    const fork = 1.471;
    tube(
      [
        [0, 0.309, fork],
        [0, 0.65, fork],
      ],
      0.016,
      gold,
    );
    for (const s of [-1, 1]) {
      tube(
        [
          [0, 0.445, fork],
          [s * 0.09, 0.477, fork],
          [s * 0.111, 0.519, fork],
          [s * 0.111, 0.603, fork],
        ],
        0.014,
        gold,
      );
    }
    for (const s of [-1, 0, 1])
      add(
        new T.ConeGeometry(0.027, 0.096, 5).translate(
          s * 0.111,
          s ? 0.613 : 0.679,
          fork,
        ),
        gold,
      );
    for (let j = 0; j < 7; j++)
      box(0.036, 0.014, 0.218, gasket, (j - 3) * 0.058, 0.8, 1.016);
  }
  yaw = 0;
  // Dry dock, reactor tiers, exposed luminous coolant and six jaw clamps.
  drum(0.416, 0.813, 0.55, gasket, 0.79, 16);
  drum(0.757, 0.775, 0.18, steel, 0.726, 16);
  drum(0.932, 0.706, 0.22, hull, 0.686, 16);
  drum(1.07, 0.68, 0.072, paint, 0.675, 16);
  drum(1.148, 0.677, 0.089, steel, 0.606, 16);
  drum(1.24, 0.586, 0.105, gasket);
  drum(1.314, 0.554, 0.058, nickel, 0.54, 24);
  drum(1.37, 0.514, 0.062, ice);
  drum(1.424, 0.54, 0.052, hull, 0.52, 24);
  drum(1.455, 0.439, 0.023, ice);
  bolts(1.197, 0.63, 16, 0.025);
  for (let j = 0; j < 12; j++) {
    const a = (j * tau) / 12;
    box(0.221, 0.125, 0.045, gasket, 0, 0.94, 0.694, a, 0.018);
    box(0.17, 0.041, 0.028, lamp, 0, 0.938, 0.719, a);
    box(0.144, 0.041, 0.023, lamp, 0, 1.239, 0.578, a);
    if (j % 2) continue;
    box(0.147, 0.316, 0.202, steel, 0, 1.405, 0.495, a, 0.035);
    box(0.087, 0.199, 0.036, gasket, 0, 1.421, 0.594, a);
    box(0.061, 0.06, 0.02, paint, 0, 1.47, 0.615, a);
    box(0.073, 0.041, 0.123, nickel, 0, 1.562, 0.495, a);
  }
  // Each facet has its own normal, including the asymmetric crown.
  const jewel = new T.LatheGeometry(
    [
      [0.24, 1.42],
      [0.342, 1.612],
      [0.298, 2.03],
      [0.0, 2.318],
    ].map(([r, y]) => new T.Vector2(r, y)),
    7,
  ).toNonIndexed();
  jewel.computeVertexNormals();
  add(jewel, ice);
  return mergeGeometries(parts);
}

export function industrialCitadel(
  doc: MapDocument,
  height: Height,
  detail: T.Texture,
) {
  const [x, z] = doc.castle.position;
  const scale = doc.gridSize[0] / doc.gridSize[1];
  const origin = new T.Vector3(
    x + 1,
    height(x + 1, (z + 1) * scale),
    (z + 1) * scale,
  );
  const hits = Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, 0));
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { detail: { value: detail }, hits: { value: hits }, clock },
    vertexShader: `
      attribute vec4 alloy;
      varying vec3 p,n;
      varying vec4 metal;
      void main(){
        p=position; n=normal; metal=alloy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p,n;
      varying vec4 metal;
      uniform sampler2D detail;
      uniform float clock;
      uniform vec4 hits[8];
      void main(){
        vec3 N=normalize(n),V=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
        vec2 uv=p.xz+vec2(.55,1.02)*p.y;
        vec4 grain=texture2D(detail,uv*1.8);
        vec4 mottling=texture2D(detail,uv*.17);
        float scratches=texture2D(detail,vec2(uv.x*.54,uv.y*6.)).a;
        N=normalize(N+.056*(grain.gba-.5));
        vec3 L=normalize(vec3(-.62,.83,.42));
        float sun=max(dot(N,L),0.);
        float rim=pow(1.-clamp(dot(V,N),0.,1.),4.);
        vec3 R=reflect(-V,N);
        float spec=pow(max(0.,dot(R,L)),32.)+.63*pow(max(0.,dot(R,normalize(vec3(.85,.49,-.1)))),62.);
        float strip=pow(max(0.,1.-abs(R.y-.36)),16.);
        float wear=smoothstep(.64,.92,grain.a*.5+mottling.r*.35+.21*scratches);
        vec3 base=mix(metal.rgb,vec3(.28,.327,.35),wear*.48);
        float exposed=smoothstep(.18,.86,p.y);
        // Aged alloy with salt pits, darker seams and exposed brushed edges.
        float salt=smoothstep(.19,.61,mottling.a*.61 + scratches*.21+grain.r*.18);
        base*=.43+.76*salt;
        base=mix(base,vec3(.012,.085,.08),(.36-.32*exposed)*mottling.a);
        float ao=.27+.69*exposed;
        float tower=length(abs(p.xz)-vec2(1.));
        ao*=mix(.48,1.,smoothstep(.36,.69,tower)+0.)+.38*smoothstep(.22,.82,p.y)*step(tower,.465);
        ao*=.63+.37*smoothstep(.51,.97,length(p.xz)+p.y*.31);
        float pool=exp(-4.2*distance(p,vec3(0.,1.56,0.)));
        vec3 c=base*(.29+.04*N.y+.84*sun)*(.51+.39*grain.a+.58*mottling.a+.16*scratches);
        c+=metal.w*(vec3(.6,.86,1.)*(strip*.26+.29*rim+.14*max(0.,R.y)) + vec3(1.,.98,.91)*spec)*(.44+.83*grain.a);
        c=ao*c+vec3(.0,.44,.68)*pool*pool;
        if(metal.w>1.)c=metal.rgb*vec3(3.6,1.61,.64)*(.94+.06*sin(3.*clock+p.x));
        if(metal.w>2.) {
          vec3 face=normalize(n);
          float lum=.42+.33*face.x+.19*face.y+.21*face.z+.08*sin(clock*2.);
          float core=pow(max(0.,1.-abs(p.y-1.63)),4.);
          float facet=.5+.5*sin(7.*atan(p.x,p.z)+1.571);
          c=mix(vec3(.0,.031,.175),vec3(.04,1.37,1.64),lum*lum);
          c+=vec3(.05,.56,.81)*core+.65*pow(facet,18.)+rim*.35;
          c+=vec3(.59,.55,.27)*smoothstep(2.05,2.32,p.y);
        }
        for(int i=0;i<8;i++){
          vec3 d=p-hits[i].xyz;
          c+=vec3(2.4,.59,.12)*hits[i].w*hits[i].w*max(0.,1.-dot(d,d)*3.)/(1.+36.*dot(d,d));
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const group = new T.Group();
  group.position.copy(origin);
  group.scale.z = scale;
  const mesh = new T.Mesh(forge(), material);
  group.add(mesh);
  // One additive pass for the core halo, amber lamps and brief impact sparks.
  const coords: number[] = [],
    sizes: number[] = [],
    sectors: number[] = [];
  function dot(x: number, y: number, z: number, r: number, sector: number) {
    coords.push(x, y, z);
    sizes.push(r);
    sectors.push(sector);
  }
  dot(0, 1.87, 0, 1.43, -2);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      for (let j = 0; j < 10; j++) {
        const angle = ((j + 0.5) * tau) / 10;
        dot(
          a + 0.403 * Math.sin(angle),
          0.9,
          b + 0.403 * Math.cos(angle),
          0.22,
          -1,
        );
      }
    }
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 11; j++) {
      dot(
        0.24 * Math.sin(j * 2.4),
        0.17 + 0.26 * Math.cos(j * 3.3),
        0.24 * Math.cos(j * 2.4),
        0.03 + 0.016 * (j % 3),
        i,
      );
    }
  const points = new T.BufferGeometry();
  points.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  points.setAttribute("radius", new T.Float32BufferAttribute(sizes, 1));
  points.setAttribute("sector", new T.Float32BufferAttribute(sectors, 1));
  const fx = new T.Points(
    points,
    new T.ShaderMaterial({
      uniforms: { hits: { value: hits }, resolution: { value: 1 } },
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      vertexShader: `
      uniform vec4 hits[8];
      uniform float resolution;
      attribute float radius,sector;
      varying vec3 tint;
      void main(){
        vec3 p=position;
        tint=sector< -1.?vec3(.015,.5,.82):vec3(1.,.38,.045);
        if(sector>=0.){
          vec4 hit=hits[int(sector)];
          float t=1.-hit.w;
          p=hit.xyz+position*t;
          p.xz+=sign(hit.xz)*step(vec2(1.48),abs(hit.xz))*.15*t;
          p.y+=.42*t*(1.-t);
          tint=vec3(1.5,.74,.18)*hit.w;
        }
        vec4 view=modelViewMatrix*vec4(p,1.);
        if(sector< -1.)view.z+=.355;
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(radius*resolution*projectionMatrix[1][1]*.5,1.,384.);
      }`,
      fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float mask=max(0.,1.-length(p));
        gl_FragColor=vec4(tint,mask*mask);
      }`,
    }),
  );
  fx.onBeforeRender = (renderer) => {
    fx.material.uniforms.resolution.value = renderer.domElement.height;
  };
  fx.frustumCulled = false;
  group.add(fx);
  function update(time: number, siege: Siege | undefined, effects: boolean) {
    fx.visible = effects;
    clock.value = time;
    hits.forEach((hit, i) => {
      const c = siege?.cells[i];
      if (!c) {
        hit.w = 0;
        return;
      }
      hit.set(
        c.impactX - origin.x,
        c.impactY,
        c.impactZ / scale - z - 1,
        Math.max(0, 1 - (time - c.last) * 3.2),
      );
    });
  }
  return { group, update };
}
