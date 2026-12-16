import * as THREE from "three";
import { ENEMY_VARIANTS, type EnemyVariantKey, type EnemyVariantSkin } from "../game/enemy-variants.js";
import type { EnemyTypeKey } from "../game/types.js";
import { COLORS } from "./constants.js";
import {
  createEnemyModel,
  type EnemyModelMotion,
  type EnemyModels,
} from "./enemy-models.js";
import { applyEnemyVariantSkin, recolorEnemyTexture } from "./enemy-variant-skins.js";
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

export interface EnemyVisualBuild {
  root: THREE.Group;
  /** Local Y for the HP bar (above the silhouette). */
  hpBarY: number;
  /** Model instance uses geometry and materials shared with the loaded asset. */
  model?: THREE.Group;
  motion?: EnemyModelMotion;
  armor?: THREE.SkinnedMesh;
  /** Fallback billboard faces the camera automatically. */
  spriteBillboard?: THREE.Sprite;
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
): EnemyVisualBuild {
  const root = new THREE.Group();
  const { skin, visualScale = 1 } = ENEMY_VARIANTS[enemyType][variant];
  const { color, accent, glow } = skin ?? {};
  root.scale.setScalar(visualScale);
  const asset = enemyModels?.[enemyType];
  if (asset) {
    const instance = createEnemyModel(asset, armored);
    if (skin || armored) applyEnemyVariantSkin(instance.model, enemyType, skin);
    root.add(instance.model);
    let armor: THREE.SkinnedMesh | undefined;
    if (armored) {
      instance.model.traverse((object) => {
        if (object instanceof THREE.SkinnedMesh && object.userData.kind === "enemy_armor") {
          armor = object;
        }
      });
    }
    return { root, ...instance, armor };
  }

  switch (enemyType) {
    case "stoneclaw": {
      const tex = getEntitySpriteTextureForEnemy(spriteAtlas, enemyType);
      if (tex) {
        const { sprite, hpBarY } = makeStoneclawSprite(tex, skin);
        root.add(sprite);
        return { root, hpBarY, spriteBillboard: sprite };
      }
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.35, 0.45),
        stdMat(color ?? COLORS.stoneclaw),
      );
      body.position.y = 0.175;
      root.add(body);
      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.12, 0.34),
        stdMat(accent ?? COLORS.stoneclawShell),
      );
      shell.position.set(0, 0.35 + 0.06, -0.04);
      root.add(shell);
      return { root, hpBarY: 0.52 };
    }
    case "razoreel": {
      if (razoreelTextures) {
        const { sprite, hpBarY } = makeRazoreelWalkSprite(razoreelTextures.walk, skin);
        root.add(sprite);
        return { root, hpBarY, spriteBillboard: sprite };
      }
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.16, 0.78),
        stdMat(color ?? COLORS.razoreelBody, {
          emissive: glow ?? COLORS.razoreelAccent,
          emissiveIntensity: 0.45,
        }),
      );
      body.position.set(0, 0.1, 0);
      root.add(body);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.14, 0.18),
        stdMat(accent ?? COLORS.razoreelAccent, {
          emissive: glow ?? COLORS.razoreelAccent,
          emissiveIntensity: 0.7,
        }),
      );
      head.position.set(0, 0.1, 0.44);
      root.add(head);
      return { root, hpBarY: 0.36 };
    }
    case "abyssal_colossus": {
      if (abyssalColossusTextures) {
        const { sprite, hpBarY } = makeAbyssalColossusWalkSprite(
          abyssalColossusTextures, skin,
        );
        root.add(sprite);
        return { root, hpBarY, spriteBillboard: sprite };
      }
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.68, 0.88),
        stdMat(color ?? COLORS.abyssalColossusBody, {
          emissive: glow ?? COLORS.abyssalColossusVein,
          emissiveIntensity: 0.22,
        }),
      );
      core.position.y = 0.34;
      root.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.38, 0.035, 8, 20),
        stdMat(accent ?? COLORS.abyssalColossusVein, {
          emissive: glow ?? COLORS.abyssalColossusVein,
          emissiveIntensity: 0.55,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.55;
      root.add(ring);
      return { root, hpBarY: 0.74 };
    }
  }
}
