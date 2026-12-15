import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import level1Url from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-l1.glb?url";
import level2Url from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-l2.glb?url";
import level3Url from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-l3.glb?url";
import type { DefenseLevel } from "../game/types.js";
import { VIBRATION_GONG_IDLE_SEC } from "./vibration-gong-timing.js";

const urls = { 1: level1Url, 2: level2Url, 3: level3Url };
const levels = [1, 2, 3] as const;

interface VibrationZoneModel {
  scene: THREE.Group;
  idle: THREE.AnimationClip;
  height: number;
}

export type VibrationZoneModels = Partial<Record<DefenseLevel, VibrationZoneModel>>;

const loads = new Map<DefenseLevel, Promise<VibrationZoneModel | null>>();

function loadVibrationZoneModel(level: DefenseLevel): Promise<VibrationZoneModel | null> {
  const cached = loads.get(level);
  if (cached) return cached;

  const pending = new GLTFLoader().loadAsync(urls[level]).then(({ scene, animations }) => {
    const idle = THREE.AnimationClip.findByName(animations, "Idle");
    const bounds = new THREE.Box3().setFromObject(scene);
    if (!idle || idle.duration <= 0 || bounds.isEmpty()) {
      throw new Error("Expected a bronze gong model with an Idle clip");
    }
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.userData.sharedVibrationZoneModel = true;
    });
    return { scene, idle, height: bounds.max.y };
  }).catch((error: unknown) => {
    loads.delete(level);
    console.warn(`[deep-sea] Failed to load Vibration Zone L${level}. Using fallback visual.`, error);
    return null;
  });
  loads.set(level, pending);
  return pending;
}

export async function loadVibrationZoneModels(): Promise<VibrationZoneModels> {
  const assets = await Promise.all(levels.map(loadVibrationZoneModel));
  const models: VibrationZoneModels = {};
  levels.forEach((level, i) => {
    const asset = assets[i];
    if (asset) models[level] = asset;
  });
  return models;
}

export class VibrationZoneTower extends THREE.Group {
  private readonly mixer: THREE.AnimationMixer;
  private readonly idleDuration: number;

  constructor(model: VibrationZoneModel) {
    super();
    const prop = model.scene.clone();
    prop.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.material = Array.isArray(object.material)
        ? object.material.map((material) => material.clone())
        : object.material.clone();
    });
    this.add(prop);
    this.mixer = new THREE.AnimationMixer(prop);
    this.mixer.clipAction(model.idle).play();
    this.idleDuration = model.idle.duration;
  }

  updateMotion(elapsedSeconds: number): void {
    const phase = (elapsedSeconds % VIBRATION_GONG_IDLE_SEC) / VIBRATION_GONG_IDLE_SEC;
    this.mixer.setTime(phase * this.idleDuration);
  }
}
