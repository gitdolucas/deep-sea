import { describe, expect, it } from "vitest";
import { OrthographicCamera, Vector3 } from "three";
import type { MapDocument } from "../src/game/map-types.js";
import { MVP_STARTING_SHELLS } from "../src/game/mvp-constants.js";
import { CAMPAIGNS } from "../src/render/levels.js";
import { MAP_CAMERA_OFFSET } from "../src/render/constants.js";
import {
  CLEARED_MISSIONS_STORAGE_KEY,
  loadClearedMissions,
  markMissionCleared,
} from "../src/render/campaign-progress.js";
import {
  DESCENT_ZONES,
  depthAtMissionIndex,
  mapPreviewGeometry,
  missionDepths,
  PREVIEW_LEVEL_HEIGHT,
  previewProjection,
  previewRelief,
  reliefPathD,
  summarizeMission,
  zoneForDepth,
} from "../src/render/descent-data.js";

function makeDoc(overrides: Partial<MapDocument> = {}): MapDocument {
  return {
    id: "test_map",
    name: "Test",
    difficulty: "normal",
    gridSize: [10, 6],
    castle: { position: [8, 2], hp: 20, size: [2, 2] },
    spawnPoints: [{ id: "s1", position: [0, 3], pathIds: ["p1"] }],
    paths: [
      {
        id: "p1",
        waypoints: [
          [0, 3],
          [4, 3],
          [4, 1],
          [8, 1],
        ],
      },
    ],
    defenses: [],
    decorations: [],
    waves: [
      {
        wave: 1,
        prepTime: 10,
        isBoss: false,
        groups: [
          { enemyType: "stoneclaw", count: 5, spawnId: "s1", pathId: "p1", interval: 1, delay: 0, hpMultiplier: 1, speedMultiplier: 1 },
        ],
      },
      {
        wave: 2,
        prepTime: 10,
        isBoss: true,
        groups: [
          { enemyType: "razoreel", count: 3, spawnId: "s1", pathId: "p1", interval: 1, delay: 0, hpMultiplier: 1, speedMultiplier: 1 },
          { enemyType: "stoneclaw", count: 2, spawnId: "s1", pathId: "p1", interval: 1, delay: 0, hpMultiplier: 1, speedMultiplier: 1 },
        ],
      },
    ],
    ...overrides,
  } as MapDocument;
}

describe("missionDepths", () => {
  it("is strictly increasing and stays inside each mission's zone", () => {
    const depths = missionDepths(17);
    expect(depths).toHaveLength(17);
    for (let i = 1; i < depths.length; i++) {
      expect(depths[i]!.depth).toBeGreaterThan(depths[i - 1]!.depth);
      expect(depths[i]!.zoneIndex).toBeGreaterThanOrEqual(depths[i - 1]!.zoneIndex);
    }
    for (const d of depths) {
      const zone = DESCENT_ZONES[d.zoneIndex]!;
      expect(d.depth).toBeGreaterThanOrEqual(zone.startDepth);
      expect(d.depth).toBeLessThan(zone.endDepth);
      expect(zoneForDepth(d.depth).id).toBe(zone.id);
    }
  });

  it("splits 17 missions 5/4/4/4 across the zones", () => {
    const counts = [0, 0, 0, 0];
    for (const d of missionDepths(17)) counts[d.zoneIndex]!++;
    expect(counts).toEqual([5, 4, 4, 4]);
  });

  it("handles tiny campaigns", () => {
    expect(missionDepths(0)).toEqual([]);
    expect(missionDepths(1)[0]!.zoneIndex).toBe(0);
  });

  it("keeps a tutorial trail within the shallows", () => {
    expect(missionDepths(2, 1)).toEqual([
      { depth: 50, zoneIndex: 0 },
      { depth: 150, zoneIndex: 0 },
    ]);
  });
});

describe("depthAtMissionIndex", () => {
  it("interpolates between missions and clamps at the ends", () => {
    const depths = missionDepths(4);
    expect(depthAtMissionIndex(depths, 0)).toBe(depths[0]!.depth);
    expect(depthAtMissionIndex(depths, 99)).toBe(depths[3]!.depth);
    expect(depthAtMissionIndex(depths, -1)).toBe(0);
    const mid = depthAtMissionIndex(depths, 1.5);
    expect(mid).toBeGreaterThan(depths[1]!.depth);
    expect(mid).toBeLessThan(depths[2]!.depth);
  });
});

