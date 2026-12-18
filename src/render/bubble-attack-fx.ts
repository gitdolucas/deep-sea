import * as THREE from "three";
import type { BubbleColumnFxEvent } from "../game/bubble-column-fx-events.js";
import type { BubblePopFx, BubbleProjectileState } from "../game/bubble-projectiles.js";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin } from "./board.js";
import { terrainHeightAt } from "../game/map-terrain.js";
import { bubbleAttackFxTuning } from "./bubble-attack-fx-tuning.js";
import {
  BUBBLE_FLIGHT_VERTEX,
  BUBBLE_PLUME_VERTEX,
  BUBBLE_POP_FRAGMENT,
  BUBBLE_POP_VERTEX,
  BUBBLE_SPRITE_FRAGMENT,
} from "./bubble-attack-shaders.js";
import { getBubbleColumnRenderConfig } from "./bubble-column-fx.js";
import { MAX_PLUME_PARTICLES } from "./bubble-column-fx-tuning.js";

export const BUBBLE_FX_CAPACITY = { flight: 384, plume: 96, pop: 128 } as const;
const MUZZLE_BLEND_TILES = 1.55;
const FLIGHT_HEIGHT = 0.48;
const POP_HEIGHT = MAP_TILE_SURFACE_Y + 0.085;
const MERGE_WINDOW = 0.065;
const MERGE_RADIUS_SQ = 0.22 ** 2;

const FLIGHT_FIELDS = ["aCenterRadius", "aFlight", "aTrajectory"];
const PLUME_FIELDS = ["aOriginStart", "aHeadingSeedLife", "aPlumeShape", "aPlumeStyle"];
const POP_FIELDS = ["aOriginStart", "aPop"];
const START = 3;
const PLUME_LIFE = 7;
const PLUME_KIND = 12;
const POP_LIFE = 4;
const POP_KIND = 6;

function makeQuadGeometry(parts: number): THREE.InstancedBufferGeometry {
  const vertices = new Float32Array(parts * 4 * 3);
  const partIndices = new Float32Array(parts * 4);
  const indices = new Uint16Array(parts * 6);
  for (let part = 0; part < parts; part++) {
    const vertex = part * 4;
    vertices.set([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], vertex * 3);
    partIndices.fill(part, vertex, vertex + 4);
    indices.set([vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3], part * 6);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute("aPart", new THREE.BufferAttribute(partIndices, 1));
  geometry.instanceCount = 0;
  return geometry;
}

type QuadBatch = ReturnType<typeof makeQuadBatch>;

function makeQuadBatch(
  name: string,
  capacity: number,
  parts: number,
  fields: readonly string[],
  renderOrder: number,
  vertexShader: string,
  fragmentShader: string,
  palette: Record<string, THREE.IUniform<THREE.Color>>,
) {
  const stride = fields.length * 4;
  const data = new Float32Array(capacity * stride);
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride).setUsage(THREE.DynamicDrawUsage);
  const geometry = makeQuadGeometry(parts);
  fields.forEach((name, index) => {
    geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, index * 4));
  });
  const time = { value: 0 };
  const tailLength = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...palette,
      uTime: time,
      uTailLength: tailLength,
    },
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.renderOrder = renderOrder;
  mesh.visible = false;
  // World centers and particle extents are in instance attributes.
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  return { mesh, data, buffer, stride, capacity, time, tailLength, count: 0, dirty: false };
}

function publish(batch: QuadBatch, now: number): void {
  batch.time.value = now;
  batch.mesh.geometry.instanceCount = batch.count;
  batch.mesh.visible = batch.count > 0;
  if (!batch.dirty || !batch.count) return;
  batch.buffer.clearUpdateRanges();
  batch.buffer.addUpdateRange(0, batch.count * batch.stride);
  batch.buffer.needsUpdate = true;
  batch.dirty = false;
}

function expire(batch: QuadBatch, now: number, lifeOffset: number): void {
  const { data, stride } = batch;
  const end = batch.count * stride;
  let write = 0;
  for (let read = 0; read < end; read += stride) {
    if (now - data[read + START]! >= data[read + lifeOffset]!) continue;
    if (write !== read) data.copyWithin(write, read, read + stride);
    write += stride;
  }
  if (write === end) return;
  batch.count = write / stride;
  batch.dirty = true;
}

/** At capacity, keep higher-priority effects and replace the oldest among equally important effects. */
function timedSlot(batch: QuadBatch, kind: number, priorityOffset: number): number {
  const { data, stride, count, capacity } = batch;
  if (count < capacity) {
    batch.count++;
    return count * stride;
  }
  let slot = 0;
  for (let index = stride; index < count * stride; index += stride) {
    const priority = data[index + priorityOffset]!;
    const weakest = data[slot + priorityOffset]!;
    if (priority < weakest || (priority === weakest && data[index + START]! < data[slot + START]!)) {
      slot = index;
    }
  }
  return kind >= data[slot + priorityOffset]! ? slot : -1;
}

