import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin } from "./board.js";
import { VIBRATION_GONG_IDLE_SEC, VIBRATION_GONG_STOMP_SEC } from "./vibration-gong-timing.js";
import { buildVibrationWaveSurface, VibrationWallChips, type WaveWallHit } from "./vibration-zone-terrain.js";

const ECHO_DELAY_SEC = 0.18;
const TRAVEL_SEC = 0.96;
const SEGMENTS = 56;
const FLOOR_Y = MAP_TILE_SURFACE_Y + 0.03;

const BAND = /* glsl */ `
vec2 rippleBand(float travel, vec2 radial, float echo, float reach) {
  float halfWidth = mix(0.15, 0.19, travel) * mix(1.0, 0.82, echo);
  float flutter = sin(dot(radial, vec2(9.0, 12.0)) - travel * 11.0 + echo);
  float bend = 0.13 * (flutter - 1.0) * sin(3.14159 * travel);
  return vec2(mix(0.53, reach - halfWidth, travel) + bend, halfWidth);
}

float rippleStrength(float travel, float echo) {
  return smoothstep(0.0, 0.055, travel) * (1.0 - smoothstep(0.67, 1.0, travel)) * mix(1.0, 0.64, echo);
}
`;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec3 aEmitter;
uniform float uPulseAge;
${BAND}

varying vec2 vGround;
varying vec2 vRadial;
varying float vAcross;
varying float vStrength;

void main() {
  float echo = uv.y;
  float travel = (uPulseAge - echo * ${ECHO_DELAY_SEC}) / ${TRAVEL_SEC};
  if (travel <= 0.0 || travel >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 radial = position.xz;
  vec2 band = rippleBand(travel, radial, echo, aEmitter.z);
  float radius = band.x + (uv.x * 2.0 - 1.0) * band.y;
  vGround = aEmitter.xy + radial * radius;
  vRadial = radial;
  vAcross = uv.x;
  vStrength = rippleStrength(travel, echo);

  float crest = 4.0 * uv.x * (1.0 - uv.x);
  vec4 mvPosition = modelViewMatrix * vec4(vGround.x, position.y + 0.015 * crest, vGround.y, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const SHADING = /* glsl */ `

float ridge(float coordinate) {
  return 1.0 - 2.0 * abs(fract(coordinate) - 0.5);
}

vec4 shadeRipple(vec2 ground, vec2 radial, float across, float strength) {
  // Push the caustic pattern in opposite directions along the crest and trough.
  float envelope = smoothstep(0.0, 0.18, across) * (1.0 - smoothstep(0.82, 1.0, across));
  float slope = (2.0 * across - 1.0) * envelope;
  vec2 shear = radial * (slope * 0.72);
  vec2 phase = vec2(dot(ground, vec2(2.4, 1.3)), dot(ground, vec2(-1.5, 2.1)));
  vec2 shifted = phase + vec2(dot(shear, vec2(2.4, 1.3)), dot(shear, vec2(-1.5, 2.1)));
  float bend = ridge(shifted.x) * ridge(shifted.y) - ridge(phase.x) * ridge(phase.y);
  float contrast = slope * 0.93 + bend * 0.85;
  vec3 dark = vec3(0.017, 0.021, 0.026);
  vec3 light = vec3(0.78, 0.87, 0.91);
  return vec4(mix(dark, light, step(0.0, contrast)),
              min(0.36, abs(contrast) * 0.59) * envelope * strength);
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
${SHADING}

void main() {
  gl_FragColor = shadeRipple(vGround, vRadial, vAcross, vStrength);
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
${BAND}
${SHADING}

vec4 echoAt(float echo, float distance, vec2 radial) {
  float travel = (uPulseAge - echo * ${ECHO_DELAY_SEC}) / ${TRAVEL_SEC};
  if (travel <= 0.0 || travel >= 1.0) return vec4(0.0);
  vec2 band = rippleBand(travel, radial, echo, uReach);
  float across = 0.5 + (distance - band.x) / (2.0 * band.y);
  if (across <= 0.0 || across >= 1.0) return vec4(0.0);
  return shadeRipple(vGround, radial, across, rippleStrength(travel, echo));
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
function hitAge(hit: WaveWallHit, reach: number): number {
  const phase = Math.cos(hit.angle) * 9 + Math.sin(hit.angle) * 12;
  const leadingEdge = (t: number) => {
    const halfWidth = 0.15 + 0.04 * t;
    const bend = 0.13 * (Math.sin(phase - t * 11) - 1) * Math.sin(Math.PI * t);
    return THREE.MathUtils.lerp(0.53, reach - halfWidth, t) + halfWidth + bend;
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

/** Batch flat-map emitters. Terrain maps bake each emitter's surface when it changes. */
export class VibrationZoneRipples {
  private emitters = new THREE.InstancedBufferAttribute(new Float32Array(8 * 3), 3)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly age = { value: -1 };
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly terrainEmitters = new Map<string, TerrainEmitter>();
  private readonly terrainMaterial?: THREE.ShaderMaterial;
  private readonly origin: THREE.Vector3;
  private readonly chips?: VibrationWallChips;
  private count = 0;
  private dirty = false;
  private lastVisiblePulse = -1;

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
    for (const emitter of this.terrainEmitters.values()) emitter.seen = false;
  }

  addEmitter(x: number, z: number, radius: number): void {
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
      const hits = wallHits.map(hit => ({ ...hit, age: hitAge(hit, radius) })).sort((a, b) => a.age - b.age);
      this.terrainEmitters.set(key, { mesh, reach: radius, hits, seen: true, pulse: -1, nextHit: 0 });
      return;
    }
    if (this.count === this.emitters.count) {
      const data = new Float32Array(this.emitters.array.length * 2);
      data.set(this.emitters.array);
      this.emitters = new THREE.InstancedBufferAttribute(data, 3).setUsage(THREE.DynamicDrawUsage);
      this.mesh.geometry.dispose();
      this.mesh.geometry = createGeometry(this.emitters);
    }
    const index = this.count++;
    const px = Math.fround(x);
    const pz = Math.fround(z);
    const reach = Math.fround(radius);
    if (this.emitters.getX(index) === px && this.emitters.getY(index) === pz &&
        this.emitters.getZ(index) === reach) return;
    this.emitters.setXYZ(index, px, pz, reach);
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

  update(elapsedSec: number, visible = true): boolean {
    const sinceFirstStomp = elapsedSec - VIBRATION_GONG_STOMP_SEC;
    const age = sinceFirstStomp % VIBRATION_GONG_IDLE_SEC;
    this.age.value = age;
    const active = visible && age > 0 && age < TRAVEL_SEC + ECHO_DELAY_SEC;
    const pulse = Math.floor(sinceFirstStomp / VIBRATION_GONG_IDLE_SEC);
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
    if (!active || (this.count === 0 && this.terrainEmitters.size === 0) || pulse === this.lastVisiblePulse) return false;
    this.lastVisiblePulse = pulse;
    return true;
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
