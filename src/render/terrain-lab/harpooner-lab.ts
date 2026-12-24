import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { harpooner as spec, HarpoonRun } from "./harpooner.js";
import { channels, distribute, frame, type Route } from "./shoal-paths.js";
import { createField, makeSurface } from "./surface.js";
import { makeMaps, seabed } from "./seabed.js";
import { walkingSurface } from "./stoneclaw-ground.js";
import { siegeTerrace, siege } from "./citadel-siege.js";
import { industrialCitadel } from "./industrial-citadel.js";
import source from "../../../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../../game/map-types.js";

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const select = (id: string) => el(id) as HTMLSelectElement;
const timeline = el("time") as HTMLInputElement;
const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(32, 1, 0.015, 120);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * 0.5;
orbit.enablePan = false;
function light(hex: number, strength: number, x: number, y: number, z: number) {
  const l = new T.DirectionalLight(hex, strength);
  l.position.set(x, y, z);
  scene.add(l);
}
light(0xffe1bb, 2.4, -3, 5, 3);
light(0x88bbff, 0.85, 1, 1, 3);
light(0x68e3ff, 3.3, 2, 3, -3);
scene.add(new T.HemisphereLight(0xd6edff, 0x819fa7, 1.7));
const studio = new T.Group();
scene.add(studio);
const base = new T.Mesh(
  new T.CylinderGeometry(1.02, 1.07, 0.09, 96),
  new T.MeshStandardMaterial({ color: 0x163843 }),
);
base.position.y = -0.046;
studio.add(base);
for (const r of [0.89, 1]) {
  const ring = new T.Mesh(
    new T.RingGeometry(r - 0.004, r, 96),
    new T.MeshBasicMaterial({ color: 0x477684 }),
  );
  ring.rotation.x = -Math.PI / 2;
  studio.add(ring);
}
const shadow = new T.Mesh(
  new T.PlaneGeometry(1.3, 1.1),
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec2 v;void main(){gl_FragColor=vec4(0.,.025,.03,.86*(1.-smoothstep(0.,.5,distance(v,vec2(.5)))));}",
  }),
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.002;
studio.add(shadow);
const contacts = [shadow.clone(), shadow.clone()];
for (const foot of contacts) {
  foot.scale.set(0.23, 0.39, 1);
  studio.add(foot);
}

function terrace() {
  const doc = siegeTerrace(source as unknown as MapDocument);
  const group = new T.Group();
  const field = createField(doc, 42),
    maps = makeMaps(field, 42);
  const surface = new T.Mesh(makeSurface(field, 4), seabed(field, maps, true));
  surface.scale.z = doc.gridSize[0] / doc.gridSize[1];
  const ground = walkingSurface(
    surface.geometry,
    surface.scale.z,
    doc.spawnPoints[1].position[0],
  );
  const fort = industrialCitadel(doc, ground.restingHeight, maps.detail);
  // The orthographic halo scales by screen height in the horde renderer.
  fort.update(0, undefined, false);
  group.add(surface, fort.group);
  scene.add(group);
  const { cells } = siege(doc)!;
  const paths = channels(doc, ground.height).map((routes, i) =>
    routes.map((route) => ({
      ...route,
      length: route.length - cells[i].stop - 0.15,
    })),
  );
  return { group, paths, agents: distribute(paths, 200, 0.34), ground };
}
let map: ReturnType<typeof terrace> | undefined;
const modelUrls = [0, 1, 2].map(
  (i) =>
    new URL(
      `../../../assets/enemies/versions/v2/harpooner/harpooner-${i}.glb`,
      import.meta.url,
    ).href,
);
const assets: GLTF[] = [];
const labels: Record<string, string> = {
  Idle: "Repouso",
  Spawn: "Entrada",
  Walk: "Marcha",
  Enraged: "Fúria",
  Ability: "Mira",
  Attack: "Arremesso",
  Unarmed: "Sem arma",
  Hit: "Impacto",
  Stun: "Atordoado",
  Float: "Suspenso",
  Death: "Morte",
};
const loops = new Set(["Idle", "Walk", "Enraged", "Unarmed", "Float", "Stun"]);
let mode = "studio",
  clip = "Idle",
  time = 0,
  paused = false,
  showBones = false;
let run = new HarpoonRun(0),
  after = 0,
  launched = false,
  stun = 0;
