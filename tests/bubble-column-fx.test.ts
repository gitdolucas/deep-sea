import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { BubbleColumnFxEvent } from "../src/game/bubble-column-fx-events.js";
import { spawnBubbleVolley } from "../src/game/bubble-projectiles.js";
import { BubbleAttackFx, BUBBLE_FX_CAPACITY } from "../src/render/bubble-attack-fx.js";
import { getBubbleColumnRenderConfig } from "../src/render/bubble-column-fx.js";
import { SHOWCASE_MAP_DOCUMENT } from "../src/render/showcase-map-document.js";

describe("bubble column FX render config", () => {
  it("resolves shotgun presets with finite positive numbers", () => {
    const muzzle = getBubbleColumnRenderConfig({
      preset: "bubble_shotgun_muzzle",
      seed: 1,
      from: [0, 0],
      to: [2, 0],
      axis: "segment",
      splash: false,
    });
    expect(muzzle.particleCount).toBeGreaterThan(0);
    expect(muzzle.length).toBeGreaterThan(0);
    expect(muzzle.duration).toBeGreaterThan(0);

    const hit = getBubbleColumnRenderConfig({
      preset: "bubble_shotgun_impact",
      seed: 2,
      from: [1, 1],
      to: [1.4, 1],
      axis: "segment",
      splash: true,
    });
    expect(hit.particleCount).toBeGreaterThan(muzzle.particleCount);
    expect(hit.duration).toBeGreaterThan(0);
  });

  it("applies durationScale and intensity", () => {
    const a = getBubbleColumnRenderConfig({
      preset: "bubble_shotgun_muzzle",
      seed: 3,
      from: [0, 0],
      axis: "world_up",
      splash: false,
      durationScale: 2,
      intensity: 0.5,
    });
    const b = getBubbleColumnRenderConfig({
      preset: "bubble_shotgun_muzzle",
      seed: 3,
      from: [0, 0],
      axis: "world_up",
      splash: false,
      durationScale: 1,
      intensity: 1,
    });
    expect(a.duration).toBeCloseTo(b.duration * 2, 5);
    expect(a.length).toBeCloseTo(b.length * 0.5, 5);
  });
});

function batchGeometry(fx: BubbleAttackFx, name: string): THREE.InstancedBufferGeometry {
  return (fx.root.getObjectByName(name) as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry;
}

describe("bubble attack batches", () => {
  it("keeps a fixed plume buffer, merges close impacts, and hides expired instances", () => {
    const scene = new THREE.Scene();
    const fx = new BubbleAttackFx(scene, SHOWCASE_MAP_DOCUMENT);
    const geometry = batchGeometry(fx, "Bubble plumes");
    const buffer = (geometry.getAttribute("aOriginStart") as THREE.InterleavedBufferAttribute).data;
    const hit: BubbleColumnFxEvent = {
      preset: "bubble_shotgun_impact", seed: 7, from: [3, 4], to: [3, 5], axis: "segment", splash: false,
    };
    fx.spawnColumns([hit, { ...hit, from: [3.08, 4] }], 0);
    fx.spawnPops([{ gx: 3, gz: 4, splash: false }, { gx: 3.08, gz: 4, splash: false }], 0);
    fx.update(0.1);
    expect(geometry.instanceCount).toBe(1);
    expect(batchGeometry(fx, "Bubble pop ripples").instanceCount).toBe(1);
    fx.update(1);
    expect(geometry.instanceCount).toBe(0);
    fx.spawnColumns([hit], 2);
    fx.update(2.1);
    expect(geometry.instanceCount).toBe(1);
    expect((geometry.getAttribute("aOriginStart") as THREE.InterleavedBufferAttribute).data).toBe(buffer);
    fx.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("admits splash through a pool full of spawn plumes", () => {
    const fx = new BubbleAttackFx(new THREE.Scene(), SHOWCASE_MAP_DOCUMENT);
    const spawn: BubbleColumnFxEvent = {
      preset: "bubble_shotgun_muzzle", seed: 0, from: [3, 4], axis: "world_up", splash: false,
    };
    const splash: BubbleColumnFxEvent = {
      preset: "bubble_shotgun_impact", seed: 1, from: [3, 4], axis: "segment", splash: true,
    };
    fx.spawnColumns(Array.from({ length: BUBBLE_FX_CAPACITY.plume }, () => spawn), 0);
    fx.spawnColumns([splash], 0.05);
    fx.update(0.1);
    const geometry = batchGeometry(fx, "Bubble plumes");
    expect(geometry.instanceCount).toBe(BUBBLE_FX_CAPACITY.plume);
    // Shorter impact lifetime expires the replacement ahead of the spawn plumes.
    fx.update(0.5);
    expect(geometry.instanceCount).toBe(BUBBLE_FX_CAPACITY.plume - 1);
    fx.dispose();
  });

  it("keeps one flight instance per pellet and respects stored muzzle positions", () => {
    const fx = new BubbleAttackFx(new THREE.Scene(), SHOWCASE_MAP_DOCUMENT);
    const volley = spawnBubbleVolley([3, 4], [6, 4], 3, 2);
    const muzzle = new THREE.Vector3(5, 0.7, 6);
    const origins = new WeakMap([[volley[0]!, muzzle]]);
    fx.syncProjectiles(volley, 1, origins);
    const geometry = batchGeometry(fx, "Bubble projectiles");
    const centers = geometry.getAttribute("aCenterRadius");
    expect(geometry.instanceCount).toBe(7);
    expect([centers.getX(0), centers.getY(0), centers.getZ(0)]).toEqual([
      muzzle.x, Math.fround(muzzle.y), muzzle.z,
    ]);
    fx.syncProjectiles([], 1.1);
    expect(geometry.instanceCount).toBe(0);
    fx.dispose();
  });
});
