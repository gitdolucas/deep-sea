import * as THREE from "three";
import type { EnemyTypeKey } from "../game/types.js";
import { ENEMY_DAZE_FX, ENEMY_FLOAT } from "./constants.js";
import type { EnemyVisualBuild } from "./enemy-visuals.js";

const { initialCapacity, stars, orbitRate, trailSegments, trailArc, trailWidthRatio } = ENEMY_DAZE_FX;
const INSTANCE_STRIDE = 8;
const TURN = 2 * Math.PI;

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec4 aAnchorRadius;
attribute vec4 aPhaseSizeAlphaHeight;
varying vec2 vShape;
varying float vTrail;
varying float vAlpha;

void main() {
  vShape = position.xy;
  vTrail = step(${stars.toFixed(1)}, position.z);
  float star = position.z - vTrail * ${stars.toFixed(1)};
  float phase = aPhaseSizeAlphaHeight.x;
  float twinkle = 0.78 + 0.22 * cos(phase * 2.0 + star * 2.3);
  float angle = phase + star * ${(TURN / stars).toFixed(8)};
  angle -= vTrail * position.x * ${trailArc};
  float radius = aAnchorRadius.w;
  vec2 outward = vec2(cos(angle), sin(angle));
  vec3 center = aAnchorRadius.xyz + vec3(
    outward.x * radius,
    aPhaseSizeAlphaHeight.w + radius * 0.18 * cos(angle + 0.7),
    outward.y * radius
  );

  if (vTrail > 0.5) {
    float width = radius * ${trailWidthRatio} * mix(1.0, 0.35, position.x);
    center.xz += outward * position.y * width;
  }
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  if (vTrail < 0.5) {
    float spin = phase + star;
    float c = cos(spin);
    float s = sin(spin);
    mvPosition.xy += mat2(c, s, -s, c) * position.xy * aPhaseSizeAlphaHeight.y * twinkle;
  }
  vAlpha = aPhaseSizeAlphaHeight.z * twinkle;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform vec3 uStar;
uniform vec3 uCore;
uniform vec3 uTrail;
uniform vec3 uTrailEdge;
varying vec2 vShape;
varying float vTrail;
varying float vAlpha;

void main() {
  if (vTrail > 0.5) {
    float edge = 1.0 - smoothstep(0.55, 1.0, abs(vShape.y));
    float core = 1.0 - smoothstep(0.1, 0.65, abs(vShape.y));
    float fade = pow(1.0 - clamp(vShape.x, 0.0, 1.0), 1.25);
    gl_FragColor = vec4(mix(uTrailEdge, uTrail, core), edge * fade * 0.84 * vAlpha);
  } else {
    // Radial boundary between the tip and the next inner corner of a five-point star.
    float wedge = abs(mod(atan(vShape.y, vShape.x) + PI * 0.2, PI * 0.4) - PI * 0.2);
    float outer = 0.78;
    float inner = 0.34;
    float boundary = outer * inner * sin(PI * 0.2) /
      (inner * sin(PI * 0.2 - wedge) + outer * sin(wedge));
    float r = length(vShape);
    float d = r - boundary;
    float aa = max(fwidth(d), 0.015);
    float shape = 1.0 - smoothstep(-aa, aa, d);
    float glow = (1.0 - smoothstep(0.16, 1.0, r)) * 0.32;
    vec3 color = mix(uStar, uCore, 1.0 - smoothstep(0.12, 0.65, r));
    gl_FragColor = vec4(color, max(shape, glow) * vAlpha);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function makeBuffer(capacity: number): THREE.InstancedInterleavedBuffer {
  return new THREE.InstancedInterleavedBuffer(
    new Float32Array(capacity * INSTANCE_STRIDE), INSTANCE_STRIDE,
  ).setUsage(THREE.DynamicDrawUsage);
}

function makeGeometry(buffer: THREE.InstancedInterleavedBuffer): THREE.InstancedBufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let star = 0; star < stars; star++) {
    const stripStart = vertices.length / 3;
    for (let i = 0; i <= trailSegments; i++) {
      const along = i / trailSegments;
      vertices.push(along, -1, star + stars, along, 1, star + stars);
      if (i < trailSegments) {
        const v = stripStart + i * 2;
        indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    const v = vertices.length / 3;
    vertices.push(-1, -1, star, 1, -1, star, 1, 1, star, -1, 1, star);
    indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("aAnchorRadius", new THREE.InterleavedBufferAttribute(buffer, 4, 0));
  geometry.setAttribute("aPhaseSizeAlphaHeight", new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  geometry.instanceCount = 0;
  return geometry;
}

/** All stars and trails share one draw. The orbit centers follow the current rig pose. */
export class EnemyDazeFx {
  private buffer = makeBuffer(initialCapacity);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly anchor = new THREE.Vector3();
  private count = 0;

  constructor(scene: THREE.Scene) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uStar: { value: new THREE.Color(ENEMY_DAZE_FX.starColor) },
        uCore: { value: new THREE.Color(ENEMY_DAZE_FX.coreColor) },
        uTrail: { value: new THREE.Color(ENEMY_DAZE_FX.trailColor) },
        uTrailEdge: { value: new THREE.Color(ENEMY_DAZE_FX.trailEdge) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: true,
    });
    this.mesh = new THREE.Mesh(makeGeometry(this.buffer), material);
    this.mesh.name = "enemy_daze_fx";
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  record(visual: EnemyVisualBuild, type: EnemyTypeKey, time: number, alpha = 1): void {
    if (!visual.root.visible || alpha <= 0) return;
    if (visual.headAnchor) visual.headAnchor.getWorldPosition(this.anchor);
    else visual.body.localToWorld(this.anchor.set(0, visual.hpBarY * ENEMY_DAZE_FX.fallbackHeadY, 0));

    this.recordAt(this.anchor, type, time, visual.root.scale.x, visual.root.id, alpha);
  }

  /** Instanced enemies supply a world anchor without an Object3D per unit. */
  recordAt(anchor: THREE.Vector3, type: EnemyTypeKey, time: number, scale: number, id: number, alpha = 1): void {
    if (this.count === this.buffer.count) {
      const next = makeBuffer(this.count * 2);
      next.array.set(this.buffer.array);
      this.mesh.geometry.dispose();
      this.mesh.geometry = makeGeometry(next);
      this.buffer = next;
    }
    const { radius, starSize, height } = ENEMY_DAZE_FX.enemy[type];
    const phase = (time * orbitRate + id * ENEMY_FLOAT.phaseStep) % TURN;
    const i = this.count++ * INSTANCE_STRIDE;
    const data = this.buffer.array;
    data[i] = anchor.x;
    data[i + 1] = anchor.y;
    data[i + 2] = anchor.z;
    data[i + 3] = radius * scale;
    data[i + 4] = phase;
    data[i + 5] = starSize * scale;
    data[i + 6] = alpha;
    data[i + 7] = height * scale;
  }

  commit(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.buffer.clearUpdateRanges();
    if (this.count > 0) {
      this.buffer.addUpdateRange(0, this.count * INSTANCE_STRIDE);
      this.buffer.needsUpdate = true;
    }
    this.count = 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
