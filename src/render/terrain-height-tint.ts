import * as THREE from "three";

/** Shade the board from its floor height, including instanced tiles and continuous ramps. */
export function applyTerrainHeightTint(roots: readonly THREE.Object3D[], floorY: number): () => void {
  const referenceHeight = { value: floorY };
  const materials = new Map<THREE.Material, THREE.Material>();
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();

  function tintedMaterial(source: THREE.Material): THREE.Material {
    if (!source.visible || !(source instanceof THREE.MeshStandardMaterial || source instanceof THREE.MeshBasicMaterial)) {
      return source;
    }
    const existing = materials.get(source);
    if (existing) return existing;

    const material = source.clone();
    const cacheKey = source.customProgramCacheKey();
    material.customProgramCacheKey = () => `${cacheKey}|terrain-height-tint`;
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(material, shader, renderer);
      shader.uniforms.terrainTintFloorY = referenceHeight;
      shader.vertexShader = "varying float terrainTintWorldY;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        /* glsl */ `#include <project_vertex>
          // mvPosition already includes the instance and model transforms.
          terrainTintWorldY = cameraPosition.y + dot(viewMatrix[1].xyz, mvPosition.xyz);`,
      );
      shader.fragmentShader = /* glsl */ `
        varying float terrainTintWorldY;
        uniform float terrainTintFloorY;
      ` + shader.fragmentShader.replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
          float elevation = terrainTintWorldY - terrainTintFloorY;
          float tone = elevation / (1.0 + 0.5 * abs(elevation));
          diffuseColor.rgb *= 1.0 + tone * vec3(0.22, 0.19, 0.15);`,
      );
    };
    materials.set(source, material);
    return material;
  }

  for (const root of roots) {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const original = object.material;
      const tinted = Array.isArray(original) ? original.map(tintedMaterial) : tintedMaterial(original);
      if (tinted === original) return;
      originals.set(object, original);
      object.material = tinted;
    });
  }

  return () => {
    for (const [mesh, material] of originals) mesh.material = material;
    for (const material of materials.values()) material.dispose();
    originals.clear();
    materials.clear();
  };
}
