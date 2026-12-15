import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import colossusArmorUrl from "../../assets/enemies/armor/medieval/abyssal-colossus-armor.glb?url";
import razoreelArmorUrl from "../../assets/enemies/armor/medieval/razoreel-armor.glb?url";
import stoneclawArmorUrl from "../../assets/enemies/armor/medieval/stoneclaw-armor.glb?url";
import colossusUrl from "../../assets/enemies/abyssal-colossus/abyssal-colossus.glb?url";
import razoreelUrl from "../../assets/enemies/razoreel/razoreel.glb?url";
import stoneclawUrl from "../../assets/enemies/stoneclaw/stoneclaw.glb?url";
import type { EnemyTypeKey } from "../game/types.js";

/** Longest horizontal dimension in tile units, plus clearance for the swimming eel. */
const MODEL_CONFIG = {
  stoneclaw: { url: stoneclawUrl, armorUrl: stoneclawArmorUrl, footprint: 0.94, hoverY: 0 },
  razoreel: { url: razoreelUrl, armorUrl: razoreelArmorUrl, footprint: 1.2, hoverY: 0.14 },
  abyssal_colossus: { url: colossusUrl, armorUrl: colossusArmorUrl, footprint: 1.95, hoverY: 0 },
} satisfies Record<EnemyTypeKey, { url: string; armorUrl: string; footprint: number; hoverY: number }>;

const HP_BAR_CLEARANCE = 0.12;
const MOTION_BLEND_PER_SEC = 8;
const DEATH_BLEND_SECONDS = 0.1;

interface EnemyModelVariant {
  template: THREE.Group;
  hpBarY: number;
}

interface EnemyModelAsset extends EnemyModelVariant {
  armored?: EnemyModelVariant;
  clips?: {
    move: THREE.AnimationClip;
    enraged?: { clip: THREE.AnimationClip; stride: number };
    idle: THREE.AnimationClip;
    death?: THREE.AnimationClip;
    stride: number;
  };
}

export type EnemyModels = Partial<Record<EnemyTypeKey, EnemyModelAsset>>;

export interface EnemyModelMotion {
  mixer: THREE.AnimationMixer;
  move: THREE.AnimationAction;
  enraged?: { action: THREE.AnimationAction; stride: number; blend: number };
  idle: THREE.AnimationAction;
  death?: THREE.AnimationClip;
  stride: number;
  weight: number;
}

const loads = new Map<EnemyTypeKey, Promise<EnemyModelAsset | null>>();
const armorLoads = new WeakMap<EnemyModelAsset, Promise<EnemyModelVariant | null>>();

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
      const enragedClip = animations.find((clip) => clip.name === "Enraged");
      const idle = animations.find((clip) => clip.name === "Idle");
      const death = animations.find((clip) => clip.name === "Death");
      let stride = 0;
      let enragedStride = 0;
      let heightOffset = hoverY;
      scene.traverse(({ userData }) => {
        if (typeof userData.strideMeters === "number" && userData.strideMeters > 0) {
          stride = userData.strideMeters * scale;
          template.userData.headingOffset =
            userData.locomotionAxis === "side" ? -Math.PI / 2 : 0;
        }
        if (typeof userData.enragedStrideMeters === "number" && userData.enragedStrideMeters > 0) {
          enragedStride = userData.enragedStrideMeters * scale;
        }
        if (typeof userData.hoverMeters === "number") {
          heightOffset = userData.hoverMeters * scale;
        }
      });
      template.position.y = heightOffset;
      const enraged = enragedClip && enragedStride > 0
        ? { clip: enragedClip, stride: enragedStride }
        : undefined;
      const clips = move && idle && stride > 0 ? { move, enraged, idle, death, stride } : undefined;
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

/** Bind an armor-only GLB to the matching joints already animated by the body. */
export function attachEnemyArmor(bodyScene: THREE.Object3D, armorScene: THREE.Object3D): THREE.SkinnedMesh {
  const body = bodyScene.getObjectByProperty("isSkinnedMesh", true);
  const armor = armorScene.getObjectByProperty("isSkinnedMesh", true);
  if (!(body instanceof THREE.SkinnedMesh) || !(armor instanceof THREE.SkinnedMesh)) {
    throw new Error("Enemy and armor assets must contain skinned meshes");
  }

  const bodyJoints = new Map(body.skeleton.bones.map((bone) => [bone.name, bone]));
  const bones = armor.skeleton.bones.map(({ name }) => {
    const bone = bodyJoints.get(name);
    if (!bone) throw new Error(`Armor joint "${name}" is missing from the enemy model`);
    return bone;
  });
  const skeleton = new THREE.Skeleton(bones, armor.skeleton.boneInverses);

  // Preserve the exported pose space before parenting under the body's centered scene.
  armorScene.updateMatrixWorld(true);
  armor.matrixWorld.decompose(armor.position, armor.quaternion, armor.scale);
  bodyScene.add(armor);
  armor.bind(skeleton, armor.bindMatrix);
  armor.userData.kind = "enemy_armor";
  return armor;
}

