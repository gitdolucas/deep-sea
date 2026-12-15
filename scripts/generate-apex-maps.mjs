/**
 * One-off generator: writes map-08 … map-17 (nightmare apex set).
 * Run: node scripts/generate-apex-maps.mjs
 * Then: node scripts/scatter-map-decorations.mjs map-08-*.json …
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MAPS_DIR = join(__dirname, "..", "data", "maps");

/** Upper bound for group speedMultiplier (fast enemies can stack via role bumps, then clamp). */
const APEX_SPEED_CAP = 1 + 2 * (1.45 - 1); // 1.9 — double the headroom above 1×

/**
 * Double any multiplier's distance from 1 (e.g. 1.1 → 1.2, 1.22 → 1.44).
 * @param {number} mult
 */
function apexBump(mult) {
  return 1 + 2 * (mult - 1);
}

/**
 * HP scales with wave index; late maps ramp hard (linear + quadratic + cubic in progress).
 * Coefficients are 2× the prior apex curve (t=1 → ~4.5× base HP before role bumps).
 * @param {number} w 1-based wave number
 * @param {number} waveCount total waves on the map
 */
function apexHpMult(w, waveCount) {
  if (waveCount <= 1) return 1;
  const t = (w - 1) / (waveCount - 1);
  return 1 + t * 1.9 + t * t * 1.24 + t * t * t * 0.36;
}

/**
 * Speed scales with wave index (capped). Curve is 2× steeper than prior apex.
 */
function apexSpeedMult(w, waveCount) {
  if (waveCount <= 1) return 1;
  const t = (w - 1) / (waveCount - 1);
  const raw = 1 + t * 0.52 + t * t * 0.44;
  return Math.min(APEX_SPEED_CAP, raw);
}

const grp = (
  enemyType,
  count,
  spawnId,
  pathId,
  interval,
  delay,
  hpMultiplier,
  speedMultiplier = 1,
) => ({
  enemyType,
  count,
  spawnId,
  pathId,
  interval,
  delay,
  hpMultiplier: Math.round(hpMultiplier * 1000) / 1000,
  speedMultiplier: Math.round(speedMultiplier * 1000) / 1000,
});

function quadStackWaves(spawns, waveCount, bossWaves) {
  /** @param {{id:string,pathId:string}[]} spawns */
  const waves = [];
  for (let w = 1; w <= waveCount; w++) {
    const hp = apexHpMult(w, waveCount);
    const sp = apexSpeedMult(w, waveCount);
    const prep =
      w <= 2 ? 17 : w <= 4 ? 15 : w <= 7 ? 12 : w <= 10 ? 11 : 10;
    const isBoss = bossWaves.includes(w);
    if (isBoss) {
      const bossPrep = w === bossWaves[bossWaves.length - 1] ? 24 : 19;
      waves.push({
        wave: w,
        prepTime: bossPrep,
        isBoss: true,
        groups: [
          grp(
            "abyssal_colossus",
            1,
            spawns[0].id,
            spawns[0].pathId,
            1,
            0,
            hp * apexBump(1.22),
            sp,
          ),
          grp(
            "stoneclaw",
            9 + w,
            spawns[1].id,
            spawns[1].pathId,
            0.72,
            0.35,
            hp * apexBump(1.08),
            sp,
          ),
          grp(
            "stoneclaw",
            9 + w,
            spawns[2].id,
            spawns[2].pathId,
            0.72,
            0.35,
            hp * apexBump(1.08),
            sp,
          ),
          grp(
            "razoreel",
            5 + Math.floor(w / 3),
            spawns[3].id,
            spawns[3].pathId,
            0.95,
            5,
            hp * apexBump(1.12),
            Math.min(APEX_SPEED_CAP, sp * apexBump(1.08)),
          ),
        ],
      });
      continue;
    }
    const groups = spawns.map((s, i) => {
      const isEel = (w + i) % 2 === 1;
      const count = 6 + Math.floor(w * 0.85) + (i % 2) * 2;
      return grp(
        isEel ? "razoreel" : "stoneclaw",
        count,
        s.id,
        s.pathId,
        Math.max(0.62, 1.05 - w * 0.028),
        0,
        hp * (isEel ? apexBump(1.06) : 1),
        isEel ? Math.min(APEX_SPEED_CAP, sp * apexBump(1.06)) : sp,
      );
    });
    waves.push({ wave: w, prepTime: prep, isBoss: false, groups });
  }
  return waves;
}