const actors = new T.Group();
scene.add(actors);
let helper: T.SkeletonHelper | undefined;
function actor(asset: GLTF) {
  const model = clone(asset.scene);
  model.traverse((o) => {
    o.frustumCulled = false;
  });
  const soles = ["FootL", "FootR"].map((n) => model.getObjectByName(n)!);
  const mixer = new T.AnimationMixer(model);
  const actions = Object.fromEntries(
    asset.animations.map((c) => [c.name, mixer.clipAction(c)]),
  );
  // Use distance, independent of the firing clock, for the lower body during aim.
  const legClip = asset.animations.find((c) => c.name === "Walk")!.clone();
  legClip.tracks = legClip.tracks.filter((t) =>
    /^(Thigh|Shin|Foot|Toe)/.test(t.name),
  );
  const legs = new T.AnimationMixer(model);
  const gait = legs.clipAction(legClip).play();
  gait.paused = true;
  const props = ["Shaft", "DoubleBarb"].map((n) => model.getObjectByName(n)!);
  let active = "";
  function pose(name: string, t: number, armed = true, blend = 0) {
    const action = actions[name];
    if (active !== name) {
      if (active && blend) actions[active].fadeOut(blend);
      else mixer.stopAllAction();
      action.reset().setLoop(T.LoopOnce, 1).play();
      action.clampWhenFinished = true;
      if (blend && active) action.fadeIn(blend);
      active = name;
    }
    action.paused = true;
    action.time = Math.min(t, action.getClip().duration);
    mixer.update(blend ? dt : 0);
    for (const prop of props)
      prop.visible =
        armed &&
        name !== "Unarmed" &&
        (name !== "Attack" || t < spec.release + spec.flight);
  }
  actors.add(model);
  return {
    model,
    actions,
    pose,
    soles,
    step(phase: number) {
      gait.time = phase;
      legs.update(0);
    },
  };
}
let cast: ReturnType<typeof actor>[] = [];
let dt = 0;
function pause(on: boolean) {
  paused = on;
  button("pause").textContent = on ? "Continuar" : "Pausar";
}
function focus(target: T.Vector3) {
  camera.position.add(target.clone().sub(orbit.target));
  orbit.target.copy(target);
}
function reset() {
  time = after = stun = 0;
  launched = false;
  pause(false);
  for (const a of cast) a.model.visible = true;
  if (map) run = new HarpoonRun(map.paths[4][18].length);
}
function setup() {
  const solo = mode === "studio",
    crowd = mode === "crowd";
  if (!solo) map ??= terrace();
  if (map) map.group.visible = !solo;
  studio.visible = solo;
  scene.background = solo ? null : new T.Color(0x082436);
  el("clips").hidden = !solo;
  el("combat").hidden = mode !== "route";
  timeline.hidden = !solo;
  button("bones").disabled = crowd;
  button("side").hidden = !solo;
  button("side").ariaPressed = "false";
  if (helper) {
    scene.remove(helper);
    helper.dispose();
  }
  actors.clear();
  for (const a of cast)
    a.model.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
    });
  cast = Array.from({ length: crowd ? 200 : 1 }, () =>
    actor(assets[select("lod").selectedIndex]),
  );
  helper = new T.SkeletonHelper(cast[0].model);
  helper.visible = showBones && !crowd;
  scene.add(helper);
  if (solo) {
    orbit.target.set(0, 1.17, 0);
    camera.position.set(-2.45, 1.72, 4.65);
  } else if (crowd) {
    orbit.target.set(11, 0, 11);
    camera.position.set(11, 36, 33);
  } else {
    orbit.target.set(0, 0, 0);
    camera.position.set(-2.2, 1.64, 1.57);
  }
  orbit.update();
  reset();
}
const matrix = new T.Matrix4(),
  correction = new T.Matrix4()
    .makeRotationY(Math.PI / 2)
    .scale(new T.Vector3().setScalar(1 / 0.006));
function place(
  a: ReturnType<typeof actor>,
  route: Route,
  distance: number,
  scale: number,
) {
  frame(route, distance, scale * 0.006, map!.ground.height, matrix);
  matrix.multiply(correction);
  matrix.decompose(a.model.position, a.model.quaternion, a.model.scale);
}
function routeTick() {
  const a = cast[0],
    path = map!.paths[4][18],
    scale = 0.31;
  const advance = Math.max(0, dt - stun);
  stun = Math.max(0, stun - dt);
  run.advance(advance, advance * spec.speed);
  if (run.phase === "spent") launched = true;
  if (run.phase === "dead" || launched) after += dt;
  const d = path.length - run.remaining;
  place(a, path, d, scale);
  focus(a.model.position.clone().add(new T.Vector3(0, 0.34, 0)));
  const walk = (d / (spec.stride * scale)) % 1;
  if (run.phase === "dead") a.pose("Death", after, !launched, 0.09);
  else if (stun > 0) a.pose("Stun", 0.8 - stun, true, 0.09);
  else if (run.phase === "aim") a.pose("Attack", run.aim, true, 0.09);
  else if (launched && after < 0.6) a.pose("Attack", 1 + after, true, 0.09);
  else a.pose(launched ? "Unarmed" : "Walk", walk, !launched, 0.09);
  if (run.phase === "aim" || run.phase === "spent") a.step(walk);
  a.model.visible = run.phase !== "arrived";
  const phases = {
    dead: "Abatido",
    arrived: "Contato",
    walk: "Marcha",
    aim: "Mirando",
    spent: "Disparou",
    cancelled: "Mira cancelada",
  };
  el("status").textContent =
    phases[run.phase] +
    " · " +
    run.remaining.toFixed(2) +
    " casas · Dano " +
    run.damage;
  button("stun").disabled = run.phase !== "aim";
  button("kill").disabled = run.phase === "dead" || run.phase === "arrived";
  if ((run.phase === "dead" && after >= 1.8) || run.phase === "arrived")
    pause(true);
}
let last = performance.now(),
  frames = 0,
  report = last;
