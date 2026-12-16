import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { CANNON_ARC_GRAVITY, CANNON_FIELD, CANNON_FIELD_FADE_SEC } from "../game/combat-balance.js";
import type { CannonFieldState } from "../game/cannon-field.js";
import type { CannonProjectileState } from "../game/cannon-projectiles.js";
import { terrainHeightAt } from "../game/map-terrain.js";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin } from "./board.js";
import { cannonDnaHelixTuning as tuning } from "./cannon-dna-helix-tuning.js";

export type CannonVisualProjectile = CannonProjectileState & { visualLaunchHeight?: number };

const TAU = Math.PI * 2;
const HELIX_SECTIONS = 3;
const HELIX_STEPS = 26;
const FUNNEL_STEPS = 21;
const FUNNEL_ARMS = 3;
const FUNNEL_LEAN = 0.068;
const MAX_VORTICES = Math.max(...Object.values(CANNON_FIELD).map(({ vortices }) => vortices));
const MAX_PARTICLES = Math.max(...Object.values(CANNON_FIELD).map(({ particles }) => particles));
const BURST_SEC = 0.76;
const clamp = (value: number) => THREE.MathUtils.clamp(value, 0, 1);
const smooth = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const lerp = THREE.MathUtils.lerp;

/** Pooled wide strokes. Every begin/end pair rewrites only the visible segments. */
class WaterStroke extends THREE.Group {
  private readonly values: Float32Array;
  private readonly geometry = new LineSegmentsGeometry();
  private readonly backing: THREE.InstancedInterleavedBuffer;
  private readonly halo: LineMaterial;
  private readonly core: LineMaterial;
  private segmentCount = 0;

  constructor(segments: number, width: number, color: number, glow: number) {
    super();
    this.values = new Float32Array(segments * 6);
    this.geometry.setPositions(this.values);
    const start = this.geometry.getAttribute("instanceStart") as THREE.InterleavedBufferAttribute;
    this.backing = start.data as THREE.InstancedInterleavedBuffer;
    this.backing.setUsage(THREE.DynamicDrawUsage);
    const common = {
      worldUnits: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    };
    this.halo = new LineMaterial({ ...common, color: glow, linewidth: width * 2.8 });
    this.core = new LineMaterial({ ...common, color, linewidth: width });
    for (const material of [this.halo, this.core]) {
      const lines = new LineSegments2(this.geometry, material);
      lines.frustumCulled = false;
      this.add(lines);
    }
  }

  begin(): void {
    this.segmentCount = 0;
  }

  segment(from: THREE.Vector3, to: THREE.Vector3): void {
    let i = this.segmentCount++ * 6;
    this.values[i++] = from.x;
    this.values[i++] = from.y;
    this.values[i++] = from.z;
    this.values[i++] = to.x;
    this.values[i++] = to.y;
    this.values[i] = to.z;
  }

  end(opacity = 1): void {
    this.geometry.instanceCount = this.segmentCount;
    this.backing.needsUpdate = true;
    this.halo.opacity = opacity * 0.20;
    this.core.opacity = opacity;
    this.visible = this.segmentCount > 0 && opacity > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.halo.dispose();
    this.core.dispose();
  }
}

const from = new THREE.Vector3();
const to = new THREE.Vector3();

function shotPoint(
  projectile: CannonVisualProjectile,
  time: number,
  sideX: number,
  sideZ: number,
  horizontalSpeed: number,
  pitch: number,
  radius: number,
  target: THREE.Vector3,
): void {
  const angle = TAU * time * Math.max(horizontalSpeed, 1.3) / pitch - projectile.timeAlive * tuning.helixSpinRadSec;
  const across = Math.sin(angle) * radius;
  const coilHeight = Math.cos(angle) * radius;
  const vy = projectile.launchSpeedY - CANNON_ARC_GRAVITY * time;
  const tangentLength = Math.hypot(horizontalSpeed, vy) || 1;
  const baseY = (projectile.visualLaunchHeight ?? projectile.launchHeight)
    + time * (projectile.launchSpeedY - 0.5 * CANNON_ARC_GRAVITY * time);
  const floorY = Math.min(projectile.landingHeight + 0.013, projectile.visualLaunchHeight ?? projectile.launchHeight);
  target.set(
    projectile.vgx * time + sideX * across - sideZ * vy / tangentLength * coilHeight,
    Math.max(floorY, baseY + horizontalSpeed / tangentLength * coilHeight),
    projectile.vgz * time + sideZ * across + sideX * vy / tangentLength * coilHeight,
  );
}

