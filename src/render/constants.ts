import { VIBRATION_PULSE } from "../game/combat-balance.js";

import type { MapDifficulty } from "../game/map-types.js";

/** Scene colors (docs/prd-mvp.md). */
export const COLORS = {
  background: 0x050d1a,
  floor: 0x0a1628,
  /** Off-path grid cell tile (neutral; gallery / path “empty” mesh). */
  cellEmpty: 0x0c1a2e,
  /** Playable sand tiles — warm yellow-tinted floor vs {@link COLORS.cellEmpty}. */
  cellSand: 0x2d2516,
  /** Path segment (two opposite neighbors on path). */
  pathCellStraight: 0x1a3a2a,
  /** Path turn (two perpendicular neighbors). */
  pathCellCorner: 0x2a6a4a,
  /** Path endpoint on the graph (spawn leg, castle approach, or stub). */
  pathCellEnd: 0x1e3048,
  /** Three or four path neighbors (rare). */
  pathCellJunction: 0x348c62,
  path: 0x1a3a2a,
  pathEdge: 0xff6b6b,
  slot: 0x00d4ff,
  slotSelected: 0x66eeff,
  /** Spawn tile + portal accent (visible “red cell” lane entry). */
  spawn: 0xcc2a2a,
  castle: 0x112f55,
  crystal: 0x00d4ff,
  /** docs/style-bible.md — Stoneclaw */
  stoneclaw: 0x8b4513,
  stoneclawShell: 0xc0a060,
  /** docs/style-bible.md — Razoreel */
  razoreelBody: 0x1a6e8a,
  razoreelAccent: 0x00ffcc,
  /** docs/style-bible.md — Abyssal Colossus */
  abyssalColossusBody: 0x2a0a4a,
  abyssalColossusVein: 0xff3366,
  tower: 0xaa66ff,
  /** Arc Spine — main strike (electric blue). */
  chainLightningPrimary: 0x3399ff,
  /** Chain hops — slightly lighter / desaturated blue-violet. */
  chainLightningBounce: 0x7aa8ff,
  chain: 0x3399ff,
  gridMajor: 0x2a4a6c,
  gridMinor: 0x132535,
  /** Primary attack range ring (placement preview). */
  rangePreviewPrimary: 0x00d4ff,
  /** Arc Spine chain hop radius ring (placement preview). */
  rangePreviewChain: 0xffaa66,
  rangePreviewBlocked: 0xffab61,
  /** Tile footprint while placing — invalid tile or insufficient shells. */
  placementPreviewBlocked: 0xff3b4a,
  /** Tile footprint while placing — legal tile and can afford build. */
  placementPreviewAllowed: 0x4dc8ff,
  /** World-space enemy HP bar (fill). */
  enemyHpBarFill: 0xff9d9d,
  enemyHpBarBg: 0x1a2030,
  enemyArmorBarFill: 0x40aaff,
  /** World-space tower cooldown bar (fill drains toward ready). */
  cooldownBarFill: 0x00d4ff,
  cooldownBarBg: 0x132535,
  vibrationTrail: 0x57ff98,
  enrageTrail: 0xff2536,
  enrageTrailCore: 0xff9a8a,
} as const;

const CAMPAIGN_ATMOSPHERE = {
  hard: {
    fogColor: 0x203748,
    fogNearScale: 1.12,
    fogFarScale: 3.35,
    ambientColor: 0xb9d4eb,
    ambientIntensity: 0.43,
    keyLightColor: 0xc1dfff,
    keyLightIntensity: 0.82,
    environmentIntensity: 0.64,
    innerSand: 0x626e77,
    outerSand: 0x2f4754,
    causticOpacity: 0.18,
    mistColor: 0x60869a,
    mistIntensity: 0.34,
  },
  nightmare: {
    fogColor: 0x000000,
    fogNearScale: 0.96,
    fogFarScale: 2.15,
    ambientColor: 0x8cabe1,
    ambientIntensity: 0.36,
    keyLightColor: 0xb1cdff,
    keyLightIntensity: 0.69,
    environmentIntensity: 0.29,
    innerSand: 0x303e4d,
    outerSand: 0x0b121b,
    causticOpacity: 0.13,
    mistColor: 0x000000,
    mistIntensity: 1,
  },
} as const;

