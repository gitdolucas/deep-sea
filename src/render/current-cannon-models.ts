import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import level1 from "../../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-l1.glb?url";
import level2 from "../../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-l2.glb?url";
import level3 from "../../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-l3.glb?url";
import type { DefenseLevel } from "../game/types.js";

export interface CurrentCannonModel {
  scene: THREE.Group;
  height: number;
}

export type CurrentCannonModels = Partial<Record<DefenseLevel, CurrentCannonModel>>;

const urls = { 1: level1, 2: level2, 3: level3 };
let modelsPromise: Promise<CurrentCannonModels> | undefined;

export function loadCurrentCannonModels(): Promise<CurrentCannonModels> {
  return modelsPromise ??= loadModels();
}

async function loadModels(): Promise<CurrentCannonModels> {
  const models: CurrentCannonModels = {};
  const loader = new GLTFLoader();
  await Promise.all(([1, 2, 3] as const).map(async (level) => {
    try {
      const { scene } = await loader.loadAsync(urls[level]);
      const base = scene.getObjectByName("CurrentBase");
      const pivot = scene.getObjectByName("CurrentAimPivot");
      const muzzle = pivot?.getObjectByName("CurrentMuzzle");
      const bounds = new THREE.Box3().setFromObject(scene);
      if (!base || !pivot || base.parent !== pivot.parent || !muzzle || bounds.isEmpty()) {
        throw new Error("Expected separate Pressure Nautilus base, aiming pivot, and muzzle");
      }
      scene.traverse((part) => {
        if (part instanceof THREE.Mesh) part.geometry.userData.sharedCurrentCannonModel = true;
      });
      models[level] = { scene, height: bounds.max.y };
    } catch (error) {
      modelsPromise = undefined;
      console.warn(`[deep-sea] Failed to load Pressure Nautilus L${level}. Using fallback visual.`, error);
    }
  }));
  return models;
}
