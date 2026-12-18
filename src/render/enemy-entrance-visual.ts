import * as THREE from "three";
import {
  finishEnemyModelEntrance,
  poseEnemyModelEntrance,
  startEnemyModelEntrance,
} from "./enemy-models.js";
import type { EnemyVisualBuild } from "./enemy-visuals.js";
import { applySpawnShaftMask } from "./spawn-shaft.js";

export type EnemyEntranceVisual = ReturnType<typeof startEnemyEntranceVisual>;

export function startEnemyEntranceVisual(visual: EnemyVisualBuild, shaft?: THREE.Vector4) {
  const { body, motion, spriteBillboard } = visual;
  const action = motion && startEnemyModelEntrance(motion);
  const restore: (() => void)[] = [];
  if (shaft) body.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      // Body and armor materials are shared with enemies already walking on the map.
      const material = object.material;
      const culled = object.frustumCulled;
      const clips = (Array.isArray(material) ? material : [material]).map((source) => {
        const clipped = source.clone();
        applySpawnShaftMask(clipped, shaft);
        return clipped;
      });
      object.material = Array.isArray(material) ? clips : clips[0]!;
      object.frustumCulled = false;
      restore.push(() => {
        object.material = material;
        object.frustumCulled = culled;
        clips.forEach((clipped) => clipped.dispose());
      });
    }
  });
  if (spriteBillboard && shaft) {
    restore.push(applySpawnShaftMask(spriteBillboard.material, shaft));
  }
  return {
    pose(progress: number) {
      if (motion && action) {
        // Start below the board and reach the authored ledge height before the first grip.
        if (shaft && motion.colossus) body.position.y = -0.58 * (1 - THREE.MathUtils.smoothstep(progress, 0, 0.105));
        poseEnemyModelEntrance(motion, action, progress);
      } else body.position.y = -(visual.hpBarY + 0.28) * (1 - THREE.MathUtils.smoothstep(progress, 0, 1));
    },
    finish() {
      if (motion && action) finishEnemyModelEntrance(motion, action);
      body.position.y = 0;
      for (const reset of restore) reset();
    },
  };
}
