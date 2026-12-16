import * as THREE from "three";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { VIBRATION_GONG_IDLE_SEC, VIBRATION_GONG_STOMP_SEC } from "./vibration-gong-timing.js";

const ECHO_DELAY_SEC = 0.18;
const TRAVEL_SEC = 0.96;
const SEGMENTS = 56;
const FLOOR_Y = MAP_TILE_SURFACE_Y + 0.03;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec3 aEmitter;
uniform float uPulseAge;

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
  float halfWidth = mix(0.15, 0.19, travel) * mix(1.0, 0.82, echo);
  // Bend the ring in world space so the highlight reads as a moving lens.
  float flutter = sin(dot(radial, vec2(9.0, 12.0)) - travel * 11.0 + echo);
  float bend = 0.13 * (flutter - 1.0) * sin(3.14159 * travel);
  float radius = mix(0.53, aEmitter.z - halfWidth, travel) + bend;
  radius += (uv.x * 2.0 - 1.0) * halfWidth;
  vGround = aEmitter.xy + radial * radius;
  vRadial = radial;
  vAcross = uv.x;
  vStrength = smoothstep(0.0, 0.055, travel) * (1.0 - smoothstep(0.67, 1.0, travel));
  vStrength *= mix(1.0, 0.64, echo);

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

float ridge(float coordinate) {
  return 1.0 - 2.0 * abs(fract(coordinate) - 0.5);
}

void main() {
  // Push a tiny caustic pattern in opposite directions along the crest and trough.
  // All shading stays inside the two strips. The shader never samples the scene.
  float envelope = smoothstep(0.0, 0.18, vAcross) * (1.0 - smoothstep(0.82, 1.0, vAcross));
  float slope = (2.0 * vAcross - 1.0) * envelope;
  vec2 shear = vRadial * (slope * 0.72);
  vec2 phase = vec2(dot(vGround, vec2(2.4, 1.3)), dot(vGround, vec2(-1.5, 2.1)));
  vec2 shifted = phase + vec2(dot(shear, vec2(2.4, 1.3)), dot(shear, vec2(-1.5, 2.1)));
  float bend = ridge(shifted.x) * ridge(shifted.y) - ridge(phase.x) * ridge(phase.y);
  float contrast = slope * 0.93 + bend * 0.85;
  vec3 dark = vec3(0.017, 0.021, 0.026);
  vec3 light = vec3(0.78, 0.87, 0.91);
  float fogFade = 1.0;
  #ifdef USE_FOG
    fogFade -= smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(mix(dark, light, step(0.0, contrast)),
                      min(0.36, abs(contrast) * 0.59) * envelope * vStrength * fogFade);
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

/** A scene-wide batch. Each emitter draws two narrow strips in the same draw call. */
export class VibrationZoneRipples {
  private emitters = new THREE.InstancedBufferAttribute(new Float32Array(8 * 3), 3)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly age = { value: -1 };
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private count = 0;
  private dirty = false;
  private lastVisiblePulse = -1;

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
  }

  addEmitter(x: number, z: number, radius: number): void {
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
    this.mesh.visible = visible && this.count > 0 && age > 0 && age < TRAVEL_SEC + ECHO_DELAY_SEC;
    if (!this.mesh.visible) return false;
    const pulse = Math.floor(sinceFirstStomp / VIBRATION_GONG_IDLE_SEC);
    if (pulse === this.lastVisiblePulse) return false;
    this.lastVisiblePulse = pulse;
    return true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
