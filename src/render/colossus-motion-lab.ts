import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ENEMY_BASE_SPEED_TILES_PER_SEC, ENEMY_ENTRANCE_SECONDS, ENRAGED_ENEMY_SPEED_MULT } from "../game/enemy-stats.js";
import { iceSlipAngle } from "./supply-card-fx.js";
import { CartoonOutline } from "./cartoon-outline.js";
import { CLIMB_EDGE_Z, CLIMB_RISE } from "./colossus-climb.js";
import { COLORS } from "./constants.js";
import { EnemyArmorBreakFx } from "./enemy-armor-break-fx.js";
import { EnemyDazeFx } from "./enemy-daze-fx.js";
import { startEnemyEntranceVisual, type EnemyEntranceVisual } from "./enemy-entrance-visual.js";
import {
  faceEnemyModel, loadEnemyModels, releaseEnemyModel, startEnemyModelDeath, stepEnemyModelDeath,
  stepEnemyModelMotion, type EnemyLocomotion,
} from "./enemy-models.js";
import { createEnemyVisual, poseEnemyCannonDaze, poseEnemyIceStun, type EnemyVisualBuild } from "./enemy-visuals.js";
import { SPAWN_SHAFT_DEPTH, SPAWN_SHAFT_RADIUS } from "./spawn-shaft.js";

type Mode = "walk" | "turn" | "ramp" | "spawn" | "stun" | "air" | "slip" | "run" | "death";
const TYPE = "abyssal_colossus";
const DEATH_START = 1.45;
const ARMOR_BREAK_AT = 4.8;
const WALK_SPEED = ENEMY_BASE_SPEED_TILES_PER_SEC[TYPE];
const RAMP_PROFILE = [[-4, 0], [-1.3, 0], [0.7, .9], [1.5, .9], [3.5, 0], [5, 0]] as const;
const FLAT_PROFILE = [[-4, 0], [5, 0]] as const;
const GROUND_WIDTH = 5.6;
const descriptions: Record<Mode, string> = {
  walk: "Marcha em terreno plano · transferência de peso, braços e tentáculos.",
  turn: "Tangente da curva muda continuamente · tronco antecipa, tentáculos acompanham.",
  ramp: "Subida, platô e descida a 24° · equilíbrio entre quadril, torso e pernas.",
  spawn: "Escalada de uma célula · apoio das mãos, impulso e apresentação de gladiador.",
  stun: "Caminhada → tontura no solo → retomada da marcha.",
  air: "Suspensão → busca de equilíbrio → pouso.",
  slip: "Deslize no gelo · braços de Suspenso, pés rápidos e corpo rente ao chão.",
  run: "Guarda lateral → quebra da armadura → marcha acelerada.",
  death: "Morte · joelhos cedem, braços tentam segurar o peso e o peito toca o chão.",
};
const duration: Record<Mode, number> = {
  walk: 12, turn: 18, ramp: 17.2, spawn: ENEMY_ENTRANCE_SECONDS[TYPE] + 3, stun: 9, air: 9, slip: 7.5, run: 12, death: 4.5,
};
const curve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-1.5, 0, -2.2), new THREE.Vector3(-1.4, 0, -.7),
  new THREE.Vector3(-.6, 0, .6), new THREE.Vector3(.9, 0, 1.2), new THREE.Vector3(1.7, 0, 2.5),
]);
const curveLength = curve.getLength();
duration.turn = curveLength / WALK_SPEED;
const viewport = document.querySelector<HTMLElement>("#viewport")!;
const state = document.querySelector<HTMLElement>("#state")!;
const hint = document.querySelector<HTMLElement>("#hint")!;
const loading = document.querySelector<HTMLElement>("#loading")!;
const rig = document.querySelector<HTMLSelectElement>("#rig")!;
const armor = document.querySelector<HTMLInputElement>("#armor")!;
const armorLabel = document.querySelector<HTMLElement>("#armor-label")!;
const speed = document.querySelector<HTMLSelectElement>("#speed")!;
const pause = document.querySelector<HTMLButtonElement>("#pause")!;
const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-mode]"));
const params = new URLSearchParams(location.search);
const requestedMode = params.get("mode");
let mode: Mode = requestedMode && Object.hasOwn(descriptions, requestedMode) ? requestedMode as Mode : "ramp";
let paused = false;
let elapsed = 0;
let traveled = 0;
let previousTime = 0;
let visual: EnemyVisualBuild | undefined;
let entrance: EnemyEntranceVisual | undefined;
let death: THREE.AnimationAction | undefined;
const position = new THREE.Vector3();
const direction = new THREE.Vector3();
const target = new THREE.Vector3();
const targetDelta = new THREE.Vector3();

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
viewport.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.background);
scene.fog = new THREE.Fog(COLORS.background, 10, 21);
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, .03).texture;
room.dispose();
pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xe3efff, 0x42344d, 2.05));
const light = new THREE.DirectionalLight(0xffeada, 2.5);
light.position.set(3, 8, 4);
light.castShadow = true;
light.shadow.mapSize.set(1024, 1024);
light.shadow.camera.left = light.shadow.camera.bottom = -6;
light.shadow.camera.right = light.shadow.camera.top = 6;
light.shadow.normalBias = .025;
scene.add(light);
const fill = new THREE.DirectionalLight(0x78b9e8, .85);
fill.position.set(-5, 2, -3);
scene.add(fill);

