type Point = readonly [x: number, y: number, z: number];

export type LoreCameraKey = {
  time: number;
  position: Point;
  target: Point;
  fov: number;
  zoom: number;
  roll: number;
};

export const LORE_WAVE_START = 34.2;
export const LORE_SURFACE_START = LORE_WAVE_START + 7.6;
export const LORE_FADE_START = LORE_SURFACE_START + 7.2;
export const LORE_END = LORE_FADE_START + 1.5;
export const LORE_WATER_LEVEL = 22;
export const LORE_ROUTE_START = 10.35;
export const LORE_ROUTE_CELL_DELAY = .18;
export const LORE_BUILD_START = 16.55;
export const LORE_DEFENSE_RISE_SEC = .88;
export const LORE_DEFENSE_DIVE_START = 20.25;

export const LORE_CAPTIONS = [
  { start: 1.5, end: 8.2, text: "A poluição chegou à cidadela. Atrás dos portões, o Coração da Maré mantém vivo o último recife." },
  { start: 9.7, end: 16.5, text: "A maré tóxica expulsou as criaturas das fendas. Agora elas seguem as correntes em busca de água limpa." },
  { start: 16.65, end: 21.1, text: "As defesas sobem. Se os portões cederem, o veneno entra junto com o cardume." },
  { start: LORE_WAVE_START + .6, end: LORE_WAVE_START + 5.6, text: "O Colosso vinha na frente. Atrás dele, vinha o veneno." },
] as const;

// Story beats set the overlay treatment. The camera uses the same rail through every beat.
export const LORE_BEATS = [
  { id: "gates", end: 7.35 },
  { id: "routes", end: 16.5 },
  { id: "defenses", end: LORE_WAVE_START },
  { id: "wave", end: LORE_WAVE_START + 3.5 },
  { id: "battle", end: LORE_SURFACE_START },
  { id: "surface", end: Infinity },
] as const;

// Position and target use tile coordinates, with Y in world units. FOV is in degrees, roll in radians.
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
  { time: LORE_WAVE_START, position: [3.62, 2.19, 11.74], target: [.87, .62, 8.05], fov: 51, zoom: 1.03, roll: .065 },
  { time: LORE_WAVE_START + 1.2, position: [3.6, 2.3, 11.64], target: [1.48, .65, 8.06], fov: 50, zoom: 1.04, roll: .075 },
  { time: LORE_WAVE_START + 2.45, position: [3.45, 2.05, 11.42], target: [2.75, .79, 8.21], fov: 49, zoom: 1.06, roll: .025 },
  { time: LORE_WAVE_START + 3.55, position: [3.94, 2.72, 12.5], target: [3.83, .73, 8.95], fov: 53, zoom: 1, roll: -.035 },
  { time: LORE_WAVE_START + 5.35, position: [5.15, 3.19, 13.76], target: [4.6, .86, 10.2], fov: 56, zoom: .98, roll: -.075 },
  { time: LORE_SURFACE_START, position: [6.72, 4.07, 14.42], target: [5.34, 2.2, 10.75], fov: 55, zoom: 1.03, roll: -.04 },
  { time: LORE_SURFACE_START + 1.4, position: [7, 6.95, 13.01], target: [7.92, 11.8, 5.9], fov: 58, zoom: .97, roll: .055 },
  { time: LORE_SURFACE_START + 2.95, position: [7.21, 13.85, 10.2], target: [9.31, 20.1, -1.4], fov: 57, zoom: .98, roll: .04 },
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