function twoLaneWaves(spL, spR, waveCount, bossWaves, shortIsLeft) {
  const waves = [];
  for (let w = 1; w <= waveCount; w++) {
    const hp = apexHpMult(w, waveCount);
    const sp = apexSpeedMult(w, waveCount);
    const prep = w <= 3 ? 16 : w <= 6 ? 13 : 11;
    const isBoss = bossWaves.includes(w);
    const shortLane = shortIsLeft ? spL : spR;
    const longLane = shortIsLeft ? spR : spL;
    if (isBoss) {
      waves.push({
        wave: w,
        prepTime: w === bossWaves[bossWaves.length - 1] ? 22 : 18,
        isBoss: true,
        groups: [
          grp(
            "abyssal_colossus",
            1,
            longLane.id,
            longLane.pathId,
            1,
            0,
            hp * apexBump(1.24),
            sp,
          ),
          grp(
            "razoreel",
            7 + w,
            shortLane.id,
            shortLane.pathId,
            0.68,
            0.25,
            hp * apexBump(1.1),
            Math.min(APEX_SPEED_CAP, sp * apexBump(1.1)),
          ),
          grp(
            "stoneclaw",
            12 + w,
            longLane.id,
            longLane.pathId,
            0.7,
            0.4,
            hp,
            sp,
          ),
        ],
      });
      continue;
    }
    waves.push({
      wave: w,
      prepTime: prep,
      isBoss: false,
      groups: [
        grp(
          "razoreel",
          5 + w,
          shortLane.id,
          shortLane.pathId,
          Math.max(0.55, 0.95 - w * 0.03),
          0,
          hp * apexBump(1.08),
          Math.min(APEX_SPEED_CAP, sp * apexBump(1.08)),
        ),
        grp(
          "stoneclaw",
          8 + Math.floor(w * 1.1),
          longLane.id,
          longLane.pathId,
          Math.max(0.65, 1.05 - w * 0.025),
          0,
          hp,
          sp,
        ),
        grp(
          "stoneclaw",
          6 + w,
          shortLane.id,
          shortLane.pathId,
          0.9,
          2,
          hp * (1 + 0.06 * ((w - 1) / Math.max(1, waveCount - 1))),
          sp,
        ),
      ],
    });
  }
  return waves;
}

function threeSpawnWaves(spawns, waveCount, bossWaves, speedAltPhase) {
  const [a, b, c] = spawns;
  const waves = [];
  for (let w = 1; w <= waveCount; w++) {
    const hp = apexHpMult(w, waveCount);
    const baseSp = apexSpeedMult(w, waveCount);
    const prep = w <= 2 ? 16 : w <= 5 ? 14 : 12;
    const isBoss = bossWaves.includes(w);
    const alt = speedAltPhase && w >= 6 ? ((w % 4) + 1) % 3 : -1;
    const spMulFor = (idx) => {
      const altBoost =
        speedAltPhase && w >= 6 && alt === idx ? apexBump(1.08) : 1;
      return Math.min(APEX_SPEED_CAP, baseSp * altBoost);
    };
    if (isBoss) {
      waves.push({
        wave: w,
        prepTime: 19,
        isBoss: true,
        groups: [
          grp(
            "abyssal_colossus",
            1,
            b.id,
            b.pathId,
            1,
            0,
            hp * apexBump(1.26),
            baseSp,
          ),
          grp(
            "stoneclaw",
            10 + w,
            a.id,
            a.pathId,
            0.68,
            0.3,
            hp * apexBump(1.05),
            baseSp,
          ),
          grp(
            "stoneclaw",
            10 + w,
            c.id,
            c.pathId,
            0.68,
            0.3,
            hp * apexBump(1.05),
            baseSp,
          ),
          grp(
            "razoreel",
            6,
            a.id,
            a.pathId,
            1,
            4,
            hp * apexBump(1.12),
            Math.min(APEX_SPEED_CAP, baseSp * apexBump(1.1)),
          ),
        ],
      });
      continue;
    }
    waves.push({
      wave: w,
      prepTime: prep,
      isBoss: false,
      groups: [
        grp(
          "stoneclaw",
          7 + w,
          a.id,
          a.pathId,
          Math.max(0.65, 1 - w * 0.02),
          0,
          hp,
          spMulFor(0),
        ),
        grp(
          "razoreel",
          4 + Math.floor(w / 2),
          b.id,
          b.pathId,
          1.1,
          0,
          hp * apexBump(1.1),
          Math.min(APEX_SPEED_CAP, spMulFor(1) * apexBump(1.06)),
        ),
        grp(
          "stoneclaw",
          7 + w,
          c.id,
          c.pathId,
          Math.max(0.65, 1 - w * 0.02),
          1,
          hp,
          spMulFor(2),
        ),
      ],
    });
  }
  return waves;
}