const camera = new THREE.PerspectiveCamera(39, 1, .1, 80);
const controls = new OrbitControls(camera, renderer.domElement);
let followClimb = false;
controls.addEventListener("start", () => { followClimb = false; });
controls.enableDamping = true;
controls.minDistance = 2.8;
controls.maxDistance = 13;
controls.maxPolarAngle = Math.PI / 2 - .02;
controls.enablePan = false;
const outline = new CartoonOutline();
const daze = new EnemyDazeFx(scene);
const armorBreak = new EnemyArmorBreakFx(scene);
const terrain = new THREE.Group();
scene.add(terrain);
const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x26394c, roughness: .91 });
const iceMaterial = new THREE.MeshStandardMaterial({ color: 0x4882a8, roughness: .29 });
const rampMaterial = new THREE.MeshStandardMaterial({ color: 0x355369, roughness: .91 });
const shaftMaterial = new THREE.MeshStandardMaterial({ color: 0x141728, roughness: 1, side: THREE.DoubleSide });
const gridMaterial = new THREE.LineBasicMaterial({ color: 0x688b9a, transparent: true, opacity: .35 });

function gradeHeight(z: number): number {
  for (let i = 1; i < RAMP_PROFILE.length; i++) {
    const [a, y0] = RAMP_PROFILE[i - 1]!;
    const [b, y1] = RAMP_PROFILE[i]!;
    if (z <= b) return THREE.MathUtils.lerp(y0, y1, THREE.MathUtils.clamp((z - a) / (b - a), 0, 1));
  }
  return 0;
}

function terrainHeight(z: number): number {
  return mode === "ramp" ? gradeHeight(z) : 0;
}

function terrainOffset(forward: number): number {
  return terrainHeight(position.z + forward * direction.z) - position.y;
}

function clearTerrain(): void {
  for (const object of terrain.children) {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) object.geometry.dispose();
  }
  terrain.clear();
}

function addTerrainMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  terrain.add(mesh);
  return mesh;
}

