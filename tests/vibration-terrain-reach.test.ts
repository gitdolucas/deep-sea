import terracedTrench from "../data/maps/terraced-trench.json" with { type: "json" };
import trenchTraverse from "../data/maps/trench-traverse.json" with { type: "json" };
import bubbleNarrows from "../tutorial/03-bubble-narrows.json" with { type: "json" };
import tideheartReach from "../tutorial/05-tideheart-reach.json" with { type: "json" };
import citadelCrossroads from "../tutorial/06-citadel-crossroads.json" with { type: "json" };
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyAurasFromDefenses } from "../src/game/aura-system.js";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { defenseCoverageAt } from "../src/game/defense-coverage.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument, TerrainRegion } from "../src/game/map-types.js";
import { ENEMY_TYPE_KEYS, type DefenseSnapshot, type EnemyTypeKey, type GridPos } from "../src/game/types.js";
import { vibrationArrivalSec, vibrationTerrainInRange, vibrationWavesInTick } from "../src/game/vibration-pulses.js";
import { addRouteCoverage } from "../src/render/route-coverage-preview.js";
import { buildVibrationWaveSurface } from "../src/render/vibration-zone-terrain.js";
import { VibrationZoneRipples } from "../src/render/vibration-zone-ripples.js";
import { mapGridOrigin } from "../src/render/board.js";

const zone: DefenseSnapshot = { id: "gong", type: "vibration_zone", level: 3, position: [0, 0], targetMode: "first" };
const stepped: TerrainRegion[] = [
  { position: [1, 0], size: [1, 3], height: 1 },
  { position: [2, 0], size: [1, 3], height: 2 },
  { position: [0, 1], size: [1, 2], height: -1 },
];

function mob(position: GridPos, enemyType: EnemyTypeKey = ENEMY_TYPE_KEYS[0]) {
  return new EnemyController({ id: enemyType, enemyType, pathId: "lane", waypoints: [position, [position[0], position[1] + 1]],
    hp: 100, maxHp: 100, maxArmorHp: 40, pathProgress: 0, speedMultiplier: 0.01 });
}

