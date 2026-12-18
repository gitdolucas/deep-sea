import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { MapDocument } from "../src/game/map-types.js";
import { buildMapBoard, MAP_TILE_SURFACE_Y } from "../src/render/board.js";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { vibrationArrivalSec, vibrationWavesInTick } from "../src/game/vibration-pulses.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { VIBRATION_TILE_SHAKE } from "../src/render/constants.js";
import type { MapTileModels } from "../src/render/map-tile-models.js";
import { createSeabedOverlay } from "../src/render/seabed-overlay.js";
import { createVibrationLedgePreview } from "../src/render/vibration-ledge-preview.js";
import { VIBRATION_GONG_STOMP_SEC } from "../src/render/vibration-gong-timing.js";
import { VibrationZoneRipples } from "../src/render/vibration-zone-ripples.js";

vi.mock("../src/render/cell-surface-visuals.js", () => ({
  createCellTopCapTexture: () => new THREE.Texture(),
}));

const doc: MapDocument = {
  id: "shake", name: "Shake", difficulty: "normal", gridSize: [7, 3],
  castle: { position: [6, 1], size: [1, 1], hp: 20 },
  paths: [{ id: "lane", waypoints: [[0, 1], [6, 1]] }],
  defenses: [], spawnPoints: [], waves: [], decorations: [],
};

function modelTileY(batch: THREE.InstancedMesh, x: number, z: number): number {
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < batch.count; i++) {
    batch.getMatrixAt(i, matrix);
    if (matrix.elements[12] === x && matrix.elements[14] === z) return matrix.elements[13]!;
  }
  throw new Error(`Missing tile at ${x}, ${z}`);
}

