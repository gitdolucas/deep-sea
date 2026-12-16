import * as THREE from "three";
import { auraRadiusTiles } from "../game/combat-balance.js";
import type { DefenseLevel, DefenseTypeKey } from "../game/types.js";
import { loadArcSpineModels } from "../render/arc-spine-models.js";
import { ArcSpineTower } from "../render/arc-spine-tower.js";
import { loadBubbleShotgunModels } from "../render/bubble-shotgun-models.js";
import { BubbleShotgunTower } from "../render/bubble-shotgun-tower.js";
import { loadCurrentCannonModels } from "../render/current-cannon-models.js";
import { configurePixelArtTexture } from "../render/entity-sprite-atlas.js";
import { createInkVeilAuraGroup, updateInkVeilAuraUniforms } from "../render/ink-veil-aura.js";
import { loadTideheartLaserModels, TIDEHEART_EMITTERS, TIDEHEART_PIVOT } from "../render/tideheart-laser-models.js";
import { TideheartLaserTower } from "../render/tideheart-laser-tower.js";
import { VIBRATION_GONG_STOMP_SEC } from "../render/vibration-gong-timing.js";
import { loadVibrationZoneModels, VibrationZoneTower } from "../render/vibration-zone-models.js";
import { defenseLevels } from "./catalog.js";
import inkVeil from "./ink-veil.png";

export const previewWindup: Record<DefenseTypeKey, number> = {
  arc_spine: 0.19,
  bubble_shotgun: 0.19,
  current_cannon: 0.22,
  ink_veil: 0.33,
  tideheart_laser: 0.18,
  vibration_zone: 0.48,
};

export const stompsInPlace = (type: DefenseTypeKey) => type === "vibration_zone" || type === "ink_veil";

type PreviewDefense = {
  level: DefenseLevel;
  model: THREE.Object3D;
  head?: THREE.Object3D;
  forwardYaw?: number;
  pose: (time: number, hitAge: number) => void;
  release?: (time: number) => THREE.Vector3[];
};

let inkTexture: Promise<THREE.Texture> | undefined;

function ready(hitAge: number, windup: number): number {
  if (hitAge < 0) return THREE.MathUtils.lerp(0.72, 1, 1 + hitAge / windup);
  return THREE.MathUtils.smoothstep(hitAge, 0, 0.38);
}

function lift(time: number, level: DefenseLevel): number {
  return 0.5 + 0.5 * Math.sin(time * 2.7 + level * 0.78);
}

async function inkVeilPreviews(): Promise<PreviewDefense[]> {
  inkTexture ??= new THREE.TextureLoader().loadAsync(inkVeil).then((texture) => {
    configurePixelArtTexture(texture);
    return texture;
  }).catch((error: unknown) => {
    inkTexture = undefined;
    throw error;
  });
  const texture = await inkTexture;
  return defenseLevels.map((level) => {
    const model = new THREE.Group();
    const height = 0.84;
    const { width, height: imageHeight } = texture.image as HTMLImageElement;
    const figure = new THREE.Mesh(
      new THREE.PlaneGeometry(height * width / imageHeight, height).translate(0, height / 2, 0),
      new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false }),
    );
    const radius = 0.46 * auraRadiusTiles("ink_veil", level) / auraRadiusTiles("ink_veil", 3);
    const aura = createInkVeilAuraGroup(level, radius);
    aura.position.y = 0.012;
    updateInkVeilAuraUniforms(aura, 0);
    const shaders = aura.children.flatMap((part) => {
      if (!(part instanceof THREE.Mesh || part instanceof THREE.Points) ||
          !(part.material instanceof THREE.ShaderMaterial)) return [];
      if (part instanceof THREE.Points) {
        part.material.uniforms.uPointSizeMul!.value *= 0.08;
        part.material.blending = THREE.NormalBlending;
      }
      return [part.material.uniforms];
    });
    model.add(aura, figure);
    return {
      level, model,
      pose(time, hitAge) {
        const idle = lift(time, level);
        const recoil = hitAge >= 0 ? 1 - THREE.MathUtils.smoothstep(hitAge, 0, 0.29) : 0;
        const windup = hitAge < 0 ? Math.sin(Math.PI * (1 + hitAge / previewWindup.ink_veil)) : 0;
        figure.position.y = idle * 0.033 * (1 - recoil) + windup * (0.13 + level * 0.019);
        figure.scale.set(1 + recoil * 0.21, 1 + windup * 0.1 - recoil * 0.25, 1);
        const pulse = hitAge < 0 ? 0 : 1 - THREE.MathUtils.smoothstep(hitAge, 0.05, 0.63);
        aura.scale.set(1 + pulse * 0.58, 1 + pulse * 0.44, 1 + pulse * 0.58);
        for (const uniforms of shaders) {
          uniforms.uTime!.value = time + level * 0.31;
          if (uniforms.uWobbleTime) uniforms.uWobbleTime.value = time * 1.05;
          if (uniforms.uAlphaGlobal) uniforms.uAlphaGlobal.value = 0.7 + idle * 0.13 + pulse * 0.65;
        }
      },
    };
  });
}