function buildTerrain(): void {
  clearTerrain();
  if (mode === "spawn" && rig.value === "procedural") {
    // A side cut through the lane makes the lower stance and the ledge contacts visible.
    for (let z = -2; z <= 1; z++) {
      const upper = z >= 0;
      const height = 0.21 + (upper ? CLIMB_RISE : 0);
      for (let x = -1; x <= 1; x++) {
        const cell = addTerrainMesh(new RoundedBoxGeometry(0.994, height, 0.994, 2, 0.025),
          x === 0 ? rampMaterial : groundMaterial);
        cell.position.set(x, (upper ? 0 : -CLIMB_RISE) - height / 2, CLIMB_EDGE_Z + z + 0.5);
      }
    }
    return;
  }
  if (mode === "spawn") {
    const extent = GROUND_WIDTH / 2;
    const shape = new THREE.Shape().moveTo(-extent, -extent).lineTo(extent, -extent).lineTo(extent, extent).lineTo(-extent, extent).closePath();
    shape.holes.push(new THREE.Path().absarc(0, 0, SPAWN_SHAFT_RADIUS, 0, Math.PI * 2, true));
    addTerrainMesh(new THREE.ShapeGeometry(shape, 40), groundMaterial).rotation.x = -Math.PI / 2;
    const wall = addTerrainMesh(new THREE.CylinderGeometry(SPAWN_SHAFT_RADIUS, SPAWN_SHAFT_RADIUS * .88, SPAWN_SHAFT_DEPTH, 40, 1, true), shaftMaterial);
    wall.position.y = -SPAWN_SHAFT_DEPTH / 2;
    const bottom = addTerrainMesh(new THREE.CircleGeometry(SPAWN_SHAFT_RADIUS * .88, 40), shaftMaterial);
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = -SPAWN_SHAFT_DEPTH;
    return;
  }
  const profile = mode === "ramp" ? RAMP_PROFILE : FLAT_PROFILE;
  const half = GROUND_WIDTH / 2;
  const lines: number[] = [];
  for (let i = 1; i < profile.length; i++) {
    const [z0, y0] = profile[i - 1]!;
    const [z1, y1] = profile[i]!;
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([
      -half, y0, z0, half, y0, z0, half, y1, z1, -half, y1, z1,
    ], 3));
    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    geometry.computeVertexNormals();
    addTerrainMesh(geometry, mode === "slip" ? iceMaterial : y0 === y1 ? groundMaterial : rampMaterial);
    for (let x = -half; x <= half + .001; x += half / 4) lines.push(x, y0 + .006, z0, x, y1 + .006, z1);
    const count = Math.ceil((z1 - z0) / .5);
    for (let j = 0; j <= count; j++) {
      const t = j / count;
      const z = THREE.MathUtils.lerp(z0, z1, t);
      const y = THREE.MathUtils.lerp(y0, y1, t) + .006;
      lines.push(-half, y, z, half, y, z);
    }
  }
  const grid = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
  terrain.add(new THREE.LineSegments(grid, gridMaterial));
}

function samplePath(): void {
  if (mode === "turn") {
    const u = Math.min(traveled / curveLength, 1);
    curve.getPointAt(u, position);
    curve.getTangentAt(u, direction);
  } else {
    const start = mode === "spawn" ? 0 : mode === "ramp" ? -1.7 : -2.3;
    position.set(0, 0, start + traveled);
    direction.set(0, 0, 1);
  }
  position.y = terrainHeight(position.z);
}

function frameActor(blend: number, resetView = false): void {
  if (!visual) return;
  const climbing = mode === "spawn" && !!visual.motion?.colossus;
  const phase = elapsed / ENEMY_ENTRANCE_SECONDS[TYPE];
  const rise = THREE.MathUtils.smoothstep(phase, 0.17, 0.61);
  target.copy(visual.root.position);
  target.y += climbing ? -0.08 + 0.88 * rise : 1;
  if (climbing) target.z -= 0.54 * (1 - rise);
  if (mode === "death") {
    const drop = THREE.MathUtils.smoothstep(elapsed - DEATH_START, 0.2, 1.62);
    target.y -= 0.22 + 0.44 * drop;
    target.z += (visual.motion?.colossus ? 0.46 : -0.35) * drop;
  }
  targetDelta.subVectors(target, controls.target).multiplyScalar(blend);
  controls.target.add(targetDelta);
  camera.position.add(targetDelta);
  if (resetView) {
    followClimb = climbing;
    camera.position.set(3.45, 1.85, 3.35).add(controls.target);
    if (mode === "death") camera.position.set(-3.91, 1.13, 1.97).add(controls.target);
    if (mode === "run") camera.position.set(1.45, 1.02, 4.1).add(controls.target);
  }
  // Reveal the leading boot in profile, then the palms from the front. Orbit input takes over.
  if (followClimb) {
    const reveal = THREE.MathUtils.smoothstep(phase, 0.34, 0.745);
    const azimuth = -1.82 * (1 - reveal);
    camera.position.set(4.55 * Math.sin(azimuth), 1.66 - 0.56 * reveal, 4.55 * Math.cos(azimuth)).add(controls.target);
  }
}

