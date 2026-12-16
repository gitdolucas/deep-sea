type Point = readonly [x: number, y: number, z: number];

export type LoreCameraKey = {
  time: number;
  position: Point;
  target: Point;
  fov: number;
  zoom: number;
  roll: number;
  shotZoom?: number;
};

export const LORE_WAVE_START = 34.2;
export const LORE_EEL_FOLLOW_START = LORE_WAVE_START + 9.8;
export const LORE_FREEZE_CUE = { time: LORE_WAVE_START + 10.57, center: [4, 8] } as const;
export const LORE_BATTLE_OVERVIEW_START = LORE_FREEZE_CUE.time + 4.0;
export const LORE_DIZZY_ZOOM_START = LORE_FREEZE_CUE.time + 4.83;
export const LORE_DIZZY_ZOOM_END = LORE_DIZZY_ZOOM_START + .95;
export const LORE_SURFACE_START = LORE_DIZZY_ZOOM_END + .2;
export const LORE_FADE_START = LORE_SURFACE_START + 7.2;
export const LORE_END = LORE_FADE_START + 1.5;
export const LORE_WATER_LEVEL = 22;
export const LORE_ROUTE_START = 10.35;
export const LORE_ROUTE_CELL_DELAY = .18;
export const LORE_BUILD_START = 16.55;
export const LORE_DEFENSE_RISE_SEC = .88;
export const LORE_DEFENSE_DIVE_START = 20.25;

// Spoken word intervals in milliseconds from the beginning of each cropped clip.
export const LORE_INTERTITLES = [
  {
    time: 0,
    clip: "01-gates.mp3",
    text: "The poison from the surface reached our gates. Behind them, the Tideheart keeps the last reef alive.",
    words: [
      [10, 210], [210, 710], [710, 890], [890, 1050], [1050, 1610], [1730, 2110],
      [2110, 2270], [2270, 2730], [3590, 4010], [4010, 4270], [4590, 4770], [4770, 5470],
      [5470, 5750], [5750, 5970], [5970, 6430], [6450, 6790], [6830, 7470],
    ],
  },
  {
    time: 9.7,
    clip: "02-routes.mp3",
    text: "The toxic tide swept through the fissures. Driven from their homes, the creatures followed the current to our clean waters.",
    words: [
      [90, 250], [250, 810], [810, 1330], [1410, 1850], [1850, 2030], [2030, 2170],
      [2170, 2710], [3270, 3670], [3670, 3850], [3850, 4050], [4050, 4550], [4850, 5010],
      [5010, 5530], [5550, 5930], [5930, 6050], [6050, 6490], [6490, 6730], [6890, 7150],
      [7190, 7570], [7570, 8110],
    ],
  },
  {
    time: LORE_BUILD_START,
    clip: "03-defenses.mp3",
    text: "We raised five towers between the swarm and the citadel. If the gates give way, the poison reaches the Tideheart.",
    words: [
      [130, 330], [330, 790], [830, 1250], [1250, 1790], [1790, 2130], [2130, 2290],
      [2290, 2810], [2850, 2970], [2970, 3090], [3090, 3670], [4130, 4250], [4250, 4370],
      [4370, 4690], [4690, 4950], [4950, 5290], [5590, 5810], [5830, 6350], [6410, 6810],
      [6810, 6930], [6930, 7590],
    ],
  },
  {
    time: LORE_WAVE_START + .6,
    clip: "04-colossus.mp3",
    text: "The Colossus led the charge. Behind it, the water seethed with teeth.",
    words: [
      [130, 270], [270, 1030], [1070, 1330], [1330, 1470], [1470, 2010], [2510, 2970],
      [2970, 3150], [3430, 3590], [3590, 4050], [4150, 4690], [4690, 4950], [4970, 5410],
    ],
  },
  {
    time: LORE_END,
    clip: "05-surface.mp3",
    text: "From the surface, the sea looks untouched. Down here, the Tideheart still beats. Keep it beating.",
    words: [
      [150, 310], [310, 470], [470, 1030], [1370, 1550], [1550, 1870], [1870, 2230],
      [2290, 3030], [3530, 3830], [3830, 4230], [4590, 4790], [4790, 5470], [5550, 5990],
      [5990, 6430], [7050, 7390], [7390, 7550], [7550, 8010],
    ],
  },
] as const;

// Story beats set the overlay treatment. The camera uses the same rail through every beat.
export const LORE_BEATS = [
  { id: "gates", end: 7.35 },
  { id: "routes", end: 16.5 },
  { id: "defenses", end: LORE_WAVE_START },
  { id: "wave", end: LORE_FREEZE_CUE.time },
  { id: "battle", end: LORE_SURFACE_START },
  { id: "surface", end: Infinity },
] as const;

