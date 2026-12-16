import type * as THREE from "three";

/** Dimensions in world tile units, shared with both authored spawn tiles. */
export const SPAWN_SHAFT_RADIUS = 0.40;
export const SPAWN_SHAFT_DEPTH = 0.36;

/** Keep submerged fragments only when they sit in the shaft and are seen through its mouth. */
export function applySpawnShaftMask(material: THREE.Material, shaft: THREE.Vector4): () => void {
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey;
  const originalKey = cacheKey.call(material);
  material.userData.spawnShaft = shaft;
  material.customProgramCacheKey = () => originalKey + "|spawn-shaft";
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.spawnShaft = { value: shaft };
    shader.vertexShader = "varying vec3 spawnWorldPosition;\n" + shader.vertexShader.replace(
      "#include <clipping_planes_vertex>",
      `
      #include <clipping_planes_vertex>
      spawnWorldPosition = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
      `,
    );
    shader.fragmentShader = `
      varying vec3 spawnWorldPosition;
      uniform vec4 spawnShaft;
    ` + shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `
      #include <clipping_planes_fragment>
      float depthInShaft = spawnShaft.y - spawnWorldPosition.y;
      if (depthInShaft > 0.0) {
        vec2 offsetFromShaft = spawnWorldPosition.xz - spawnShaft.xz;
        float radiusSquared = spawnShaft.w * spawnShaft.w;
        if (dot(offsetFromShaft, offsetFromShaft) > radiusSquared) discard;

        vec3 eyeRay = isOrthographic
          ? vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z)
          : cameraPosition - spawnWorldPosition;
        if (eyeRay.y <= 0.0) discard;
        vec2 mouthIntersection = offsetFromShaft + eyeRay.xz * (depthInShaft / eyeRay.y);
        if (dot(mouthIntersection, mouthIntersection) > radiusSquared) discard;
      }
      `,
    );
  };
  material.needsUpdate = true;
  return () => {
    delete material.userData.spawnShaft;
    material.onBeforeCompile = compile;
    material.customProgramCacheKey = cacheKey;
    material.needsUpdate = true;
  };
}