const MAPS = [
  {
    file: "map-08-quad-mouth.json",
    id: "map_08_quad_mouth",
    name: "Quad Mouth",
    description:
      "Four trench mouths slam the hub at once—stacked timelines and nowhere to hide. Apex nightmare.",
    startingShells: 52,
    gridSize: [18, 22],
    castle: { position: [8, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_w", position: [0, 0], pathIds: ["path_w"] },
      { id: "spawn_e", position: [17, 0], pathIds: ["path_e"] },
      { id: "spawn_n1", position: [5, 0], pathIds: ["path_n1"] },
      { id: "spawn_n2", position: [12, 0], pathIds: ["path_n2"] },
    ],
    paths: [
      {
        id: "path_w",
        waypoints: [
          [0, 0],
          [0, 14],
          [8, 14],
          [8, 21],
        ],
      },
      {
        id: "path_e",
        waypoints: [
          [17, 0],
          [17, 14],
          [8, 14],
          [8, 21],
        ],
      },
      {
        id: "path_n1",
        waypoints: [
          [5, 0],
          [5, 10],
          [8, 10],
          [8, 14],
          [8, 21],
        ],
      },
      {
        id: "path_n2",
        waypoints: [
          [12, 0],
          [12, 10],
          [8, 10],
          [8, 14],
          [8, 21],
        ],
      },
    ],
    waves: () =>
      quadStackWaves(
        [
          { id: "spawn_w", pathId: "path_w" },
          { id: "spawn_e", pathId: "path_e" },
          { id: "spawn_n1", pathId: "path_n1" },
          { id: "spawn_n2", pathId: "path_n2" },
        ],
        13,
        [5, 10, 13],
      ),
  },
  {
    file: "map-09-razor-relay.json",
    id: "map_09_razor_relay",
    name: "Razor Relay",
    description:
      "A razoreel highway meets a crawling siege lane—same clock, different arrival times. Apex nightmare.",
    startingShells: 50,
    gridSize: [16, 22],
    castle: { position: [8, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_short", position: [15, 0], pathIds: ["path_short"] },
      { id: "spawn_long", position: [0, 0], pathIds: ["path_long"] },
    ],
    paths: [
      {
        id: "path_short",
        waypoints: [
          [15, 0],
          [15, 15],
          [8, 15],
          [8, 21],
        ],
      },
      {
        id: "path_long",
        waypoints: [
          [0, 0],
          [0, 8],
          [3, 8],
          [3, 19],
          [8, 19],
          [8, 21],
        ],
      },
    ],
    waves: () =>
      twoLaneWaves(
        { id: "spawn_long", pathId: "path_long" },
        { id: "spawn_short", pathId: "path_short" },
        13,
        [5, 10, 13],
        true,
      ),
  },
  {
    file: "map-10-vice-grip.json",
    id: "map_10_vice_grip",
    name: "Vice Grip",
    description:
      "Citadel in the corner; three asymmetric jaws—flank speed shifts every few tides. Apex nightmare.",
    startingShells: 54,
    gridSize: [20, 22],
    castle: { position: [0, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_a", position: [19, 0], pathIds: ["path_a"] },
      { id: "spawn_b", position: [0, 0], pathIds: ["path_b"] },
      { id: "spawn_c", position: [19, 14], pathIds: ["path_c"] },
    ],
    paths: [
      {
        id: "path_a",
        waypoints: [
          [19, 0],
          [19, 21],
          [1, 21],
          [0, 21],
        ],
      },
      {
        id: "path_b",
        waypoints: [
          [0, 0],
          [0, 21],
        ],
      },
      {
        id: "path_c",
        waypoints: [
          [19, 14],
          [12, 14],
          [12, 9],
          [1, 9],
          [1, 21],
          [0, 21],
        ],
      },
    ],
    waves: () =>
      threeSpawnWaves(
        [
          { id: "spawn_a", pathId: "path_a" },
          { id: "spawn_b", pathId: "path_b" },
          { id: "spawn_c", pathId: "path_c" },
        ],
        13,
        [5, 10, 13],
        true,
      ),
  },
  {
    file: "map-11-murk-delta.json",
    id: "map_11_murk_delta",
    name: "Murk Delta",
    description:
      "Three rivers braid into one kill-zone—late tides stack the merge. Apex nightmare.",
    startingShells: 53,
    gridSize: [18, 24],
    castle: { position: [8, 23], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_l", position: [0, 0], pathIds: ["path_l"] },
      { id: "spawn_c", position: [8, 0], pathIds: ["path_c"] },
      { id: "spawn_r", position: [17, 0], pathIds: ["path_r"] },
    ],
    paths: [
      {
        id: "path_l",
        waypoints: [
          [0, 0],
          [0, 15],
          [8, 15],
          [8, 23],
        ],
      },
      {
        id: "path_c",
        waypoints: [
          [8, 0],
          [8, 12],
          [8, 23],
        ],
      },
      {
        id: "path_r",
        waypoints: [
          [17, 0],
          [17, 15],
          [8, 15],
          [8, 23],
        ],
      },
    ],
    waves: () =>
      threeSpawnWaves(
        [
          { id: "spawn_l", pathId: "path_l" },
          { id: "spawn_c", pathId: "path_c" },
          { id: "spawn_r", pathId: "path_r" },
        ],
        14,
        [5, 10, 14],
        false,
      ),
  },
  {
    file: "map-12-double-helix.json",
    id: "map_12_double_helix",
    name: "Double Helix",
    description:
      "Two serpentines separated by sand—pressure alternates which coil matters. Apex nightmare.",
    startingShells: 51,
    gridSize: [22, 22],
    castle: { position: [10, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_w", position: [0, 0], pathIds: ["path_w"] },
      { id: "spawn_e", position: [21, 0], pathIds: ["path_e"] },
    ],
    paths: [
      {
        id: "path_w",
        waypoints: [
          [0, 0],
          [0, 5],
          [18, 5],
          [18, 11],
          [3, 11],
          [3, 17],
          [10, 17],
          [10, 21],
        ],
      },
      {
        id: "path_e",
        waypoints: [
          [21, 0],
          [21, 7],
          [4, 7],
          [4, 13],
          [19, 13],
          [19, 19],
          [10, 19],
          [10, 21],
        ],
      },
    ],
    waves: () =>
      twoLaneWaves(
        { id: "spawn_w", pathId: "path_w" },
        { id: "spawn_e", pathId: "path_e" },
        13,
        [5, 10, 13],
        true,
      ),
  },
  {
    file: "map-13-short-fuse.json",
    id: "map_13_short_fuse",
    name: "Short Fuse",
    description:
      "One lane is measured in heartbeats; Colossus crawls the long way—already ahead. Apex nightmare.",
    startingShells: 48,
    gridSize: [16, 20],
    castle: { position: [8, 19], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_rush", position: [15, 0], pathIds: ["path_rush"] },
      { id: "spawn_main", position: [0, 0], pathIds: ["path_main"] },
      { id: "spawn_mid", position: [8, 0], pathIds: ["path_mid"] },
    ],
    paths: [
      {
        id: "path_mid",
        waypoints: [
          [8, 0],
          [8, 19],
        ],
      },
      {
        id: "path_rush",
        waypoints: [
          [15, 0],
          [15, 13],
          [8, 13],
          [8, 19],
        ],
      },
      {
        id: "path_main",
        waypoints: [
          [0, 0],
          [0, 17],
          [8, 17],
          [8, 19],
        ],
      },
    ],
    waves: () => {
      const wc = 14;
      const waves = [];
      for (let w = 1; w <= wc; w++) {
        const hp = apexHpMult(w, wc);
        const sp = apexSpeedMult(w, wc);
        const prep = w <= 2 ? 15 : 12;
        if ([5, 10, 14].includes(w)) {
          waves.push({
            wave: w,
            prepTime: w === 14 ? 23 : 18,
            isBoss: true,
            groups: [
              grp(
                "abyssal_colossus",
                1,
                "spawn_main",
                "path_main",
                1,
                0,
                hp * apexBump(1.28),
                sp,
              ),
              grp(
                "razoreel",
                8 + w,
                "spawn_mid",
                "path_mid",
                0.55,
                0.2,
                hp * apexBump(1.14),
                Math.min(APEX_SPEED_CAP, sp * apexBump(1.1)),
              ),
              grp(
                "razoreel",
                6 + w,
                "spawn_rush",
                "path_rush",
                0.6,
                0.15,
                hp * apexBump(1.12),
                Math.min(APEX_SPEED_CAP, sp * apexBump(1.09)),
              ),
              grp(
                "stoneclaw",
                10 + w,
                "spawn_main",
                "path_main",
                0.65,
                0.5,
                hp * apexBump(1.06),
                sp,
              ),
            ],
          });
        } else {
          waves.push({
            wave: w,
            prepTime: prep,
            isBoss: false,
            groups: [
              grp(
                "razoreel",
                6 + w,
                "spawn_mid",
                "path_mid",
                Math.max(0.5, 0.85 - w * 0.02),
                0,
                hp * apexBump(1.1),
                Math.min(APEX_SPEED_CAP, sp * apexBump(1.1)),
              ),
              grp(
                "stoneclaw",
                8 + w,
                "spawn_rush",
                "path_rush",
                0.75,
                0,
                hp * apexBump(1.04),
                sp,
              ),
              grp(
                "stoneclaw",
                7 + w,
                "spawn_main",
                "path_main",
                0.8,
                1,
                hp * apexBump(1.04),
                sp,
              ),
            ],
          });
        }
      }
      return waves;
    },
  },
  {
    file: "map-14-siege-spine.json",
    id: "map_14_siege_spine",
    name: "Siege Spine",
    description:
      "A ridgeline merge and a jealous flank—boss escorts sprint to catch Colossus. Apex nightmare.",
    startingShells: 55,
    gridSize: [16, 22],
    castle: { position: [7, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_left", position: [0, 0], pathIds: ["path_left"] },
      { id: "spawn_right", position: [15, 0], pathIds: ["path_right"] },
      { id: "spawn_center", position: [7, 0], pathIds: ["path_center"] },
    ],
    paths: [
      {
        id: "path_left",
        waypoints: [
          [0, 0],
          [0, 12],
          [5, 12],
          [5, 16],
          [7, 16],
          [7, 21],
        ],
      },
      {
        id: "path_right",
        waypoints: [
          [15, 0],
          [15, 10],
          [8, 10],
          [8, 16],
          [7, 16],
          [7, 21],
        ],
      },
      {
        id: "path_center",
        waypoints: [
          [7, 0],
          [7, 8],
          [11, 8],
          [11, 16],
          [8, 16],
          [7, 16],
          [7, 21],
        ],
      },
    ],
    waves: () =>
      quadStackWaves(
        [
          { id: "spawn_left", pathId: "path_left" },
          { id: "spawn_right", pathId: "path_right" },
          { id: "spawn_center", pathId: "path_center" },
          { id: "spawn_left", pathId: "path_left" },
        ],
        13,
        [5, 10, 13],
      ),
  },
  {
    file: "map-15-braided-meridian.json",
    id: "map_15_braided_meridian",
    name: "Braided Meridian",
    description:
      "Corridors braid through a shared knot—waves swap which thread carries the Murk. Apex nightmare.",
    startingShells: 52,
    gridSize: [18, 22],
    castle: { position: [8, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_w", position: [0, 0], pathIds: ["path_w"] },
      { id: "spawn_e", position: [17, 0], pathIds: ["path_e"] },
    ],
    paths: [
      {
        id: "path_w",
        waypoints: [
          [0, 0],
          [0, 10],
          [8, 10],
          [8, 18],
          [8, 21],
        ],
      },
      {
        id: "path_e",
        waypoints: [
          [17, 0],
          [17, 10],
          [8, 10],
          [1, 10],
          [1, 19],
          [8, 19],
          [8, 21],
        ],
      },
    ],
    waves: () =>
      twoLaneWaves(
        { id: "spawn_w", pathId: "path_w" },
        { id: "spawn_e", pathId: "path_e" },
        13,
        [5, 10, 13],
        true,
      ),
  },
  {
    file: "map-16-grand-siege.json",
    id: "map_16_grand_siege",
    name: "Grand Siege",
    description:
      "Wide surf, narrow throat—macro shell spend versus stacked masses. Apex nightmare.",
    startingShells: 58,
    gridSize: [20, 24],
    castle: { position: [9, 23], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_a", position: [0, 0], pathIds: ["path_a"] },
      { id: "spawn_b", position: [6, 0], pathIds: ["path_b"] },
      { id: "spawn_c", position: [14, 0], pathIds: ["path_c"] },
      { id: "spawn_d", position: [19, 0], pathIds: ["path_d"] },
    ],
    paths: [
      {
        id: "path_a",
        waypoints: [
          [0, 0],
          [0, 18],
          [9, 18],
          [9, 23],
        ],
      },
      {
        id: "path_b",
        waypoints: [
          [6, 0],
          [6, 11],
          [15, 11],
          [15, 21],
          [9, 21],
          [9, 23],
        ],
      },
      {
        id: "path_c",
        waypoints: [
          [14, 0],
          [14, 13],
          [4, 13],
          [4, 22],
          [9, 22],
          [9, 23],
        ],
      },
      {
        id: "path_d",
        waypoints: [
          [19, 0],
          [19, 16],
          [9, 16],
          [9, 23],
        ],
      },
    ],
    waves: () =>
      quadStackWaves(
        [
          { id: "spawn_a", pathId: "path_a" },
          { id: "spawn_b", pathId: "path_b" },
          { id: "spawn_c", pathId: "path_c" },
          { id: "spawn_d", pathId: "path_d" },
        ],
        14,
        [5, 10, 14],
      ),
  },
  {
    file: "map-17-last-tide.json",
    id: "map_17_last_tide",
    name: "Last Tide",
    description:
      "Capstone quad convergence—three bossbreakers and a final stacked tsunami. Apex nightmare.",
    startingShells: 56,
    gridSize: [18, 22],
    castle: { position: [8, 21], hp: 10, size: [1, 1] },
    spawnPoints: [
      { id: "spawn_w", position: [0, 0], pathIds: ["path_w"] },
      { id: "spawn_e", position: [17, 0], pathIds: ["path_e"] },
      { id: "spawn_n1", position: [5, 0], pathIds: ["path_n1"] },
      { id: "spawn_n2", position: [12, 0], pathIds: ["path_n2"] },
    ],
    paths: [
      {
        id: "path_w",
        waypoints: [
          [0, 0],
          [0, 14],
          [8, 14],
          [8, 21],
        ],
      },
      {
        id: "path_e",
        waypoints: [
          [17, 0],
          [17, 14],
          [8, 14],
          [8, 21],
        ],
      },
      {
        id: "path_n1",
        waypoints: [
          [5, 0],
          [5, 10],
          [8, 10],
          [8, 14],
          [8, 21],
        ],
      },
      {
        id: "path_n2",
        waypoints: [
          [12, 0],
          [12, 10],
          [8, 10],
          [8, 14],
          [8, 21],
        ],
      },
    ],
    waves: () => {
      const wc = 15;
      const base = quadStackWaves(
        [
          { id: "spawn_w", pathId: "path_w" },
          { id: "spawn_e", pathId: "path_e" },
          { id: "spawn_n1", pathId: "path_n1" },
          { id: "spawn_n2", pathId: "path_n2" },
        ],
        wc,
        [5, 10, 15],
      );
      const last = base[base.length - 1];
      const hp = apexHpMult(wc, wc);
      const sp = apexSpeedMult(wc, wc);
      last.prepTime = 26;
      last.groups = [
        grp(
          "abyssal_colossus",
          1,
          "spawn_w",
          "path_w",
          1,
          0,
          hp * apexBump(1.24),
          sp,
        ),
        grp(
          "stoneclaw",
          22,
          "spawn_e",
          "path_e",
          0.55,
          0,
          hp * apexBump(1.14),
          sp,
        ),
        grp(
          "stoneclaw",
          22,
          "spawn_n1",
          "path_n1",
          0.55,
          0,
          hp * apexBump(1.14),
          sp,
        ),
        grp(
          "razoreel",
          12,
          "spawn_n2",
          "path_n2",
          0.65,
          0.2,
          hp * apexBump(1.12),
          Math.min(APEX_SPEED_CAP, sp * apexBump(1.1)),
        ),
      ];
      return base;
    },
  },
];

for (const spec of MAPS) {
  const doc = {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    difficulty: "nightmare",
    startingShells: spec.startingShells,
    gridSize: spec.gridSize,
    castle: spec.castle,
    spawnPoints: spec.spawnPoints,
    paths: spec.paths,
    defenses: [],
    waves: spec.waves(),
    decorations: [],
  };
  const path = join(MAPS_DIR, spec.file);
  writeFileSync(path, JSON.stringify(doc, null, 2) + "\n", "utf8");
  console.log("wrote", spec.file, "waves:", doc.waves.length);
}
