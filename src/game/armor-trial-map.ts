import armorTrial from "../../data/maps/map-00-armor-trial.json" with { type: "json" };
import type { MapDocument } from "./map-types.js";

export const ARMOR_TRIAL_MAP = armorTrial as unknown as MapDocument;
