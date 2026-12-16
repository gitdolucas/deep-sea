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

it("dims non-targets, swaps emphasis when aim moves, and restores animated materials", () => {
  const fx = new SupplyCardFx(new THREE.Scene(), null);
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff4400, emissiveIntensity: 2 });
  const first = new THREE.Mesh(geometry, material);
  const second = new THREE.Mesh(geometry, material);
  const color = SUPPLY_FX_COLORS.defenseBoost;

  fx.showAim(new Set([first]), color, new Set([second]));
  expect(first.material.color.g).toBeGreaterThan(second.material.color.g);
  expect(second.material.emissiveIntensity).toBeLessThan(material.emissiveIntensity);
  const dimmed = second.material;

  fx.suspendAim();
  expect(first.material).toBe(material);
  expect(second.material).toBe(material);
  material.emissiveIntensity *= 2;
  fx.showAim(new Set([second]), color, new Set([first]));
  expect(second.material).toBe(dimmed);
  expect(second.material.color.g).toBeGreaterThan(first.material.color.g);
  expect(second.material.emissiveIntensity).toBe(material.emissiveIntensity);

  fx.clearAim();
  expect(first.material).toBe(material);
  expect(second.material).toBe(material);
  fx.dispose();
  geometry.dispose();
  material.dispose();
});

it("follows the target's world position and hides its effect when aim clears", () => {
  const scene = new THREE.Scene();
  const fx = new SupplyCardFx(scene, null);
  const carrier = new THREE.Group();
  const first = new THREE.Object3D();
  const second = new THREE.Object3D();
  carrier.add(first);
  scene.add(carrier, second);
  first.position.set(1, 0.1, 2);
  second.position.set(2, 0.1, 2);
  const camera = new THREE.Camera();

  fx.showTargetEffects("defenseBoost", [first, second], 0);
  fx.update(0.1, camera);
  const orbitGroup = scene.getObjectByName("supply-target-fx-defenseBoost")!;
  const marker = orbitGroup.children[0]!;
  expect(marker.position.equals(first.position)).toBe(true);
  const angle = marker.rotation.y;
  fx.update(0.1, camera);
  expect(marker.rotation.y).not.toBe(angle);

  fx.showTargetEffects("defenseBoost", [second], 0);
  fx.update(0, camera);
  expect(orbitGroup.children[0]).toBe(marker);
  expect(marker.position.equals(second.position)).toBe(true);
  expect(orbitGroup.children[1]!.visible).toBe(false);
  fx.clearAim();
  expect(orbitGroup.visible).toBe(false);

  fx.showTargetEffects("armorBreak", [first], 0.025);
  fx.update(0, camera);
  expect(scene.getObjectByName("supply-target-fx-defenseBoost")).toBeUndefined();
  const flame = scene.getObjectByName("supply-target-fx-armorBreak")!.children[0]!;
  const origin = flame.position.clone();
  carrier.position.set(0.24, 0.4, -0.13);
  fx.update(0.1, camera);
  expect(flame.position.distanceTo(origin.add(carrier.position))).toBeLessThan(1e-6);
  fx.dispose();
  expect(scene.getObjectByName("supply-target-fx-armorBreak")).toBeUndefined();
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