describe("Vibration Zone terrain reach", () => {
  it.each(ENEMY_TYPE_KEYS)("reaches %s on either adjacent floor and excludes the next stepped floor", (enemyType) => {
    for (const [position, expected] of [[[0, 1], true], [[1, 0], true], [[2, 0], false]] as const) {
      const enemy = mob(position, enemyType);
      applyAurasFromDefenses(new Map([[enemy.id, enemy]]), [zone], 0, stepped);
      expect(enemy.isVibrationSlowed()).toBe(expected);
      const duration = 3;
      enemy.tickMovement(duration, [], undefined, vibrationWavesInTick([zone], 0, duration, stepped));
      expect(enemy.armorHp).toBe(expected ? 24 : 40);
      expect(defenseCoverageAt(zone.type, zone.position, position, 4, stepped)).toBe(expected ? "covered" : "blocked");
    }
  });

  it("reaches down or up a direct two-tile cliff, and blocks a two-step route", () => {
    const terrain: TerrainRegion[] = [
      { position: [1, 0], size: [1, 1], height: 2 },
      { position: [0, 2], size: [1, 1], height: 1 },
    ];
    expect(vibrationTerrainInRange(terrain, [1, 0], [0, 0])).toBe(true);
    expect(vibrationTerrainInRange(terrain, [0, 0], [1, 0])).toBe(true);
    expect(vibrationTerrainInRange(stepped, [2, 0], [0, 0])).toBe(false);
    expect(vibrationTerrainInRange(stepped, [0, 0], [2, 0])).toBe(false);
    const multipleCliffs: TerrainRegion[] = [
      { position: [1, 0], size: [1, 1], height: 2 },
      { position: [2, 0], size: [1, 1], height: 1 },
      { position: [3, 0], size: [1, 1], height: 2 },
      { position: [1, 2], size: [1, 1], height: 0.5 },
    ];
    expect(vibrationTerrainInRange(multipleCliffs, [0, 0], [3, 0])).toBe(false);
    expect(vibrationTerrainInRange(multipleCliffs, [3, 0], [0, 0])).toBe(false);
    expect(vibrationTerrainInRange(multipleCliffs, [0, 0], [2, 0])).toBe(true);
  });

  it.each([
    { name: "Terraced Trench", map: terracedTrench, tower: [6, 6], target: [7, 6] },
    { name: "Trench Traverse", map: trenchTraverse, tower: [15, 9], target: [14, 8] },
    { name: "Bubble Narrows", map: bubbleNarrows, tower: [11, 1], target: [11, 4] },
    { name: "Tideheart Reach", map: tideheartReach, tower: [7, 6], target: [8, 6] },
    { name: "Citadel Crossroads", map: citadelCrossroads, tower: [4, 15], target: [4, 14] },
  ] as const)("reaches lower routes in $name", ({ map, tower: towerPosition, target: targetPosition }) => {
    const doc = map as unknown as MapDocument;
    expect(defenseCoverageAt(zone.type, towerPosition, targetPosition, 4, doc.terrain)).toBe("covered");
    const enemy = mob(targetPosition);
    const tower = { ...zone, position: towerPosition };
    applyAurasFromDefenses(new Map([[enemy.id, enemy]]), [tower], 0, doc.terrain);
    expect(enemy.isVibrationSlowed()).toBe(true);
    enemy.tickMovement(3, [], undefined, vibrationWavesInTick([tower], 0, 3, doc.terrain));
    expect(enemy.armorHp).toBe(24);
  });

  it.each([false, true])("applies both waves to an armored enemy in a real GameSession (tower above: %s)", (towerAbove) => {
    const towerPosition: GridPos = [1, 1];
    const terrain: TerrainRegion[] = towerAbove
      ? [{ position: towerPosition, size: [1, 1], height: 1, rock: true }]
      : [{ position: [0, 0], size: [12, 1], height: 1 }];
    const doc: MapDocument = {
      id: "vibration-terrain-session", name: "Vibration terrain", difficulty: "normal", startingShells: 100,
      gridSize: [12, 6], terrain, castle: { position: [11, 0], size: [1, 1], hp: 100 },
      paths: [{ id: "lane", waypoints: [[0, 0], [11, 0]] }],
      spawnPoints: [{ id: "spawn", pathIds: ["lane"], position: [0, 0] }], defenses: [], decorations: [],
      waves: [{ wave: 1, prepTime: 0, isBoss: false, groups: [{ enemyType: "stoneclaw", count: 1,
        spawnId: "spawn", pathId: "lane", interval: 0, delay: 0, armored: true, hpMultiplier: 1, speedMultiplier: 0.1 }] }],
    };
    const game = new GameSession(doc);
    expect(game.tryPurchaseDefenseL1("vibration_zone", zone.id, towerPosition)).toBe(true);
    game.startWaveEarly();
    // Let the entrance complete before measuring a full two-wave cycle.
    const nextStrike = VIBRATION_PULSE.cycleSec + VIBRATION_PULSE.stompSec;
    while (game.getVibrationElapsedSec() < nextStrike - 0.01) game.tick(0.01);
    const [enemy] = game.getEnemies().values();
    const armorBefore = enemy!.armorHp;
    let stoppedProgress: number | undefined;
    let slowed = false;
    const echoEnd = nextStrike + VIBRATION_PULSE.echoDelaySec + VIBRATION_PULSE.travelSec;
    while (game.getVibrationElapsedSec() < echoEnd) {
      game.tick(0.01);
      const stunned = enemy!.getStunElapsedSec() !== undefined;
      if (stunned && stoppedProgress === undefined) stoppedProgress = enemy!.getPathProgress();
      if (stoppedProgress !== undefined && game.getVibrationElapsedSec() < echoEnd - 1e-8) {
        expect(stunned).toBe(true);
        expect(enemy!.getPathProgress()).toBe(stoppedProgress);
      }
      slowed ||= enemy!.isVibrationSlowed();
    }
    expect(slowed).toBe(true);
    expect(stoppedProgress).toBeDefined();
    expect(enemy!.getStunElapsedSec()).toBeUndefined();
    expect(armorBefore - enemy!.armorHp).toBe(8);
  });

  it("shakes the adjacent floor and emits wall particles on real terrain", () => {
    const terrain: TerrainRegion[] = [{ position: [1, 0], size: [1, 3], height: 1 }];
    const doc: MapDocument = { id: "shake", name: "Shake", difficulty: "normal", gridSize: [5, 5], terrain,
      castle: { position: [4, 4], size: [1, 1], hp: 100 }, spawnPoints: [], defenses: [], decorations: [], waves: [], paths: [] };
    const scene = new THREE.Scene();
    const ripples = new VibrationZoneRipples(scene, doc);
    const origin = mapGridOrigin(doc);
    ripples.beginEmitters();
    ripples.addEmitter(1 - origin.x, -origin.z, 4);
    ripples.commitEmitters();
    let lowerShake = 0;
    ripples.update(VIBRATION_PULSE.stompSec + vibrationArrivalSec(1, 4) + 0.025, true, {
      updateTileShake: sample => { lowerShake = sample?.(-origin.x, -origin.z) ?? 0; },
    });
    expect(Math.abs(lowerShake)).toBeGreaterThan(0);
    const { geometry, wallHits } = buildVibrationWaveSurface(terrain, [1, 0], 4);
    expect(wallHits.some(hit => hit.barrier.lowHeight === 0 && hit.barrier.highHeight === 1)).toBe(true);
    geometry.dispose();
    ripples.dispose();
  });

  it("paints the reachable floors and colors only eligible route segments as covered", () => {
    const doc: MapDocument = {
      id: "preview", name: "Preview", difficulty: "normal", gridSize: [5, 5], terrain: stepped,
      castle: { position: [4, 4], size: [1, 1], hp: 100 }, spawnPoints: [], defenses: [], decorations: [], waves: [],
      paths: [{ id: "adjacent", waypoints: [[1, 0], [1, 2]] }, { id: "distant", waypoints: [[2, 0], [2, 2]] }],
    };
    const { geometry } = buildVibrationWaveSurface(stepped, zone.position, 4, false);
    const vertices = geometry.getAttribute("position");
    const heights = Array.from({ length: vertices.count }, (_, i) => vertices.getY(i));
    expect(Math.min(...heights)).toBeLessThan(0);
    expect(Math.max(...heights)).toBeLessThan(2);
    expect(Math.max(...heights)).toBeGreaterThan(1);
    geometry.dispose();
    const group = new THREE.Group();
    addRouteCoverage(group, doc, zone.type, zone.level, zone.position, 0.1, true);
    expect(group.getObjectByName("vibration-terrain-coverage")).toBeDefined();
    expect(group.getObjectByName("route-coverage-covered")).toBeDefined();
    expect(group.getObjectByName("route-coverage-blocked")).toBeDefined();
    for (const mesh of group.children as THREE.Mesh[]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });
});
