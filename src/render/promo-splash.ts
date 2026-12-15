import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { MapDocument } from "../game/map-types.js";
import type { EnemyTypeKey } from "../game/types.js";
import { buildMapBoard, MAP_TILE_SURFACE_Y } from "./board.js";
import { buildDecorationsGroup } from "./decorations.js";
import { createDefenseTowerMesh } from "./defense-tower-visuals.js";
import { createEnemyModel, faceEnemyModel, seekEnemyModelMotion } from "./enemy-models.js";
import type { loadSceneAssets } from "./scene-assets.js";

const stage: MapDocument = {
  id: "promo-splash",
  name: "Deep Abyss TD",
  difficulty: "normal",
  gridSize: [13, 23],
  castle: { position: [6, 7], size: [1, 1], hp: 100 },
  paths: [
    { id: "left", waypoints: [[3, 19], [3, 13], [6, 13], [6, 7]] },
    { id: "right", waypoints: [[9, 19], [9, 13], [6, 13], [6, 7]] },
  ],
  decorations: [
    { type: "coral_fan", position: [4, 0, 15], rotation: -12, scale: 1.6 },
    { type: "anemone", position: [8, 0, 15], rotation: 12, scale: 1.55 },
    { type: "kelp_cluster", position: [3, 0, 9], rotation: 45, scale: 2.6 },
    { type: "kelp_cluster", position: [9, 0, 8], rotation: 155, scale: 2.1 },
    { type: "coral_branch", position: [4, 0, 8], rotation: 30, scale: 1.5 },
    { type: "rock_large", position: [8, 0, 8], rotation: -30, scale: 1.65 },
    { type: "coral_fan", position: [9, 0, 12], rotation: 20, scale: 1.45 },
    { type: "anemone", position: [4, 0, 11], rotation: -60, scale: 1.25 },
    { type: "kelp_cluster", position: [3, 0, 4], rotation: 95, scale: 3 },
    { type: "kelp_cluster", position: [9, 0, 3], rotation: 55, scale: 3.4 },
    { type: "rock_large", position: [4, 0, 4], rotation: 28, scale: 2.5 },
    { type: "coral_branch", position: [8, 0, 5], rotation: 50, scale: 2 },
  ],
  spawnPoints: [],
  defenses: [],
  waves: [],
};

/** Promotional still composed from the game's board, character, and defense models. */
export function renderPromoSplash(
  assets: Awaited<ReturnType<typeof loadSceneAssets>>,
  width: number,
  height: number,
): HTMLCanvasElement {
  const [, , , enemies, arc, tiles, bubble, citadel, laser, vibration] = assets;
  if (!citadel?.get(100) || !arc?.[3] || !bubble?.[3] || !laser?.[3] || !vibration?.[3] || !tiles.size) {
    throw new Error("The splash requires the original Citadel, defense and map tile models.");
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030b19);
  scene.fog = new THREE.FogExp2(0x081d31, 0.079);
  scene.add(new THREE.HemisphereLight(0x7ba8e0, 0x131333, 0.92));

  const key = new THREE.DirectionalLight(0x7dd7ff, 1.9);
  key.position.set(-3, 7, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.normalBias = 0.018;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -7 });
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xb782ff, 2.4);
  rim.position.set(3.3, 4, -4.5);
  scene.add(rim);

  const board = buildMapBoard(stage, { tileModels: tiles, citadelModels: citadel });
  board.citadel.root.scale.setScalar(2.78);
  board.citadel.root.rotation.y = -0.11;
  const crystal = board.citadel.root.getObjectByName("TideheartCrystal100");
  if (crystal instanceof THREE.Mesh && crystal.material instanceof THREE.MeshStandardMaterial) {
    crystal.material.emissive.setHex(0x17eaff);
    crystal.material.emissiveIntensity = 3.4;
  }
  scene.add(board.root, buildDecorationsGroup(stage, tiles));

  const crystalLight = new THREE.PointLight(0x22e1ff, 25, 7, 2);
  scene.updateMatrixWorld(true);
  board.citadel.getCrystalWorldCenter(crystalLight.position);
  crystalLight.position.z += .26;
  scene.add(crystalLight);

  const colossusFill = new THREE.PointLight(0x9ea2ff, 17, 7, 2);
  colossusFill.position.set(.68, 1.87, 4.05);
  scene.add(colossusFill);

  const towers = [
    { type: "arc_spine", position: [-1.46, -.42], yaw: .32 },
    { type: "tideheart_laser", position: [1.66, -.62], yaw: -.3 },
    { type: "bubble_shotgun", position: [-2.6, 1.4], yaw: .62 },
    { type: "vibration_zone", position: [2.63, 1.12], yaw: -.62 },
  ] as const;
  for (const { type, position: [x, z], yaw } of towers) {
    const tower = createDefenseTowerMesh(type, type, 3, null, arc, bubble, laser, vibration);
    tower.position.set(x, MAP_TILE_SURFACE_Y, z);
    tower.rotation.y = yaw;
    tower.scale.setScalar(1.25);
    scene.add(tower);
  }

  function stageEnemy(type: EnemyTypeKey, x: number, z: number, yaw: number, scale: number, phase: number): void {
    const asset = enemies[type];
    if (!asset) throw new Error(`Missing ${type} model for the splash.`);
    const { model, motion } = createEnemyModel(asset);
    model.position.set(x, MAP_TILE_SURFACE_Y + model.position.y + (type === "razoreel" ? .46 : 0), z);
    model.scale.multiplyScalar(scale);
    faceEnemyModel(model, { dx: Math.sin(yaw), dz: Math.cos(yaw) });
    if (motion) seekEnemyModelMotion(motion, phase);
    scene.add(model);
  }

  stageEnemy("abyssal_colossus", .04, 1.64, .57, 1.66, .8);
  stageEnemy("razoreel", -1.76, .96, .94, 1.12, .24);
  stageEnemy("razoreel", 1.96, .59, -.36, 1.06, .49);
  stageEnemy("stoneclaw", -.8, 3.12, .44, .96, .18);
  stageEnemy("stoneclaw", 1.24, 3.36, -.36, .9, .66);
  stageEnemy("stoneclaw", -1.63, 2.55, .82, .8, .46);
  stageEnemy("stoneclaw", 2.02, 2.61, -.84, .85, .94);

  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.receiveShadow = true;
    object.castShadow = !(object instanceof THREE.InstancedMesh);
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.26;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .18);
  scene.environment = environment.texture;
  scene.environmentIntensity = .36;

  const camera = new THREE.PerspectiveCamera(43, width / height, .1, 60);
  camera.position.set(.57, 5.78, 8.9);
  camera.lookAt(0, 1.05, -.65);
  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), .45, .64, .98);
  const outputPass = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(outputPass);
  composer.render();

  const still = document.createElement("canvas");
  still.width = width;
  still.height = height;
  const context = still.getContext("2d", { alpha: false })!;
  context.drawImage(renderer.domElement, 0, 0);
  const vignette = context.createRadialGradient(width * .5, height * .47, width * .27, width * .5, height * .5, height * .64);
  vignette.addColorStop(0, "transparent");
  vignette.addColorStop(1, "#040c20e6");
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);
  outputPass.dispose();
  bloom.dispose();
  composer.dispose();
  environment.dispose();
  room.dispose();
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return still;
}
