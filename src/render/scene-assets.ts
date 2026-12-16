import { enemyShieldRatio } from "../game/enemy-variants.js";
import type { DecorationDefinition, WaveDefinition } from "../game/map-types.js";
import type { EnemyTypeKey } from "../game/types.js";
import { loadAbyssalColossusSpriteTextures } from "./abyssal-colossus-sprite-textures.js";
import { loadArcSpineModels } from "./arc-spine-models.js";
import { loadBubbleShotgunModels } from "./bubble-shotgun-models.js";
import { loadCitadelModels } from "./citadel-models.js";
import { loadRampPathAtlas } from "./cell-surface-visuals.js";
import { loadCurrentCannonModels } from "./current-cannon-models.js";
import { loadEnemyModels } from "./enemy-models.js";
import { loadEntitySpriteAtlas } from "./entity-sprite-atlas.js";
import { loadMapTileModels } from "./map-tile-models.js";
import { loadRazoreelSpriteTextures } from "./razoreel-sprite-textures.js";
import { loadTideheartLaserModels } from "./tideheart-laser-models.js";
import { loadVibrationZoneModels } from "./vibration-zone-models.js";

async function loadSpriteFallback<T>(
  load: () => Promise<T>,
  label: string,
): Promise<T | null> {
  try {
    return await load();
  } catch {
    console.warn(
      `[deep-sea] Could not load ${label}. Using primitive visuals where needed.`,
    );
    return null;
  }
}

export async function loadSceneAssets(
  waves: readonly WaveDefinition[] = [],
  previewTypes: readonly EnemyTypeKey[] = [],
  decorations: readonly DecorationDefinition[] = [],
  includeTerrain = false,
) {
  const enemyTypes = new Set<EnemyTypeKey>(["stoneclaw", "razoreel", "abyssal_colossus", ...previewTypes]);
  const armoredTypes = new Set<EnemyTypeKey>();
  for (const wave of waves) {
    for (const group of wave.groups) {
      enemyTypes.add(group.enemyType);
      if (enemyShieldRatio(group) > 0) armoredTypes.add(group.enemyType);
    }
  }
  const [atlas, enemyModels, arcSpineModels, mapTileModels, bubbleShotgunModels, citadelModels, tideheartLaserModels, vibrationZoneModels, currentCannonModels] = await Promise.all([
    loadSpriteFallback(loadEntitySpriteAtlas, "the tower and Stoneclaw atlas"),
    loadEnemyModels(armoredTypes, [...enemyTypes]),
    loadArcSpineModels(),
    loadMapTileModels(decorations, undefined, includeTerrain),
    loadBubbleShotgunModels(),
    loadCitadelModels(),
    loadTideheartLaserModels(),
    loadVibrationZoneModels(),
    loadCurrentCannonModels(),
    includeTerrain ? loadRampPathAtlas() : undefined,
  ]);
  const [razoreel, colossus] = await Promise.all([
    enemyModels.razoreel
      ? null
      : loadSpriteFallback(loadRazoreelSpriteTextures, "Razoreel sprites"),
    enemyModels.abyssal_colossus
      ? null
      : loadSpriteFallback(loadAbyssalColossusSpriteTextures, "Abyssal Colossus sprites"),
  ]);
  return [atlas, razoreel, colossus, enemyModels, arcSpineModels, mapTileModels, bubbleShotgunModels, citadelModels, tideheartLaserModels, vibrationZoneModels, currentCannonModels] as const;
}