function hasRecentContact(
  batch: QuadBatch, x: number, y: number, z: number, now: number, kind: number, priorityOffset: number,
): boolean {
  const { data, count, stride } = batch;
  for (let index = 0; index < count * stride; index += stride) {
    if (data[index + priorityOffset]! < kind || now - data[index + START]! > MERGE_WINDOW) continue;
    const dx = data[index]! - x;
    const dy = data[index + 1]! - y;
    const dz = data[index + 2]! - z;
    if (dx * dx + dy * dy + dz * dz <= MERGE_RADIUS_SQ) return true;
  }
  return false;
}

/** One batch each for flight, rising droplets and surface ripples. Simulation owns every projectile and hit. */
export class BubbleAttackFx {
  readonly root = new THREE.Group();
  private readonly origin: THREE.Vector3;
  private readonly palette = {
    uBody: { value: new THREE.Color() },
    uRim: { value: new THREE.Color() },
    uSplash: { value: new THREE.Color() },
    uSplashRim: { value: new THREE.Color() },
  };
  private readonly flight = makeQuadBatch(
    "Bubble projectiles", BUBBLE_FX_CAPACITY.flight, 4, FLIGHT_FIELDS, 4,
    BUBBLE_FLIGHT_VERTEX, BUBBLE_SPRITE_FRAGMENT, this.palette,
  );
  private readonly plume = makeQuadBatch(
    "Bubble plumes", BUBBLE_FX_CAPACITY.plume, MAX_PLUME_PARTICLES, PLUME_FIELDS, 3,
    BUBBLE_PLUME_VERTEX, BUBBLE_SPRITE_FRAGMENT, this.palette,
  );
  private readonly pop = makeQuadBatch(
    "Bubble pop ripples", BUBBLE_FX_CAPACITY.pop, 1, POP_FIELDS, 1,
    BUBBLE_POP_VERTEX, BUBBLE_POP_FRAGMENT, this.palette,
  );
  private readonly colors = { bodyColor: "", rimColor: "", splashColor: "", splashRimColor: "" };

  constructor(scene: THREE.Scene, private readonly doc: MapDocument) {
    this.origin = mapGridOrigin(doc);
    this.root.name = "Bubble Machine Gun FX";
    this.root.add(this.flight.mesh, this.plume.mesh, this.pop.mesh);
    scene.add(this.root);
  }

  syncProjectiles(
    projectiles: readonly BubbleProjectileState[],
    now: number,
    muzzleOrigins?: WeakMap<BubbleProjectileState, THREE.Vector3>,
  ): void {
    const batch = this.flight;
    if (!projectiles.length && !batch.count) return;
    const tuning = bubbleAttackFxTuning;
    batch.count = Math.min(batch.capacity, projectiles.length);
    batch.tailLength.value = tuning.tailLength;
    for (let index = 0; index < batch.count; index++) {
      const p = projectiles[index]!;
      const offset = index * batch.stride;
      const phase = ((p.volleyId ?? 0) * 0.000017 + p.vgx * 0.73 + p.vgz * 0.61) % 1;
      const splash = p.splash > 0;
      let x = p.gx - this.origin.x;
      let y = p.flight
        ? MAP_TILE_SURFACE_Y + p.flight.originHeight + p.flight.risePerTile * p.traveled
        : FLIGHT_HEIGHT + tuning.bob * Math.sin(now * 5.4 + phase * Math.PI * 2);
      let z = p.gz - this.origin.z;
      const muzzle = p.flight ? undefined : muzzleOrigins?.get(p);
      if (muzzle && p.traveled < MUZZLE_BLEND_TILES) {
        const blend = 1 - THREE.MathUtils.smoothstep(p.traveled, 0, MUZZLE_BLEND_TILES);
        x += (muzzle.x - x + p.vgx * p.traveled) * blend;
        y = THREE.MathUtils.lerp(y, muzzle.y, blend);
        z += (muzzle.z - z + p.vgz * p.traveled) * blend;
      }
      batch.data[offset] = x;
      batch.data[offset + 1] = y;
      batch.data[offset + 2] = z;
      batch.data[offset + 3] = tuning.radius * (splash ? tuning.splashScale : 1);
      batch.data[offset + 4] = p.vgx;
      batch.data[offset + 5] = p.vgz;
      batch.data[offset + 6] = p.traveled;
      batch.data[offset + 7] = Number(splash);
      batch.data[offset + 8] = p.flight?.risePerTile ?? 0;
    }
    batch.dirty = true;
    publish(batch, now);
  }