function loadArmoredEnemyModel(type: EnemyTypeKey, asset: EnemyModelAsset): Promise<EnemyModelVariant | null> {
  const cached = armorLoads.get(asset);
  if (cached) return cached;

  const promise = new GLTFLoader().loadAsync(MODEL_CONFIG[type].armorUrl)
    .then(({ scene }) => {
      const template = cloneSkeleton(asset.template) as THREE.Group;
      const body = template.children[0]!;
      const armor = attachEnemyArmor(body, scene);
      template.updateMatrixWorld(true);
      const armorTop = new THREE.Box3().setFromObject(armor, true).max.y;
      return { template, hpBarY: Math.max(asset.hpBarY, armorTop + HP_BAR_CLEARANCE) };
    })
    .catch((error: unknown) => {
      armorLoads.delete(asset);
      console.warn(`[deep-sea] Failed to load ${type} armor visual.`, error);
      return null;
    });
  armorLoads.set(asset, promise);
  return promise;
}

export async function loadEnemyModels(armoredTypes?: ReadonlySet<EnemyTypeKey>): Promise<EnemyModels> {
  const types = Object.keys(MODEL_CONFIG) as EnemyTypeKey[];
  const assets = await Promise.all(types.map(async (type) => {
    const asset = await loadEnemyModel(type);
    if (!asset || !armoredTypes?.has(type)) return asset;
    const armored = await loadArmoredEnemyModel(type, asset);
    return armored ? { ...asset, armored } : asset;
  }));
  const models: EnemyModels = {};
  types.forEach((type, i) => {
    const asset = assets[i];
    if (asset) models[type] = asset;
  });
  return models;
}

export function createEnemyModel(asset: EnemyModelAsset, armored = false): {
  model: THREE.Group;
  hpBarY: number;
  motion?: EnemyModelMotion;
} {
  const { template, hpBarY } = (armored ? asset.armored : undefined) ?? asset;
  const { clips } = asset;
  if (!clips) return { model: template.clone(true), hpBarY };

  const model = cloneSkeleton(template) as THREE.Group;
  const mixer = new THREE.AnimationMixer(model);
  const move = mixer.clipAction(clips.move).setEffectiveWeight(0).play();
  const idle = mixer.clipAction(clips.idle).play();
  const enraged = clips.enraged && {
    action: mixer.clipAction(clips.enraged.clip).setEffectiveWeight(0).play(),
    stride: clips.enraged.stride,
    blend: 0,
  };
  if (enraged) enraged.action.paused = true;
  move.paused = true;
  idle.paused = true;
  mixer.update(0);
  return {
    model,
    hpBarY,
    motion: { mixer, move, enraged, idle, death: clips.death, stride: clips.stride, weight: 0 },
  };
}

function setLocomotionWeights(motion: EnemyModelMotion, weight: number): void {
  const enragedBlend = motion.enraged?.blend ?? 0;
  motion.move.setEffectiveWeight(weight * motion.weight * (1 - enragedBlend));
  motion.enraged?.action.setEffectiveWeight(weight * motion.weight * enragedBlend);
  motion.idle.setEffectiveWeight(weight * (1 - motion.weight));
}

export function stepEnemyModelMotion(
  motion: EnemyModelMotion,
  distance: number,
  dt: number,
  isEnraged: boolean,
): void {
  const blendDelta = MOTION_BLEND_PER_SEC * dt;
  const { enraged } = motion;
  let stride = motion.stride;
  if (enraged) {
    enraged.blend = THREE.MathUtils.clamp(enraged.blend + (isEnraged ? blendDelta : -blendDelta), 0, 1);
    stride = THREE.MathUtils.lerp(stride, enraged.stride, enraged.blend);
  }

  // Keep both gaits on the same stride phase during the crossfade.
  const moveDuration = motion.move.getClip().duration;
  const phase = (motion.move.time / moveDuration + distance / stride) % 1;
  motion.move.time = phase * moveDuration;
  if (enraged) enraged.action.time = phase * enraged.action.getClip().duration;
  motion.idle.time = (motion.idle.time + dt) % motion.idle.getClip().duration;
  const blend = distance > 1e-6 ? blendDelta : -blendDelta;
  motion.weight = THREE.MathUtils.clamp(motion.weight + blend, 0, 1);
  setLocomotionWeights(motion, 1);
  motion.mixer.update(0);
}

export function seekEnemyModelMotion(motion: EnemyModelMotion, seconds: number): void {
  motion.move.time = seconds % motion.move.getClip().duration;
  motion.weight = 1;
  if (motion.enraged) motion.enraged.blend = 0;
  setLocomotionWeights(motion, 1);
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
  setLocomotionWeights(motion, 1 - blend);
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
