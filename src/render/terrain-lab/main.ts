import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import source from "../../../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../../game/map-types.js";
import { createField, makeSurface, MAP_METRES } from "./surface.js";
import { makeMaps, seabed } from "./seabed.js";
import { habitat } from "./habitat.js";

const doc = source as unknown as MapDocument;
const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new T.Scene();
scene.background = new T.Color(0x061e35);
const [width, depth] = doc.gridSize;
const landscape = new T.Group();
landscape.scale.z = width / depth;
scene.add(landscape);
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
const controls = new OrbitControls(camera, canvas);
controls.minZoom = 0.7;
controls.maxZoom = 24;
controls.maxPolarAngle = Math.PI * 0.44;
controls.screenSpacePanning = false;
controls.zoomToCursor = true;
const center = new T.Vector3(
  (doc.gridSize[0] - 1) / 2,
  0.2,
  ((depth - 1) * landscape.scale.z) / 2,
);
function reset() {
  camera.zoom = 1;
  camera.position.copy(center).add(new T.Vector3(6, 31, 21));
  controls.target.copy(center);
  camera.updateProjectionMatrix();
  controls.update();
}
reset();
scene.add(new T.HemisphereLight(0xabe9ff, 0x223661, 1.15));
const sun = new T.DirectionalLight(0xd5ffff, 2.1);
sun.position.set(-12, 20, -10);
scene.add(sun);

const element = (id: string) => document.getElementById(id)!;
const buttons = document.querySelectorAll("button");
let seed = 42,
  steps = 4,
  grid = false,
  life = true;
