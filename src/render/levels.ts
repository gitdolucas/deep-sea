import { localizeCampaignMap } from "../i18n/campaign-maps.js";
import { tr } from "../i18n/runtime.js";
import type { MapDifficulty, MapDocument } from "../game/map-types.js";

export type LevelEntry = {
  id: string;
  name: string;
  document: MapDocument;
};

const nightmareMaps = import.meta.glob<MapDocument>("../../data/campaign/map-[0-9][0-9]-*.json", {
  eager: true,
  import: "default",
});
const normalMaps = import.meta.glob<MapDocument>("../../data/campaign/normal/map-[0-9][0-9]-*.json", {
  eager: true,
  import: "default",
});
const hardMaps = import.meta.glob<MapDocument>("../../data/campaign/hard/map-[0-9][0-9]-*.json", {
  eager: true,
  import: "default",
});

function orderedLevels(maps: Record<string, MapDocument>, difficulty: MapDifficulty): readonly LevelEntry[] {
  return Object.entries(maps)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, document]) => {
      const localized = localizeCampaignMap(document, difficulty);
      return { id: localized.id, name: localized.name, document: localized };
    });
}

export const NORMAL_LEVELS = orderedLevels(normalMaps, "normal");
export const HARD_LEVELS = orderedLevels(hardMaps, "hard");
export const NIGHTMARE_LEVELS = orderedLevels(nightmareMaps, "nightmare");

type Campaign = {
  difficulty: MapDifficulty;
  label: string;
  href: string;
  levels: readonly LevelEntry[];
  sequential: boolean;
  zones?: number;
};

const normalCampaign: Campaign = {
  difficulty: "normal",
  label: "Normal",
  href: "/play",
  levels: NORMAL_LEVELS,
  sequential: true,
  zones: 3,
};

export const CAMPAIGNS: readonly Campaign[] = [
  normalCampaign,
  {
    difficulty: "hard",
    label: tr("Hard", "Difícil"),
    href: "/play?difficulty=hard",
    levels: HARD_LEVELS,
    sequential: true,
    zones: 3,
  },
  {
    difficulty: "nightmare",
    label: tr("Nightmare", "Pesadelo"),
    href: "/play?difficulty=nightmare",
    levels: NIGHTMARE_LEVELS,
    sequential: false,
  },
];

export function campaignForDifficulty(difficulty: string | null): Campaign {
  return CAMPAIGNS.find((campaign) => campaign.difficulty === difficulty) ?? normalCampaign;
}
