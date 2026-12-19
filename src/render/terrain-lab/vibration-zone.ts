import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { VIBRATION_PULSE } from "../../game/combat-balance.js";
import {
  vibrationArrivalSec,
  vibrationTerrainInRange,
} from "../../game/vibration-pulses.js";
import type { MapDocument } from "../../game/map-types.js";
import type { Height } from "./shoal-paths.js";
import { fullPress, pressLevels, type PressLevel } from "./seismic-levels.js";
import { foot, stroke } from "./seismic-bed.js";
import { randomSequence } from "./surface.js";

const tau = 2 * Math.PI;

// Bake each independently moving section once, including all four posts.
export function vibrationZone(
  doc: MapDocument,
  height: Height,
  site: typeof foot = foot,
) {
  const scaleZ = doc.gridSize[0] / doc.gridSize[1];
  const group = new T.Group();
  group.position.set(
    site[0],
    height(site[0], site[1] * scaleZ) + 0.071,
    site[1] * scaleZ,
  );
  const iron = 0x152334,
    steel = 0x597085,
    chrome = 0xb5c9cd,
    bronze = 0xbb6427,
    enamel = 0xf5a22b,
    light = 0xffb733,
    seal = 0x091526;
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    shininess: 50,
    specular: 0x7a878b,
  });
  const parts: T.BufferGeometry[] = [];
  const litBands: { attr: T.BufferAttribute; first: number; end: number }[] =
    [];
  const bands: number[] = [];
  let vertices = 0;
  function add(g: T.BufferGeometry, color: number) {
    const tint = new T.Color(color);

    const n = g.attributes.position.count;
    if (color === light) bands.push(vertices, vertices + n);
    vertices += n;
    const a = new T.BufferAttribute(new Float32Array(n * 3), 3);
    // Bake narrow, reflected bands of light into the machined steel.
    const normals = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      const stripe = normals.getX(i) * 0.92 + normals.getZ(i) * 0.39;
      const shine =
        color === chrome
          ? 0.55 +
            0.95 * Math.pow(Math.abs(stripe), 10) +
            0.45 * Math.pow(Math.max(0, 1 - Math.abs(stripe)), 6)
          : 1;
      a.setXYZ(i, tint.r * shine, tint.g * shine, tint.b * shine);
    }
    g.deleteAttribute("uv");
    g.setAttribute("color", a);
    parts.push(g);
  }
  function bake(surface: T.Material = material) {
    const mesh = new T.Mesh(mergeGeometries(parts), surface);
    if (surface === material) {
      const attr = mesh.geometry.getAttribute("color") as T.BufferAttribute;
      for (let i = 0; i < bands.length; i += 2)
        litBands.push({ attr, first: bands[i], end: bands[i + 1] });
    }
    bands.length = vertices = 0;
    group.add(mesh);
    parts.length = 0;
    return mesh;
  }
  function drum(y: number, r: number, h: number, c: number, top = r, n = 32) {
    add(new T.CylinderGeometry(top, r, h, n).translate(0, y, 0), c);
  }
  function post(
    a: number,
    r: number,
    y: number,
    w: number,
    h: number,
    c: number,
    n = 12,
  ) {
    add(new T.CylinderGeometry(w, w, h, n).translate(0, y, r).rotateY(a), c);
  }
  function plate(
    a: number,
    r: number,
    y: number,
    width: number,
    h: number,
    d: number,
    c: number,
    pitch = 0,
    roll = 0,
  ) {
    add(
      new T.BoxGeometry(width, h, d)
        .rotateZ(roll)
        .rotateX(pitch)
        .translate(0, y, r)
        .rotateY(a),
      c,
    );
  }

  // Anchor shoes, sunken plinth, bronze sounding plate and retaining bolts.
  drum(-0.024, 0.44, 0.264, iron, 0.42, 16);
  drum(0.11, 0.417, 0.035, steel, 0.41, 16);
  drum(0.138, 0.394, 0.032, seal);
  drum(0.158, 0.374, 0.018, light);
  drum(0.181, 0.39, 0.036, bronze, 0.32);
  drum(0.21, 0.31, 0.022, chrome);
  const contact = 0.237;
  drum(contact - 0.008, 0.27, 0.016, iron);

  for (let j = 0; j < 12; j++) {
    const a = (tau * j) / 12;
    plate(a, 0.425, 0.057, 0.132, 0.188, 0.102, steel, -0.34);
    plate(a, 0.466, 0.061, 0.092, 0.135, 0.031, iron, -0.34);
    plate(a, 0.481, 0.062, 0.071, 0.026, 0.014, light, -0.34);
    post(a, 0.395, 0.147, 0.019, 0.047, chrome, 6);
  }
  bake();
  // The crosshead leaves a wide window onto the full hammer stroke.
  for (let j = 0; j < 4; j++) {
    const a = (j * tau) / 4 + Math.PI / 4;
    post(a, 0.36, 0.61, 0.052, 0.98, chrome);
    post(a, 0.36, 0.31, 0.083, 0.34, iron);
    post(a, 0.36, 0.389, 0.085, 0.142, bronze);
    post(a, 0.36, 0.48, 0.071, 0.035, steel);
    post(a, 0.36, 0.518, 0.064, 0.026, seal);
    post(a, 0.36, 0.961, 0.071, 0.24, iron);
    post(a, 0.36, 0.878, 0.076, 0.048, enamel);
    plate(a, 0.37, 1.037, 0.156, 0.185, 0.143, steel);
    plate(a, 0.44, 1.05, 0.119, 0.116, 0.026, iron);
    for (let k = 0; k < 3; k++)
      plate(a, 0.455, 1.018 + k * 0.033, 0.076, 0.014, 0.008, light);
    plate(a, 0.419, 0.312, 0.112, 0.294, 0.065, enamel, -0.23);
    for (let k = 0; k < 3; k++)
      plate(
        a,
        0.47 - 0.012 * k,
        0.249 + 0.055 * k,
        0.104,
        0.023,
        0.015,
        iron,
        -0.23,
        0.38,
      );
    post(a, 0.355, 1.14, 0.055, 0.034, seal, 8);
    post(a, 0.355, 1.165, 0.034, 0.027, chrome, 6);
    // Armoured return hoses bow outside the guide rails.
    for (const side of [-1, 1]) {
      const path = new T.CatmullRomCurve3([
        new T.Vector3(0.05 * side, 0.38, 0.36),
        new T.Vector3(0.093 * side, 0.44, 0.417),
        new T.Vector3(0.09 * side, 0.81, 0.419),
        new T.Vector3(0.047 * side, 1.013, 0.367),
      ]);
      add(
        new T.TubeGeometry(path, 14, 0.016, 7, false).rotateY(a),
        side === 1 ? bronze : seal,
      );
    }
  }
  // Crown, recessed rotary pressure gauge, indexed teeth.
  drum(1.033, 0.31, 0.065, iron, 0.371, 16);
  drum(1.083, 0.375, 0.054, enamel, 0.365, 16);
  drum(1.122, 0.354, 0.031, iron, 0.302, 16);
  drum(1.144, 0.274, 0.023, steel);
  drum(1.16, 0.231, 0.017, seal);
  drum(1.177, 0.163, 0.039, bronze, 0.14, 12);
  drum(1.205, 0.122, 0.023, iron, 0.106, 12);
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24;
    plate(
      a,
      0.266,
      1.159,
      0.022,
      0.014,
      i % 3 === 0 ? 0.055 : 0.029,
      i % 3 === 0 ? chrome : iron,
    );
    if (i % 2 === 0) post(a, 0.323, 1.132, 0.013, 0.024, seal, 6);
  }
  const frame = bake();

  // Four accumulator jackets telescope up from the anchor shoes at II.
  for (let j = 0; j < 4; j++) {
    const a = ((j + 0.5) * tau) / 4;
    post(a, 0.427, 0.305, 0.074, 0.61, iron, 12);
    post(a, 0.427, 0.315, 0.062, 0.55, chrome);
    post(a, 0.427, 0.205, 0.084, 0.337, steel);
    post(a, 0.427, 0.21, 0.086, 0.24, bronze);
    for (let k = 0; k < 4; k++)
      post(a, 0.427, 0.125 + k * 0.056, 0.088, 0.016, iron);
    post(a, 0.427, 0.392, 0.077, 0.033, seal);
    post(a, 0.427, 0.422, 0.069, 0.021, light);
    post(a, 0.427, 0.565, 0.085, 0.115, enamel);
    post(a, 0.427, 0.635, 0.074, 0.033, steel);
    post(a, 0.427, 0.659, 0.053, 0.018, seal, 8);
    post(a, 0.427, 0.675, 0.031, 0.022, chrome, 6);
    plate(a, 0.494, 0.564, 0.061, 0.085, 0.044, iron);
    plate(a, 0.516, 0.564, 0.029, 0.056, 0.006, light);
    plate(a, 0.38, 0.546, 0.094, 0.06, 0.12, steel);
  }
  const jackets = bake();

  // A second pressure chamber and locking teeth emerge on the crown at III.
  drum(0.049, 0.306, 0.098, iron, 0.309, 16);
  drum(0.111, 0.304, 0.028, light);
  drum(0.148, 0.322, 0.053, steel, 0.297, 16);
  drum(0.179, 0.25, 0.024, seal);
  drum(0.199, 0.203, 0.02, chrome, 0.168, 12);
  drum(0.215, 0.151, 0.02, iron, 0.13, 12);
  drum(0.227, 0.092, 0.012, light, 0.081, 12);
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8;
    plate(a, 0.333, 0.103, 0.164, 0.192, 0.098, iron, 0.14);
    plate(a, 0.378, 0.129, 0.14, 0.135, 0.055, enamel, 0.14);
    plate(a, 0.351, 0.206, 0.155, 0.046, 0.104, steel, 0.14);
    post(a, 0.351, 0.238, 0.03, 0.018, seal, 6);
    post(a, 0.351, 0.249, 0.019, 0.015, chrome, 6);
    for (const side of [-1, 1])
      plate(a + side * 0.082, 0.407, 0.127, 0.031, 0.082, 0.01, seal, 0.14);
    plate(a, 0.235, 0.195, 0.093, 0.018, 0.041, light);
  }
  const crown = bake();

  // A flared striking face, laminated counterweight and telescoping stem.
  drum(contact + 0.026, 0.251, 0.052, steel, 0.277);
  drum(0.311, 0.279, 0.048, seal);
  drum(0.354, 0.274, 0.037, light);
  drum(0.404, 0.289, 0.067, bronze, 0.284, 16);
  drum(0.461, 0.291, 0.051, steel, 0.248, 16);
  drum(0.508, 0.243, 0.05, iron, 0.159);
  drum(0.55, 0.15, 0.051, chrome);
  for (let j = 0; j < 16; j++) {
    const a = (j * tau) / 16;
    plate(a, 0.278, 0.406, 0.069, 0.092, 0.038, j % 2 ? enamel : iron);
    plate(a, 0.277, 0.307, 0.055, 0.023, 0.013, steel);
  }
  const hammer = bake();
  drum(0.5, 0.113, 1, chrome);
  const stem = bake();
  // Pressure builds in the crown, then discharges into the base.
  drum(1.22, 0.075, 0.014, light);
  add(
    new T.TorusGeometry(0.202, 0.013, 8, 48)
      .rotateX(Math.PI / 2)
      .translate(0, 1.17, 0),
    light,
  );
  const glow = new T.MeshBasicMaterial();
  const dial = bake(glow);
  add(
    new T.TorusGeometry(0.394, 0.012, 6, 48)
      .rotateX(Math.PI / 2)
      .translate(0, 0.141, 0),
    light,
  );
  bake(glow);
  const plumes = pressLevels.map((tier) =>
    sediment(doc, scaleZ, height, tier, site),
  );
  const scene = new T.Group();
  scene.add(group, ...plumes);
  const colours = pressLevels.map((tier) => new T.Color(tier.neon));
  const tint = new T.Color();
  let lastStage = -1;
  let extension = 1;
  function configure(stage: number) {
    if (stage === lastStage) return;
    lastStage = stage;
    const second = T.MathUtils.smoothstep(stage, 1, 2);
    const third = T.MathUtils.smoothstep(stage, 2, 3);
    extension = 0.69 + 0.24 * second + 0.17 * third;
    // Stretch only the guide assembly. The anvil and contact plane never move.
    frame.position.y = dial.position.y = 0.16 * (1 - extension);
    frame.scale.y = dial.scale.y = extension;
    hammer.scale.y = extension;
    jackets.visible = second > 0;
    jackets.position.y = 0.118;
    jackets.scale.setScalar(0.78 + 0.22 * second);
    jackets.scale.y = second * (0.93 + 0.14 * third);
    crown.visible = third > 0;
    crown.position.y = frame.position.y + 1.115 * extension;
    crown.scale.setScalar(0.73 + 0.27 * third);
    crown.scale.y = third;
    tint.copy(colours[0]).lerp(colours[1], second).lerp(colours[2], third);
    for (const { attr, first, end } of litBands) {
      for (let i = first; i < end; i++)
        attr.setXYZ(i, tint.r * 3, tint.g * 3, tint.b * 3);
      attr.needsUpdate = true;
    }
  }
  function update(
    time: number,
    armed: boolean,
    effects: boolean,
    stage: number = 3,
    wave: PressLevel = fullPress,
  ) {
    scene.visible = armed;
    configure(stage);
    const pose = stroke(time);
    const { age, travel, charge, flare } = pose;
    hammer.position.y = contact * (1 - extension) + travel * extension;
    stem.position.y = hammer.position.y + 0.54 * extension;
    stem.scale.y = Math.max(
      0.01,
      frame.position.y + 1.086 * extension - stem.position.y,
    );
    glow.color
      .copy(tint)
      .multiplyScalar(0.88 + charge * 1.35 + flare * 1.9)
      .addScalar(0.34 * flare);
    for (const plume of plumes) plume.visible = false;
    const plume = plumes[wave.level - 1];
    plume.visible = effects && age >= 0 && age < 2.5;
    plume.material.uniforms.age.value = age;
    return pose;
  }
  return {
    scene,
    position: group.position,
    update,
    hammer,
    jackets,
    crown,
    glow,
    anvilY: group.position.y + contact,
  };
}

