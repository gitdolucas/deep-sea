import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  applyRazoreelStripFrame,
  RAZOREEL_DEATH_FRAME_COUNT,
  RAZOREEL_WALK_FRAME_COUNT,
  razoreelSpriteFlipX,
} from "../src/render/razoreel-sprite-textures.js";

describe("applyRazoreelStripFrame", () => {
  it("sets repeat and offset for each frame (8-frame walk)", () => {
    const tex = new THREE.Texture();
    applyRazoreelStripFrame(tex, 3, RAZOREEL_WALK_FRAME_COUNT);
    expect(tex.repeat.x).toBe(1 / 8);
    expect(tex.repeat.y).toBe(1);
    expect(tex.offset.x).toBe(3 / 8);
    expect(tex.offset.y).toBe(0);
  });

  it("mirrors the frame in U with negative repeat (UV flip, not scale)", () => {
    const tex = new THREE.Texture();
    applyRazoreelStripFrame(tex, 3, RAZOREEL_WALK_FRAME_COUNT, true);
    expect(tex.repeat.x).toBe(-1 / 8);
    expect(tex.offset.x).toBe(4 / 8);
  });

  it("wraps negative frame indices", () => {
    const tex = new THREE.Texture();
    applyRazoreelStripFrame(tex, -1, RAZOREEL_WALK_FRAME_COUNT);
    expect(tex.offset.x).toBe(7 / 8);
  });

  it("supports 12-frame death strip", () => {
    const tex = new THREE.Texture();
    applyRazoreelStripFrame(tex, 11, RAZOREEL_DEATH_FRAME_COUNT);
    expect(tex.repeat.x).toBe(1 / 12);
    expect(tex.offset.x).toBe(11 / 12);
  });
});

describe("razoreelSpriteFlipX", () => {
  it("flips when grid motion is opposite camera +X (identity camera)", () => {
    const q = new THREE.Quaternion();
    expect(razoreelSpriteFlipX(1, 0, q)).toBe(false);
    expect(razoreelSpriteFlipX(-1, 0, q)).toBe(true);
  });

  it("returns false for zero direction", () => {
    const q = new THREE.Quaternion();
    expect(razoreelSpriteFlipX(0, 0, q)).toBe(false);
  });
});