describe("summarizeMission", () => {
  it("totals threats in order of first appearance and counts boss waves", () => {
    const info = summarizeMission(makeDoc());
    expect(info.waves).toBe(2);
    expect(info.bossWaves).toBe(1);
    expect(info.citadelHp).toBe(20);
    expect(info.spawnCount).toBe(1);
    expect(info.pathCount).toBe(1);
    expect(info.threats).toMatchObject([
      { type: "stoneclaw", armored: false, count: 7 },
      { type: "razoreel", armored: false, count: 3 },
    ]);
  });

  it("totals each armor variant across waves and treats omitted armor as unarmored", () => {
    const waves = makeDoc().waves;
    const first = waves[0]!;
    const second = waves[1]!;
    const stoneclaw = first.groups[0]!;
    const doc = makeDoc({
      waves: [
        { ...first, groups: [...first.groups, { ...stoneclaw, armored: true, count: 1 }] },
        {
          ...second,
          groups: [
            ...second.groups,
            { ...stoneclaw, armored: false, count: 3 },
            { ...stoneclaw, armored: true, count: 4 },
            { ...second.groups[0]!, armored: true, count: 2 },
          ],
        },
      ],
    });
    expect(summarizeMission(doc).threats).toMatchObject([
      { type: "stoneclaw", armored: false, count: 10 },
      { type: "stoneclaw", armored: true, count: 5 },
      { type: "razoreel", armored: false, count: 3 },
      { type: "razoreel", armored: true, count: 2 },
    ]);
  });

  it("reports the actual stat ranges for a variant across different waves", () => {
    const [first, second] = makeDoc().waves;
    const swift = { ...first!.groups[0]!, variant: "swift" as const };
    const { threats } = summarizeMission(makeDoc({
      waves: [
        { ...first!, groups: [swift] },
        {
          ...second!,
          groups: [
            { ...swift, armored: true, count: 3, hpMultiplier: 2, speedMultiplier: 0.75 },
            { ...swift, armored: false, count: 1 },
          ],
        },
      ],
    }));
    expect(threats).toMatchObject([
      { type: "stoneclaw", variant: "swift", armored: true, count: 8, hp: [28, 56], shield: [6, 56] },
      { type: "stoneclaw", variant: "swift", armored: false, count: 1, hp: [28, 28], shield: [0, 0] },
    ]);
    expect(threats[0]!.speed[0]).toBeCloseTo(1.395);
    expect(threats[0]!.speed[1]).toBeCloseTo(1.86);
  });

  it("falls back to the MVP starting shells", () => {
    expect(summarizeMission(makeDoc()).startingShells).toBe(MVP_STARTING_SHELLS);
    expect(summarizeMission(makeDoc({ startingShells: 90 })).startingShells).toBe(90);
  });

  it("summarizes every bundled level", () => {
    for (const level of CAMPAIGNS.flatMap(({ levels }) => levels)) {
      const info = summarizeMission(level.document);
      expect(info.waves).toBeGreaterThan(0);
      expect(info.threats.length).toBeGreaterThan(0);
    }
  });
});