  spawnColumns(
    events: readonly BubbleColumnFxEvent[],
    now: number,
    getMuzzle?: (event: BubbleColumnFxEvent) => THREE.Vector3 | undefined,
  ): void {
    if (!events.length) return;
    const batch = this.plume;
    expire(batch, now, PLUME_LIFE);
    for (const event of events) {
      const config = getBubbleColumnRenderConfig(event);
      if (!config.particleCount) continue;
      const origin = config.variant === 1 ? getMuzzle?.(event) : undefined;
      const x = origin?.x ?? event.from[0] - this.origin.x;
      const z = origin?.z ?? event.from[1] - this.origin.z;
      const floor = config.variant === 0 ? POP_HEIGHT : FLIGHT_HEIGHT;
      const y = origin?.y ?? (event.height === undefined
        ? floor + terrainHeightAt(this.doc.terrain, event.from)
        : MAP_TILE_SURFACE_Y + event.height);
      if (config.variant >= 2 && hasRecentContact(batch, x, y, z, now, config.variant, PLUME_KIND)) continue;
      const offset = timedSlot(batch, config.variant, PLUME_KIND);
      if (offset < 0) continue;
      let dx = 0, dz = 0;
      if (event.axis === "segment" && event.to) {
        dx = event.to[0] - event.from[0];
        dz = event.to[1] - event.from[1];
      }
      const length = Math.hypot(dx, dz) || 1;
      const data = batch.data;
      data[offset] = x;
      data[offset + 1] = y;
      data[offset + 2] = z;
      data[offset + START] = now;
      data[offset + 4] = dx / length;
      data[offset + 5] = dz / length;
      data[offset + 6] = (event.seed >>> 0) / 0x100000000;
      data[offset + PLUME_LIFE] = config.duration;
      data[offset + 8] = config.length;
      data[offset + 9] = config.rise;
      data[offset + 10] = config.radius;
      data[offset + 11] = config.particleCount;
      data[offset + PLUME_KIND] = config.variant;
      data[offset + 13] = config.opacity;
      batch.dirty = true;
    }
  }

  spawnPops(events: readonly BubblePopFx[], now: number): void {
    if (!events.length) return;
    const batch = this.pop;
    const tuning = bubbleAttackFxTuning;
    expire(batch, now, POP_LIFE);
    for (const event of events) {
      const x = event.gx - this.origin.x;
      const z = event.gz - this.origin.z;
      const y = event.height === undefined
        ? POP_HEIGHT + terrainHeightAt(this.doc.terrain, [event.gx, event.gz])
        : MAP_TILE_SURFACE_Y + event.height;
      const kind = Number(event.splash);
      if (hasRecentContact(batch, x, y, z, now, kind, POP_KIND)) continue;
      const offset = timedSlot(batch, kind, POP_KIND);
      if (offset < 0) continue;
      batch.data[offset] = x;
      batch.data[offset + 1] = y;
      batch.data[offset + 2] = z;
      batch.data[offset + START] = now;
      batch.data[offset + POP_LIFE] = event.splash ? tuning.splashPopDuration : tuning.popDuration;
      batch.data[offset + 5] = event.splash ? tuning.splashPopRadius : tuning.popRadius;
      batch.data[offset + POP_KIND] = kind;
      batch.data[offset + 7] = (event.gx * 0.74 + event.gz * 0.63) % 1;
      batch.dirty = true;
    }
  }

  clearTransientEffects(): void {
    this.plume.count = 0;
    this.pop.count = 0;
  }

  update(now: number): void {
    const t = bubbleAttackFxTuning;
    if (this.colors.bodyColor !== t.bodyColor || this.colors.rimColor !== t.rimColor ||
        this.colors.splashColor !== t.splashColor || this.colors.splashRimColor !== t.splashRimColor) {
      this.palette.uBody.value.setStyle(t.bodyColor);
      this.palette.uRim.value.setStyle(t.rimColor);
      this.palette.uSplash.value.setStyle(t.splashColor);
      this.palette.uSplashRim.value.setStyle(t.splashRimColor);
      this.colors.bodyColor = t.bodyColor;
      this.colors.rimColor = t.rimColor;
      this.colors.splashColor = t.splashColor;
      this.colors.splashRimColor = t.splashRimColor;
    }
    expire(this.plume, now, PLUME_LIFE);
    expire(this.pop, now, POP_LIFE);
    publish(this.plume, now);
    publish(this.pop, now);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const { mesh } of [this.flight, this.plume, this.pop]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.root.clear();
  }
}
