import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  applyOpacityToIntroTree,
  prepareIntroObjectTree,
  stepMapBoardIntro,
  type MapBoardIntroPiece,
} from "../src/render/map-board-intro.js";

describe("stepMapBoardIntro onPieceLanded", () => {
  it("restores the original depth and transparency of settled scenery", () => {
    const group = new THREE.Group();
    const solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const glow = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.4, depthWrite: false,
    }));
    group.add(solid, glow);
    prepareIntroObjectTree(group);

    applyOpacityToIntroTree(group, 0.5);
    expect(solid.material.transparent).toBe(true);
    expect(solid.material.depthWrite).toBe(false);
    expect(glow.material.opacity).toBe(0.2);

    applyOpacityToIntroTree(group, 1);
    expect(solid.material.transparent).toBe(false);
    expect(solid.material.depthWrite).toBe(true);
    expect(glow.material.transparent).toBe(true);
    expect(glow.material.depthWrite).toBe(false);
    expect(glow.material.opacity).toBe(0.4);
  });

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