const loaders = {
  arc_spine: async () => {
    const models = await loadArcSpineModels();
    return defenseLevels.flatMap((level): PreviewDefense[] => {
      const asset = models[level];
      if (!asset) return [];
      const model = new ArcSpineTower(`preview-${level}`, asset, level);
      const head = new THREE.Group();
      asset.rings.forEach((_, index) => head.add(model.getObjectByName(`HaloRing${index + 1}`)!));
      model.add(head);
      const outer = asset.rings[0]!;
      return [{
        level, model, head, forwardYaw: Math.atan2(outer.start.x, outer.start.z),
        pose: (time, age) => model.updateMotion(time, ready(age, previewWindup.arc_spine), false),
        release(time) {
          const origin = new THREE.Vector3();
          model.attack(time, origin);
          return [origin];
        },
      }];
    });
  },
  bubble_shotgun: async () => {
    const models = await loadBubbleShotgunModels();
    return defenseLevels.flatMap((level): PreviewDefense[] => {
      const asset = models[level];
      if (!asset) return [];
      const model = new BubbleShotgunTower(asset, level);
      const head = model.getObjectByName("BubbleAimPivot")!;
      return [{
        level, model, head,
        pose: (time, age) => model.updateMotion(time, ready(age, previewWindup.bubble_shotgun), age < 0 ? -Infinity : time - age),
        release(time) {
          const yaw = head.rotation.y;
          const { center, spread } = model.attack(time, [0, 0], [Math.sin(yaw), Math.cos(yaw)]);
          return spread.length ? spread : [center];
        },
      }];
    });
  },
  current_cannon: async () => {
    const models = await loadCurrentCannonModels();
    return defenseLevels.flatMap((level): PreviewDefense[] => {
      const model = models[level]?.scene.clone();
      if (!model) return [];
      const head = model.getObjectByName("CurrentAimPivot")!;
      const muzzle = head.getObjectByName("CurrentMuzzle")!;
      const shell = new THREE.Group();
      shell.add(...head.children);
      head.add(shell);
      return [{
        level, model, head,
        pose(time, age) {
          const tension = age < 0 ? 1 + age / previewWindup.current_cannon : 0;
          const recovery = age >= 0 ? 1 - THREE.MathUtils.smoothstep(age, 0, 0.37) : 0;
          shell.position.y = lift(time, level) * 0.023 + tension * 0.032;
          shell.position.z = tension * 0.033 - recovery * (0.10 + 0.028 * level);
          shell.rotation.x = Math.sin(time * 2.35 + level) * 0.034 - tension * 0.12 - recovery * 0.16;
        },
        release: () => [muzzle.getWorldPosition(new THREE.Vector3())],
      }];
    });
  },
  ink_veil: inkVeilPreviews,
  tideheart_laser: async () => {
    const models = await loadTideheartLaserModels();
    return defenseLevels.flatMap((level): PreviewDefense[] => {
      const asset = models[level];
      if (!asset) return [];
      const model = new TideheartLaserTower(asset, level);
      const gimbals = model.getObjectByName(TIDEHEART_PIVOT)!;
      const emitters = TIDEHEART_EMITTERS.slice(0, level).map((name) => gimbals.getObjectByName(name)!);
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(emitters[0]!.getWorldQuaternion(new THREE.Quaternion()));
      const head = new THREE.Group();
      gimbals.parent!.add(head);
      head.add(gimbals);
      return [{
        level, model, head, forwardYaw: Math.atan2(forward.x, forward.z),
        pose: (time, age) => model.updateMotion(time, 0, ready(age, previewWindup.tideheart_laser), false, age < 0 ? Infinity : age),
        release: () => emitters.map((emitter) => emitter.getWorldPosition(new THREE.Vector3())),
      }];
    });
  },
  vibration_zone: async () => {
    const models = await loadVibrationZoneModels();
    return defenseLevels.flatMap((level): PreviewDefense[] => {
      const asset = models[level];
      if (!asset) return [];
      const model = new VibrationZoneTower(asset);
      const idlePhase = (time: number) => 0.38 + lift(time, level) * 0.22;
      return [{
        level, model,
        pose(time, age) {
          const windup = previewWindup.vibration_zone;
          const phase = age < 0 ? THREE.MathUtils.lerp(idlePhase(time - age - windup), VIBRATION_GONG_STOMP_SEC, 1 + age / windup)
            : age < 0.59 ? VIBRATION_GONG_STOMP_SEC + age
              : idlePhase(time);
          model.updateMotion(phase);
        },
      }];
    });
  },
};

export function loadPreviewDefenses(type: DefenseTypeKey): Promise<PreviewDefense[]> {
  return loaders[type]();
}

export function disposePreviewDefense(type: DefenseTypeKey, model: THREE.Object3D): void {
  if (type === "current_cannon") return; // The clone borrows its GLB materials and geometry.
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    const shared = object.geometry.userData;
    if (!shared.sharedArcSpineModel && !shared.sharedBubbleShotgunModel &&
        !shared.sharedTideheartLaserModel && !shared.sharedVibrationZoneModel) geometries.add(object.geometry);
    for (const material of [object.material].flat() as THREE.Material[]) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}
