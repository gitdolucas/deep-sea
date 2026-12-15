import * as THREE from "three";

const skinMaterials = new WeakMap<THREE.MeshStandardMaterial, Map<string, THREE.MeshStandardMaterial>>();

function recolorTexture(texture: THREE.Texture, color: string): THREE.Texture | undefined {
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
    const tint = new THREE.Color(color).convertLinearToSRGB();
    const { data } = pixels;
    for (let index = 0; index < data.length; index += 4) {
      const red = data[index]!;
      const green = data[index + 1]!;
      const blue = data[index + 2]!;
      const value = 14 + 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      data[index] = 0.17 * red + 0.83 * tint.r * value;
      data[index + 1] = 0.17 * green + 0.83 * tint.g * value;
      data[index + 2] = 0.17 * blue + 0.83 * tint.b * value;
    }
    context.putImageData(pixels, 0, 0);
    const skin = texture.clone();
    skin.source = new THREE.Source(canvas);
    skin.needsUpdate = true;
    return skin;
  } catch {
    return undefined;
  }
}

function skinMaterial(material: THREE.Material, color: string): THREE.Material {
  if (!(material instanceof THREE.MeshStandardMaterial)) return material;
  let skins = skinMaterials.get(material);
  if (!skins) {
    skins = new Map();
    skinMaterials.set(material, skins);
  }
  const cached = skins.get(color);
  if (cached) return cached;

  const skin = material.clone();
  const texture = material.map && recolorTexture(material.map, color);
  if (texture) skin.map = texture;
  else skin.color.set(color);
  skins.set(color, skin);
  return skin;
}

/** Keep the original rig, shading and texture detail while recoloring each variant. */
export function applyEnemyVariantSkin(model: THREE.Group, color: string): void {
  const armorColor = new THREE.Color(color).lerp(new THREE.Color("#d6dfeb"), 0.52).getStyle();
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const paletteColor = object.userData.kind === "enemy_armor" ? armorColor : color;
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => skinMaterial(material, paletteColor))
      : skinMaterial(object.material, paletteColor);
  });
}