export function campaignAtmosphereFor(difficulty: MapDifficulty) {
  return difficulty === "normal" ? undefined : CAMPAIGN_ATMOSPHERE[difficulty];
}

/** Rest camera offset from the map center, also used by the campaign lens. */
export const MAP_CAMERA_OFFSET = [6, 14, 12] as const;
export const MAP_CAMERA_TURN_SEC = 0.26;

export const TUTORIAL_CITADEL_OPENING = {
  holdSec: 0.55,
  riseSec: 2.4,
  gateCamera: [0.12, 1.05, 5] as const,
  gateFocusHeight: 0.34,
  frameWidth: 2.6,
  frameHeight: 1.85,
};

export const TUTORIAL_CITADEL_OPENING = {
  holdSec: 0.55,
  riseSec: 2.4,
  gateCamera: [0.12, 1.05, 5] as const,
  gateFocusHeight: 0.34,
  frameWidth: 2.6,
  frameHeight: 1.85,
};

/** Dimensions in tile units, at the camera-facing corner of a defense cell. */
export const DEFENSE_LEVEL_MARKER = {
  offsetX: 0.303,
  offsetZ: 0.38,
  pitch: -Math.PI / 4,
  stone: {
    width: 0.38,
    depth: 0.228,
    crownY: 0.141,
    cornerCut: 0.029,
    bevelWidth: 0.014,
    bevelHeightRatio: 0.19,
    footColor: 0x293639,
    crownColor: 0x4f5d59,
  },
  panel: { width: 0.324, height: 0.175, surfaceOffset: 0.002 },
  edge: "#497477",
  plate: "#091d24",
  lit: "#b5fff0",
  unlit: "#2d4d54",
} as const;

export const TUTORIAL_ARMOR_LESSON = {
  approachSec: 1.2,
  returnSec: 0.55,
  minFrameSize: 3.5,
  framePadding: 2.5,
  centerHeightRatio: 0.45,
} as const;

export const TUTORIAL_RANGE_LESSON = {
  frameSize: 5.2,
  blindSpotColor: 0xff7d32,
  blinkPeriodSec: 1.15,
} as const;

export const ACTOR_SEE_THROUGH = {
  ditherPixelSize: 4,
  ditherLowAlpha: 0.1,
  depthBias: 0.0000002,
  boundsPadding: 0.35,
} as const;

export const ENEMY_FLOAT = {
  phaseStep: Math.PI * (3 - Math.sqrt(5)),
  rollRateRatio: 0.73,
  // Distances in tile units, rates in radians per second, angles in radians.
  enemy: {
    stoneclaw: { rate: 3.2, lift: 0.21, bob: 0.085, drift: 0.08, pitch: 0.16, roll: 0.23, hpBarPadding: 0.13 },
    razoreel: { rate: 3.9, lift: 0.28, bob: 0.095, drift: 0.10, pitch: 0.13, roll: 0.26, hpBarPadding: 0.20 },
    abyssal_colossus: { rate: 2.45, lift: 0.30, bob: 0.11, drift: 0.09, pitch: 0.13, roll: 0.18, hpBarPadding: 0.17 },
    skeleton_corsair: { rate: 2.8, lift: 0.038, bob: 0.024, drift: 0.019, pitch: 0.015, roll: 0.022, hpBarPadding: 0 },
    abyssal_captain: { rate: 2.15, lift: 0.035, bob: 0.02, drift: 0.015, pitch: 0.013, roll: 0.018, hpBarPadding: 0 },
  },
} as const;

export const ENEMY_DAZE_FX = {
  initialCapacity: 64,
  stars: 3,
  orbitRate: 4.1,
  trailSegments: 10,
  trailArc: 1.32,
  trailWidthRatio: 0.11,
  fallbackHeadY: 0.73,
  starColor: 0xffeda3,
  coreColor: 0xfffae3,
  trailColor: 0xffca72,
  trailEdge: 0x9f602b,
  enemy: {
    stoneclaw: { joint: "Shell", offset: [0, 0.30, 0.66], radius: 0.33, starSize: 0.115, height: 0.075 },
    razoreel: { joint: "Head", offset: [0, 0.22, 0.06], radius: 0.29, starSize: 0.115, height: 0.085 },
    abyssal_colossus: { joint: "Mantle", offset: [0, 0.60, 0.16], radius: 0.48, starSize: 0.155, height: 0.09 },
    skeleton_corsair: { joint: "Head", offset: [0, 0.48, 0], radius: 0.27, starSize: 0.115, height: 0.075 },
    abyssal_captain: { joint: "Head", offset: [0, 0.66, 0], radius: 0.34, starSize: 0.13, height: 0.08 },
  },
} as const;