describe("mapPreviewGeometry", () => {
  it("leaves ordinary tiles and explicitly flat ground unmarked", () => {
    const flat = { levels: [0], cells: [] };
    expect(previewRelief(mapPreviewGeometry(makeDoc()).terrain)).toEqual(flat);
    expect(previewRelief([{ position: [2, 1], size: [2, 3], height: 0 }])).toEqual(flat);
  });

  it("uses the height at each tile center, including descending ramps above zero", () => {
    const geo = mapPreviewGeometry(makeDoc({
      terrain: [
        { position: [1, 0], size: [2, 1], height: 2, slope: { axis: "x", endHeight: 0 } },
        { position: [3, 1], size: [1, 3], height: -1.5, slope: { axis: "z", endHeight: 1.5 } },
        { position: [5, 4], size: [2, 1], height: 2, rock: true },
      ],
    }));
    expect(previewRelief(geo.terrain)).toEqual({
      levels: [-1.5, 0, 1.5, 2],
      cells: [
        { x: 1, z: 0, height: 1.5 }, { x: 2, z: 0, height: 0.5 },
        { x: 3, z: 1, height: -1 }, { x: 3, z: 3, height: 1 },
        { x: 5, z: 4, height: 2 }, { x: 6, z: 4, height: 2 },
      ],
    });
  });

  it("routes the flow over the stacks in travel order between waypoints", () => {
    const geo = mapPreviewGeometry(makeDoc({
      paths: [{ id: "p1", waypoints: [[2, 1], [0, 1], [0, 2]] }],
      terrain: [
        { position: [1, 1], size: [1, 1], height: 2 },
        { position: [0, 2], size: [1, 1], height: -1 },
      ],
    }));
    const [a, b, c, d] = geo.axes;
    const coords = reliefPathD(geo).split(/[ML ]+/).slice(1).map(Number);
    const points = [[2, 1, 0], [1, 1, 2], [0, 1, 0], [0, 2, -1]] as const;
    expect(coords).toHaveLength(points.length * 2);
    points.forEach(([x, z, height], i) => {
      expect(coords[2 * i]).toBeCloseTo(a * (x + 0.5) + c * (z + 0.5));
      expect(coords[2 * i + 1]).toBeCloseTo(b * (x + 0.5) + d * (z + 0.5) - height * PREVIEW_LEVEL_HEIGHT * geo.verticalScale);
    });
  });

  it("keeps the grid centered and at the same scale through a full orbit", () => {
    const [w, d] = makeDoc().gridSize;
    const size = Math.hypot(w, d) + 1;
    for (let turn = -4; turn <= 4; turn++) {
      const { axes, verticalScale, viewBox } = previewProjection(w, d, turn * Math.PI / 4, Math.PI / 6);
      const [a, b, c, e] = axes;
      const [left, top, width, height] = viewBox.split(" ").map(Number);
      expect([width, height]).toEqual([size, size]);
      expect(left + width / 2).toBeCloseTo((a * w + c * d) / 2);
      expect(top + height / 2).toBeCloseTo((b * w + e * d - verticalScale) / 2);
      expect(a * e - c * b).toBeCloseTo(0.5);
      expect(verticalScale).toBeCloseTo(Math.cos(Math.PI / 6));
    }
  });

  it("stops at overhead and above the horizon without flipping the board", () => {
    const high = previewProjection(10, 6, 0, Math.PI);
    expect(high.verticalScale).toBeCloseTo(0);
    expect(high.axes[0]).toBeCloseTo(1);
    expect(high.axes[3]).toBeCloseTo(1);
    const low = previewProjection(10, 6, Math.PI, -Math.PI);
    expect(low.axes[0]).toBeCloseTo(-1);
    expect(low.axes[3]).toBeCloseTo(-Math.sin(Math.PI / 18));
    expect(low.verticalScale).toBeGreaterThan(0);
  });

  it("uses the board camera's screen axes without mirroring asymmetric maps", () => {
    const geo = mapPreviewGeometry(makeDoc());
    const camera = new OrthographicCamera(-1, 1, 1, -1);
    camera.position.set(...MAP_CAMERA_OFFSET);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const center = new Vector3().project(camera);
    const right = new Vector3(1, 0, 0).project(camera).sub(center);
    const front = new Vector3(0, 0, 1).project(camera).sub(center);
    [right.x, -right.y, front.x, -front.y].forEach((value, index) => {
      expect(geo.axes[index]).toBeCloseTo(value);
    });
    expect(geo.pathD).toBe("M0.5 3.5 L4.5 3.5 L4.5 1.5 L8.5 1.5");
    expect(geo.pathCellsD).toContain("M4 2h1v1h-1z");
    expect(geo.spawns).toEqual([{ x: 0, z: 3 }]);
    expect(geo.castle).toEqual({ x: 8, y: 2, w: 2, h: 2 });
  });
});

describe("campaign progress", () => {
  function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
    const data = new Map<string, string>();
    return {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    };
  }

  it("records cleared missions once", () => {
    const storage = memoryStorage();
    markMissionCleared("map-01", storage);
    markMissionCleared("map-01", storage);
    markMissionCleared("map-02", storage);
    expect([...loadClearedMissions(storage)]).toEqual(["map-01", "map-02"]);
  });

  it("ignores corrupt storage", () => {
    const storage = memoryStorage();
    storage.setItem(CLEARED_MISSIONS_STORAGE_KEY, "{not json");
    expect(loadClearedMissions(storage).size).toBe(0);
    storage.setItem(CLEARED_MISSIONS_STORAGE_KEY, JSON.stringify([1, "map-03"]));
    expect([...loadClearedMissions(storage)]).toEqual(["map-03"]);
    expect(loadClearedMissions(null).size).toBe(0);
  });
});
