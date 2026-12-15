import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  stepMapBoardIntro,
  type MapBoardIntroPiece,
} from "../src/render/map-board-intro.js";

describe("stepMapBoardIntro onPieceLanded", () => {
  it("fires once per piece when ease first completes", () => {
    const pieces: MapBoardIntroPiece[] = [
      { root: new THREE.Object3D(), baseY: 0, startTime: 0 },
      { root: new THREE.Object3D(), baseY: 0, startTime: 0.1 },
    ];
    let landed = 0;
    const tileDur = 0.2;
    const opts = {
      onPieceLanded: () => {
        landed += 1;
      },
    };

    stepMapBoardIntro(pieces, 0, tileDur, opts);
    expect(landed).toBe(0);

    stepMapBoardIntro(pieces, 0.25, tileDur, opts);
    expect(landed).toBe(1);

    stepMapBoardIntro(pieces, 0.35, tileDur, opts);
    expect(landed).toBe(2);

    stepMapBoardIntro(pieces, 2, tileDur, opts);
    expect(landed).toBe(2);
  });
});
