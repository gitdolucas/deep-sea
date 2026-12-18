import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyAurasFromDefenses } from "../src/game/aura-system.js";
import { defenseCoverageAt } from "../src/game/defense-coverage.js";
import { EnemyController } from "../src/game/enemy-controller.js";
import { GameSession } from "../src/game/game-session.js";
import type { MapDocument, TerrainRegion } from "../src/game/map-types.js";
import { ENEMY_TYPE_KEYS, type DefenseSnapshot, type GridPos } from "../src/game/types.js";
import { vibrationTerrainInRange, vibrationWavesInTick } from "../src/game/vibration-pulses.js";
import { addRouteCoverage } from "../src/render/route-coverage-preview.js";
import { buildVibrationWaveSurface } from "../src/render/vibration-zone-terrain.js";

const zone: DefenseSnapshot = { id: "gong", type: "vibration_zone", level: 3, position: [0, 0], targetMode: "first" };
const stepped: TerrainRegion[] = [
  { position: [1, 0], size: [1, 3], height: 1 },
  { position: [2, 0], size: [1, 3], height: 2 },
  { position: [0, 1], size: [1, 2], height: -1 },
];

function mob(position: GridPos, enemyType = ENEMY_TYPE_KEYS[0]) {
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
    let dazed = false;
    let slowed = false;
    for (let i = 0; i < 450; i++) {
      game.tick(0.01);
      const enemy = game.getEnemies().values().next().value;
      dazed ||= enemy?.getStunElapsedSec() !== undefined;
      slowed ||= enemy?.isVibrationSlowed() === true;
    }
    const [enemy] = game.getEnemies().values();
    expect(slowed).toBe(true);
    expect(dazed).toBe(true);
    expect(enemy!.maxArmorHp - enemy!.armorHp).toBe(8);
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
    addRouteCoverage(group, doc, zone.type, zone.level, zone.position, 0.1);
    expect(group.getObjectByName("vibration-terrain-coverage")).toBeDefined();
    expect(group.getObjectByName("route-coverage-covered")).toBeDefined();
    expect(group.getObjectByName("route-coverage-blocked")).toBeDefined();
    for (const mesh of group.children as THREE.Mesh[]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });
});