export const ENEMY_TRAIL_FX = {
  capacity: 512,
  sampleSpacing: 0.14,
  samplesPerEnemy: 18,
  fadeSec: 0.62,
  groundOffset: 0.074,
  enemy: {
    stoneclaw: { length: 1.16, size: 1 },
    razoreel: { length: 1.35, size: 0.9 },
    abyssal_colossus: { length: 2.2, size: 1.45 },
    skeleton_corsair: { length: 1.42, size: 1 },
    abyssal_captain: { length: 1.68, size: 1.15 },
  },
} as const;

/**
 * Decorative ground {@link THREE.GridHelper} span (world units, 1 unit per tile step).
 * Larger than any map’s `gridSize` so the grid fills the ocean floor beyond the playable tile area.
 */
export const WORLD_GROUND_GRID_EXTENT = 256;

export const MAP_SAND_BORDER = {
  bands: 10,
  bandWidth: 2,
  drop: 0.25,
  innerColor: 0x857451,
  outerColor: 0x465653,
} as const;

/** Total sand border thickness per side, in tiles. */
export const MAP_SAND_BORDER_WIDTH = MAP_SAND_BORDER.bands * MAP_SAND_BORDER.bandWidth;
export const MAP_STONE_BORDER_WIDTH = 1;
export const MAP_BOARD_BORDER_WIDTH = MAP_STONE_BORDER_WIDTH + MAP_SAND_BORDER_WIDTH;
// Sand and path GLBs pack their top face into the same part of the albedo atlas.
export const MAP_TILE_TOP_UV = { min: 8.5 / 512, maxU: 503.5 / 512, maxV: 335.5 / 512 } as const;
export const RAMP_CELL_BORDER_WIDTH = 0.009;

/** Damped floor-tile vibration as each gong ripple passes. */
export const VIBRATION_TILE_SHAKE = {
  amplitude: 0.045,
  durationSec: 0.24,
  oscillations: 2,
  edgeStrength: 0.65,
  echoStrength: 1.25,
} as const;

export const VIBRATION_RIPPLE = {
  echoDelaySec: VIBRATION_PULSE.echoDelaySec,
  travelSec: VIBRATION_PULSE.travelSec,
  startRadius: VIBRATION_PULSE.startRadius,
  echoWidthScale: 1.22,
  echoStrength: 1.3,
  floorClearance: 0.03,
} as const;

/** The bronze disc rides a luminous mechanical piston between gong strikes. */
export const VIBRATION_GONG_MOTION = {
  firstLift: 0.8,
  echoLift: 0.48,
  settleScale: 0.16,
  discThickness: 0.3,
  discTopHeightScale: 2.1,
  piston: {
    beamRadiusRatio: 0.14,
    haloRadiusRatio: 0.31,
    railRadiusRatio: 0.23,
    railThicknessRatio: 0.065,
    collarRadiusRatio: 0.34,
    collarHeight: 0.075,
    metalColor: 0x79756b,
    collarColor: 0x67524a,
    beamColor: 0xa3ff65,
    haloColor: 0x39ff79,
  },
} as const;

export const VIBRATION_LEDGE_FX = {
  climbSecPerTile: 0.28,
  surfaceStrength: 1.4,
  wallShakeRatio: 0.45,
  relay: { climbSec: 0.18, travelSec: 0.42, reach: 1.05, halfWidth: 0.14 },
  sediment: {
    count: 64,
    faceClearance: 0.42,
    gravity: 2.5,
    minSize: 0.012,
    maxSize: 0.035,
    colors: [0xc8ac78, 0xafa28a, 0x63737b, 0xe0c696] as const,
  },
} as const;

/** Damped floor-tile vibration as each gong ripple passes. */
export const VIBRATION_TILE_SHAKE = {
  amplitude: 0.045,
  durationSec: 0.24,
  oscillations: 2,
  edgeStrength: 0.65,
  echoStrength: 1.25,
} as const;

