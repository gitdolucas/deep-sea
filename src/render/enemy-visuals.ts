import * as THREE from "three";
import { ENEMY_VARIANTS, type EnemyVariantKey, type EnemyVariantSkin } from "../game/enemy-variants.js";
import type { EnemyTypeKey, GridPos } from "../game/types.js";
import { COLORS, ENEMY_DAZE_FX, ENEMY_FLOAT } from "./constants.js";
import {
  createEnemyModel,
  type EnemyLocomotion,
  type EnemyModelMotion,
  type EnemyModels,
} from "./enemy-models.js";
import { applyEnemyVariantSkin, recolorEnemyTexture } from "./enemy-variant-skins.js";
import { stoneclawStunTuning } from "./stoneclaw-stun-tuning.js";
import type { EntitySpriteAtlas } from "./entity-sprite-atlas.js";
import {
  configurePixelArtTexture,
  ENTITY_SPRITE_RECTS_PX,
  getEntitySpriteTextureForEnemy,
  worldSizeForSpriteRect,
} from "./entity-sprite-atlas.js";
import {
  applyAbyssalColossusWalkFrame,
  type AbyssalColossusSpriteTextures,
  worldSizeForAbyssalColossusSprite,
  walkFrameHeightPixels,
} from "./abyssal-colossus-sprite-textures.js";
import type { RazoreelSpriteTextures } from "./razoreel-sprite-textures.js";
import {
  applyRazoreelStripFrame,
  RAZOREEL_STRIP_FRAME_PX,
  RAZOREEL_WALK_FRAME_COUNT,
  worldSizeForRazoreelFrame,
} from "./razoreel-sprite-textures.js";

type EnemyStunPose = "wobble" | "none" | "stoneclawFloat";

export interface EnemyVisualBuild {
  root: THREE.Group;
  /** Carries the silhouette and its armor independently of the path anchor. */
  body: THREE.Group;
  /** Local Y for the HP bar (above the silhouette). */
  hpBarY: number;
  /** Model instance uses geometry and materials shared with the loaded asset. */
  model?: THREE.Group;
  headAnchor?: THREE.Object3D;
  motion?: EnemyModelMotion;
  armor?: THREE.SkinnedMesh;
  /** Fallback billboard faces the camera automatically. */
  spriteBillboard?: THREE.Sprite;
  iceStun?: { elapsedSec: number; recoverySec?: number; pose: EnemyStunPose };
}

type EnemyAnimationState = "spawning" | "dying" | "frost" | EnemyLocomotion;

export function enemyAnimationState(flags: {
  spawning: boolean;
  dying: boolean;
  frost: boolean;
  air: boolean;
  slip: boolean;
  stunned: boolean;
  enraged: boolean;
}): EnemyAnimationState {
  if (flags.spawning) return "spawning";
  if (flags.dying) return "dying";
  if (flags.frost) return "frost";
  if (flags.air) return "air";
  if (flags.slip) return "slip";
  if (flags.stunned) return "stun";
  return flags.enraged ? "run" : "walk";
}

const ICE_STUN_BLEND_IN_SEC = 0.12;
const ICE_STUN_RECOVERY_SEC = 0.24;
const ICE_STUN_WOBBLE_RAD_PER_SEC = 2.2 * 2 * Math.PI;
const CANNON_DAZE_WOBBLE_RAD_PER_SEC = 1.5 * 2 * Math.PI;
const GROUND_UP = new THREE.Vector3(0, 1, 0);
const groundNormal = new THREE.Vector3();
const groundRotation = new THREE.Quaternion();
const flatDirection = new THREE.Vector3();
const slopeDirection = new THREE.Vector3();

export function setEnemyGroundRotation(rotation: THREE.Quaternion, slope: GridPos): THREE.Quaternion {
  groundNormal.set(-slope[0], 1, -slope[1]).normalize();
  return rotation.setFromUnitVectors(GROUND_UP, groundNormal);
}

export function poseEnemyOnSlope(
  visual: EnemyVisualBuild,
  slope: GridPos,
  heading: { dx: number; dz: number },
  camera: THREE.Camera,
): void {
  // The Colossus solves grade per leg and keeps its path anchor upright.
  if (visual.motion?.colossus) return;
  // Tilt the body in map axes, independently of the model's forward or sidestep yaw.
  visual.body.quaternion.premultiply(setEnemyGroundRotation(groundRotation, slope));
  if (visual.spriteBillboard) {
    const { dx, dz } = heading;
    const rise = dx * slope[0] + dz * slope[1];
    flatDirection.set(dx, 0, dz).transformDirection(camera.matrixWorldInverse);
    slopeDirection.set(dx, rise, dz).transformDirection(camera.matrixWorldInverse);
    // Billboards face the camera, so their tilt belongs in screen space.
    visual.spriteBillboard.material.rotation += Math.atan2(
      flatDirection.x * slopeDirection.y - flatDirection.y * slopeDirection.x,
      flatDirection.x * slopeDirection.x + flatDirection.y * slopeDirection.y,
    );
  }
}

