import * as THREE from "three";
import { MAP_TILE_SURFACE_Y, type MapBoard } from "./board.js";
import { VIBRATION_RIPPLE, VIBRATION_TILE_SHAKE } from "./constants.js";
import { VIBRATION_PULSE } from "../game/combat-balance.js";
import { vibrationArrivalSec, vibrationPulseAge } from "../game/vibration-pulses.js";

export { vibrationPulseAge } from "../game/vibration-pulses.js";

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
  float radius = vibrationRadius(radial, travel, echo, aEmitter.z, halfWidth);
  radius += (uv.x * 2.0 - 1.0) * halfWidth;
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

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

varying vec2 vGround;
varying vec2 vRadial;
varying float vAcross;
varying float vStrength;

${VIBRATION_RIPPLE_COLOR_GLSL}

void main() {
  // Push a tiny caustic pattern in opposite directions along the crest and trough.
  // All shading stays inside the two strips. The shader never samples the scene.
  vec4 ripple = vibrationColor(vGround, vRadial, vAcross, vStrength);
  float fogFade = 1.0;
  #ifdef USE_FOG
    fogFade -= smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(ripple.rgb, ripple.a * fogFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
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

/** A scene-wide batch. Each emitter draws two narrow strips in the same draw call. */
export class VibrationZoneRipples {
  private emitters = new THREE.InstancedBufferAttribute(new Float32Array(8 * 4), 4)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly age = { value: -1 };
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private count = 0;
  private maxDelaySec = 0;
  private dirty = false;
  private lastVisibleStrike = -1;

  constructor(scene: THREE.Object3D) {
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
  }

  addEmitter(x: number, z: number, radius: number, delaySec = 0): void {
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
    // Overlapping zones must still produce a slight tremor.
    return THREE.MathUtils.clamp(shake, -VIBRATION_TILE_SHAKE.amplitude, VIBRATION_TILE_SHAKE.amplitude);
  };

  update(elapsedSec: number, visible = true, shakeBoard?: Pick<MapBoard, "updateTileShake">): "primary" | "echo" | undefined {
    const sinceFirstStomp = elapsedSec - VIBRATION_PULSE.stompSec;
    const age = vibrationPulseAge(elapsedSec);
    this.age.value = age;
    const endAge = TRAVEL_SEC + ECHO_DELAY_SEC + this.maxDelaySec;
    this.mesh.visible = visible && this.count > 0 && age > 0 && age < endAge;
    const shaking = visible && this.count > 0 && age > 0 &&
      age < endAge + VIBRATION_TILE_SHAKE.durationSec;
    shakeBoard?.updateTileShake(shaking ? this.sampleTileShake : undefined);
    if (!this.mesh.visible) return;
    const pulse = Math.floor(sinceFirstStomp / VIBRATION_PULSE.cycleSec);
    const echo = age >= ECHO_DELAY_SEC;
    const strike = pulse * 2 + (echo ? 1 : 0);
    if (strike === this.lastVisibleStrike) return;
    this.lastVisibleStrike = strike;
    return echo ? "echo" : "primary";
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
