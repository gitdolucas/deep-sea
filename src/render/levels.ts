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

function orderedLevels(maps: Record<string, MapDocument>): readonly LevelEntry[] {
  return Object.entries(maps)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, document]) => ({ id: document.id, name: document.name, document }));
}

export const NORMAL_LEVELS = orderedLevels(normalMaps);
export const HARD_LEVELS = orderedLevels(hardMaps);
export const NIGHTMARE_LEVELS = orderedLevels(nightmareMaps);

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
    label: "Hard",
    href: "/play?difficulty=hard",
    levels: HARD_LEVELS,
    sequential: true,
    zones: 3,
  },
  {
    difficulty: "nightmare",
    label: "Nightmare",
    href: "/play?difficulty=nightmare",
    levels: NIGHTMARE_LEVELS,
    sequential: false,
  },
];

export function campaignForDifficulty(difficulty: string | null): Campaign {
  return CAMPAIGNS.find((campaign) => campaign.difficulty === difficulty) ?? normalCampaign;
}
