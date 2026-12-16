import siegeMeridian from "../../data/maps/map-04-siege-meridian.json" with { type: "json" };
import type { MapDocument, WaveGroupDefinition } from "../game/map-types.js";
import type { DefenseSnapshot } from "../game/types.js";

const map = siegeMeridian as unknown as MapDocument;
const approachPaths = map.paths.map((path) => ({
  id: `${path.id}_approach`,
  waypoints: path.waypoints.slice(1),
}));
const [left, right] = approachPaths.map((path) => path.id);

const defenses: readonly DefenseSnapshot[] = [
  { id: "promo-arc", type: "arc_spine", level: 3, position: [3, 12], targetMode: "first" },
  { id: "promo-cannon", type: "current_cannon", level: 3, position: [5, 14], targetMode: "first" },
  { id: "promo-vibration", type: "vibration_zone", level: 2, position: [9, 10], targetMode: "first" },
  { id: "promo-bubble", type: "bubble_shotgun", level: 3, position: [10, 12], targetMode: "first" },
  { id: "promo-laser", type: "tideheart_laser", level: 3, position: [7, 15], targetMode: "strongest" },
];

const groups: readonly WaveGroupDefinition[] = [
  { enemyType: "stoneclaw", pathId: left, spawnId: left, count: 20, delay: 0, interval: 0.36, hpMultiplier: 1.25, speedMultiplier: 1.15 },
  { enemyType: "stoneclaw", pathId: right, spawnId: right, count: 22, delay: 0.15, interval: 0.34, hpMultiplier: 1.22, speedMultiplier: 1.22 },
  { enemyType: "razoreel", pathId: right, spawnId: right, count: 4, delay: 1.7, interval: 1.1, hpMultiplier: 1.1, speedMultiplier: 1.75 },
  { enemyType: "razoreel", pathId: left, spawnId: left, count: 3, delay: 4.4, interval: 1.2, hpMultiplier: 1.1, speedMultiplier: 1.65 },
  { enemyType: "abyssal_colossus", pathId: left, spawnId: left, count: 1, delay: 5.2, interval: 1, hpMultiplier: 1.155, speedMultiplier: 3.1 },
];

/** Capture-only staging, using the campaign board and the normal combat simulation. */
export const PROMO_MAP: MapDocument = {
  ...map,
  id: "siege_meridian_promo",
  castle: { ...map.castle, hp: 183 },
  paths: [...map.paths, ...approachPaths],
  spawnPoints: approachPaths.map((path) => ({
    id: path.id,
    position: path.waypoints[0]!,
    pathIds: [path.id],
  })),
  decorations: map.decorations.filter(({ position: [x, , z] }) =>
    !defenses.some(({ position }) => position[0] === Math.round(x) && position[1] === Math.round(z)),
  ),
  defenses,
  waves: [{ wave: 1, prepTime: 0, isBoss: true, groups }],
};
