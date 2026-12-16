import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { SUPPLY_FX_COLORS, SupplyCardFx, iceSlipAngle, realignIceSlipYaw } from "../src/render/supply-card-fx.js";

it("eases the ice turn back to the path heading and holds there for the rest of the slide", () => {
  const turn = 2 * Math.PI;
  expect(iceSlipAngle(0)).toBe(0);
  expect(iceSlipAngle(0.625)).toBeCloseTo(Math.PI);
  expect(iceSlipAngle(1.25)).toBe(turn);
  expect(iceSlipAngle(2)).toBe(turn);
  const penultimateStep = iceSlipAngle(1.2) - iceSlipAngle(1.15);
  const lastStep = iceSlipAngle(1.25) - iceSlipAngle(1.2);
  expect(lastStep).toBeGreaterThan(0);
  expect(lastStep).toBeLessThan(penultimateStep / 2);
});

it("realigns interrupted ice turns along the shortest arc without moving while paused", () => {
  const yaw = THREE.MathUtils.degToRad(170);
  const pathYaw = THREE.MathUtils.degToRad(-170);
  const paused = realignIceSlipYaw(yaw, pathYaw, 0);
  expect(paused).toBeCloseTo(THREE.MathUtils.degToRad(-190));
  const turning = realignIceSlipYaw(paused, pathYaw, 0.05);
  expect(turning).toBeGreaterThan(paused);
  expect(turning).toBeLessThan(pathYaw);
  expect(realignIceSlipYaw(turning, pathYaw, 1)).toBe(pathYaw);
  expect(iceSlipAngle(0, Math.PI / 2)).toBe(Math.PI / 2);
});

it("tints only the supplied instance and restores shared materials on cancellation, thaw and reset", () => {
  const scene = new THREE.Scene();
  const fx = new SupplyCardFx(scene, null);
  const geometry = new THREE.BoxGeometry();
  const shared = new THREE.MeshStandardMaterial({ color: 0x8b6241 });
  shared.emissiveMap = new THREE.Texture();
  const target = new THREE.Mesh(geometry, shared);
  const outside = new THREE.Mesh(geometry, shared);
  target.scale.set(0.8, 1.2, 0.9);
  const originalScale = target.scale.clone();

  fx.showAim(new Set([target]), SUPPLY_FX_COLORS.armorBreak);
  expect(target.material).not.toBe(shared);
  expect(outside.material).toBe(shared);
  expect(outside.material.color.getHex()).toBe(0x8b6241);
  const disposeAim = vi.spyOn(target.material, "dispose");
  fx.clearAim();
  expect(target.material).toBe(shared);
  expect(disposeAim).toHaveBeenCalledOnce();

  fx.tintFrozen(target);
  expect(target.material.emissive.b).toBeGreaterThan(target.material.emissive.r);
  expect(target.scale.equals(originalScale)).toBe(true);
  expect(target.geometry).toBe(outside.geometry);
  fx.tintFrozen(target, 0.36);
  expect(target.material.emissiveMap).toBeNull();
  expect(target.material.emissiveIntensity).toBe(0.36);
  expect(outside.material.emissiveMap).toBe(shared.emissiveMap);
  fx.clearTint(target);
  expect(target.material).toBe(shared);

  fx.tintFrozen(target);
  fx.groundPulse(new THREE.Vector3(), "freeze");
  fx.iceCrack(new THREE.Vector3());
  fx.dispose();
  expect(target.material).toBe(shared);
  expect(scene.children).toHaveLength(0);
});

it("keeps the ice at the same size during the slow and removes it when the simulation field thaws", () => {
  const scene = new THREE.Scene();
  const fx = new SupplyCardFx(scene, null);
  const origin = new THREE.Vector3(4, 0.08, 7);

  fx.syncFrozenGround(origin, 3);
  const ground = scene.getObjectByName("frozen-ground")!;
  const surface = ground.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  expect(ground.position.equals(origin)).toBe(true);
  expect(surface.material.opacity).toBeGreaterThan(0);
  const opacity = surface.material.opacity;
  fx.update(5, new THREE.Camera());
  expect(surface.material.opacity).toBe(opacity);
  fx.syncFrozenGround(origin, 0.1);
  expect(surface.material.opacity).toBeLessThan(opacity);
  expect(ground.scale.toArray()).toEqual([1, 1, 1]);
  fx.syncFrozenGround(undefined);
  expect(scene.getObjectByName("frozen-ground")).toBeUndefined();
  fx.dispose();
});