class CannonHelix extends THREE.Group {
  private readonly sections = Array.from({ length: HELIX_SECTIONS }, () =>
    new WaterStroke(HELIX_STEPS, 0.023, 0xc4fbff, 0x37d5f8),
  );
  private readonly guide = new WaterStroke(30, 0.011, 0x9ed1ef, 0x49bcf5);

  constructor() {
    super();
    this.name = "Nautilus segmented helix";
    this.add(...this.sections, this.guide);
  }

  sample(shot: CannonVisualProjectile, origin: THREE.Vector3): void {
    const endSec = shot.terrainImpact?.timeSec ?? shot.flightSec;
    this.position.set(shot.launch[0] - origin.x, MAP_TILE_SURFACE_Y, shot.launch[1] - origin.z);
    const speed = Math.hypot(shot.vgx, shot.vgz);
    const sideX = speed > 0 ? -shot.vgz / speed : 1;
    const sideZ = speed > 0 ? shot.vgx / speed : 0;
    const guideSpeed = Math.max(speed, 1.3);
    const pitch = tuning.helixPitchTiles;
    const sectionSec = tuning.helixLengthTiles / guideSpeed / HELIX_SECTIONS;
    const radius = tuning.helixRadiusTiles;
    for (let i = 0; i < this.sections.length; i++) {
      const section = this.sections[i]!;
      const end = shot.timeAlive - sectionSec * (this.sections.length - 1 - i);
      const start = Math.max(0, end - sectionSec * 0.78);
      section.begin();
      if (end > start) {
        const sectionRadius = radius * (0.68 + 0.16 * i);
        shotPoint(shot, start, sideX, sideZ, speed, pitch, sectionRadius, from);
        for (let j = 1; j <= HELIX_STEPS; j++) {
          const t = lerp(start, end, j / HELIX_STEPS);
          const endTaper = 1 - smooth((t / shot.flightSec - 0.90) / 0.10) * 0.34;
          shotPoint(shot, t, sideX, sideZ, speed, pitch, sectionRadius * endTaper, to);
          section.segment(from, to);
          from.copy(to);
        }
      }
      section.end((0.51 + 0.23 * i) * smooth(shot.timeAlive / 0.066));
    }

    this.guide.begin();
    if (tuning.showTrajectory) {
      shotPoint(shot, 0, sideX, sideZ, speed, pitch, 0, from);
      for (let i = 1; i <= 30; i++) {
        shotPoint(shot, i / 30 * endSec, sideX, sideZ, speed, pitch, 0, to);
        this.guide.segment(from, to);
        from.copy(to);
      }
    }
    this.guide.end(0.42);
  }

  dispose(): void {
    for (const section of this.sections) section.dispose();
    this.guide.dispose();
  }
}

const ringVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const ringFragment = `
uniform float uAge;
uniform float uFieldAlpha;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float t = clamp(uAge / 0.34, 0.0, 1.0);
  float front = mix(0.06, 0.98, smoothstep(0.0, 1.0, t));
  float wave = (1.0 - smoothstep(0.008, 0.045, abs(r - front))) * pow(1.0 - t, 1.65);
  float flash = (1.0 - smoothstep(0.0, 0.26 + t * 0.24, r)) * pow(1.0 - t, 3.0);
  float edge = 1.0 - smoothstep(0.006, 0.024, abs(r - 0.977));
  float ticks = smoothstep(0.17, 0.40, abs(fract(atan(p.y, p.x + 0.00001) * 10.0) - 0.5));
  float water = (edge * ticks * 0.24 + (1.0 - r * 0.54) * 0.083) * uFieldAlpha;
  vec3 floorTint = mix(vec3(0.03, 0.35, 0.42), vec3(0.40, 0.84, 0.92), edge);
  vec3 tint = mix(floorTint, vec3(0.69, 0.98, 1.0), clamp(wave + flash, 0.0, 1.0));
  gl_FragColor = vec4(tint, water + wave * 0.48 + flash * 0.68);
}
`;

