import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin, type MapBoard } from "./board.js";
import { VIBRATION_RIPPLE, VIBRATION_TILE_SHAKE } from "./constants.js";
import { VIBRATION_PULSE } from "../game/combat-balance.js";
import { vibrationArrivalSec, vibrationPulseAge, vibrationTerrainInRange } from "../game/vibration-pulses.js";

export { vibrationPulseAge } from "../game/vibration-pulses.js";
import { buildVibrationWaveSurface, VibrationWallChips, type WaveWallHit } from "./vibration-zone-terrain.js";

const { echoDelaySec: ECHO_DELAY_SEC, travelSec: TRAVEL_SEC, startRadius: START_RADIUS } = VIBRATION_RIPPLE;
const SEGMENTS = 56;
const FLOOR_Y = MAP_TILE_SURFACE_Y + VIBRATION_TILE_SHAKE.amplitude + VIBRATION_RIPPLE.floorClearance;

export const VIBRATION_RIPPLE_SHAPE_GLSL = /* glsl */ `
float vibrationHalfWidth(float travel, float echo) {
  return mix(0.15, 0.19, travel) * mix(1.0, ${VIBRATION_RIPPLE.echoWidthScale}, echo);
}

float vibrationRadius(vec2 radial, float travel, float echo, float reach, float halfWidth) {
  float flutter = sin(dot(radial, vec2(9.0, 12.0)) - travel * 11.0 + echo);
  float bend = 0.13 * (flutter - 1.0) * sin(3.14159 * travel);
  return mix(${START_RADIUS}, reach - halfWidth, travel) + bend;
}

float vibrationStrength(float travel, float echo) {
  return smoothstep(0.0, 0.055, travel) * (1.0 - smoothstep(0.67, 1.0, travel)) * mix(1.0, ${VIBRATION_RIPPLE.echoStrength}, echo);
}
`;

export const VIBRATION_RIPPLE_COLOR_GLSL = /* glsl */ `
float vibrationRidge(float coordinate) {
  return 1.0 - 2.0 * abs(fract(coordinate) - 0.5);
}

vec4 vibrationColor(vec2 ground, vec2 radial, float across, float strength) {
  float envelope = smoothstep(0.0, 0.18, across) * (1.0 - smoothstep(0.82, 1.0, across));
  float slope = (2.0 * across - 1.0) * envelope;
  vec2 shear = radial * (slope * 0.72);
  vec2 phase = vec2(dot(ground, vec2(2.4, 1.3)), dot(ground, vec2(-1.5, 2.1)));
  vec2 shifted = phase + vec2(dot(shear, vec2(2.4, 1.3)), dot(shear, vec2(-1.5, 2.1)));
  float bend = vibrationRidge(shifted.x) * vibrationRidge(shifted.y) - vibrationRidge(phase.x) * vibrationRidge(phase.y);
  float contrast = slope * 0.93 + bend * 0.85;
  vec3 dark = vec3(0.017, 0.021, 0.026);
  vec3 light = vec3(0.78, 0.87, 0.91);
  return vec4(mix(dark, light, step(0.0, contrast)), min(0.36, abs(contrast) * 0.59) * envelope * strength);
}
`;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec4 aEmitter;
uniform float uPulseAge;
${VIBRATION_RIPPLE_SHAPE_GLSL}

varying vec2 vGround;
varying vec2 vRadial;
varying float vAcross;
varying float vStrength;

${VIBRATION_RIPPLE_SHAPE_GLSL}