const assets = await loadEnemyModels(new Set([TYPE]), [TYPE]);
if (!assets[TYPE]) {
  loading.textContent = "Falha ao carregar modelo 3D do Colossus.";
  throw new Error("Colossus model unavailable");
}
duration.death = DEATH_START + (assets[TYPE].clips?.death?.duration ?? 2) + 1.05;

function reset(resetView = false): void {
  entrance?.finish();
  entrance = undefined;
  death = undefined;
  armorBreak.dispose();
  daze.commit();
  if (visual) {
    releaseEnemyModel(visual.model, visual.motion);
    visual.root.removeFromParent();
  }
  elapsed = traveled = 0;
  visual = createEnemyVisual(TYPE, null, null, null, assets, armor.checked);
  if (!visual.model || !visual.motion) throw new Error("Colossus animation rig unavailable");
  if (rig.value === "original") visual.motion.colossus = undefined;
  if (mode === "run") {
    hint.textContent = visual.motion.colossus
      ? armor.checked ? descriptions.run : "Fúria · marcha acelerada após perder a armadura."
      : "Fúria original · passada curta e braços soltos.";
  } else if (mode === "walk") {
    hint.textContent = armor.checked && visual.motion.colossus
      ? "Com armadura · passada larga, guarda cruzada e punho recuado para o golpe." : descriptions.walk;
  }
  visual.model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.frustumCulled = false;
    }
  });
  outline.apply(visual.root);
  scene.add(visual.root);
  samplePath();
  visual.root.position.copy(position);
  faceEnemyModel(visual.model, { dx: direction.x, dz: direction.z });
  if (mode === "spawn") {
    const shaft = visual.motion.colossus ? undefined : new THREE.Vector4(0, 0, 0, SPAWN_SHAFT_RADIUS);
    entrance = startEnemyEntranceVisual(visual, shaft);
    entrance.pose(0);
  }
  const phase = mode === "spawn" ? "ENTRADA" : mode === "run" && !visual.armor ? "FÚRIA"
    : visual.armor && visual.motion.colossus ? "GUARDA" : "MARCHA";
  state.textContent = `${phase} · 0.0 s`;
  frameActor(1, resetView);
  controls.update();
}

