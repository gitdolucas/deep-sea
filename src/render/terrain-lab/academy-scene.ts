import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { attackRangeTiles } from "../../game/combat-balance.js";
import type { DefenseLevel } from "../../game/types.js";
import { EnemyDazeFx } from "../enemy-daze-fx.js";
import { industrialCitadel } from "./industrial-citadel.js";
import { createField, makeSurface } from "./surface.js";
import { makeMaps, seabed } from "./seabed.js";
import { habitat } from "./habitat.js";
import { surfaceSampler } from "./stoneclaw-ground.js";
import { channels, point as routePoint } from "./shoal-paths.js";
import { bubbles } from "./bubble-water.js";
import { bubbleFx } from "./bubble-fx.js";
import { machineGun } from "./bubble-gun.js";
import { eelModel } from "./razor-model.js";
import { school } from "./razor-school.js";
import { seismicBed } from "./seismic-bed.js";
import { vibrationZone } from "./vibration-zone.js";
import { arcVisual } from "./shoal-arc.js";
import { shoalSource } from "./shoal-render.js";
import {
  schedule,
  span,
  towers,
  type Mission,
  type Levels,
  type Tower,
} from "./academy-plan.js";
import { arm, resolved } from "./academy-combat.js";

export async function battlefield(
  canvas: HTMLCanvasElement,
  m: Mission,
  hud = false,
) {
  const { doc, sites } = m;
  const [w, h] = doc.gridSize,
    scale = w / h;
  // Resolve the only asynchronous resource before allocating a WebGL context.
  const gltf = await new GLTFLoader().loadAsync(
    new URL(
      "../../../assets/enemies/versions/v2/stoneclaw/stoneclaw.glb",
      import.meta.url,
    ).href,
  );
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new T.Scene();
  scene.background = new T.Color(0x061e35);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 140);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minZoom = 0.75;
  orbit.maxZoom = 12;
  orbit.maxPolarAngle = Math.PI * 0.44;
  orbit.zoomToCursor = true;
  orbit.screenSpacePanning = false;
  function overview() {
    orbit.target.set((w - 1) / 2, 0.22, ((h - 1) * scale) / 2);
    camera.position.copy(orbit.target).add(new T.Vector3(-3, 34, 21));
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    orbit.update();
  }
  function rotate() {
    camera.position
      .sub(orbit.target)
      .applyAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2)
      .add(orbit.target);
    orbit.update();
  }
  function anchor(x: number, z: number) {
    return new T.Vector3(x, rest(x, z * scale) + 0.25, z * scale);
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const aspect = width / height,
      half = w * Math.max(hud ? 0.67 : 0.493, 0.564 / aspect);
    Object.assign(camera, {
      top: half,
      bottom: -half,
      left: -half * aspect,
      right: half * aspect,
    });
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  overview();
  const sun = new T.DirectionalLight(0xfff0dd, 2.65);
  sun.position.set(-12, 20, -10);
  scene.add(new T.HemisphereLight(0xc7eaff, 0x435072, 1.35), sun);
  const field = createField(doc, 42),
    maps = makeMaps(field, 42);
  const floor = new T.Mesh(makeSurface(field, 4), seabed(field, maps, true));
  const reef = habitat(doc, field, 42, maps, floor.geometry);
  const terrain = new T.Group();
  terrain.scale.z = scale;
  terrain.add(floor, reef);
  scene.add(terrain);
  const { height } = surfaceSampler(floor.geometry, scale);
  const rest = (x: number, z: number) => height(x, z, true);
  const fort = industrialCitadel(doc, rest, maps.detail);
  for (const t of towers) maps.shade(...sites[t], 0.55);
  const bed = seismicBed(floor.geometry, doc, sites.press);
  const stars = new EnemyDazeFx(scene);
  const press = vibrationZone(doc, rest, sites.press);
  const paths = channels(doc, rest);
  // A single instanced draw traces only the lanes in the upcoming wave.
  const arrowGeometry = new T.BufferGeometry();
  arrowGeometry.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.15, 0, -0.17, 0.14, 0, 0, -0.02, 0, 0, -0.02, 0, 0, 0.14, 0, 0,
        -0.15, 0, 0.17,
      ],
      3,
    ),
  );
  const arrows = new T.InstancedMesh(
    arrowGeometry,
    new T.MeshBasicMaterial({
      color: 0xb0fff8,
      transparent: true,
      opacity: 0.8,
      side: T.DoubleSide,
      depthWrite: false,
    }),
    paths.reduce((n, p) => n + Math.ceil(p[18].length), 0),
  );
  arrows.frustumCulled = false;
  scene.add(arrows);
  const sample = routePoint(),
    matrix = new T.Matrix4();
  function trace(lanes: number[], clock: number) {
    let count = 0;
    for (const lane of lanes) {
      const path = paths[lane][18];
      for (
        let d = ((clock * 0.7) % 1.5) + 0.35;
        d < path.length - 0.85;
        d += 1.5
      ) {
        path.at(d, sample);
        const { x, z, dx, dz } = sample;
        matrix
          .makeRotationY(-Math.atan2(dz, dx))
          .setPosition(x, rest(x, z) + 0.07, z);
        arrows.setMatrixAt(count++, matrix);
      }
    }
    arrows.count = count;
    arrows.instanceMatrix.needsUpdate = true;
  }
  function inspect(t: Tower) {
    const [x, z] = sites[t];
    orbit.target.set(x, rest(x, z * scale) + 0.36, z * scale);
    camera.position.copy(orbit.target).add(new T.Vector3(-5, 7, 10));
    camera.zoom = Math.min(camera.top, camera.right) / 2.4;
    camera.updateProjectionMatrix();
    orbit.update();
  }
  const arc = arcVisual(scale, rest, sites.arc);
  const eels = school(doc, rest);
  const swimmers = eelModel(eels);
  const gun = machineGun(scale, rest, sites.gun);
  const air = { gun: false, arrivals: [] as number[], hp: 0 };
  const water = bubbles(eels, gun.pivot, doc, rest, air);
  const spray = bubbleFx(water, gun.head);
  scene.add(
    fort.group,
    press.scene,
    arc.group,
    swimmers.mesh,
    gun.group,
    spray.mesh,
  );
  const source = shoalSource(gltf);
  let crowd: ReturnType<typeof source.create> | undefined;
  let lastSpawn = 0;
  function deploy(index: number, from: Levels, to: Levels) {
    const wave = schedule(m, index, to, paths, eels);
    lastSpawn = wave.lastSpawn;
    Object.assign(air, wave.air);
    crowd?.dispose();
    crowd = source.create(
      paths,
      wave.ground.agents.length,
      span,
      "ik",
      doc,
      true,
      wave.ground,
    );
    scene.add(crowd.group);
    arm(crowd.simulation!, water, from, to);
  }
  function waveStats() {
    const sim = crowd!.simulation!;
    return {
      damageDealt:
        (sim.combat?.stats.damage ?? 0) +
        (sim.zone?.stats.damage ?? 0) +
        water.stats.damage,
      enemiesDestroyed:
        (sim.combat?.stats.kills ?? 0) +
        (sim.zone?.stats.kills ?? 0) +
        water.stats.kills,
      enemiesLeaked: sim.citadel!.stats.razoreel + sim.citadel!.stats.stoneclaw,
      shocksLanded: sim.combat?.stats.hits ?? 0,
      bubblesFired: water.stats.shots,
    };
  }
  function advance(time: number) {
    const sim = crowd!.simulation!;
    water.advance(time, sim);
    return {
      done: resolved(time, lastSpawn, sim, eels),
      lastSpawn,
      damage: sim.citadel!.stats.damage,
      kills:
        (sim.combat?.stats.kills ?? 0) +
        (sim.zone?.stats.kills ?? 0) +
        water.stats.kills,
    };
  }
  // Drape the range indicator over the same mesh as the walking solver.
  const range = new T.LineLoop(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0x62ffed,
      transparent: true,
      opacity: 0.74,
      depthTest: false,
    }),
  );
  range.renderOrder = 8;
  scene.add(range);
  const point = new T.Vector3();
  let target: HTMLButtonElement | undefined;
  function highlight(t: Tower, level: number, marker?: HTMLButtonElement) {
    target = marker;
    range.visible = !!target;
    if (!target) return;
    const [x, z] = sites[t];
    const radius = attackRangeTiles(
      t === "arc"
        ? "arc_spine"
        : t === "gun"
          ? "bubble_shotgun"
          : "vibration_zone",
      (t === "arc" ? 3 : level) as DefenseLevel,
    );
    const points = Array.from({ length: 160 }, (_, i) => {
      const a = (i * Math.PI) / 80,
        u = x + radius * Math.cos(a),
        v = (z + radius * Math.sin(a)) * scale;
      return new T.Vector3(u, rest(u, v) + 0.05, v);
    });
    range.geometry.dispose();
    range.geometry = new T.BufferGeometry().setFromPoints(points);
    point.set(x, rest(x, z * scale) + 0.35, z * scale);
  }
  const projected = new T.Vector3();
  function draw(
    time: number,
    ambient: number,
    combat: boolean,
    preview?: number[],
  ) {
    arrows.visible = !!preview;
    if (preview) trace(preview, ambient);
    const sim = crowd?.simulation,
      drive = sim?.zone?.drive;
    const wave = drive?.wave(time);
    const strike = press.update(
      time,
      !!drive,
      combat,
      drive?.stage(time),
      wave,
    );
    bed.update(strike.age, !!drive && combat, wave);
    fort.update(time, sim?.citadel, combat);
    floor.material.uniforms.clock.value = ambient;
    gun.group.visible = air.gun;
    spray.mesh.visible = air.gun && combat;
    swimmers.mesh.visible = combat;
    if (air.gun) {
      gun.configure(water.pose);
      const { yaw, pitch, spin } = water.aim;
      gun.aim(yaw, pitch, spin);
      if (combat) spray.update(time);
    }
    if (combat) swimmers.update(time, true, camera, stars);
    const pixels = (canvas.clientHeight * camera.zoom) / (2 * camera.top);
    crowd?.update(time, height, camera, pixels, stars);
    stars.commit();
    arc.update(time, sim, combat, 1 / pixels);
    reef.updateMeadow(camera);
    renderer.render(scene, camera);
    if (target) {
      projected.copy(point).project(camera);
      target.style.left = (projected.x + 1) * 50 + "%";
      target.style.top = (1 - projected.y) * 50 + "%";
    }
  }
  function dispose() {
    observer.disconnect();
    orbit.dispose();
    crowd?.dispose();
    scene.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      if (
        obj instanceof T.Mesh ||
        obj instanceof T.Points ||
        obj instanceof T.Line
      ) {
        obj.geometry.dispose();
        for (const mat of Array.isArray(obj.material)
          ? obj.material
          : [obj.material])
          mat.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  return {
    overview,
    inspect,
    highlight,
    deploy,
    advance,
    draw,
    rotate,
    camera,
    anchor,
    waveStats,
    dispose,
  };
}