void main() {
  float echo = uv.y;
  float travel = (uPulseAge - aEmitter.w - echo * ${ECHO_DELAY_SEC}) / ${TRAVEL_SEC};
  if (travel <= 0.0 || travel >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 radial = position.xz;
  float halfWidth = vibrationHalfWidth(travel, echo);
  float radius = vibrationRadius(radial, travel, echo, aEmitter.z, halfWidth) + (uv.x * 2.0 - 1.0) * halfWidth;
  vGround = aEmitter.xy + radial * radius;
  vRadial = radial;
  vAcross = uv.x;
  vStrength = vibrationStrength(travel, echo);

  float crest = 4.0 * uv.x * (1.0 - uv.x);
  vec4 mvPosition = modelViewMatrix * vec4(vGround.x, position.y + 0.015 * crest, vGround.y, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT_END = /* glsl */ `
  #ifdef USE_FOG
    gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec2 vGround;
varying vec2 vRadial;
varying float vAcross;
varying float vStrength;
${VIBRATION_RIPPLE_COLOR_GLSL}

void main() {
  gl_FragColor = vibrationColor(vGround, vRadial, vAcross, vStrength);
  ${FRAGMENT_END}
}
`;

const TERRAIN_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vGround;
varying vec2 vOffset;

void main() {
  vOffset = position.xz;
  vGround = (modelMatrix * vec4(position, 1.0)).xz;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const TERRAIN_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uPulseAge;
uniform float uReach;
varying vec2 vGround;
varying vec2 vOffset;
${VIBRATION_RIPPLE_SHAPE_GLSL}
${VIBRATION_RIPPLE_COLOR_GLSL}

vec4 echoAt(float echo, float distance, vec2 radial) {
  float travel = (uPulseAge - echo * ${ECHO_DELAY_SEC}) / ${TRAVEL_SEC};
  if (travel <= 0.0 || travel >= 1.0) return vec4(0.0);
  float halfWidth = vibrationHalfWidth(travel, echo);
  float radius = vibrationRadius(radial, travel, echo, uReach, halfWidth);
  float across = 0.5 + (distance - radius) / (2.0 * halfWidth);
  if (across <= 0.0 || across >= 1.0) return vec4(0.0);
  return vibrationColor(vGround, radial, across, vibrationStrength(travel, echo));
}

void main() {
  float distance = length(vOffset);
  vec2 radial = vOffset / max(distance, 0.0001);
  vec4 pulse = echoAt(0.0, distance, radial);
  vec4 echo = echoAt(1.0, distance, radial);
  float pulseAlpha = pulse.a * (1.0 - echo.a);
  float alpha = pulseAlpha + echo.a;
  if (alpha <= 0.0) discard;
  gl_FragColor = vec4((pulse.rgb * pulseAlpha + echo.rgb * echo.a) / alpha, alpha);
  ${FRAGMENT_END}
}
`;

function createGeometry(emitters: THREE.InstancedBufferAttribute): THREE.InstancedBufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let band = 0; band < 2; band++) {
    const first = positions.length / 3;
    for (let i = 0; i < SEGMENTS; i++) {
      const angle = i / SEGMENTS * Math.PI * 2;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      positions.push(x, FLOOR_Y, z, x, FLOOR_Y, z);
      uvs.push(0, band, 1, band);
      const inner = first + i * 2;
      const next = first + ((i + 1) % SEGMENTS) * 2;
      indices.push(inner, next, inner + 1, next, next + 1, inner + 1);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("aEmitter", emitters);
  geometry.instanceCount = 0;
  return geometry;
}

interface TimedWallHit extends WaveWallHit {
  age: number;
}

interface TerrainEmitter {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  reach: number;
  seen: boolean;
  hits: TimedWallHit[];
  pulse: number;
  nextHit: number;
}

/** First contact with the leading edge of the primary ripple. */
function hitAge(hit: WaveWallHit, reach: number, echo: number): number {
  const phase = Math.cos(hit.angle) * 9 + Math.sin(hit.angle) * 12;
  const leadingEdge = (t: number) => {
    const halfWidth = (0.15 + 0.04 * t) * (echo ? VIBRATION_RIPPLE.echoWidthScale : 1);
    const bend = 0.13 * (Math.sin(phase - t * 11 + echo) - 1) * Math.sin(Math.PI * t);
    return THREE.MathUtils.lerp(START_RADIUS, reach - halfWidth, t) + halfWidth + bend;
  };
  if (hit.distance <= leadingEdge(0)) return 0;
  // The bend can briefly draw the crest inward. Find the first outward crossing.
  for (let i = 1; i <= 32; i++) {
    if (leadingEdge(i / 32) < hit.distance) continue;
    let lo = (i - 1) / 32;
    let hi = i / 32;
    for (let j = 0; j < 8; j++) {
      const mid = (lo + hi) / 2;
      if (leadingEdge(mid) >= hit.distance) hi = mid;
      else lo = mid;
    }
    return hi * TRAVEL_SEC;
  }
  return TRAVEL_SEC;
}

export function dampedVibrationShake(age: number): number {
  const progress = age / VIBRATION_TILE_SHAKE.durationSec;
  if (progress <= 0 || progress >= 1) return 0;
  return Math.sin(progress * Math.PI * 2 * VIBRATION_TILE_SHAKE.oscillations) * (1 - progress) ** 2;
}

/** Single emitter displacement at a distance from the gong, using its two wave arrivals. */
export function sampleVibrationShake(age: number, distance: number, radius: number): number {
  if (distance > radius) return 0;
  const tuning = VIBRATION_TILE_SHAKE;
  const arrival = vibrationArrivalSec(distance, radius);
  const localAge = age - arrival;
  const strength = THREE.MathUtils.lerp(1, tuning.edgeStrength, distance / radius);
  return tuning.amplitude * strength * (dampedVibrationShake(localAge) + tuning.echoStrength * dampedVibrationShake(localAge - ECHO_DELAY_SEC));
}

/** Batch flat-map emitters. Terrain maps bake each emitter's surface when it changes. */
export class VibrationZoneRipples {
  private emitters = new THREE.InstancedBufferAttribute(new Float32Array(8 * 4), 4)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly age = { value: -1 };
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly terrainEmitters = new Map<string, TerrainEmitter>();
  private readonly terrainMaterial?: THREE.ShaderMaterial;
  private readonly origin: THREE.Vector3;
  private readonly chips?: VibrationWallChips;
  private count = 0;
  private maxDelaySec = 0;
  private dirty = false;
  private lastVisibleStrike = -1;
  private maxDelaySec = 0;

  constructor(private readonly scene: THREE.Object3D, private readonly doc?: MapDocument) {
    this.origin = doc ? mapGridOrigin(doc) : new THREE.Vector3();
    if (doc?.terrain?.length) {
      this.terrainMaterial = new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uPulseAge: this.age, uReach: { value: 0 } },
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        fog: true,
      });
      this.chips = new VibrationWallChips(scene);
    }
    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uPulseAge: this.age },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.mesh = new THREE.Mesh(createGeometry(this.emitters), material);
    this.mesh.name = "vibration_zone_ripples";
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  beginEmitters(): void {
    this.count = 0;
    this.maxDelaySec = 0;
    for (const emitter of this.terrainEmitters.values()) emitter.seen = false;
  }

  addEmitter(x: number, z: number, radius: number, delaySec = 0): void {
    if (this.terrainMaterial && this.doc?.terrain) {
      const key = `${x},${z}`;
      const existing = this.terrainEmitters.get(key);
      if (existing?.reach === radius) {
        existing.seen = true;
        return;
      }
      if (existing) this.removeTerrainEmitter(existing);
      const { geometry, wallHits } = buildVibrationWaveSurface(
        this.doc.terrain, [x + this.origin.x, z + this.origin.z], radius,
      );
      const mesh = new THREE.Mesh(geometry, this.terrainMaterial);
      mesh.name = "vibration_zone_ground_wave";
      mesh.position.set(x, 0, z);
      mesh.renderOrder = 2;
      mesh.visible = false;
      mesh.onBeforeRender = () => {
        mesh.material.uniforms.uReach!.value = radius;
        mesh.material.uniformsNeedUpdate = true;
      };
      this.scene.add(mesh);
      const hits = wallHits.flatMap(hit => [
        { ...hit, age: hitAge(hit, radius, 0) },
        { ...hit, age: ECHO_DELAY_SEC + hitAge(hit, radius, 1) },
      ]).sort((a, b) => a.age - b.age);
      this.terrainEmitters.set(key, { mesh, reach: radius, hits, seen: true, pulse: -1, nextHit: 0 });
      return;
    }
    if (this.count === this.emitters.count) {
      const data = new Float32Array(this.emitters.array.length * 2);
      data.set(this.emitters.array);
      this.emitters = new THREE.InstancedBufferAttribute(data, 4).setUsage(THREE.DynamicDrawUsage);
      this.mesh.geometry.dispose();
      this.mesh.geometry = createGeometry(this.emitters);
    }
    const index = this.count++;
    const px = Math.fround(x);
    const pz = Math.fround(z);
    const reach = Math.fround(radius);
    const delay = Math.fround(delaySec);
    this.maxDelaySec = Math.max(this.maxDelaySec, delay);
    if (this.emitters.getX(index) === px && this.emitters.getY(index) === pz &&
        this.emitters.getZ(index) === reach && this.emitters.getW(index) === delay) return;
    this.emitters.setXYZW(index, px, pz, reach, delay);
    this.dirty = true;
  }

  commitEmitters(): void {
    for (const [key, emitter] of this.terrainEmitters) {
      if (emitter.seen) continue;
      this.removeTerrainEmitter(emitter);
      this.terrainEmitters.delete(key);
    }
    this.mesh.geometry.instanceCount = this.count;
    if (this.dirty) {
      this.emitters.needsUpdate = true;
      this.dirty = false;
    }
  }

  private readonly sampleTileShake = (x: number, z: number): number => {
    let shake = 0;
    for (let i = 0; i < this.count; i++) {
      const dx = x - this.emitters.getX(i);
      const dz = z - this.emitters.getY(i);
      const radius = this.emitters.getZ(i);
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq > radius * radius) continue;

      shake += sampleVibrationShake(this.age.value - this.emitters.getW(i), Math.sqrt(distanceSq), radius);
    }
    for (const emitter of this.terrainEmitters.values()) {
      const { x: ex, z: ez } = emitter.mesh.position;
      const distance = Math.hypot(x - ex, z - ez);
      if (distance > emitter.reach || !vibrationTerrainInRange(this.doc?.terrain,
        [ex + this.origin.x, ez + this.origin.z], [x + this.origin.x, z + this.origin.z])) continue;
      shake += sampleVibrationShake(this.age.value, distance, emitter.reach);
    }
    // Overlapping zones must still produce a slight tremor.
    return THREE.MathUtils.clamp(shake, -VIBRATION_TILE_SHAKE.amplitude, VIBRATION_TILE_SHAKE.amplitude);
  };

  update(elapsedSec: number, visible = true, shakeBoard?: Pick<MapBoard, "updateTileShake">): "primary" | "echo" | undefined {
    const sinceFirstStomp = elapsedSec - VIBRATION_PULSE.stompSec;
    const age = vibrationPulseAge(elapsedSec);
    this.age.value = age;
    const endAge = TRAVEL_SEC + ECHO_DELAY_SEC + this.maxDelaySec;
    const active = visible && age > 0 && age < endAge;
    const pulse = Math.floor(sinceFirstStomp / VIBRATION_PULSE.cycleSec);
    const hasEmitters = this.count > 0 || this.terrainEmitters.size > 0;
    const shaking = visible && hasEmitters && age > 0 && age < endAge + VIBRATION_TILE_SHAKE.durationSec;
    shakeBoard?.updateTileShake(shaking ? this.sampleTileShake : undefined);
    this.mesh.visible = active && this.count > 0;
    for (const emitter of this.terrainEmitters.values()) {
      emitter.mesh.visible = active;
      if (!active) continue;
      if (emitter.pulse !== pulse) {
        emitter.pulse = pulse;
        emitter.nextHit = 0;
      }
      while (emitter.nextHit < emitter.hits.length && emitter.hits[emitter.nextHit]!.age <= age) {
        const hit = emitter.hits[emitter.nextHit++]!;
        if (age - hit.age < 0.75) this.chips?.release(hit.barrier, this.origin, elapsedSec - age + hit.age);
      }
    }
    this.chips?.update(elapsedSec, visible);
    if (!active || !hasEmitters) return;
    const echo = age >= ECHO_DELAY_SEC;
    const strike = pulse * 2 + (echo ? 1 : 0);
    if (strike === this.lastVisibleStrike) return;
    this.lastVisibleStrike = strike;
    return echo ? "echo" : "primary";
  }

  private removeTerrainEmitter(emitter: TerrainEmitter): void {
    emitter.mesh.removeFromParent();
    emitter.mesh.geometry.dispose();
  }

  dispose(): void {
    for (const emitter of this.terrainEmitters.values()) this.removeTerrainEmitter(emitter);
    this.terrainEmitters.clear();
    this.terrainMaterial?.dispose();
    this.chips?.dispose();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