function generate() {
  const start = performance.now();
  const field = createField(doc, seed);
  const maps = makeMaps(field, seed);
  for (const id of ["bump", "normal"] as const) {
    maps.relief[`${id}Strength`].value = Number(
      element(id).getAttribute("aria-pressed") === "true",
    );
  }
  const floor = new T.Mesh(makeSurface(field, steps), seabed(field, maps));
  const reef = habitat(doc, field, seed, maps, floor.geometry);
  floor.material.uniforms.grid!.value = grid;
  reef.visible = life;
  floor.material.uniforms.habitatOn.value = life;
  floor.material.uniforms.coverage!.value = life ? maps.coverage : maps.bare;
  landscape.add(floor, reef);
  element("build").textContent =
    "Geração " + (performance.now() - start).toFixed(1) + " ms";
  return {
    floor,
    reef,
    maps,
    dispose() {
      landscape.remove(floor, reef);
      floor.geometry.dispose();
      floor.material.dispose();
      maps.bare.dispose();
      maps.coverage.dispose();
      maps.detail.dispose();
      maps.materials.dispose();
      maps.algae.dispose();
      maps.relief.rockRelief.value.dispose();
      maps.relief.grassRelief.value.dispose();
      reef.traverse((obj) => {
        if (obj instanceof T.InstancedMesh) obj.dispose();
        if (obj instanceof T.Mesh || obj instanceof T.Points) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
    },
  };
}
let world = generate();
function rebuild() {
  world.dispose();
  world = generate();
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-n]")) {
  button.onclick = () => {
    if (steps === Number(button.dataset.n)) return;
    steps = Number(button.dataset.n);
    document
      .querySelectorAll("[data-n]")
      .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    rebuild();
  };
}
// Repeatable close views of the habitat for material comparisons.
function focus(
  x: number,
  y: number,
  z: number,
  zoom: number,
  offset: T.Vector3,
) {
  controls.target.set(x, y, z * landscape.scale.z);
  camera.position.copy(controls.target).add(offset);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  controls.update();
}
element("grass").onclick = () =>
  focus(15.12, 0.05, 9.34, 24, new T.Vector3(12, 20, 29));
element("panorama").onclick = () =>
  focus(15, 0.36, 10.3, camera.top * 0.205, new T.Vector3(7, 20, 27));
function showLinkedView() {
  if (location.hash === "#panorama") element("panorama").click();
  if (location.hash === "#grama") element("grass").click();
}
window.addEventListener("hashchange", showLinkedView);
element("rocks").onclick = () =>
  focus(15, 0.165, 8, 21, new T.Vector3(10, 21, 25));
for (const id of ["bump", "normal"] as const) {
  element(id).onclick = () => {
    const strength = world.maps.relief[`${id}Strength`];
    strength.value = 1 - strength.value;
    element(id).setAttribute("aria-pressed", String(Boolean(strength.value)));
  };
}
element("garden").onclick = () =>
  focus(15, 2.15, 4, 11.7, new T.Vector3(-15, 21, 30));
element("forest").onclick = () =>
  focus(12, 1.12, 17.52, 7.3, new T.Vector3(-16, 9, 28));
element("white").onclick = () =>
  focus(0, 1.08, 11, 10, new T.Vector3(12, 13, 26));
element("reef").onclick = () =>
  focus(15.05, 1.1, 5.57, 7.8, new T.Vector3(13, 13, 29));
element("meadow").onclick = () =>
  focus(17.1, 0.25, 15.98, 11.6, new T.Vector3(6, 12, 29));
element("vent").onclick = () =>
  focus(15, 0.84, 9, 11.5, new T.Vector3(15, 10, 29));
element("reset").onclick = reset;
element("grid").onclick = () => {
  grid = !grid;
  element("grid").setAttribute("aria-pressed", String(grid));
  world.floor.material.uniforms.grid!.value = grid;
};
element("life").onclick = () => {
  life = !life;
  element("life").setAttribute("aria-pressed", String(life));
  world.reef.visible = life;
  world.floor.material.uniforms.habitatOn.value = life;
  world.floor.material.uniforms.coverage!.value = life
    ? world.maps.coverage
    : world.maps.bare;
};
element("seed").onclick = () => {
  element("seed").textContent = "Semente " + ++seed;
  rebuild();
};

let last = 0,
  start = 0,
  frames: number[] = [],
  sample: number[] = [],
  next = 0;
function summary(times: number[]) {
  const sorted = times.slice().sort((a, b) => a - b);
  const at = (p: number) =>
    sorted[Math.ceil(p * sorted.length) - 1]!.toFixed(1);
  return {
    fps: ((1000 * times.length) / times.reduce((a, b) => a + b, 0)).toFixed(1),
    p50: at(0.5),
    p95: at(0.95),
  };
}
function finish(message: string) {
  element("result").textContent = message;
  start = 0;
  controls.enabled = true;
  buttons.forEach((b) => (b.disabled = false));
  element("measure").textContent = "Medir 10 s";
}
element("measure").onclick = () => {
  reset();
  controls.enabled = false;
  buttons.forEach((b) => (b.disabled = true));
  element("result").textContent = "Aquecimento · 2 s";
  start = performance.now() + 2000;
  sample = [];
};
function resize() {
  if (start) finish("Medição cancelada · tamanho mudou");
  const aspect = innerWidth / innerHeight;
  const half = Math.max(13.8, 14.6 / aspect);
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.top = half;
  camera.bottom = -half;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  scaleBar();
}
function scaleBar() {
  const pixelsPerMetre =
    (innerHeight * camera.zoom * width) /
    ((camera.top - camera.bottom) * MAP_METRES);
  const metres =
    [200, 100, 50, 20, 10, 5].find((m) => m * pixelsPerMetre <= 116) ?? 5;
  const bar = element("scale");
  bar.textContent = metres + " m";
  bar.style.width = metres * pixelsPerMetre + "px";
}
controls.addEventListener("change", scaleBar);
resize();
showLinkedView();
window.addEventListener("resize", resize);
document.addEventListener("visibilitychange", () => {
  if (start && document.hidden) finish("Medição cancelada · aba oculta");
  last = 0;
});
renderer.setAnimationLoop((now) => {
  world.floor.material.uniforms.clock!.value = now * 0.001;
  if (life) world.reef.updateMeadow(camera, now * 0.001);
  renderer.render(scene, camera);
  const { calls, triangles } = renderer.info.render;
  if (last) frames.push(now - last);
  if (start && last >= start) {
    sample.push(now - last);
    const elapsed = now - start;
    const label = Math.max(0, Math.ceil(10 - elapsed / 1000)) + " s";
    if (element("measure").textContent !== label) {
      element("measure").textContent = label;
      element("result").textContent = "Coletando quadros";
    }
    if (elapsed >= 10000) {
      const s = summary(sample);
      finish(
        `${steps}× · #${seed} · habitat ${life ? "on" : "off"} · grade ${grid ? "on" : "off"} · ${canvas.width}×${canvas.height} · ${s.fps} FPS · P50 ${s.p50} ms · P95 ${s.p95} ms · ${calls} chamadas · ${triangles} tri`,
      );
    }
  }
  last = now;
  if (now >= next && frames.length) {
    const stats = summary(frames);
    element("fps").textContent = stats.fps;
    element("p95").textContent = " P95 " + stats.p95 + " ms";
    element("mesh").textContent =
      calls +
      (calls === 1 ? " chamada · " : " chamadas · ") +
      triangles +
      " tri";
    next = now + 1000;
    frames = [];
  }
});