export function poseEnemyFloat(visual: EnemyVisualBuild, type: EnemyTypeKey, seconds: number, weight = 1): void {
  const profile = ENEMY_FLOAT.enemy[type];
  const phase = seconds * profile.rate + visual.root.id * ENEMY_FLOAT.phaseStep;
  const bob = Math.sin(phase);
  const roll = Math.cos(phase * ENEMY_FLOAT.rollRateRatio) * profile.roll * weight;
  visual.body.position.set(Math.cos(phase) * profile.drift, profile.lift + bob * profile.bob, 0).multiplyScalar(weight);
  visual.body.rotation.set(bob * profile.pitch * weight, 0, roll);
  if (visual.spriteBillboard) visual.spriteBillboard.material.rotation = roll;
}

/** Rock the silhouette around its center while the model animates in the air. */
export function poseEnemyCannonDaze(visual: EnemyVisualBuild, elapsedSec: number, liftWeight: number): void {
  if (visual.motion?.colossus) return;
  const phase = elapsedSec * CANNON_DAZE_WOBBLE_RAD_PER_SEC + visual.root.id * ENEMY_FLOAT.phaseStep;
  const roll = .48 * Math.sin(phase) * liftWeight;
  const pitch = .24 * Math.cos(phase - .3) * liftWeight;
  visual.body.rotation.set(pitch, 0, roll);
  const pivotY = visual.hpBarY * .4;
  const bob = visual.hpBarY * .09 * Math.sin(phase * 2 + .6) * liftWeight;
  // Cancel the orbit around the feet so roll and pitch stay centered in the air.
  visual.body.position.set(0, pivotY, 0).applyQuaternion(visual.body.quaternion).negate();
  visual.body.position.y += pivotY + bob;
  if (visual.spriteBillboard) visual.spriteBillboard.material.rotation = roll;
}

/** Layer a stagger over the body during a slide or stun. */
export function poseEnemyIceStun(
  visual: EnemyVisualBuild, elapsedSec: number | undefined, yaw: number, simDt: number, pose: EnemyStunPose = "wobble",
): number {
  if (elapsedSec !== undefined) {
    const stun = visual.iceStun ??= { elapsedSec, pose };
    stun.elapsedSec = elapsedSec;
    stun.recoverySec = undefined;
    stun.pose = pose;
  }
  const stun = visual.iceStun;
  if (!stun) return 0;
  if (elapsedSec === undefined) {
    stun.recoverySec = stun.recoverySec === undefined ? 0 : stun.recoverySec + simDt;
    if (stun.recoverySec >= ICE_STUN_RECOVERY_SEC) {
      visual.iceStun = undefined;
      return 0;
    }
  }

  const recovery = stun.recoverySec ?? 0;
  const weight = THREE.MathUtils.smoothstep(stun.elapsedSec, 0, ICE_STUN_BLEND_IN_SEC) *
    (1 - THREE.MathUtils.smoothstep(recovery, 0, ICE_STUN_RECOVERY_SEC));
  if (!wobble || visual.motion?.colossus) return weight;

  const phase = stun.elapsedSec * ICE_STUN_WOBBLE_RAD_PER_SEC;
  const pitch = -0.20 + 0.12 * Math.sin(phase * 2);
  const roll = 0.48 * Math.cos(phase);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  visual.body.rotation.x = THREE.MathUtils.lerp(visual.body.rotation.x, c * pitch + s * roll, weight);
  visual.body.rotation.z = THREE.MathUtils.lerp(visual.body.rotation.z, c * roll - s * pitch, weight);
  if (visual.spriteBillboard) {
    const material = visual.spriteBillboard.material;
    material.rotation = THREE.MathUtils.lerp(material.rotation, roll, weight);
  }
  return weight;
}

function stdMat(
  color: THREE.ColorRepresentation,
  opts?: { emissive?: THREE.ColorRepresentation; emissiveIntensity?: number },
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.08,
    ...(opts?.emissive != null
      ? {
          emissive: opts.emissive,
          emissiveIntensity: opts.emissiveIntensity ?? 0.35,
        }
      : {}),
  });
}

