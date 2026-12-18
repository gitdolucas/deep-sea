import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import level1Url from "../../assets/defenses/bubble-shotgun/craca/bubble-shotgun-craca-l1.glb?url";
import level2Url from "../../assets/defenses/bubble-shotgun/craca/bubble-shotgun-craca-l2.glb?url";
import level3Url from "../../assets/defenses/bubble-shotgun/craca/bubble-shotgun-craca-l3.glb?url";
import type { DefenseLevel } from "../game/types.js";

const modelUrls = { 1: level1Url, 2: level2Url, 3: level3Url };
const pivotName = "BubbleAimPivot";

export interface BubbleShotgunModel {
  scene: THREE.Group;
  height: number;
}

export type BubbleShotgunModels = Partial<Record<DefenseLevel, BubbleShotgunModel>>;

const loads = new Map<DefenseLevel, Promise<BubbleShotgunModel | null>>();

function loadBubbleShotgunModel(level: DefenseLevel): Promise<BubbleShotgunModel | null> {
  const cached = loads.get(level);
  if (cached) return cached;

  const promise = new GLTFLoader().loadAsync(modelUrls[level]).then(({ scene }) => {
    const base = scene.getObjectByName("BubbleBase");
    const pivot = scene.getObjectByName(pivotName);
    const head = pivot?.getObjectByName("BubbleHead");
    if (!pivot || !(base instanceof THREE.Mesh) || !(head instanceof THREE.Mesh) ||
        base.parent !== pivot.parent || !pivot.getObjectByName("BubbleMuzzle")) {
      throw new Error("Expected separate Bubble Machine Gun base, aiming head and muzzle");
    }
    const bounds = new THREE.Box3().setFromObject(scene);
    if (bounds.isEmpty()) throw new Error("Empty Bubble Machine Gun model");
    base.geometry.userData.sharedBubbleShotgunModel = true;
    head.geometry.userData.sharedBubbleShotgunModel = true;
    return { scene, height: bounds.max.y };
  }).catch((error: unknown) => {
    loads.delete(level);
    console.warn(`[deep-sea] Failed to load Bubble Machine Gun L${level}. Using fallback visual.`, error);
    return null;
  });
  loads.set(level, promise);
  return promise;
}

export async function loadBubbleShotgunModels(): Promise<BubbleShotgunModels> {
  const levels = [1, 2, 3] as const;
  const assets = await Promise.all(levels.map(loadBubbleShotgunModel));
  const models: BubbleShotgunModels = {};
  levels.forEach((level, i) => {
    const asset = assets[i];
    if (asset) models[level] = asset;
  });
  return models;
}

export function cloneBubbleShotgun(model: BubbleShotgunModel): THREE.Group {
  const tower = model.scene.clone();
  tower.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((material) => material.clone())
        : obj.material.clone();
    }
  });
  return tower;
}

