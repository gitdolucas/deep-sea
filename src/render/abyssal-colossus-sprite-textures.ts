import * as THREE from "three";
import { configurePixelArtTexture } from "./entity-sprite-atlas.js";

const WALK_TOP_URL =
  "/textures/abyssal-colossus/sprite-abyssal-walking-top.png";
const WALK_BOTTOM_URL =
  "/textures/abyssal-colossus/sprite-abyssal-walking-bottom.png";
const DEATH_URL = "/textures/abyssal-colossus/character_death.webp";

/** 2×4 grid, 8 frames (see docs/enemies/abyssal-colossus.md). */
export const ABYSSAL_COLOSSUS_WALK_FRAME_COUNT = 8;
export const ABYSSAL_COLOSSUS_WALK_GRID_COLS = 4;
export const ABYSSAL_COLOSSUS_WALK_GRID_ROWS = 2;

const WALK_FPS = 9;

/**
 * Native frame height in px for walking sheets (imageHeight / 2 for the 2-row grid).
 * Re-measure if the PNGs change; tests assert a minimum size.
 */
export const ABYSSAL_COLOSSUS_WALK_MIN_FRAME_HEIGHT_PX = 400;

/** Matches {@link entity-sprite-atlas} billboard scale on the map. */
const TALLEST_SPRITE_PX = 161;
const BASE_WORLD_HEIGHT = 0.55;
const ENTITY_SPRITE_MAP_SCALE = 2;

export type AbyssalColossusSpriteTextures = {
  readonly walkTop: THREE.Texture;
  readonly walkBottom: THREE.Texture;
  readonly death: THREE.Texture;
  dispose(): void;
};

let cached: AbyssalColossusSpriteTextures | null = null;
let cachedLoad: Promise<AbyssalColossusSpriteTextures> | null = null;

export function walkFrameHeightPixels(tex: THREE.Texture): number {
  const img = tex.image as { height?: number } | undefined;
  const h = img?.height ?? 0;
  if (h <= 0) return ABYSSAL_COLOSSUS_WALK_MIN_FRAME_HEIGHT_PX;
  return h / ABYSSAL_COLOSSUS_WALK_GRID_ROWS;
}

/**
 * @param walkFrameH — native px height of a single walk frame (sheet height / 2)
 */
export function worldSizeForAbyssalColossusSprite(walkFrameH: number = ABYSSAL_COLOSSUS_WALK_MIN_FRAME_HEIGHT_PX): {
  width: number;
  height: number;
} {
  const h =
    (walkFrameH / TALLEST_SPRITE_PX) *
    BASE_WORLD_HEIGHT *
    ENTITY_SPRITE_MAP_SCALE;
  return { width: h, height: h };
}

function loadTexture(url: string): Promise<THREE.Texture> {
  const loader = new THREE.TextureLoader();
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        configurePixelArtTexture(tex);
        resolve(tex);
      },
      undefined,
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/**
 * 2×4 grid, frames 0–7 left-to-right, top row then bottom row.
 */
export function applyAbyssalColossusWalkFrame(
  tex: THREE.Texture,
  frameIndex: number,
  cols = ABYSSAL_COLOSSUS_WALK_GRID_COLS,
  rows = ABYSSAL_COLOSSUS_WALK_GRID_ROWS,
  frameCount = ABYSSAL_COLOSSUS_WALK_FRAME_COUNT,
): void {
  const f = ((frameIndex % frameCount) + frameCount) % frameCount;
  const col = f % cols;
  const row = Math.floor(f / cols);
  tex.repeat.set(1 / cols, 1 / rows);
  tex.offset.set(col / cols, 1 - (row + 1) / rows);
  tex.needsUpdate = true;
}

/**
 * Picks the authored sheet and horizontal flip (billboard) from grid-space movement
 * and the camera. Bottom sheet = toward bottom-right in art; top sheet = toward top-right;
 * left variants mirror the corresponding sheet (see enemy doc).
 */
export function colossusWalkTopSheetAndFlipX(
  dirGridX: number,
  dirGridZ: number,
  cameraWorldQuat: THREE.Quaternion,
): { useTopSheet: boolean; flipX: boolean } {
  const vv = new THREE.Vector3(dirGridX, 0, dirGridZ);
  if (vv.lengthSq() < 1e-10) {
    return { useTopSheet: false, flipX: false };
  }
  vv.normalize();

  const r = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraWorldQuat);
  r.y = 0;
  if (r.lengthSq() < 1e-10) r.set(1, 0, 0);
  else r.normalize();

  const f = new THREE.Vector3()
    .crossVectors(new THREE.Vector3(0, 1, 0), r)
    .normalize();

  return {
    useTopSheet: vv.dot(f) > 0,
    flipX: vv.dot(r) < 0,
  };
}

export function updateAbyssalColossusWalkSprite(
  sprite: THREE.Sprite | undefined,
  dirGrid: { dx: number; dz: number },
  camera: THREE.Camera,
  elapsedSec: number,
): void {
  const cfg = sprite?.userData.abyssalColossusWalk as
    | { frameH: number; walkTop: THREE.Texture; walkBottom: THREE.Texture }
    | undefined;
  if (!sprite || !cfg) return;

  const { useTopSheet, flipX } = colossusWalkTopSheetAndFlipX(
    dirGrid.dx,
    dirGrid.dz,
    camera.quaternion,
  );
  const inst = useTopSheet ? cfg.walkTop : cfg.walkBottom;

  const mat = sprite.material as THREE.SpriteMaterial;
  if (mat.map !== inst) {
    mat.map = inst;
    mat.needsUpdate = true;
  }

  const frame = THREE.MathUtils.euclideanModulo(Math.floor(elapsedSec * WALK_FPS), ABYSSAL_COLOSSUS_WALK_FRAME_COUNT);
  applyAbyssalColossusWalkFrame(inst, frame);

  const { width, height } = worldSizeForAbyssalColossusSprite(cfg.frameH);
  const sgn = flipX ? -1 : 1;
  sprite.scale.set(sgn * width, height, 1);
}

export function loadAbyssalColossusSpriteTextures(): Promise<AbyssalColossusSpriteTextures> {
  if (cached) return Promise.resolve(cached);
  if (cachedLoad) return cachedLoad;

  cachedLoad = new Promise((resolve, reject) => {
    void (async () => {
      try {
        const [walkTop, walkBottom, death] = await Promise.all([
          loadTexture(WALK_TOP_URL),
          loadTexture(WALK_BOTTOM_URL),
          loadTexture(DEATH_URL),
        ]);
        for (const t of [walkTop, walkBottom]) {
          applyAbyssalColossusWalkFrame(t, 0);
        }
        const bundle: AbyssalColossusSpriteTextures = {
          walkTop,
          walkBottom,
          death,
          dispose() {
            walkTop.dispose();
            walkBottom.dispose();
            death.dispose();
          },
        };
        cached = bundle;
        resolve(bundle);
      } catch (err) {
        cachedLoad = null;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    })();
  });
  return cachedLoad;
}

export function __resetAbyssalColossusSpriteTexturesCacheForTests(): void {
  cached?.dispose();
  cached = null;
  cachedLoad = null;
}

export { WALK_FPS as ABYSSAL_COLOSSUS_WALK_FPS };
