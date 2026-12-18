import * as THREE from "three";
import type { EnemyVariantSkin } from "../game/enemy-variants.js";
import type { EnemyTypeKey } from "../game/types.js";

const skinMaterials = new WeakMap<THREE.MeshStandardMaterial, Map<string, THREE.MeshStandardMaterial>>();
const skinTextures = new WeakMap<THREE.Texture, Map<string, THREE.Texture>>();
const ARMOR_STEEL = new THREE.Color("#b3bdc8");
const ARMOR_TINT_STRENGTH = 0.08;
const ARMOR_FINISH = { metalness: 0.82, roughness: 0.24 };

// Cells are numbered left to right from the top of the exported GLB palettes.
const PALETTE_COLUMNS = 8;
const PALETTE_ROWS = 2;
const ACCENT_CELLS: Record<EnemyTypeKey, readonly number[]> = {
  stoneclaw: [3, 4, 5, 6, 9], // Claw ridges, shell, tips
  razoreel: [3, 5, 6], // Belly, fins
  abyssal_colossus: [3, 4, 6], // Stone highlights, ridges, suckers
  skeleton_corsair: [4, 5], // Scarf and waist sash
  abyssal_captain: [6, 7, 11, 15], // Coat, trim and lantern
};
const SPRITE_ACCENT_LUMINANCE = 0.55;

export function recolorEnemyTexture(
  texture: THREE.Texture,
  color: string,
  accent?: string,
  accentCells?: readonly number[],
): THREE.Texture | undefined {
  const key = accent ? `${color}/${accent}/${accentCells?.join(",") ?? ""}` : color;
  const skins = skinTextures.get(texture);
  const cached = skins?.get(key);
  if (cached) return cached;

  const source = texture.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!source?.width || !source.height || typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  try {
    context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const baseTint = new THREE.Color(color).convertLinearToSRGB();
    const accentTint = accent ? new THREE.Color(accent).convertLinearToSRGB() : undefined;
    const cellWidth = canvas.width / PALETTE_COLUMNS;
    const cellHeight = canvas.height / PALETTE_ROWS;
    const { data } = pixels;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] === 0) continue;
      const red = data[index]!;
      const green = data[index + 1]!;
      const blue = data[index + 2]!;
      const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
      let tint = baseTint;
      if (accentTint) {
        let isAccent = luminance >= SPRITE_ACCENT_LUMINANCE;
        if (accentCells) {
          const pixel = index / 4;
          const column = Math.floor((pixel % canvas.width) / cellWidth);
          const row = Math.floor(pixel / canvas.width / cellHeight);
          isAccent = accentCells.includes(row * PALETTE_COLUMNS + column);
        }
        if (isAccent) tint = accentTint;
      }
      // Lift dark albedo swatches while retaining their shading and discarding the old hue.
      const value = 255 * Math.min(1, 1.24 * Math.sqrt(luminance));
      data[index] = tint.r * value;
      data[index + 1] = tint.g * value;
      data[index + 2] = tint.b * value;
    }
    context.putImageData(pixels, 0, 0);
    const skin = texture.clone();
    skin.source = new THREE.Source(canvas);
    skin.needsUpdate = true;
    if (skins) skins.set(key, skin);
    else skinTextures.set(texture, new Map([[key, skin]]));
    return skin;
  } catch {
    return undefined;
  }
}

function skinMaterial(
  material: THREE.Material,
  palette: EnemyVariantSkin | { color: string; armor: true },
  accentCells: readonly number[],
): THREE.Material {
  if (!(material instanceof THREE.MeshStandardMaterial)) return material;
  const armored = "armor" in palette;
  const { color } = palette;
  const { accent, glow } = armored ? {} : palette;
  let skins = skinMaterials.get(material);
  if (!skins) {
    skins = new Map();
    skinMaterials.set(material, skins);
  }
  const key = armored ? `armor/${color}` : `${color}/${accent}/${glow}/${accentCells.join(",")}`;
  const cached = skins.get(key);
  if (cached) return cached;

  const skin = material.clone();
  const texture = material.map && recolorEnemyTexture(material.map, color, accent, accentCells);
  if (texture) skin.map = texture;
  skin.color.set(texture ? 0xffffff : color);
  if (armored) {
    skin.setValues(ARMOR_FINISH);
  } else if (glow && material.emissiveMap) {
    const emission = recolorEnemyTexture(material.emissiveMap, glow);
    if (emission) {
      skin.emissiveMap = emission;
      skin.emissive.set(0xffffff);
    }
  }
  skins.set(key, skin);
  return skin;
}

/** Keep the rig and texture detail while applying the body palette and steel finish. */
export function applyEnemyVariantSkin(model: THREE.Group, type: EnemyTypeKey, skin?: EnemyVariantSkin, preserveArmorPalette = false): void {
  const armorColor = skin
    ? ARMOR_STEEL.clone().lerp(new THREE.Color(skin.color), ARMOR_TINT_STRENGTH).getStyle()
    : ARMOR_STEEL.getStyle();
  const armorPalette = { color: armorColor, armor: true } as const;
  const accentCells = ACCENT_CELLS[type];
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    // Preserve the Colossus steel, brass and luminous inlays in the shared atlas.
    if (object.userData.kind === "enemy_armor" && type === "abyssal_colossus") return;
    const palette = object.userData.kind === "enemy_armor" ? armorPalette : skin;
    if (!palette) return;
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => skinMaterial(material, palette, accentCells))
      : skinMaterial(object.material, palette, accentCells);
  });
}
