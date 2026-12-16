import * as THREE from "three";
import { configurePixelArtTexture } from "./entity-sprite-atlas.js";

/** One horizontal strip frame is 88×88 px in `character_*` sheets. */
export const RAZOREEL_STRIP_FRAME_PX = 88;

/** `character_front_walk_walk_right` — 704×88 → 8 frames. */
export const RAZOREEL_WALK_FRAME_COUNT = 8;

/** `character_death` — 1056×88 → 12 frames (reserved for future death linger). */
export const RAZOREEL_DEATH_FRAME_COUNT = 12;

/**
 * Prefer WebP when it matches the full horizontal strip (same pixel size as PNG).
 * If WebP is a single-frame export (e.g. 88×88), validation fails and we fall back to PNG.
 */
const WALK_URLS = [
  "/textures/razoreel/character_front_walk_walk_right.webp",
  "/textures/razoreel/character_front_walk_walk_right.png",
] as const;
const DEATH_URLS = [
  "/textures/razoreel/character_death.webp",
  "/textures/razoreel/character_death.png",
] as const;

function textureImageWidth(tex: THREE.Texture): number {
  const img = tex.image as { width?: number } | undefined;
  return img?.width ?? 0;
}

function validateWalkStrip(tex: THREE.Texture): boolean {
  return (
    textureImageWidth(tex) >=
    RAZOREEL_WALK_FRAME_COUNT * RAZOREEL_STRIP_FRAME_PX
  );
}

function validateDeathStrip(tex: THREE.Texture): boolean {
  return (
    textureImageWidth(tex) >=
    RAZOREEL_DEATH_FRAME_COUNT * RAZOREEL_STRIP_FRAME_PX
  );
}

/** Matches {@link entity-sprite-atlas} billboard scale on the map. */
const TALLEST_SPRITE_PX = 161;
const BASE_WORLD_HEIGHT = 0.55;
const ENTITY_SPRITE_MAP_SCALE = 2;

export type RazoreelSpriteTextures = {
  /** Shared atlas image; clone per enemy instance for independent UV animation. */
  readonly walk: THREE.Texture;
  readonly death: THREE.Texture;
  dispose(): void;
};

let cached: RazoreelSpriteTextures | null = null;
let cachedLoad: Promise<RazoreelSpriteTextures> | null = null;

function loadFirstWorking(
  urls: readonly string[],
  validate?: (tex: THREE.Texture) => boolean,
): Promise<THREE.Texture> {
  const loader = new THREE.TextureLoader();
  return new Promise((resolve, reject) => {
    let i = 0;
    const tryNext = (err?: unknown) => {
      if (i >= urls.length) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      const url = urls[i]!;
      i += 1;
      loader.load(
        url,
        (tex) => {
          configurePixelArtTexture(tex);
          if (validate != null && !validate(tex)) {
            tex.dispose();
            tryNext(
              new Error(
                `[razoreel] Skipping ${url}: expected full sprite strip width`,
              ),
            );
            return;
          }
          resolve(tex);
        },
        undefined,
        () => tryNext(),
      );
    };
    tryNext();
  });
}

/**
 * Horizontal strip: show one frame of `frameCount` equal columns (left to right).
 * Set `flipU` to mirror that frame. `Sprite` does not honor negative `scale.x` for
 * mirroring — use UVs instead.
 */
export function applyRazoreelStripFrame(
  tex: THREE.Texture,
  frameIndex: number,
  frameCount: number,
  flipU = false,
): void {
  const f = ((frameIndex % frameCount) + frameCount) % frameCount;
  const w = 1 / frameCount;
  if (flipU) {
    tex.repeat.set(-w, 1);
    tex.offset.set((f + 1) / frameCount, 0);
  } else {
    tex.repeat.set(w, 1);
    tex.offset.set(f / frameCount, 0);
  }
  tex.needsUpdate = true;
}

export function worldSizeForRazoreelFrame(frameHeightPx: number): {
  width: number;
  height: number;
} {
  const h =
    (frameHeightPx / TALLEST_SPRITE_PX) *
    BASE_WORLD_HEIGHT *
    ENTITY_SPRITE_MAP_SCALE;
  const aspect = 1;
  return { width: aspect * h, height: h };
}

const WALK_FPS = 10;

/**
 * Horizontal mirror for the single "walk" strip: same billboard rule as the
 * Abyssal Colossus `flipX` branch (path direction vs camera right on the ground plane).
 */
export function razoreelSpriteFlipX(
  dirGridX: number,
  dirGridZ: number,
  cameraWorldQuat: THREE.Quaternion,
): boolean {
  const vv = new THREE.Vector3(dirGridX, 0, dirGridZ);
  if (vv.lengthSq() < 1e-10) return false;
  vv.normalize();

  const r = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraWorldQuat);
  r.y = 0;
  if (r.lengthSq() < 1e-10) r.set(1, 0, 0);
  else r.normalize();

  return vv.dot(r) < 0;
}

export function updateRazoreelWalkSprite(
  sprite: THREE.Sprite | undefined,
  dirGrid: { dx: number; dz: number },
  camera: THREE.Camera,
  elapsedSec: number,
): void {
  const ud = sprite?.userData.razoreelWalk as
    | { frameCount: number; fps: number }
    | undefined;
  if (!sprite || !ud) return;
  const mat = sprite.material as THREE.SpriteMaterial;
  const tex = mat.map;
  if (!tex) return;
  const frame = THREE.MathUtils.euclideanModulo(Math.floor(elapsedSec * ud.fps), ud.frameCount);
  const flipU = !razoreelSpriteFlipX(
    dirGrid.dx,
    dirGrid.dz,
    camera.quaternion,
  );
  applyRazoreelStripFrame(tex, frame, ud.frameCount, flipU);

  const { width, height } = worldSizeForRazoreelFrame(RAZOREEL_STRIP_FRAME_PX);
  sprite.scale.set(width, height, 1);
}

export function loadRazoreelSpriteTextures(): Promise<RazoreelSpriteTextures> {
  if (cached) return Promise.resolve(cached);
  if (cachedLoad) return cachedLoad;

  cachedLoad = new Promise((resolve, reject) => {
    void (async () => {
      try {
        const [walk, death] = await Promise.all([
          loadFirstWorking(WALK_URLS, validateWalkStrip),
          loadFirstWorking(DEATH_URLS, validateDeathStrip),
        ]);
        applyRazoreelStripFrame(walk, 0, RAZOREEL_WALK_FRAME_COUNT);
        applyRazoreelStripFrame(death, 0, RAZOREEL_DEATH_FRAME_COUNT);

        const bundle: RazoreelSpriteTextures = {
          walk,
          death,
          dispose() {
            walk.dispose();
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

export function __resetRazoreelSpriteTexturesCacheForTests(): void {
  cached?.dispose();
  cached = null;
  cachedLoad = null;
}