function tick(now: number) {
  dt = paused
    ? 0
    : Math.min((now - last) / 1000, 0.1) * parseFloat(select("rate").value);
  last = now;
  time += dt;
  if (mode === "studio") {
    const duration = cast[0].actions[clip].getClip().duration;
    const end = loops.has(clip) ? duration : duration + 0.75;
    if (time > end) time %= end;
    timeline.max = String(duration);
    timeline.value = String(Math.min(time, duration));
    cast[0].pose(clip, time);
    cast[0].soles.forEach((foot, i) => {
      const contact = contacts[i];
      foot.getWorldPosition(contact.position);
      contact.visible = contact.position.y < 0.15 && contact.position.y > 0.06;
      contact.position.y = 0.004;
      contact.position.z += 0.09;
    });
  } else if (mode === "route") routeTick();
  else
    map!.agents.forEach(({ route, start, speed }, i) => {
      const d = (start + time * speed * spec.speed * 10) % route.length;
      place(cast[i], route, d, 0.17);
      cast[i].pose("Walk", (d / (0.17 * spec.stride)) % 1);
    });
  el("clock").textContent =
    (mode === "studio" ? Number(timeline.value) : time).toFixed(2) + " s";
  orbit.update();
  renderer.render(scene, camera);
  frames++;
  if (now - report >= 700) {
    const info = renderer.info.render;
    el("metrics").textContent =
      Math.round((frames * 1000) / (now - report)) +
      " FPS · " +
      info.triangles.toLocaleString("pt-BR") +
      " tri · " +
      info.calls +
      " chamadas";
    report = now;
    frames = 0;
  }
  requestAnimationFrame(tick);
}
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (camera.view?.enabled) camera.setViewOffset(w, h, w * 0.18, 0, w, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
const sheet = select("sheet");
const refs = [
  new URL(
    "../../../docs/enemies/media/arpoeiro/principal.jpg",
    import.meta.url,
  ),
  new URL(
    "../../../docs/enemies/media/arpoeiro/t-pose-front.png",
    import.meta.url,
  ),
  new URL(
    "../../../docs/enemies/media/arpoeiro/t-pose-turnaround.png",
    import.meta.url,
  ),
];
function reference() {
  document.querySelector("img")!.src = refs[sheet.selectedIndex].href;
}
sheet.onchange = reference;
button("ref").onclick = () => {
  const aside = document.querySelector("aside")!;
  aside.hidden = !aside.hidden;
  button("ref").ariaPressed = String(!aside.hidden);
  reference();
  if (aside.hidden) camera.clearViewOffset();
  else
    camera.setViewOffset(
      canvas.clientWidth,
      canvas.clientHeight,
      canvas.clientWidth * 0.18,
      0,
      canvas.clientWidth,
      canvas.clientHeight,
    );
};
async function load() {
  el("metrics").textContent = "Carregando Arpoeiro…";
  const loader = new GLTFLoader();
  assets.push(
    ...(await Promise.all(modelUrls.map((url) => loader.loadAsync(url)))),
  );
  document.querySelector("main")!.inert = false;
  for (const [name, label] of Object.entries(labels)) {
    const b = document.createElement("button");
    b.textContent = label;
    b.ariaPressed = String(name === clip);
    b.onclick = () => {
      for (const other of el("clips").querySelectorAll("button"))
        other.ariaPressed = "false";
      b.ariaPressed = "true";
      clip = name;
      reset();
    };
    el("clips").appendChild(b);
  }
  const tabs = document.querySelectorAll<HTMLButtonElement>("[data-mode]");
  for (const b of tabs)
    b.onclick = () => {
      for (const other of tabs) other.ariaPressed = String(other === b);
      mode = b.dataset.mode!;
      select("lod").selectedIndex = mode === "crowd" ? 2 : 0;
      setup();
    };
  button("side").onclick = () => {
    const delta = camera.position.distanceTo(orbit.target);
    const side = button("side").ariaPressed !== "true";
    button("side").ariaPressed = String(side);
    camera.position
      .copy(orbit.target)
      .add(
        new T.Vector3(...(side ? [-1, 0.1, 0.16] : [-0.49, 0.11, 0.93]))
          .normalize()
          .multiplyScalar(delta),
      );
    orbit.update();
  };
  button("pause").onclick = () => pause(!paused);
  button("reset").onclick = reset;
  button("bones").onclick = () => {
    showBones = !showBones;
    helper!.visible = showBones;
    button("bones").ariaPressed = String(showBones);
  };
  button("kill").onclick = () => {
    run.hit(spec.hp);
    after = 0;
  };
  button("stun").onclick = () => {
    run.interrupt();
    stun = 0.8;
  };
  select("lod").onchange = setup;
  timeline.oninput = () => {
    pause(true);
    time = Number(timeline.value);
  };
  setup();
  requestAnimationFrame(tick);
}
load().catch((error) => {
  el("metrics").textContent = String(error);
  console.error(error);
});