// One instanced pass for both sediment fronts, including stones dislodged by
// the striking plate. Closed trajectories make pause and restart exact.
function sediment(
  doc: MapDocument,
  scaleZ: number,
  height: Height,
  { radius, power }: PressLevel,
  site: typeof foot,
) {
  const random = randomSequence(127),
    n = Math.round(560 * power);
  const plane = new T.PlaneGeometry(2, 2);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex(plane.index);
  geo.setAttribute("position", plane.getAttribute("position"));
  const origin: number[] = [],
    motion: number[] = [];
  for (let i = 0; i < n; i++) {
    const angle = i * 2.39996,
      dx = Math.sin(angle),
      dz = Math.cos(angle);
    const near = i < 175 * power;
    const d = near ? 0.43 + random() * 0.27 : 0.74 + random() * (radius - 0.86);
    const x = site[0] + dx * d,
      z = site[1] + dz * d;
    if (!vibrationTerrainInRange(doc.terrain, site, [x, z])) continue;
    const echo = i % 3 === 1;
    origin.push(
      x,
      height(x, z * scaleZ),
      z * scaleZ,
      vibrationArrivalSec(d, radius) +
        random() * 0.065 +
        (echo ? VIBRATION_PULSE.echoDelaySec : 0),
    );
    motion.push(
      dx,
      dz,
      power * (0.45 + 0.55 * random()) * (near ? 1 : 0.43) * (echo ? 0.64 : 1),
      random(),
    );
  }
  geo.instanceCount = origin.length / 4;
  geo.setAttribute(
    "origin",
    new T.InstancedBufferAttribute(new Float32Array(origin), 4),
  );
  geo.setAttribute(
    "motion",
    new T.InstancedBufferAttribute(new Float32Array(motion), 4),
  );
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { age: { value: 0 } },
    vertexShader: `
      uniform float age;
      attribute vec4 origin,motion;
      varying vec2 uvp;
      varying float alpha,rock;
      void main(){
        float ageLocal=age-origin.w;
        rock=step(.76,motion.w);
        float t=clamp(ageLocal/(.36+.42*motion.z),0.,1.);
        vec3 p=origin.xyz;
        p.xz+=motion.xy*motion.z*(1.-exp(-4.*t))*.54;
        p.y+=motion.z*(1.9*t*(1.-t)+.08*(1.-t));
        vec4 v=viewMatrix*vec4(p,1.);
        v.xy+=position.xy*mix(.13*(.5+t),.022,rock)*(.38+motion.z);
        alpha=smoothstep(0.,.06,t)*(1.-smoothstep(.32,1.,t))*(.2+.7*rock);
        uvp=position.xy;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      varying vec2 uvp;
      varying float alpha,rock;
      void main(){
        float f=1.-smoothstep(.07+.58*rock,1.,dot(uvp,uvp));
        vec3 col=mix(vec3(.85,.63,.39),vec3(.085,.11,.135)+.11*uvp.y,rock);
        gl_FragColor=vec4(col,alpha*f);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