function enemySpriteMaterial(map: THREE.Texture, color: THREE.ColorRepresentation = 0xffffff): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    map,
    color,
    transparent: true,
    alphaTest: 0.01,
    depthWrite: false,
    sizeAttenuation: true,
  });
}

function makeStoneclawSprite(map: THREE.Texture, skin?: EnemyVariantSkin): {
  sprite: THREE.Sprite;
  hpBarY: number;
} {
  const rect = ENTITY_SPRITE_RECTS_PX.stoneclaw;
  const { width, height } = worldSizeForSpriteRect(rect);
  const coloredMap = skin ? recolorEnemyTexture(map, skin.color, skin.accent) : undefined;
  const sprite = new THREE.Sprite(enemySpriteMaterial(coloredMap ?? map, coloredMap ? undefined : skin?.color));
  sprite.scale.set(width, height, 1);
  sprite.position.y = height * 0.5;
  sprite.userData.kind = "enemy_sprite";
  sprite.userData.enemyType = "stoneclaw";
  return { sprite, hpBarY: height + 0.06 };
}

/** Matches placeholder mesh: body center y=0.1, half-height 0.08 → bottom at 0.02. */
const RAZOREEL_SPRITE_FOOT_LOCAL_Y = 0.02;

const ABYSSAL_COLOSSUS_SPRITE_FOOT_LOCAL_Y = 0.02;

function makeAbyssalColossusWalkSprite(bundle: AbyssalColossusSpriteTextures, skin?: EnemyVariantSkin): {
  sprite: THREE.Sprite;
  hpBarY: number;
} {
  const topSkin = skin ? recolorEnemyTexture(bundle.walkTop, skin.color, skin.accent) : undefined;
  const bottomSkin = skin ? recolorEnemyTexture(bundle.walkBottom, skin.color, skin.accent) : undefined;
  const hasSkin = topSkin !== undefined && bottomSkin !== undefined;
  const walkTop = (hasSkin ? topSkin : bundle.walkTop).clone();
  const walkBottom = (hasSkin ? bottomSkin : bundle.walkBottom).clone();
  configurePixelArtTexture(walkTop);
  configurePixelArtTexture(walkBottom);
  const frameH = walkFrameHeightPixels(bundle.walkTop);
  applyAbyssalColossusWalkFrame(walkBottom, 0);
  const { width, height } = worldSizeForAbyssalColossusSprite(frameH);
  const sprite = new THREE.Sprite(enemySpriteMaterial(walkBottom, hasSkin ? undefined : skin?.color));
  sprite.scale.set(width, height, 1);
  sprite.center.set(0.5, 0);
  sprite.position.y = ABYSSAL_COLOSSUS_SPRITE_FOOT_LOCAL_Y;
  sprite.userData.kind = "enemy_sprite";
  sprite.userData.enemyType = "abyssal_colossus";
  sprite.userData.abyssalColossusWalk = { frameH, walkTop, walkBottom };
  const topY = ABYSSAL_COLOSSUS_SPRITE_FOOT_LOCAL_Y + height;
  return { sprite, hpBarY: topY + 0.06 };
}

function makeRazoreelWalkSprite(walkBase: THREE.Texture, skin?: EnemyVariantSkin): {
  sprite: THREE.Sprite;
  hpBarY: number;
} {
  const coloredMap = skin ? recolorEnemyTexture(walkBase, skin.color, skin.accent) : undefined;
  const tex = (coloredMap ?? walkBase).clone();
  configurePixelArtTexture(tex);
  applyRazoreelStripFrame(tex, 0, RAZOREEL_WALK_FRAME_COUNT);
  const { width, height } = worldSizeForRazoreelFrame(RAZOREEL_STRIP_FRAME_PX);
  const sprite = new THREE.Sprite(enemySpriteMaterial(tex, coloredMap ? undefined : skin?.color));
  sprite.scale.set(width, height, 1);
  /** Bottom-center pivot: feet on sand line (same baseline as primitive box). */
  sprite.center.set(0.5, 0);
  sprite.position.y = RAZOREEL_SPRITE_FOOT_LOCAL_Y;
  sprite.userData.kind = "enemy_sprite";
  sprite.userData.enemyType = "razoreel";
  sprite.userData.razoreelWalk = {
    frameCount: RAZOREEL_WALK_FRAME_COUNT,
    fps: 10,
  };
  const topY = RAZOREEL_SPRITE_FOOT_LOCAL_Y + height;
  return { sprite, hpBarY: topY + 0.06 };
}

