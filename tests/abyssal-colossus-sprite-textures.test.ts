import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  colossusWalkTopSheetAndFlipX,
  worldSizeForAbyssalColossusSprite,
} from "../src/render/abyssal-colossus-sprite-textures.js";

describe("worldSizeForAbyssalColossusSprite", () => {
  it("returns square world size larger than a 161px-tall atlas sprite at same scale", () => {
    const { width, height } = worldSizeForAbyssalColossusSprite();
    expect(width).toBe(height);
    expect(height).toBeGreaterThan(1.2);
  });
});

describe("colossusWalkTopSheetAndFlipX", () => {
  it("picks no flip for camera-right movement, flip for camera-left (same row)", () => {
    const id = new THREE.Quaternion();
    const right = { ...colossusWalkTopSheetAndFlipX(1, 0, id) };
    const left = { ...colossusWalkTopSheetAndFlipX(-1, 0, id) };
    expect(right.flipX).toBe(false);
    expect(left.flipX).toBe(true);
  });
});