export const VIBRATION_RIPPLE = {
  echoDelaySec: VIBRATION_PULSE.echoDelaySec,
  travelSec: VIBRATION_PULSE.travelSec,
  startRadius: VIBRATION_PULSE.startRadius,
  echoWidthScale: 1.22,
  echoStrength: 1.3,
  floorClearance: 0.03,
} as const;

/** The bronze disc rides a luminous mechanical piston between gong strikes. */
export const VIBRATION_GONG_MOTION = {
  firstLift: 0.8,
  echoLift: 0.48,
  settleScale: 0.16,
  discThickness: 0.3,
  discTopHeightScale: 2.1,
  piston: {
    beamRadiusRatio: 0.14,
    haloRadiusRatio: 0.31,
    railRadiusRatio: 0.23,
    railThicknessRatio: 0.065,
    collarRadiusRatio: 0.34,
    collarHeight: 0.075,
    metalColor: 0x79756b,
    collarColor: 0x67524a,
    beamColor: 0xa3ff65,
    haloColor: 0x39ff79,
  },
} as const;

export const VIBRATION_LEDGE_FX = {
  climbSecPerTile: 0.28,
  surfaceStrength: 1.4,
  wallShakeRatio: 0.45,
  relay: { climbSec: 0.18, travelSec: 0.42, reach: 1.05, halfWidth: 0.14 },
  sediment: {
    count: 64,
    faceClearance: 0.42,
    gravity: 2.5,
    minSize: 0.012,
    maxSize: 0.035,
    colors: [0xc8ac78, 0xafa28a, 0x63737b, 0xe0c696] as const,
  },
} as const;

export const CHAIN_FX_DURATION = 0.15;
export const ARC_SPINE_MOTION = {
  groundOffset: 0.024,
  chargeSegments: 48,
  chargeMargin: 0.068,
  chargeEchoOffset: 0.066,
} as const;

export const ARC_SPINE_TIER_FX = {
  1: {
    idle: { rate: 1.75, phaseStep: 0, pitch: 0.033, roll: 0.015, yaw: 0.014, lift: 0.009 },
    attack: {
      staggerSec: 0, tilt: 0.14, travel: 0.038, recoverySec: 0.26, flash: 1.8,
      gapSec: 0.12, gapHalfWidth: 0.008, chainSec: 0.13, chainHalfWidth: 0.022,
    },
    charge: { width: 0.026, opacity: 0.65, glow: 0.64, echo: false },
    pulses: [{ delaySec: 0, durationSec: 0.24, start: 0.74, end: 1.19, alpha: 0.64 }],
  },
  2: {
    idle: { rate: 2.35, phaseStep: Math.PI, pitch: 0.048, roll: 0.038, yaw: 0.043, lift: 0.015 },
    attack: {
      staggerSec: 0.041, tilt: 0.19, travel: 0.055, recoverySec: 0.33, flash: 2.8,
      gapSec: 0.15, gapHalfWidth: 0.010, chainSec: CHAIN_FX_DURATION, chainHalfWidth: 0.028,
    },
    charge: { width: 0.037, opacity: 0.83, glow: 0.88, echo: false },
    pulses: [{ delaySec: 0, durationSec: 0.29, start: 0.72, end: 1.38, alpha: 0.78 }],
  },
  3: {
    idle: { rate: 3.0, phaseStep: (Math.PI * 2) / 3, pitch: 0.069, roll: 0.061, yaw: 0.084, lift: 0.021 },
    attack: {
      staggerSec: 0.061, tilt: 0.26, travel: 0.082, recoverySec: 0.42, flash: 4.1,
      gapSec: 0.20, gapHalfWidth: 0.014, chainSec: 0.21, chainHalfWidth: 0.038,
    },
    charge: { width: 0.052, opacity: 1.0, glow: 1.34, echo: true },
    pulses: [
      { delaySec: 0, durationSec: 0.36, start: 0.72, end: 1.64, alpha: 0.94 },
      { delaySec: 0.10, durationSec: 0.31, start: 0.82, end: 1.47, alpha: 0.63 },
    ],
  },
} as const;
/** Short persistence between damage ticks keeps a locked beam visually continuous. */
export const TIDEHEART_BEAM_FX_DURATION = 0.14;
export const DAMAGE_POP_DURATION_SEC = 0.65;
/** Floating "+N" shell reward over kill position (HUD layer). */
export const SHELL_EARN_POP_DURATION_SEC = 0.85;