// Position and target use tile coordinates, with Y in world units. FOV is in degrees, roll in radians.
const RIGHT_FLANK_WIDE = { position: [11.05, 15.7, 16.2], target: [6.99, .45, 11.55], fov: 62, zoom: .89, roll: -.035 } as const;
const COLOSSUS_WIDE = { ...RIGHT_FLANK_WIDE, target: [7.2, 1.35, 10.7], shotZoom: 1.19 } as const;

export const LORE_CAMERA_KEYS: readonly LoreCameraKey[] = [
  { time: 0, position: [5.45, 1.05, 9.4], target: [6, .62, 17], fov: 42, zoom: .96, roll: 0 },
  { time: 3.05, position: [5.64, .89, 12.4], target: [6, .63, 17], fov: 40, zoom: 1.03, roll: .025 },
  { time: 5.65, position: [5.96, 1.22, 14.73], target: [6, .52, 17], fov: 39, zoom: 1.05, roll: 0 },
  { time: 7.05, position: [6.34, 2.85, 16.55], target: [5.6, .4, 16.85], fov: 44, zoom: 1, roll: -.07 },
  { time: 8.6, position: [7.52, 7.65, 18.4], target: [6, .15, 15.6], fov: 51, zoom: .95, roll: -.11 },
  { time: 10.9, position: [7.12, 14.7, 18.45], target: [6, .12, 12.2], fov: 54, zoom: .92, roll: -.065 },
  { time: 14.05, position: [6.25, 18.7, 17.1], target: [6, .12, 12.75], fov: 55, zoom: .95, roll: 0 },
  // Give all five defenses time to rise in the overhead frame.
  { time: 16.3, position: [6.48, 13.6, 14.4], target: [6.53, .3, 13.02], fov: 55, zoom: .95, roll: -.025 },
  { time: 18.3, position: [6.53, 11.9, 13.91], target: [6.54, .34, 13.08], fov: 55, zoom: .95, roll: 0 },
  { time: LORE_DEFENSE_DIVE_START, position: [6.73, 11.85, 13.77], target: [6.63, .38, 13.01], fov: 54, zoom: .95, roll: .025 },
  // Sweep in from the right, then stay low between the towers.
  { time: 21.55, position: [9.58, 8.25, 11.4], target: [8.65, .38, 11.2], fov: 55, zoom: .98, roll: .105 },
  { time: 22.8, position: [11.1, 3.4, 9.05], target: [9.2, .55, 10.15], fov: 56, zoom: 1, roll: .13 },
  { time: 23.65, position: [10.46, 1.81, 9.28], target: [9.03, .56, 10.01], fov: 53, zoom: 1.04, roll: .07 },
  { time: 24.65, position: [11.15, 1.56, 10.24], target: [9.68, .49, 11.47], fov: 55, zoom: 1, roll: -.035 },
  { time: 25.65, position: [11.18, 1.54, 11.74], target: [10.02, .61, 12.04], fov: 55, zoom: 1.02, roll: -.08 },
  { time: 26.72, position: [10.12, 1.7, 13.02], target: [8.7, .65, 14.06], fov: 58, zoom: .97, roll: -.09 },
  { time: 27.82, position: [8.22, 1.74, 13.96], target: [7.05, .85, 15.02], fov: 55, zoom: 1.03, roll: -.055 },
  { time: 28.92, position: [6.89, 1.64, 14.06], target: [5.68, .69, 14.14], fov: 56, zoom: 1.01, roll: .075 },
  { time: 29.93, position: [6.05, 1.53, 14.29], target: [5.01, .62, 14.04], fov: 53, zoom: 1.04, roll: .055 },
  { time: 31.04, position: [5.15, 1.63, 13.47], target: [3.75, .58, 12.23], fov: 56, zoom: .98, roll: -.015 },
  { time: 32.2, position: [4.24, 1.81, 12.67], target: [3.03, .66, 12.01], fov: 53, zoom: 1.03, roll: -.045 },
  { time: 33.53, position: [3.73, 2.04, 11.95], target: [1.47, .65, 8.75], fov: 52, zoom: 1.01, roll: .035 },
  // Hold the mouth through the authored 4.5 s emergence before tracking the front line.
  { time: LORE_WAVE_START, position: [3.62, 2.19, 11.74], target: [.37, .52, 8.02], fov: 52, zoom: 1, roll: .055 },
  { time: LORE_WAVE_START + 1.55, position: [2.46, 1.95, 10.92], target: [.25, .38, 8.06], fov: 51, zoom: 1.02, roll: .05 },
  { time: LORE_WAVE_START + 3.1, position: [2.1, 1.85, 10.54], target: [.25, .66, 8.14], fov: 52, zoom: 1.03, roll: .02 },
  { time: LORE_WAVE_START + 4.55, position: [2.05, 2.08, 10.76], target: [.7, .83, 8.07], fov: 54, zoom: 1, roll: -.02 },
  // Drop to the lip for the Stoneclaw, then widen and tilt up to follow the Razoreel.
  { time: LORE_WAVE_START + 5.15, position: [1.22, 1.17, 9.77], target: [.16, .31, 8.05], fov: 48, zoom: 1.06, roll: -.04 },
  { time: LORE_WAVE_START + 6.14, position: [1.02, 1.09, 9.65], target: [.30, .39, 8.10], fov: 47, zoom: 1.08, roll: -.025 },
  { time: LORE_WAVE_START + 6.72, position: [.79, 1.33, 9.68], target: [.09, .49, 8.05], fov: 51, zoom: 1.01, roll: .015 },
  { time: LORE_WAVE_START + 8.05, position: [.12, 1.54, 9.84], target: [.10, .74, 8.08], fov: 55, zoom: 1.01, roll: .025 },
  { time: LORE_WAVE_START + 9.15, position: [-.26, 1.47, 9.87], target: [-.43, .68, 8.1], fov: 50, zoom: 1.02, roll: .015 },
  // Track the Razoreel across the left lane and keep its frost impact in the foreground.
  { time: LORE_EEL_FOLLOW_START, position: [.42, 1.52, 10.05], target: [.46, .57, 8.04], fov: 51, zoom: 1.02, roll: .015 },
  { time: LORE_FREEZE_CUE.time, position: [3.55, 1.72, 10.24], target: [2.80, .60, 8.12], fov: 54, zoom: .99, roll: -.04 },
  { time: LORE_FREEZE_CUE.time + .6, position: [4.03, 2.10, 10.75], target: [2.82, .60, 8.14], fov: 56, zoom: .98, roll: -.02 },
  // Pick up the Colossus as it slides past the frozen eel, then open onto the two routes.
  { time: LORE_FREEZE_CUE.time + 1.25, position: [4.55, 3.25, 11.35], target: [3.27, .65, 8.60], fov: 59, zoom: .95, roll: .025 },
  { time: LORE_FREEZE_CUE.time + 2.05, position: [5.43, 6.05, 12.67], target: [4.35, .62, 9.53], fov: 61, zoom: .92, roll: .035 },
  { time: LORE_FREEZE_CUE.time + 2.72, position: [5.94, 8.25, 13.36], target: [4.66, .66, 9.67], fov: 60, zoom: .95, roll: .025 },
  { time: LORE_FREEZE_CUE.time + 3.38, position: [6.46, 10.20, 14.08], target: [4.8, .73, 9.82], fov: 61, zoom: .93, roll: .02 },
  { time: LORE_BATTLE_OVERVIEW_START, position: [8.13, 13.10, 15.59], target: [6.95, .48, 10.70], fov: 67, zoom: .88, roll: .015 },
  { time: LORE_DIZZY_ZOOM_START, ...RIGHT_FLANK_WIDE },
  { time: LORE_DIZZY_ZOOM_END, ...COLOSSUS_WIDE },
  { time: LORE_SURFACE_START, ...COLOSSUS_WIDE },
  { time: LORE_SURFACE_START + 1.4, position: [10.04, 17.3, 13.1], target: [8.7, 15.6, 4.8], fov: 59, zoom: .94, roll: .025 },
  { time: LORE_SURFACE_START + 2.95, position: [8.7, 19.4, 10.05], target: [10.45, 23.8, -1.85], fov: 57, zoom: .97, roll: .04 },
  { time: LORE_SURFACE_START + 4.7, position: [7.58, 22.28, 7.65], target: [9.34, 24.21, -4.2], fov: 54, zoom: .99, roll: -.02 },
  { time: LORE_SURFACE_START + 6.42, position: [7.82, 24.41, 5.65], target: [10.4, 27.1, -9.5], fov: 52, zoom: 1.04, roll: 0 },
  { time: LORE_END, position: [8.3, 25.07, 3.85], target: [10.8, 27.5, -10.4], fov: 51, zoom: 1.08, roll: 0 },
];

export const LORE_DEFENSE_CUES = [
  { id: "promo-cannon", start: LORE_BUILD_START },
  { id: "promo-arc", start: LORE_BUILD_START + .38 },
  { id: "promo-laser", start: LORE_BUILD_START + .76 },
  { id: "promo-vibration", start: LORE_BUILD_START + 1.14 },
  { id: "promo-bubble", start: LORE_BUILD_START + 1.52 },
] as const;