function update(dt: number): void {
  if (!visual?.model || !visual.motion) return;
  elapsed += dt;
  if (elapsed >= duration[mode]) { reset(); return; }
  if (mode === "death" && elapsed >= DEATH_START) {
    death ??= startEnemyModelDeath(visual.motion);
    if (death) {
      const seconds = Math.min(elapsed - DEATH_START, death.getClip().duration);
      stepEnemyModelDeath(visual.motion, death, seconds);
      state.textContent = `MORTE · ${seconds.toFixed(1)} s`;
      return;
    }
  }
  if (mode === "run" && elapsed >= ARMOR_BREAK_AT && visual.armor?.visible) {
    armorBreak.shatter(visual.root, visual.armor, TYPE, 0);
  }
  armorBreak.update(dt);
  const armored = visual.armor?.visible;
  let locomotion: EnemyLocomotion = mode === "run" && !armored ? "run" : "walk";
  let move = WALK_SPEED * dt * (locomotion === "run" ? ENRAGED_ENEMY_SPEED_MULT : 1);
  let dazed: number | undefined;
  let airborne: number | undefined;
  let liftWeight = 0;
  if (mode === "stun" && elapsed >= 2 && elapsed < 4.6) {
    locomotion = "stun";
    dazed = elapsed - 2;
    move = 0;
  }
  if (mode === "slip" && elapsed >= 1.35 && elapsed < 5.55) {
    locomotion = "slip";
    dazed = elapsed - 1.35;
  }
  if (mode === "air" && elapsed >= 2 && elapsed < 5.1) {
    locomotion = "air";
    airborne = elapsed - 2;
    liftWeight = THREE.MathUtils.smoothstep(airborne, 0, .55) * (1 - THREE.MathUtils.smoothstep(airborne, 2.35, 3.1));
    move = 0;
  }
  if (mode === "spawn") {
    const spawnDuration = ENEMY_ENTRANCE_SECONDS[TYPE];
    if (elapsed < spawnDuration) {
      entrance?.pose(elapsed / spawnDuration);
      state.textContent = `ENTRADA · ${elapsed.toFixed(1)} s`;
      return;
    }
    if (entrance) { entrance.finish(); entrance = undefined; }
  }
  traveled += move;
  samplePath();
  const grade = (terrainHeight(position.z + .04) - terrainHeight(position.z - .04)) / .08 * direction.z;
  visual.root.position.copy(position);
  visual.root.position.y += liftWeight * .81;
  visual.body.position.set(0, 0, 0);
  visual.body.rotation.set(0, 0, 0);
  const heading = { dx: direction.x, dz: direction.z };
  faceEnemyModel(visual.model, heading);
  if (locomotion === "slip") visual.model.rotation.y += iceSlipAngle(dazed!);
  let dazeWeight = 0;
  if (airborne !== undefined) {
    poseEnemyCannonDaze(visual, airborne, liftWeight);
    dazeWeight = liftWeight;
  } else {
    dazeWeight = poseEnemyIceStun(visual, dazed, Math.atan2(heading.dx, heading.dz), dt);
  }
  stepEnemyModelMotion(visual.motion, move, dt, locomotion, undefined, terrainOffset, liftWeight);
  if (dazed !== undefined || airborne !== undefined) daze.record(visual, TYPE, dazed ?? airborne!, dazeWeight);
  const phase = locomotion === "slip" ? "DESLIZE" : locomotion === "stun" ? "DIZZY" : locomotion === "air" ? "SUSPENSO" : locomotion === "run" ? "FÚRIA"
    : armored && visual.motion.colossus ? "GUARDA" : "MARCHA";
  const angle = Math.round(THREE.MathUtils.radToDeg(Math.atan(grade)));
  state.textContent = `${phase} · ${elapsed.toFixed(1)} s${mode === "ramp" ? ` · ${angle > 0 ? "+" : ""}${angle}°` : ""}`;
}

function changeMode(next: Mode): void {
  mode = next;
  armorLabel.textContent = mode === "run" ? "Armadura inicial" : "Armadura";
  modeButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  hint.textContent = mode === "spawn" && rig.value === "original" ? "Entrada original pelo poço." : descriptions[mode];
  if (mode === "death" && rig.value === "original") hint.textContent = "Morte original · queda de costas.";
  buildTerrain();
  reset(true);
}

function resize(): void {
  const { clientWidth: width, clientHeight: height } = viewport;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

modeButtons.forEach(button => button.addEventListener("click", () => {
  if (button.dataset.mode === "run") armor.checked = true;
  changeMode(button.dataset.mode as Mode);
}));
armor.addEventListener("change", () => reset());
rig.addEventListener("change", () => changeMode(mode));
pause.addEventListener("click", () => {
  paused = !paused;
  pause.textContent = paused ? "Continuar" : "Pausar";
  pause.setAttribute("aria-pressed", String(paused));
});
document.querySelector("#replay")?.addEventListener("click", () => reset());
new ResizeObserver(resize).observe(viewport);
armor.checked = params.has("armor") ? params.get("armor") === "1" : mode === "run";
changeMode(mode);
resize();
loading.remove();
renderer.setAnimationLoop(time => {
  const dt = previousTime ? Math.min((time - previousTime) / 1000, .075) * Number(speed.value) : 0;
  previousTime = time;
  if (!paused) {
    update(dt);
    daze.commit();
  }
  frameActor(1 - Math.exp(-dt * 6));
  controls.update();
  outline.render(renderer, scene, camera);
});