const sprayVertex = `
uniform float uPixels;
attribute float aOpacity;
attribute float aSize;
varying float vOpacity;
void main() {
  vOpacity = aOpacity;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPixels * projectionMatrix[1][1] / max(0.1, gl_Position.w), 1.0, 12.0);
}
`;
const sprayFragment = `
varying float vOpacity;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float halo = (1.0 - smoothstep(0.09, 1.0, r)) * 0.30;
  float center = 1.0 - smoothstep(0.16, 0.54, r);
  gl_FragColor = vec4(mix(vec3(0.17, 0.69, 0.87), vec3(0.83, 1.0, 0.98), center),
    (halo + center * 0.88) * vOpacity);
}
`;

let seed = 727;
function random(): number {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const spray = Array.from({ length: MAX_PARTICLES }, (_, i) => ({
  angle: TAU * (i * 0.618033989 % 1) + random() * 0.16,
  travel: 0.38 + random() * 0.77,
  loft: 0.17 + random() * 0.61,
  life: 0.33 + random() * 0.42,
  size: 0.013 + random() * 0.036,
}));
const pixels = new THREE.Vector2();

class CannonSplash extends THREE.Group {
  private readonly floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uAge: { value: 0 }, uFieldAlpha: { value: 0 } },
    vertexShader: ringVertex, fragmentShader: ringFragment,
    transparent: true, depthWrite: false, toneMapped: false,
  }));
  private readonly funnels = new WaterStroke(MAX_VORTICES * FUNNEL_ARMS * FUNNEL_STEPS, 0.018, 0xb2fff2, 0x33d6f3);
  private readonly streaks = new WaterStroke(MAX_PARTICLES, 0.011, 0x68efff, 0x288cff);
  private readonly positions = new THREE.BufferAttribute(new Float32Array((MAX_PARTICLES + MAX_VORTICES * 5) * 3), 3);
  private readonly opacities = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES + MAX_VORTICES * 5), 1);
  private readonly sizes = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES + MAX_VORTICES * 5), 1);
  private readonly points = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { uPixels: { value: 400 } },
    vertexShader: sprayVertex, fragmentShader: sprayFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  private pointCount = 0;

  constructor() {
    super();
    this.name = "Nautilus vortex field";
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = 0.012;
    this.floor.renderOrder = 2;
    this.points.geometry.setAttribute("position", this.positions.setUsage(THREE.DynamicDrawUsage));
    this.points.geometry.setAttribute("aOpacity", this.opacities.setUsage(THREE.DynamicDrawUsage));
    this.points.geometry.setAttribute("aSize", this.sizes.setUsage(THREE.DynamicDrawUsage));
    this.points.frustumCulled = false;
    this.points.onBeforeRender = (renderer) => {
      this.points.material.uniforms.uPixels.value = renderer.getDrawingBufferSize(pixels).y * 0.5;
    };
    this.add(this.floor, this.funnels, this.streaks, this.points);
  }

  private addPoint(x: number, y: number, z: number, opacity: number, size: number): void {
    this.positions.setXYZ(this.pointCount, x, y, z);
    this.opacities.setX(this.pointCount, opacity);
    this.sizes.setX(this.pointCount++, size);
  }

  sample(field: CannonFieldState, origin: THREE.Vector3, age: number, elevation: number): void {
    const params = CANNON_FIELD[field.level];
    const radius = params.radiusTiles;
    this.position.set(field.center[0] - origin.x, MAP_TILE_SURFACE_Y + elevation, field.center[1] - origin.z);
    this.floor.scale.setScalar(radius);
    const fade = 1 - smooth((age - params.durationSec + 0.12) / (0.12 + CANNON_FIELD_FADE_SEC));
    this.floor.material.uniforms.uAge.value = age;
    this.floor.material.uniforms.uFieldAlpha.value = fade * smooth(age / 0.22);
    this.pointCount = 0;
    this.streaks.begin();
    if (age < BURST_SEC) {
      for (let i = 0; i < params.particles; i++) {
        const p = spray[i]!;
        if (age >= p.life) continue;
        const t = age / p.life;
        const tail = Math.max(0, (age - 0.047) / p.life);
        const spread = radius * p.travel * tuning.particleSpreadScale;
        const distance = spread * (1 - (1 - t) ** 2.15);
        const tailDistance = spread * (1 - (1 - tail) ** 2.15);
        const x = Math.cos(p.angle);
        const z = Math.sin(p.angle);
        from.set(x * tailDistance, 0.035 + 4 * p.loft * tail * (1 - tail), z * tailDistance);
        to.set(x * distance, 0.035 + 4 * p.loft * t * (1 - t), z * distance);
        if (age > 0) this.streaks.segment(from, to);
        this.addPoint(to.x, to.y, to.z, (1 - t) ** 1.35, p.size * tuning.particleSizeScale);
      }
    }
    this.streaks.end(1 - clamp(age / BURST_SEC));
    this.funnels.begin();
    const unfold = smooth(age / 0.36);
    const funnelRadius = Math.min(0.25, radius * TAU / params.vortices * 0.33)
      * params.vortexWidthScale * tuning.vortexWidthScale;
    const orbitRadius = Math.min(radius * 0.77, radius - funnelRadius * 1.03 - FUNNEL_LEAN);
    const reach = lerp(radius * 0.24, orbitRadius, unfold);
    if (age > 0 && fade > 0) {
      for (let i = 0; i < params.vortices; i++) {
        const phase = TAU * (i / params.vortices + age * params.orbitTurnsPerSec * tuning.orbitSpeedScale);
        const cx = Math.cos(phase) * reach;
        const cz = Math.sin(phase) * reach;
        const height = tuning.vortexHeightTiles * params.vortexHeightScale * unfold
          * (1 + 0.14 * Math.sin(phase * 1.7));
        for (let arm = 0; arm < FUNNEL_ARMS; arm++) {
          const anchor = phase + TAU * arm / FUNNEL_ARMS - age * 11.2;
          from.set(cx + Math.cos(anchor) * funnelRadius * 0.22, 0.053, cz + Math.sin(anchor) * funnelRadius * 0.22);
          for (let j = 1; j <= FUNNEL_STEPS; j++) {
            const t = j / FUNNEL_STEPS;
            const angle = anchor + TAU * 1.49 * t;
            const r = funnelRadius * (0.22 + 0.78 * t ** 1.04);
            const lean = t * t * FUNNEL_LEAN;
            to.set(cx + Math.cos(angle) * r + Math.cos(phase) * lean, 0.053 + height * t,
              cz + Math.sin(angle) * r + Math.sin(phase) * lean);
            this.funnels.segment(from, to);
            from.copy(to);
          }
        }
        for (let j = 0; j < 5; j++) {
          const t = (age * (1.05 + j * 0.06) + j / 5) % 1;
          const angle = age * 9.5 + phase + j * 1.7;
          const r = funnelRadius * (0.55 + t * 0.48);
          this.addPoint(cx + Math.cos(angle) * r, 0.078 + height * t, cz + Math.sin(angle) * r,
            (1 - t) * fade * unfold * 0.8, 0.034 - t * 0.013);
        }
      }
    }
    this.funnels.end(0.80 * fade * smooth(age / 0.23));
    this.points.geometry.setDrawRange(0, this.pointCount);
    this.positions.needsUpdate = this.opacities.needsUpdate = this.sizes.needsUpdate = true;
  }

  dispose(): void {
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.funnels.dispose();
    this.streaks.dispose();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/** Keeps reusable geometry owned by the battle/gallery and sampled at simulation time. */
export class CannonAttackFx {
  private readonly root = new THREE.Group();
  private readonly origin: THREE.Vector3;
  private readonly helixes: CannonHelix[] = [];
  private readonly splashes: CannonSplash[] = [];

  constructor(scene: THREE.Object3D, private readonly doc: MapDocument) {
    this.origin = mapGridOrigin(doc);
    scene.add(this.root);
  }

  sync(projectiles: readonly CannonVisualProjectile[], fields: readonly CannonFieldState[], aftermathSec = 0): void {
    while (this.helixes.length < projectiles.length) {
      const instance = new CannonHelix();
      this.helixes.push(instance);
      this.root.add(instance);
    }
    this.helixes.forEach((instance, index) => {
      const shot = projectiles[index];
      instance.visible = !!shot && aftermathSec === 0;
      if (shot && instance.visible) instance.sample(shot, this.origin);
    });
    while (this.splashes.length < fields.length) {
      const instance = new CannonSplash();
      this.splashes.push(instance);
      this.root.add(instance);
    }
    this.splashes.forEach((instance, index) => {
      const field = fields[index];
      const age = field ? field.ageSec + aftermathSec : Infinity;
      instance.visible = !!field && age < CANNON_FIELD[field.level].durationSec + CANNON_FIELD_FADE_SEC;
      if (field && instance.visible) {
        instance.sample(field, this.origin, age, field.height ?? terrainHeightAt(this.doc.terrain, field.center));
      }
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const instance of this.helixes) instance.dispose();
    for (const instance of this.splashes) instance.dispose();
    this.root.clear();
  }
}
