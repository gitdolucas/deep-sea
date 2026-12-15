import * as THREE from "three";
import type { DecorationTypeKey } from "../game/map-types.js";

type PlantSway = { amplitude: number; start: number; tip: number };

const PLANT_SWAY: Partial<Record<DecorationTypeKey, PlantSway>> = {
  kelp_cluster: { amplitude: 0.11, start: 0.045, tip: 0.62 },
  coral_branch: { amplitude: 0.027, start: 0.08, tip: 0.43 },
  coral_fan: { amplitude: 0.045, start: 0.07, tip: 0.44 },
  anemone: { amplitude: 0.072, start: 0.10, tip: 0.40 },
};

const SWAY_UNIFORMS = /* glsl */ `
#include <common>
uniform float uDecorationTime;
uniform vec4 uPlantSway;
uniform mat4 uPlantFromMesh;
uniform mat3 uMeshFromPlant;
`;

const SWAY_VERTEX = /* glsl */ `
#include <begin_vertex>
vec3 plantPos = (uPlantFromMesh * vec4(transformed, 1.0)).xyz;
float flex = smoothstep(uPlantSway.y, uPlantSway.z, plantPos.y);
float phase = uDecorationTime * 1.52 + uPlantSway.w - plantPos.y * 2.7;
vec3 bend = vec3(sin(phase), 0.0, 0.48 * cos(phase * 0.87)) * (uPlantSway.x * flex);
transformed += uMeshFromPlant * bend;
`;

function attachPlantSway(root: THREE.Object3D, sway: PlantSway, time: THREE.IUniform<number>): void {
  root.updateWorldMatrix(true, true);
  const plantFromWorld = root.matrixWorld.clone().invert();
  const { x, z } = root.position;
  const settings = new THREE.Vector4(sway.amplitude, sway.start, sway.tip, x * 1.7 + z * 2.3);
  const usedMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;

    // The placeholder blades can share a material but have different local transforms.
    const base = obj.material;
    const material = usedMaterials.has(base) ? base.clone() : base;
    usedMaterials.add(base);
    obj.material = material;
    obj.frustumCulled = false;

    const plantFromMesh = plantFromWorld.clone().multiply(obj.matrixWorld);
    const meshFromPlant = new THREE.Matrix3().setFromMatrix4(plantFromMesh).invert();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uDecorationTime = time;
      shader.uniforms.uPlantSway = { value: settings };
      shader.uniforms.uPlantFromMesh = { value: plantFromMesh };
      shader.uniforms.uMeshFromPlant = { value: meshFromPlant };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", SWAY_UNIFORMS)
        .replace("#include <begin_vertex>", SWAY_VERTEX);
    };
    material.customProgramCacheKey = () => "decoration-plant-sway";
    material.needsUpdate = true;
  });
}

const BUBBLES_PER_VENT = 5;

const BUBBLE_VERTEX = /* glsl */ `
#include <fog_pars_vertex>
uniform float uDecorationTime;
attribute vec4 aVent;
attribute vec3 aBubble;
varying vec2 vDisc;
varying float vLife;

void main() {
  float age = fract(uDecorationTime * aBubble.y + aBubble.x);
  float drift = age * 4.6 + aBubble.x * 6.28319;
  vec3 travel = vec3(0.095 * age * sin(drift), 0.88 * age, 0.073 * age * cos(drift * 1.27));
  vec3 center = aVent.xyz + travel * aVent.w;
  float radius = aBubble.z * aVent.w * mix(0.82, 1.18, age);
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * radius;

  vDisc = position.xy;
  vLife = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.69, 1.0, age));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const BUBBLE_FRAGMENT = /* glsl */ `
#include <fog_pars_fragment>
varying vec2 vDisc;
varying float vLife;

void main() {
  float d = length(vDisc);
  float disk = 1.0 - smoothstep(0.83, 1.0, d);
  float rim = smoothstep(0.54, 0.86, d);
  float shine = 1.0 - smoothstep(0.04, 0.26, length(vDisc - vec2(-0.37, 0.40)));
  float alpha = disk * vLife * (0.08 + 0.72 * rim + 0.68 * shine);
  vec3 color = mix(vec3(0.037, 0.47, 0.66), vec3(0.70, 0.96, 1.0), shine);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function createVentBubbles(vents: readonly THREE.Object3D[], time: THREE.IUniform<number>) {
  const count = vents.length * BUBBLES_PER_VENT;
  const emitters = new Float32Array(count * 4);
  const bubbles = new Float32Array(count * 3);
  let index = 0;
  for (const vent of vents) {
    const { x, y, z } = vent.position;
    const scale = vent.scale.y;
    const mouth = y + scale * vent.userData.ventMouthY;
    for (let i = 0; i < BUBBLES_PER_VENT; i++, index++) {
      emitters.set([x, mouth, z, scale], index * 4);
      bubbles.set([
        x * 0.13 + z * 0.21 + i / BUBBLES_PER_VENT,
        0.29 + 0.017 * (i % 3),
        0.035 + 0.006 * (i % 4),
      ], index * 3);
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 3, 0]);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  ], 3));
  geometry.setAttribute("aVent", new THREE.InstancedBufferAttribute(emitters, 4));
  geometry.setAttribute("aBubble", new THREE.InstancedBufferAttribute(bubbles, 3));
  geometry.instanceCount = count;

  const material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uDecorationTime: time },
    vertexShader: BUBBLE_VERTEX,
    fragmentShader: BUBBLE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "vent_bubbles";
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  return mesh;
}

export type DecorationMotion = {
  update(elapsedSeconds: number): void;
  dispose(): void;
};

/** Install once the board's intro has settled and left each prop at its authored position. */
export function createDecorationMotion(group: THREE.Group): DecorationMotion {
  const time = { value: 0 };
  const vents: THREE.Object3D[] = [];
  for (const prop of group.children) {
    const sway = PLANT_SWAY[prop.userData.decorationType as DecorationTypeKey];
    if (sway) attachPlantSway(prop, sway, time);
    if (typeof prop.userData.ventMouthY === "number") vents.push(prop);
  }

  const bubbles = vents.length ? createVentBubbles(vents, time) : undefined;
  if (bubbles) group.add(bubbles);
  return {
    update(elapsedSeconds) {
      time.value = elapsedSeconds;
    },
    dispose() {
      bubbles?.removeFromParent();
      bubbles?.geometry.dispose();
      bubbles?.material.dispose();
    },
  };
}