describe("Vibration Zone tile shake", () => {
  it("covers the seams below the shaking tiles while leaving spawn shafts open", () => {
    const board = buildMapBoard({
      ...doc,
      spawnPoints: [{ id: "spawn", position: [0, 1], pathIds: ["lane"] }],
    }, { animateTiles: true });
    const foundation = board.root.getObjectByName("map_sand_foundation") as THREE.Mesh;
    expect(foundation.visible).toBe(false);
    board.finishTileIntro();
    expect(foundation.visible).toBe(true);
    expect(foundation.position.y).toBeLessThan(MAP_TILE_SURFACE_Y - VIBRATION_TILE_SHAKE.amplitude);
    board.root.updateMatrixWorld(true);

    const ray = (x: number, z: number) => {
      const hits: THREE.Intersection[] = [];
      const raycaster = new THREE.Raycaster(new THREE.Vector3(x, 1, z), new THREE.Vector3(0, -1, 0));
      THREE.Mesh.prototype.raycast.call(foundation, raycaster, hits);
      return hits;
    };
    expect(ray(-1.5, -1)).not.toHaveLength(0);
    expect(ray(-3, 0)).toHaveLength(0);
    expect(ray(-3, 0.55)).not.toHaveLength(0);

    board.disposeTileVisuals();
    board.citadel.dispose();
    expect(foundation.parent).toBeNull();
  });

  it("draws one offset seam per height difference, with no face between equally raised tiles", () => {
    const board = buildMapBoard(doc);
    const edges = board.root.getObjectByName("map_tile_edges") as THREE.InstancedMesh;
    board.updateTileShake((x, z) => z === 0 && (x === -1 || x === 0) ? 0.03 : 0);
    expect(edges.count).toBe(6);
    const matrix = new THREE.Matrix4();
    const positions = new Set<string>();
    for (let i = 0; i < edges.count; i++) {
      edges.getMatrixAt(i, matrix);
      const [x, y, z] = matrix.elements.slice(12, 15);
      expect(y).toBeGreaterThan(MAP_TILE_SURFACE_Y);
      expect(y).toBeLessThan(MAP_TILE_SURFACE_Y + 0.03);
      expect(x).not.toBeCloseTo(-0.5);
      positions.add(`${x},${z}`);
      // No seam shares the original tile boundary plane.
      expect(matrix.elements[0] === 1 ? Math.abs(z! % 1) : Math.abs(x! % 1)).not.toBe(0.5);
    }
    expect(positions.size).toBe(edges.count);
    board.updateTileShake();
    expect(edges.count).toBe(0);
    expect(edges.visible).toBe(false);
    board.disposeTileVisuals();
    board.citadel.dispose();
  });

  it("keeps the ripple and caustic layers above the highest vibrating floor", () => {
    const scene = new THREE.Scene();
    const ripples = new VibrationZoneRipples(scene);
    const wave = scene.getObjectByName("vibration_zone_ripples") as THREE.Mesh;
    const highestFloor = MAP_TILE_SURFACE_Y + VIBRATION_TILE_SHAKE.amplitude;
    expect(wave.geometry.getAttribute("position").getY(0)).toBeGreaterThan(highestFloor + 0.02);
    const seabed = createSeabedOverlay(doc);
    expect(seabed.mesh.position.y).toBeGreaterThan(highestFloor + 0.02);
    seabed.mesh.geometry.dispose();
    seabed.material.dispose();
    ripples.dispose();
  });

  it("climbs before shaking the upper tiles and releases falling sediment along the wall", () => {
    const preview = createVibrationLedgePreview(new THREE.Vector3(), new THREE.Group());
    const floor = preview.root.getObjectByName("ledge_floor")!;
    const tiles = floor.children.filter((object) => object.userData.kind === "grid_cell");
    const wall = preview.root.getObjectByName("ledge_wall")!;
    const wallY = wall.position.y;
    const nearTile = tiles.find((tile) => tile.position.x === -1 && tile.position.z === 0)!;
    const farTile = tiles.find((tile) => tile.position.x === 1 && tile.position.z === 2)!;
    const tileRestY = nearTile.position.y;
    const edge = floor.getObjectByName("map_tile_edges") as THREE.InstancedMesh;
    const wave = preview.root.getObjectByName("vibration_ledge_upper_ripples") as THREE.Mesh;
    const sediment = preview.root.getObjectByName("vibration_ledge_falling_sediment") as THREE.InstancedMesh;
    preview.update(VIBRATION_GONG_STOMP_SEC + 0.2);
    expect(wave.visible).toBe(false);
    preview.update(VIBRATION_GONG_STOMP_SEC + 0.36);
    expect(nearTile.position.y).toBe(tileRestY);
    preview.update(VIBRATION_GONG_STOMP_SEC + 0.64);
    expect(floor.position.y).toBe(1);
    expect(wave.visible).toBe(true);
    expect(wave.position.y).toBeGreaterThan(MAP_TILE_SURFACE_Y + 1 + VIBRATION_TILE_SHAKE.amplitude);
    expect(nearTile.position.y).not.toBe(tileRestY);
    expect(farTile.position.y).toBe(tileRestY);
    expect(edge.count).toBeGreaterThan(0);
    expect(sediment.count).toBeGreaterThan(0);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < sediment.count; i++) {
      sediment.getMatrixAt(i, matrix);
      expect(matrix.elements[13]).toBeGreaterThanOrEqual(MAP_TILE_SURFACE_Y);
      expect(matrix.elements[12]).toBeLessThan(1.5);
    }
    expect(wall.position.y).toBe(wallY);
    preview.update(VIBRATION_GONG_STOMP_SEC + VIBRATION_PULSE.cycleSec - 0.01);
    expect(nearTile.position.y).toBe(tileRestY);
    expect(edge.count).toBe(0);
    expect(wave.visible).toBe(false);
    expect(sediment.count).toBe(0);
    preview.dispose();
  });

  it("descends from a raised gong to the adjacent floor with a delayed ground pulse", () => {
    const preview = createVibrationLedgePreview(new THREE.Vector3(), new THREE.Group(), undefined, { sourceOnUpper: true });
    expect(preview.gongPosition.y).toBe(1);
    expect(preview.groundReachable).toBe(true);
    const floor = preview.root.getObjectByName("ledge_floor")!;
    const towerTile = floor.children.find((object) => object.userData.kind === "grid_cell" && object.position.x === -1 && object.position.z === 0)!;
    const upperRestY = towerTile.position.y;
    const ground = buildMapBoard(doc);
    const lowerTile = ground.cells.find(({ mesh }) => mesh.position.x === 1 && mesh.position.z === 0)!.mesh;
    const lowerRestY = lowerTile.position.y;
    const ripples = new VibrationZoneRipples(ground.root);
    ripples.beginEmitters();
    ripples.addEmitter(preview.gongPosition.x, preview.gongPosition.z, 4, preview.groundDelaySec);
    ripples.commitEmitters();
    const early = VIBRATION_GONG_STOMP_SEC + 0.03;
    preview.update(early);
    ripples.update(early, true, ground);
    expect(towerTile.position.y).not.toBe(upperRestY);
    expect(lowerTile.position.y).toBe(lowerRestY);
    const later = VIBRATION_GONG_STOMP_SEC + preview.groundDelaySec + vibrationArrivalSec(1, 4) + 0.03;
    ripples.update(later, true, ground);
    expect(lowerTile.position.y).not.toBe(lowerRestY);
    ripples.dispose();
    ground.disposeTileVisuals();
    ground.citadel.dispose();
    preview.dispose();
  });

  it("limits a two-floor gap to the source level and the adjacent lateral wall", () => {
    const preview = createVibrationLedgePreview(new THREE.Vector3(), new THREE.Group(), undefined, { height: 2, floorGap: 2 });
    const floor = preview.root.getObjectByName("ledge_floor")!;
    const upperWave = preview.root.getObjectByName("vibration_ledge_upper_ripples")!;
    const tiles = floor.children.filter((object) => object.userData.kind === "grid_cell");
    const upperTile = tiles.find((tile) => tile.position.x === -1 && tile.position.z === 0)!;
    const lowerWall = preview.root.children.find((object) => object.name === "ledge_wall" && object.position.y === MAP_TILE_SURFACE_Y && object.position.x === 1.5 && object.position.z === 0)!;
    const upperWall = preview.root.children.find((object) => object.name === "ledge_wall" && object.position.y === MAP_TILE_SURFACE_Y + 1 && object.position.x === 1.5 && object.position.z === 0)!;
    const restY = upperTile.position.y;
    const hitTime = VIBRATION_GONG_STOMP_SEC + 0.5 * 0.28 + vibrationArrivalSec(1.3, 4) + 0.03;
    preview.update(hitTime);
    expect(lowerWall.position.x).not.toBe(1.5);
    expect(upperWall.position.x).toBe(1.5);
    expect(upperTile.position.y).toBe(restY);
    expect(upperWave.visible).toBe(false);
    expect(preview.relayEdgeStun([2, 0], hitTime)).toBe(false);
    preview.dispose();

    const raised = createVibrationLedgePreview(new THREE.Vector3(), new THREE.Group(), undefined, { height: 2, floorGap: 2, sourceOnUpper: true });
    expect(raised.gongPosition.y).toBe(2);
    expect(raised.groundReachable).toBe(false);
    raised.dispose();
  });

  it("hits a mob below a two-tile wall when the floors are logically adjacent", () => {
    const preview = createVibrationLedgePreview(new THREE.Vector3(), new THREE.Group(), undefined, { height: 2, sourceOnUpper: true });
    expect(preview.gongPosition.y).toBe(2);
    expect(preview.gongElevation).toBe(1);
    expect(preview.groundReachable).toBe(true);
    const mob = new EnemyController({
      id: "lower-mob", enemyType: "stoneclaw", pathId: "ledge", waypoints: preview.lowerLane,
      elevation: 0, pathProgress: 0, hp: 100, maxHp: 100, speedMultiplier: 1,
    });
    const zone = { id: "gong", type: "vibration_zone" as const, level: 3 as const, targetMode: "first" as const,
      position: [preview.gongPosition.x, preview.gongPosition.z] as const, elevation: preview.gongElevation };
    let hit = false;
    for (let i = 0; i < 300; i++) {
      mob.tickMovement(0.01, [], undefined, vibrationWavesInTick([zone], i * 0.01, 0.01));
      hit ||= mob.getStunElapsedSec() !== undefined;
    }
    expect(hit).toBe(true);
    preview.dispose();
  });

  it("relays an eligible edge stun to the upper cell before the normal crest arrives", () => {
    const preview = createVibrationLedgePreview(new THREE.Vector3(), new THREE.Group());
    const wave = preview.root.getObjectByName("vibration_ledge_upper_ripples") as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    const contact = VIBRATION_GONG_STOMP_SEC + vibrationArrivalSec(2, 4);
    expect(preview.relayEdgeStun([2, 0], contact)).toBe(true);
    preview.update(contact + 0.2);
    expect(wave.visible).toBe(true);
    expect(wave.material.uniforms.uLedgeRelay!.value.z).toBeCloseTo(0.2);
    preview.dispose();
  });

  it.each([false, true])("propagates and restores instanced and fallback tiles (intro=%s)", (animateTiles) => {
    const material = new THREE.MeshStandardMaterial();
    const tileModels: MapTileModels = new Map([["sand-a", {
      floor: [
        { geometry: new THREE.BoxGeometry(), material },
        { geometry: new THREE.BoxGeometry(), material },
      ],
      props: [], surfaceY: 0.2, pathRotations: new Map(),
    }]]);
    const board = buildMapBoard(doc, { tileModels, animateTiles });
    const center = board.cells.find((cell) => cell.gx === 1 && cell.gz === 0)!.mesh;
    const path = board.cells.find((cell) => cell.gx === 1 && cell.gz === 1)!.mesh;
    board.settleTileIntro(center);
    board.finishTileIntro();
    board.finishTileIntro();

    const batches = board.root.getObjectByName("map_tile_models")!.children as THREE.InstancedMesh[];
    const edges = board.root.getObjectByName("map_tile_edges") as THREE.InstancedMesh;
    const tileBaseY = modelTileY(batches[0]!, -2, -1);
    const pickBaseY = center.position.y;
    const pathBaseY = path.position.y;
    const ripples = new VibrationZoneRipples(board.root);
    ripples.beginEmitters();
    ripples.addEmitter(-2, -1, 3);
    ripples.commitEmitters();
    const step = (age: number, visible = true) => ripples.update(VIBRATION_GONG_STOMP_SEC + age, visible, board);

    step(0.03);
    expect(edges.visible).toBe(true);
    expect(edges.count).toBeGreaterThan(0);
    for (const batch of batches) {
      expect(modelTileY(batch, -2, -1)).toBeGreaterThan(tileBaseY);
      expect(modelTileY(batch, 0, -1)).toBe(tileBaseY);
    }
    expect(center.position.y).toBe(pickBaseY);
    expect(path.position.y).toBe(pathBaseY);

    step(0.09);
    expect(path.position.y).toBeGreaterThan(pathBaseY);

    step(0.48);
    for (const batch of batches) {
      expect(modelTileY(batch, 0, -1)).toBeGreaterThan(tileBaseY);
      expect(modelTileY(batch, 3, -1)).toBe(tileBaseY);
    }

    step(VIBRATION_PULSE.echoDelaySec + 0.03);
    expect(modelTileY(batches[0]!, -2, -1)).toBeGreaterThan(tileBaseY);
    step(VIBRATION_PULSE.travelSec + VIBRATION_PULSE.echoDelaySec + VIBRATION_TILE_SHAKE.durationSec + 0.1);
    expect(edges.visible).toBe(false);
    expect(edges.count).toBe(0);
    for (const batch of batches) expect(modelTileY(batch, -2, -1)).toBe(tileBaseY);
    expect(path.position.y).toBe(pathBaseY);

    step(0.09);
    step(0.1, false);
    expect(path.position.y).toBe(pathBaseY);
    step(0.09);
    ripples.beginEmitters();
    ripples.commitEmitters();
    step(0.1);
    expect(path.position.y).toBe(pathBaseY);

    ripples.beginEmitters();
    for (let i = 0; i < 5; i++) ripples.addEmitter(-2, -1, 3);
    ripples.commitEmitters();
    step(0.03);
    expect(modelTileY(batches[0]!, -2, -1) - tileBaseY).toBeCloseTo(VIBRATION_TILE_SHAKE.amplitude);

    ripples.dispose();
    board.disposeTileVisuals();
    board.citadel.dispose();
  });
});
