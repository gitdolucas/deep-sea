import { describe, expect, it } from "vitest";
import {
  MAP_BOARD_INTRO_TOTAL_SEC,
  computeMapBoardIntroTiming,
} from "../src/render/map-board-intro.js";

describe("computeMapBoardIntroTiming", () => {
  it("uses full total as ease when n is 1", () => {
    expect(computeMapBoardIntroTiming(1)).toEqual({
      staggerSec: 0,
      easeSec: MAP_BOARD_INTRO_TOTAL_SEC,
    });
  });

  it("uses 2/n for stagger and ease when n >= 2", () => {
    for (const n of [2, 7, 77, 100]) {
      const { staggerSec, easeSec } = computeMapBoardIntroTiming(n);
      const step = MAP_BOARD_INTRO_TOTAL_SEC / n;
      expect(staggerSec).toBeCloseTo(step, 10);
      expect(easeSec).toBeCloseTo(step, 10);
      const lastStart = (n - 1) * staggerSec;
      expect(lastStart + easeSec).toBeCloseTo(MAP_BOARD_INTRO_TOTAL_SEC, 10);
    }
  });
});
