import { localizeTutorialMap } from "../i18n/tutorial-maps.js";
import type { MapDocument } from "../game/map-types.js";
import type { LevelEntry } from "./levels.js";

// Development preview for the original GameApp lessons and map fixtures.
const maps = import.meta.glob<MapDocument>(
  [
    "../../tutorial/01-first-spark.json",
    "../../tutorial/03-bubble-narrows.json",
    "../../tutorial/05-tideheart-reach.json",
    "../../tutorial/06-citadel-crossroads.json",
  ],
  { eager: true, import: "default" },
);

export function legacyTutorialLevels(): readonly (LevelEntry & {
  number: string;
})[] {
  return Object.entries(maps)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([path, document]) => {
      const filename = path.slice(path.lastIndexOf("/") + 1);
      const localized = localizeTutorialMap(document);
      return {
        id: localized.id,
        name: localized.name,
        document: localized,
        number: filename.slice(0, 2),
      };
    });
}
