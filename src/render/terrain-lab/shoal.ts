import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import source from "../../../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../../game/map-types.js";
import { createField, makeSurface } from "./surface.js";
import { makeMaps, seabed } from "./seabed.js";
import { habitat } from "./habitat.js";
import { walkingSurface } from "./stoneclaw-ground.js";
import { channels } from "./shoal-paths.js";
import { shoalSource, type Mode } from "./shoal-render.js";

const el = (id: string) => document.getElementById(id)!;
const doc = source as unknown as MapDocument;
const canvas = document.querySelector("canvas")!;
const mode = el("mode") as HTMLSelectElement,
  size = el("size") as HTMLInputElement;
const controls = document.querySelectorAll<
  HTMLButtonElement | HTMLInputElement | HTMLSelectElement
>("button,select,input");
const result = el("result");
const measure = el("measure") as HTMLButtonElement;
function stats(samples: number[]) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const pct = (p: number) => sorted[Math.ceil(p * sorted.length) - 1]!;
  return {
    fps: (1000 * samples.length) / samples.reduce((a, b) => a + b, 0),
    p50: pct(0.5),
    p95: pct(0.95),
  };
}
async function start() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new T.Scene();
  scene.background = new T.Color(0x061e35);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 120);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minZoom = 0.75;
  orbit.maxZoom = 95;
  orbit.maxPolarAngle = Math.PI * 0.44;
  orbit.zoomToCursor = true;
  orbit.screenSpacePanning = false;
  const sun = new T.DirectionalLight(0xfff0dd, 2.65);
  sun.position.set(-12, 20, -10);
  scene.add(new T.HemisphereLight(0xc7eaff, 0x435072, 1.35), sun);
  const [w, h] = doc.gridSize;
  const field = createField(doc, 42),
    maps = makeMaps(field, 42);
  const floor = new T.Mesh(makeSurface(field, 4), seabed(field, maps));
  const terrain = new T.Group();
  terrain.scale.z = w / h;
  terrain.add(floor, habitat(doc, field, 42, maps.shade));
  scene.add(terrain);
  const ground = walkingSurface(
    floor.geometry,
    w / h,
    doc.paths[1].waypoints[0][0],
  );
  const paths = channels(doc, ground.height);
  const gltf = await new GLTFLoader().loadAsync(
    new URL(
      "../../../assets/enemies/versions/v2/stoneclaw/stoneclaw.glb",
      import.meta.url,
    ).href,
  );
  const source = shoalSource(gltf);
  let count = 500,
    span = 0.17,
    paused = false,
    swell = true,
    view = "map",
    time = 0;
  let crowd: ReturnType<typeof source.create>;
  let startAt = 0,
    last = 0,
    next = 0;
  const live: number[] = [],
    work: number[] = [],
    frames: number[] = [],
    cpu: number[] = [];
  function restartStats() {
    result.textContent = "";
    delete result.dataset.sample;
    last = 0;
    next = 0;
    live.length = work.length = 0;
  }
  function rebuild() {
    restartStats();
    crowd?.dispose();
    span = Number(size.value) / 100;
    el("span").textContent = size.value + "%";
    crowd = source.create(paths, count, span, mode.value as Mode);
    scene.add(crowd.group);
    if (view === "ramp") focus(view);
  }
  const target = new T.Vector3(),
    delta = new T.Vector3();
  function focus(name: string) {
    view = name;
    for (const key of ["map", "channel", "ramp"])
      el(key).setAttribute("aria-pressed", String(name === key));
    const half = camera.top * Math.min(1, innerWidth / innerHeight);
    camera.zoom =
      name === "map"
        ? 1
        : Math.min(90, half / (name === "channel" ? 2.55 : span * 2.2));
    if (name === "map") {
      orbit.target.set((w - 1) / 2, 0.35, (8.05 * w) / h);
      camera.position.copy(orbit.target).add(new T.Vector3(0, 35, 16));
    } else {
      if (name === "channel") orbit.target.set(9.45, 1, 3.14);
      else crowd.follow(time, target, true);
      if (name === "ramp")
        orbit.target.copy(
          target.setY(ground.height(target.x, target.z) + span * 0.13),
        );
      camera.position
        .copy(orbit.target)
        .add(
          name === "channel"
            ? new T.Vector3(-15, 23, -8)
            : new T.Vector3(-18, 15, -7),
        );
    }
    orbit.enablePan = name !== "ramp";
    orbit.zoomToCursor = name !== "ramp";
    camera.updateProjectionMatrix();
    orbit.update();
    restartStats();
  }
  function finish(message: string) {
    result.textContent = message;
    startAt = 0;
    orbit.enabled = true;
    controls.forEach((c) => (c.disabled = false));
    measure.textContent = "Medir 10 s";
  }
  function resize() {
    if (startAt) finish("Medição cancelada · tamanho mudou");
    const aspect = innerWidth / innerHeight;
    camera.top = Math.max(12.65, 11.9 / aspect);
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    if (startAt && document.hidden) finish("Medição cancelada · aba oculta");
    last = 0;
  });
  for (const key of ["map", "channel", "ramp"])
    el(key).onclick = () => focus(key);
  const buttons =
    document.querySelectorAll<HTMLButtonElement>("#counts button");
  buttons.forEach(
    (button) =>
      (button.onclick = () => {
        count = Number(button.textContent!.replace(".", ""));
        buttons.forEach((b) =>
          b.setAttribute("aria-pressed", String(b === button)),
        );
        rebuild();
      }),
  );
  size.oninput = () => (el("span").textContent = size.value + "%");
  size.onchange = mode.onchange = rebuild;
  el("pause").onclick = () => {
    paused = !paused;
    el("pause").textContent = paused ? "Retomar" : "Pausar";
    restartStats();
  };
  el("swell").onclick = () => {
    swell = !swell;
    el("swell").setAttribute("aria-pressed", String(swell));
    restartStats();
  };
  const grid = floor.material.uniforms.grid!;
  el("grid").onclick = () => {
    grid.value = !grid.value;
    el("grid").setAttribute("aria-pressed", String(grid.value));
    restartStats();
  };
  measure.onclick = () => {
    paused = false;
    el("pause").textContent = "Pausar";
    time = 0;
    focus("map");
    orbit.enabled = false;
    controls.forEach((c) => (c.disabled = true));
    frames.length = cpu.length = 0;
    result.textContent = "Aquecimento · 2 s";
    startAt = performance.now() + 2000;
  };
  resize();
  rebuild();
  focus("map");
  measure.disabled = false;
  const fmt = (v: number) => v.toFixed(1);
  renderer.setAnimationLoop((now) => {
    const begin = performance.now();
    if (last && !paused) time += Math.min(0.25, (now - last) * 0.001);
    ground.move(time * 0.47, swell);
    floor.material.uniforms.clock!.value = time;
    if (view === "ramp") {
      crowd.follow(time, target, false);
      target.y = ground.height(target.x, target.z) + span * 0.13;
      delta.subVectors(target, orbit.target);
      camera.position.add(delta);
      orbit.target.copy(target);
    }
    const visible = crowd.update(
      time,
      ground.height,
      camera,
      (innerHeight * camera.zoom) / (2 * camera.top),
    );
    renderer.render(scene, camera);
    const load = performance.now() - begin;
    const { calls, triangles } = renderer.info.render;
    if (last) {
      live.push(now - last);
      work.push(load);
    }
    if (startAt && last >= startAt) {
      frames.push(now - last);
      cpu.push(load);
      const elapsed = now - startAt;
      const label = Math.ceil((10000 - elapsed) / 1000) + " s";
      if (measure.textContent !== label) {
        measure.textContent = label;
        result.textContent = "Medindo · mapa inteiro";
      }
      if (elapsed >= 10000) {
        const s = stats(frames);
        const sample = {
          count,
          visible,
          mode: mode.value,
          span,
          swell,
          grid: grid.value,
          width: canvas.width,
          height: canvas.height,
          ...s,
          cpuP50: stats(cpu).p50,
          slow: frames.filter((f) => f > 25).length,
          frames: frames.length,
          calls,
          triangles,
          poseBytes: crowd.poseBytes,
          heap: (
            performance as Performance & { memory?: { usedJSHeapSize: number } }
          ).memory?.usedJSHeapSize,
        };
        result.dataset.sample = JSON.stringify(sample);
        finish(
          count +
            " · " +
            mode.selectedOptions[0].text +
            " · " +
            fmt(s.fps) +
            " FPS · P50 " +
            fmt(s.p50) +
            " ms · P95 " +
            fmt(s.p95) +
            " ms · " +
            sample.slow +
            " quadros > 25 ms",
        );
      }
    }
    if (now >= next && live.length) {
      const s = stats(live);
      el("fps").textContent = fmt(s.fps);
      el("p95").textContent = " P95 " + fmt(s.p95) + " ms";
      el("draw").textContent =
        calls + " chamadas · " + triangles.toLocaleString("pt-BR") + " tri";
      el("cost").textContent =
        "CPU " +
        fmt(stats(work).p50) +
        " ms · poses " +
        Math.round(crowd.poseBytes / 1024) +
        " KiB";
      el("info").textContent =
        count +
        " ativos · " +
        visible +
        " em cena · " +
        (mode.value === "baked" ? "ciclo gravado" : "8 patas com IK");
      next = now + 700;
      live.length = work.length = 0;
    }
    last = now;
  });
}
start().catch((error) => {
  el("info").textContent = "Falha ao carregar a horda";
  console.error(error);
});
