import type { MapDocument } from "../game/map-types.js";

export type LevelEntry = {
  id: string;
  name: string;
  document: MapDocument;
};

const maps = import.meta.glob<MapDocument>("../../data/campaign/map-[0-9][0-9]-*.json", {
  eager: true,
  import: "default",
});

/** The numbered gauntlet shown on the home trail after the tutorial. */
export const LEVELS: readonly LevelEntry[] = Object.entries(maps)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([, document]) => ({ id: document.id, name: document.name, document }));