/** Prefer a loaded model and use sprite or primitive visuals as fallbacks. */
export function createEnemyVisual(
  enemyType: EnemyTypeKey,
  spriteAtlas?: EntitySpriteAtlas | null,
  razoreelTextures?: RazoreelSpriteTextures | null,
  abyssalColossusTextures?: AbyssalColossusSpriteTextures | null,
  enemyModels?: EnemyModels,
  armored = false,
  variant: EnemyVariantKey = "standard",
  preserveArmorPalette = false,
): EnemyVisualBuild {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const visual = { root, body };
  const { skin, visualScale = 1 } = ENEMY_VARIANTS[enemyType][variant];
  const { color, accent, glow } = skin ?? {};
  root.scale.setScalar(visualScale);
  const asset = enemyModels?.[enemyType];
  if (asset) {
    const instance = createEnemyModel(asset, armored);
    if (skin || armored) applyEnemyVariantSkin(instance.model, enemyType, skin, preserveArmorPalette);
    body.add(instance.model);
    const head = ENEMY_DAZE_FX.enemy[enemyType];
    const joint = instance.model.getObjectByName(head.joint);
    const headAnchor = joint && new THREE.Object3D();
    if (joint && headAnchor) {
      headAnchor.position.fromArray(head.offset);
      joint.add(headAnchor);
    }
    let armor: THREE.SkinnedMesh | undefined;
    if (armored) {
      instance.model.traverse((object) => {
        if (object instanceof THREE.SkinnedMesh && object.userData.kind === "enemy_armor") {
          armor = object;
        }
      });
    }
    return { ...visual, ...instance, headAnchor, armor };
  }

  switch (enemyType) {
    case "stoneclaw": {
      const tex = getEntitySpriteTextureForEnemy(spriteAtlas, enemyType);
      if (tex) {
        const { sprite, hpBarY } = makeStoneclawSprite(tex, skin);
        body.add(sprite);
        return { ...visual, hpBarY, spriteBillboard: sprite };
      }
      const torso = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.35, 0.45),
        stdMat(color ?? COLORS.stoneclaw),
      );
      torso.position.y = 0.175;
      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.12, 0.34),
        stdMat(accent ?? COLORS.stoneclawShell),
      );
      shell.position.set(0, 0.35 + 0.06, -0.04);
      body.add(torso, shell);
      return { ...visual, hpBarY: 0.52 };
    }
    case "razoreel": {
      if (razoreelTextures) {
        const { sprite, hpBarY } = makeRazoreelWalkSprite(razoreelTextures.walk, skin);
        body.add(sprite);
        return { ...visual, hpBarY, spriteBillboard: sprite };
      }
      const torso = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.16, 0.78),
        stdMat(color ?? COLORS.razoreelBody, {
          emissive: glow ?? COLORS.razoreelAccent,
          emissiveIntensity: 0.45,
        }),
      );
      torso.position.set(0, 0.1, 0);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.14, 0.18),
        stdMat(accent ?? COLORS.razoreelAccent, {
          emissive: glow ?? COLORS.razoreelAccent,
          emissiveIntensity: 0.7,
        }),
      );
      head.position.set(0, 0.1, 0.44);
      body.add(torso, head);
      return { ...visual, hpBarY: 0.36 };
    }
    case "abyssal_colossus": {
      if (abyssalColossusTextures) {
        const { sprite, hpBarY } = makeAbyssalColossusWalkSprite(
          abyssalColossusTextures, skin,
        );
        body.add(sprite);
        return { ...visual, hpBarY, spriteBillboard: sprite };
      }
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.68, 0.88),
        stdMat(color ?? COLORS.abyssalColossusBody, {
          emissive: glow ?? COLORS.abyssalColossusVein,
          emissiveIntensity: 0.22,
        }),
      );
      core.position.y = 0.34;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.38, 0.035, 8, 20),
        stdMat(accent ?? COLORS.abyssalColossusVein, {
          emissive: glow ?? COLORS.abyssalColossusVein,
          emissiveIntensity: 0.55,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.55;
      body.add(core, ring);
      return { ...visual, hpBarY: 0.74 };
    }
    case "skeleton_corsair":
    case "abyssal_captain": {
      const captain = enemyType === "abyssal_captain";
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.33, 0.28), stdMat(0xe1caa2));
      skull.position.y = 0.98;
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.39, 0.22), stdMat(0xb99b76));
      torso.position.y = 0.58;
      const hat = new THREE.Mesh(
        new THREE.BoxGeometry(captain ? 0.49 : 0.34, 0.13, 0.32),
        stdMat(captain ? 0x353f58 : 0xb03f34),
      );
      hat.position.y = 1.17;
      body.add(skull, torso, hat);
      return { ...visual, hpBarY: 1.35 };
    }
  }
}
