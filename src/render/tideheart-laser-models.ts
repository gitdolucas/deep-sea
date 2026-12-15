import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import level1Url from "../../assets/defenses/tideheart-laser/astrolabio/tideheart-laser-astrolabio-l1.glb?url";
import level2Url from "../../assets/defenses/tideheart-laser/astrolabio/tideheart-laser-astrolabio-l2.glb?url";
import level3Url from "../../assets/defenses/tideheart-laser/astrolabio/tideheart-laser-astrolabio-l3.glb?url";
import type { DefenseLevel } from "../game/types.js";

const urls = { 1: level1Url, 2: level2Url, 3: level3Url };
const levels = [1, 2, 3] as const;
export const TIDEHEART_PIVOT = "TideheartAstrolabePivot";
export const TIDEHEART_GIMBALS = [
  "TideheartGimbalPivot",
  "TideheartMeridianPivot",
  "TideheartEquatorPivot",
] as const;
export const TIDEHEART_EMITTERS = [
  "TideheartEmitter01",
  "TideheartEmitter02",
  "TideheartEmitter03",
] as const;

export type TideheartLaserModel = { scene: THREE.Group; height: number };
export type TideheartLaserModels = Partial<Record<DefenseLevel, TideheartLaserModel>>;

const loads = new Map<DefenseLevel, Promise<TideheartLaserModel | null>>();

function loadTideheartLaserModel(level: DefenseLevel): Promise<TideheartLaserModel | null> {
  const cached = loads.get(level);
  if (cached) return cached;

  const promise = new GLTFLoader().loadAsync(urls[level]).then(({ scene }) => {
    const pivot = scene.getObjectByName(TIDEHEART_PIVOT);
    const emitters = TIDEHEART_EMITTERS.slice(0, level);
    if (!pivot || emitters.some((name) => !pivot.getObjectByName(name))) {
      throw new Error("Expected the Astrolábio pivot and one crystal emitter per level");
    }
    const bounds = new THREE.Box3().setFromObject(scene);
    if (bounds.isEmpty()) throw new Error("Empty Tideheart Laser model");
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.userData.sharedTideheartLaserModel = true;
    });
    return { scene, height: bounds.max.y };
  }).catch((error: unknown) => {
    loads.delete(level);
    console.warn(`[deep-sea] Failed to load Tideheart Laser L${level}. Using fallback visual.`, error);
    return null;
  });
  loads.set(level, promise);
  return promise;
}

export async function loadTideheartLaserModels(): Promise<TideheartLaserModels> {
  const assets = await Promise.all(levels.map(loadTideheartLaserModel));
  const models: TideheartLaserModels = {};
  levels.forEach((level, i) => {
    const asset = assets[i];
    if (asset) models[level] = asset;
  });
  return models;
}
