import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import colossusUrl from "../../assets/enemies/abyssal-colossus/abyssal-colossus.glb?url";
import razoreelUrl from "../../assets/enemies/razoreel/razoreel.glb?url";
import stoneclawUrl from "../../assets/enemies/stoneclaw/stoneclaw.glb?url";
import type { EnemyTypeKey } from "../game/types.js";

/** Longest horizontal dimension in tile units, plus clearance for the swimming eel. */
const MODEL_CONFIG = {
  stoneclaw: { url: stoneclawUrl, footprint: 0.94, hoverY: 0 },
  razoreel: { url: razoreelUrl, footprint: 1.2, hoverY: 0.14 },
  abyssal_colossus: { url: colossusUrl, footprint: 1.95, hoverY: 0 },
} satisfies Record<EnemyTypeKey, { url: string; footprint: number; hoverY: number }>;

const HP_BAR_CLEARANCE = 0.12;
const DEATH_BLEND_SECONDS = 0.1;

interface EnemyModelAsset {
  template: THREE.Group;
  hpBarY: number;
  clips?: {
    move: THREE.AnimationClip;
    idle: THREE.AnimationClip;
    death?: THREE.AnimationClip;
    stride: number;
  };
}

export type EnemyModels = Partial<Record<EnemyTypeKey, EnemyModelAsset>>;

export interface EnemyModelMotion {
  mixer: THREE.AnimationMixer;
  move: THREE.AnimationAction;
  idle: THREE.AnimationAction;
  death?: THREE.AnimationClip;
  stride: number;
  weight: number;
}

const loads = new Map<EnemyTypeKey, Promise<EnemyModelAsset | null>>();

function loadEnemyModel(type: EnemyTypeKey): Promise<EnemyModelAsset | null> {
  const cached = loads.get(type);
  if (cached) return cached;

  const { url, footprint, hoverY } = MODEL_CONFIG[type];
  const promise = new GLTFLoader()
    .loadAsync(url)
    .then(({ scene, animations }) => {
      const bounds = new THREE.Box3().setFromObject(scene, true);
      const size = bounds.getSize(new THREE.Vector3());
      const span = Math.max(size.x, size.z);
      if (span <= 0 || size.y <= 0) throw new Error("Empty enemy model");

      const scale = footprint / span;
      const pivot = bounds.getCenter(new THREE.Vector3());
      pivot.y = bounds.min.y;
      scene.position.sub(pivot);

      const template = new THREE.Group();
      template.name = `Enemy model: ${type}`;
      template.scale.setScalar(scale);
      template.add(scene);

      const move = animations.find(
        (clip) => clip.name === "Walk" || clip.name === "Swim",
      );
      const idle = animations.find((clip) => clip.name === "Idle");
      const death = animations.find((clip) => clip.name === "Death");
      let stride = 0;
      let heightOffset = hoverY;
      scene.traverse(({ userData }) => {
        if (typeof userData.strideMeters === "number" && userData.strideMeters > 0) {
          stride = userData.strideMeters * scale;
          template.userData.headingOffset =
            userData.locomotionAxis === "side" ? -Math.PI / 2 : 0;
        }
        if (typeof userData.hoverMeters === "number") {
          heightOffset = userData.hoverMeters * scale;
        }
      });
      template.position.y = heightOffset;
      const clips = move && idle && stride > 0 ? { move, idle, death, stride } : undefined;
      return {
        template,
        hpBarY: heightOffset + size.y * scale + HP_BAR_CLEARANCE,
        clips,
      };
    })
    .catch((error: unknown) => {
      loads.delete(type);
      console.warn(
        `[deep-sea] Failed to load ${type} model. Using fallback visual.`,
        error,
      );
      return null;
    });

  loads.set(type, promise);
  return promise;
}

export async function loadEnemyModels(): Promise<EnemyModels> {
  const types = Object.keys(MODEL_CONFIG) as EnemyTypeKey[];
  const assets = await Promise.all(types.map(loadEnemyModel));
  const models: EnemyModels = {};
  types.forEach((type, i) => {
    const asset = assets[i];
    if (asset) models[type] = asset;
  });
  return models;
}

export function createEnemyModel(asset: EnemyModelAsset): {
  model: THREE.Group;
  motion?: EnemyModelMotion;
} {
  const { template, clips } = asset;
  if (!clips) return { model: template.clone(true) };

  const model = cloneSkeleton(template) as THREE.Group;
  const mixer = new THREE.AnimationMixer(model);
  const move = mixer.clipAction(clips.move).setEffectiveWeight(0).play();
  const idle = mixer.clipAction(clips.idle).play();
  move.paused = true;
  idle.paused = true;
  mixer.update(0);
  return {
    model,
    motion: { mixer, move, idle, death: clips.death, stride: clips.stride, weight: 0 },
  };
}

export function stepEnemyModelMotion(
  motion: EnemyModelMotion,
  distance: number,
  dt: number,
): void {
  const moveDuration = motion.move.getClip().duration;
  motion.move.time =
    (motion.move.time + (distance / motion.stride) * moveDuration) % moveDuration;
  motion.idle.time = (motion.idle.time + dt) % motion.idle.getClip().duration;
  const blend = distance > 1e-6 ? 8 * dt : -8 * dt;
  motion.weight = THREE.MathUtils.clamp(motion.weight + blend, 0, 1);
  motion.move.setEffectiveWeight(motion.weight);
  motion.idle.setEffectiveWeight(1 - motion.weight);
  motion.mixer.update(0);
}

export function seekEnemyModelMotion(motion: EnemyModelMotion, seconds: number): void {
  motion.move.time = seconds % motion.move.getClip().duration;
  motion.move.setEffectiveWeight(1);
  motion.idle.setEffectiveWeight(0);
  motion.mixer.update(0);
}

export function startEnemyModelDeath(motion: EnemyModelMotion): THREE.AnimationAction | undefined {
  if (!motion.death) return;
  const action = motion.mixer.clipAction(motion.death).reset().setEffectiveWeight(0).play();
  action.paused = true;
  return action;
}

/** Sample the one-shot clip. Returns true after the final pose was applied. */
export function stepEnemyModelDeath(
  motion: EnemyModelMotion,
  action: THREE.AnimationAction,
  seconds: number,
): boolean {
  const duration = action.getClip().duration;
  const blend = Math.min(1, seconds / DEATH_BLEND_SECONDS);
  action.time = Math.min(seconds, duration);
  action.setEffectiveWeight(blend);
  motion.move.setEffectiveWeight((1 - blend) * motion.weight);
  motion.idle.setEffectiveWeight((1 - blend) * (1 - motion.weight));
  motion.mixer.update(0);
  return seconds >= duration;
}

export function releaseEnemyModel(model?: THREE.Group, motion?: EnemyModelMotion): void {
  if (motion && model) {
    motion.mixer.stopAllAction();
    motion.mixer.uncacheRoot(model);
    model.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) obj.skeleton.dispose();
    });
  }
  // The cached templates own the shared mesh geometry and materials.
  model?.removeFromParent();
}

/** Forward-facing models use +Z. The side-stepping crab leads with +X. */
export function faceEnemyModel(
  model: THREE.Group,
  direction: { dx: number; dz: number },
): void {
  model.rotation.y =
    Math.atan2(direction.dx, direction.dz) + (model.userData.headingOffset ?? 0);
}
