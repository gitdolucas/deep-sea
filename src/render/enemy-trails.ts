import * as THREE from "three";
import type { EnemyTypeKey, GridPos } from "../game/types.js";
import { COLORS, ENEMY_TRAIL_FX } from "./constants.js";

const POSE_STRIDE = 7;
const INSTANCE_STRIDE = POSE_STRIDE + 3;
const SAMPLE_STRIDE = POSE_STRIDE + 1;
const { capacity, samplesPerEnemy, sampleSpacing, fadeSec, groundOffset } = ENEMY_TRAIL_FX;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec3 aOrigin;
attribute vec4 aHeadingSlope;
attribute vec3 aFadeSizeTint;

varying vec2 vShape;
varying float vFade;
varying float vEnrage;

void main() {
  vec2 forward = aHeadingSlope.xy;
  vec2 across = vec2(-forward.y, forward.x);
  float width = 0.19 * aFadeSizeTint.y;
  vec2 offset = across * position.x * width;
  offset += forward * position.y * 0.12 * aFadeSizeTint.y;
  vec3 world = aOrigin + vec3(offset.x, dot(offset, aHeadingSlope.zw) + ${groundOffset}, offset.y);

  vShape = position.xy;
  vFade = aFadeSizeTint.x;
  vEnrage = aFadeSizeTint.z;
  vec4 mvPosition = modelViewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform vec3 uSlowTint;
uniform vec3 uEnrageTint;
uniform vec3 uEnrageCore;
varying vec2 vShape;
varying float vFade;
varying float vEnrage;

void main() {
  // Crescent aligned across the path, with tapered ends and a soft halo.
  float distanceToCrest = abs(vShape.y - (0.72 * vShape.x * vShape.x - 0.28));
  float core = 1.0 - smoothstep(0.035, 0.25, distanceToCrest);
  float halo = 1.0 - smoothstep(0.10, 0.62, distanceToCrest);
  float tips = 1.0 - smoothstep(0.49, 1.0, abs(vShape.x));
  float fogFade = 1.0;
  #ifdef USE_FOG
    fogFade -= smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  vec3 tint = mix(uSlowTint, uEnrageTint, vEnrage);
  vec3 coreTint = mix(vec3(0.79, 1.0, 0.89), uEnrageCore, vEnrage);
  vec3 color = mix(tint, coreTint, 0.64 * core);
  gl_FragColor = vec4(color, (0.65 * core + 0.27 * halo) * tips * vFade * fogFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

type TrailEffect = "slow" | "enrage" | "both";

interface EnemyTrail {
  samples: Float32Array;
  nextSample: number;
  lastSampleDistance: number;
  distance: number;
  seenFrame: number;
  endedAt?: number;
  profile: (typeof ENEMY_TRAIL_FX.enemy)[EnemyTypeKey];
  effect: TrailEffect;
}

/** Recent positions stay pinned to the seabed. One batch renders every enemy's trail. */
export class EnemyTrails {
  private readonly buffer = new THREE.InstancedInterleavedBuffer(
    new Float32Array(capacity * INSTANCE_STRIDE), INSTANCE_STRIDE,
  ).setUsage(THREE.DynamicDrawUsage);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly trails = new Map<string, EnemyTrail>();
  private frame = 0;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
    ], 3));
    geometry.setAttribute("aOrigin", new THREE.InterleavedBufferAttribute(this.buffer, 3, 0));
    geometry.setAttribute("aHeadingSlope", new THREE.InterleavedBufferAttribute(this.buffer, 4, 3));
    geometry.setAttribute("aFadeSizeTint", new THREE.InterleavedBufferAttribute(this.buffer, 3, POSE_STRIDE));
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uSlowTint: { value: new THREE.Color(COLORS.vibrationTrail) },
        uEnrageTint: { value: new THREE.Color(COLORS.enrageTrail) },
        uEnrageCore: { value: new THREE.Color(COLORS.enrageTrailCore) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = "enemy_status_trails";
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  record(
    id: string,
    position: THREE.Vector3,
    heading: { dx: number; dz: number },
    enemyType: EnemyTypeKey,
    distance: number,
    effect: TrailEffect,
    slope?: GridPos,
  ): void {
    let trail = this.trails.get(id);
    if (!trail || trail.endedAt !== undefined) {
      trail = {
        samples: new Float32Array(samplesPerEnemy * SAMPLE_STRIDE),
        nextSample: 0,
        lastSampleDistance: -Infinity,
        distance,
        seenFrame: this.frame,
        profile: ENEMY_TRAIL_FX.enemy[enemyType],
        effect,
      };
      this.trails.set(id, trail);
    }
    trail.seenFrame = this.frame;
    trail.distance = distance;
    trail.effect = effect;
    if (distance - trail.lastSampleDistance < sampleSpacing) return;

    const index = (trail.nextSample % samplesPerEnemy) * SAMPLE_STRIDE;
    const points = trail.samples;
    points[index] = position.x;
    points[index + 1] = position.y;
    points[index + 2] = position.z;
    points[index + 3] = heading.dx;
    points[index + 4] = heading.dz;
    points[index + 5] = slope?.[0] ?? 0;
    points[index + 6] = slope?.[1] ?? 0;
    points[index + POSE_STRIDE] = distance;
    trail.nextSample++;
    trail.lastSampleDistance = distance;
  }

  update(elapsedSec: number): void {
    const data = this.buffer.array;
    const quota = Math.max(1, Math.floor(capacity / Math.max(1, this.trails.size)));
    let used = 0;
    for (const [id, trail] of this.trails) {
      if (trail.seenFrame !== this.frame) trail.endedAt ??= elapsedSec;
      const linger = trail.endedAt === undefined ? 1 : 1 - (elapsedSec - trail.endedAt) / fadeSec;
      if (linger <= 0) {
        this.trails.delete(id);
        continue;
      }
      const points = trail.samples;
      const count = Math.min(trail.nextSample, samplesPerEnemy, quota);
      for (let i = 0; i < count && used < capacity; i++) {
        const sample = trail.nextSample - 1 - i;
        const from = (sample % samplesPerEnemy) * SAMPLE_STRIDE;
        const age = (trail.distance - points[from + POSE_STRIDE]!) / trail.profile.length;
        if (age >= 1) break;
        const fade = (1 - THREE.MathUtils.smoothstep(age, 0.25, 1)) * linger;
        const to = used++ * INSTANCE_STRIDE;
        for (let field = 0; field < POSE_STRIDE; field++) data[to + field] = points[from + field]!;
        data[to + POSE_STRIDE] = fade;
        data[to + POSE_STRIDE + 1] = trail.profile.size;
        // Anchor the alternating color to the sample so earlier marks keep their color as new ones appear.
        data[to + POSE_STRIDE + 2] = Number(trail.effect === "enrage" || (trail.effect === "both" && sample % 2 === 1));
      }
    }
    this.frame++;
    this.mesh.geometry.instanceCount = used;
    this.mesh.visible = used > 0;
    if (used > 0) {
      this.buffer.clearUpdateRanges();
      this.buffer.addUpdateRange(0, used * INSTANCE_STRIDE);
      this.buffer.needsUpdate = true;
    }
  }

  dispose(): void {
    this.trails.clear();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
