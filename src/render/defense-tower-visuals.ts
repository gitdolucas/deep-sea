import * as THREE from "three";
import type {
  DefenseLevel,
  DefenseTypeKey,
} from "../game/types.js";
import type { ArcSpineModels } from "./arc-spine-models.js";
import { ArcSpineTower } from "./arc-spine-tower.js";
import type { BubbleShotgunModels } from "./bubble-shotgun-models.js";
import { BubbleShotgunTower } from "./bubble-shotgun-tower.js";
import type { CurrentCannonModels } from "./current-cannon-models.js";
import { CurrentCannonTower } from "./current-cannon-tower.js";
import type { TideheartLaserModels } from "./tideheart-laser-models.js";
import { TideheartLaserTower } from "./tideheart-laser-tower.js";
import { VibrationZoneTower, type VibrationZoneModels } from "./vibration-zone-models.js";
import { COLORS } from "./constants.js";
import type { EntitySpriteAtlas } from "./entity-sprite-atlas.js";
import {
  ENTITY_SPRITE_RECTS_PX,
  getEntitySpriteTextureForDefense,
  worldSizeForSpriteRect,
} from "./entity-sprite-atlas.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";

/** World Y of the defense root, shared by sprites, model placement and auras. */
export const DEFENSE_TOWER_ANCHOR_Y = 0.35;

/** Placeholder tower tint per defense (until sprites). */
export const DEFENSE_TOWER_COLOR: Record<DefenseTypeKey, number> = {
  arc_spine: COLORS.tower,
  tideheart_laser: 0x00b8e6,
  bubble_shotgun: 0x66ccff,
  vibration_zone: 0x39ff6e,
  current_cannon: 0xffaa44,
  ink_veil: 0x7b2fff,
};

export type DefenseTowerVisual = THREE.Group | THREE.Mesh | THREE.Sprite;

export function createDefenseTowerMesh(
  defenseId: string,
  type: DefenseTypeKey,
  level: DefenseLevel,
  spriteAtlas?: EntitySpriteAtlas | null,
  arcSpineModels?: ArcSpineModels,
  bubbleShotgunModels?: BubbleShotgunModels,
  tideheartLaserModels?: TideheartLaserModels,
  vibrationZoneModels?: VibrationZoneModels,
  currentCannonModels?: CurrentCannonModels,
): DefenseTowerVisual {
  const cannonModel = type === "current_cannon" ? currentCannonModels?.[level] : undefined;
  if (cannonModel) {
    const tower = new CurrentCannonTower(cannonModel);
    tower.position.y = MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y;
    tower.userData.kind = "defense_tower";
    tower.userData.defenseId = defenseId;
    tower.userData.cooldownBarLocalY = tower.position.y + cannonModel.height + 0.08;
    return tower;
  }

  const vibrationModel = type === "vibration_zone" ? vibrationZoneModels?.[level] : undefined;
  if (vibrationModel) {
    const tower = new VibrationZoneTower(vibrationModel);
    tower.position.y = MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y;
    tower.userData.kind = "defense_tower";
    tower.userData.defenseId = defenseId;
    tower.userData.defenseVariant = "Bronze Gong";
    tower.userData.cooldownBarLocalY = tower.position.y + tower.getCurrentTopY() + 0.08;
    return tower;
  }

  const tideheartModel = type === "tideheart_laser" ? tideheartLaserModels?.[level] : undefined;
  if (tideheartModel) {
    const tower = new TideheartLaserTower(tideheartModel, level);
    tower.position.y = MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y;
    tower.userData.kind = "defense_tower";
    tower.userData.defenseId = defenseId;
    tower.userData.defenseVariant = "Astrolábio";
    tower.userData.cooldownBarLocalY = tower.position.y + tideheartModel.height + 0.08;
    return tower;
  }

  const bubbleModel = type === "bubble_shotgun" ? bubbleShotgunModels?.[level] : undefined;
  if (bubbleModel) {
    const tower = new BubbleShotgunTower(bubbleModel, level);
    tower.position.y = MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y;
    tower.userData.kind = "defense_tower";
    tower.userData.defenseId = defenseId;
    tower.userData.defenseVariant = "Craca";
    tower.userData.cooldownBarLocalY = tower.position.y + bubbleModel.height + 0.08;
    return tower;
  }

  const model = type === "arc_spine" ? arcSpineModels?.[level] : undefined;
  if (model) {
    const tower = new ArcSpineTower(defenseId, model, level);
    tower.position.y = MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y;
    tower.userData.defenseVariant = "Halo";
    tower.userData.cooldownBarLocalY = tower.position.y + model.height + 0.08;
    return tower;
  }

  const tex = getEntitySpriteTextureForDefense(spriteAtlas, type);
  if (tex) {
    const rect =
      type === "vibration_zone"
        ? ENTITY_SPRITE_RECTS_PX.vibration_zone
        : type === "ink_veil"
          ? ENTITY_SPRITE_RECTS_PX.ink_veil
          : ENTITY_SPRITE_RECTS_PX.arc_spine;
    const { width, height } = worldSizeForSpriteRect(rect);
    /** {@link THREE.Sprite} always faces the camera; avoids mis-oriented plane + camera quaternion (edge-on bar). */
    const tower = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.01,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    tower.scale.set(width, height, 1);
    tower.position.y = height * 0.5;
    tower.userData.kind = "defense_tower";
    tower.userData.defenseId = defenseId;
    tower.userData.entitySprite = true;
    tower.userData.cooldownBarLocalY = height + 0.08;
    return tower;
  }

  const tint = DEFENSE_TOWER_COLOR[type];
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 0.55, 10),
    new THREE.MeshStandardMaterial({
      color: tint,
      emissive: tint,
      emissiveIntensity: 0.2,
    }),
  );
  tower.userData.kind = "defense_tower";
  tower.userData.defenseId = defenseId;
  return tower;
}
