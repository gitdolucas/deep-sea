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
import { maxSpanPercent } from "./shoal-simulation.js";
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
  let simulate = !new URLSearchParams(location.search).has("load"),
    count = simulate ? 2000 : 500,
    requestedSize = 17,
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
  const ring = new T.Mesh(
    new T.RingGeometry(0.88, 1, 40),
    new T.MeshBasicMaterial({
      color: 0xffbc73,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  ring.renderOrder = 10;
  scene.add(ring);
  let selected:
    | {
        id: number;
        x: number;
        z: number;
        hp: number;
        path: number;
        radius: number;
      }
    | undefined;
  let selectedId = 0;
  const ray = new T.Raycaster(),
    press = new T.Vector2();
  canvas.addEventListener("pointerdown", (e) =>
    press.set(e.clientX, e.clientY),
  );
  canvas.addEventListener("pointerup", (e) => {
    if (
      startAt ||
      !crowd?.simulation ||
      e.button !== 0 ||
      Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5
    )
      return;
    // The user can pick immediately after a camera preset, before render.
    camera.updateMatrixWorld();
    ray.setFromCamera(
      new T.Vector2(
        (2 * e.clientX) / innerWidth - 1,
        1 - (2 * e.clientY) / innerHeight,
      ),
      camera,
    );
    const hit = ray.intersectObject(floor, false)[0]?.point;
    selected =
      hit &&
      crowd.simulation.nearest(
        hit.x,
        (hit.z * h) / w,
        Math.max(span, (18 * camera.top) / (innerHeight * camera.zoom)),
      );
    selectedId = selected?.id ?? 0;
  });
  function updateSelection() {
    if (selected?.id !== selectedId) selected = undefined;
    ring.visible = !!selected;
    if (selected) {
      const { x, z, radius } = selected;
      ring.position.set(x, ground.height(x, z) + radius * 0.26, z);
      ring.scale.setScalar(
        Math.max(radius, (16 * camera.top) / (camera.zoom * innerHeight)),
      );
      ring.quaternion.copy(camera.quaternion);
    }
    const text = selected
      ? "Alvo #" +
        selected.id +
        " · Rota " +
        (selected.path + 1) +
        " · " +
        selected.hp +
        " PV"
      : "";
    if (el("selected").textContent !== text) el("selected").textContent = text;
  }
  function rebuild() {
    time = 0;
    selected = undefined;
    size.max = String(simulate ? maxSpanPercent(count) : 20);
    size.value = String(Math.min(requestedSize, Number(size.max)));
    el("sim").setAttribute("aria-pressed", String(simulate));
    el("load").setAttribute("aria-pressed", String(!simulate));
    buttons.forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(count === Number(b.textContent!.replace(".", ""))),
      ),
    );
    el("routes").textContent = "";
    el("movement").textContent = "";

    restartStats();
    crowd?.dispose();
    span = Number(size.value) / 100;
    el("span").textContent = size.value + "%";
    crowd = source.create(
      paths,
      count,
      span,
      mode.value as Mode,
      simulate ? doc : undefined,
    );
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
  el("sim").onclick = () => {
    simulate = true;
    rebuild();
  };
  el("load").onclick = () => {
    requestedSize = Number(size.value);
    simulate = false;
    rebuild();
  };
  el("reset").onclick = rebuild;
  buttons.forEach(
    (button) =>
      (button.onclick = () => {
        count = Number(button.textContent!.replace(".", ""));
        rebuild();
      }),
  );
  size.oninput = () => (el("span").textContent = size.value + "%");
  size.onchange = () => {
    requestedSize = Number(size.value);
    rebuild();
  };
  mode.onchange = rebuild;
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
    rebuild();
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
    const sim = crowd.simulation;
    sim?.advance(time);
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
    updateSelection();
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
          simulation: !!sim,
          tick: sim?.tick,
          exits: sim && Array.from(sim.exits),
          alive: sim && Array.from(sim.alive),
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
          (sim ? "Desvio · " : "Carga · ") +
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
      if (sim) {
        el("movement").textContent =
          sim.avoiding + " desviando · " + size.max + "% máx.";
        el("routes").textContent =
          "Rota · vivos / saídas\n" +
          Array.from(
            sim.alive,
            (n, i) => "0" + (i + 1) + "   · " + n + " / " + sim.exits[i],
          ).join("\n");
      }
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
