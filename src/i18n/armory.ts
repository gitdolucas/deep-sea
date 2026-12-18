import { ARMORY_CARD_PERK as englishPerks, ARMORY_DISPLAY_NAME as englishNames, ARMORY_ROLE_TAGS as englishTags } from "../game/defense-armory-meta.js";
import type { DefenseTypeKey } from "../game/types.js";
import { locale } from "./runtime.js";

const names: Record<DefenseTypeKey, string> = { arc_spine: "Arc Spine", tideheart_laser: "Laser Tideheart", bubble_shotgun: "Metralhadora de Bolhas", vibration_zone: "Zona de Vibração", current_cannon: "Nautilus de Pressão", ink_veil: "Véu de Tinta" };
const perks: Record<DefenseTypeKey, string> = { arc_spine: "Raios em cadeia atingem alvos próximos", tideheart_laser: "Dano contínuo por raio", bubble_shotgun: "Rajada de bolhas de curto alcance", vibration_zone: "Reduz velocidade, atordoa e danifica armaduras periodicamente", current_cannon: "Ergue inimigos ao redor do impacto", ink_veil: "Aura reduz dano à Cidadela" };
const tags: Record<DefenseTypeKey, readonly string[]> = { arc_spine: ["Dano em cadeia", "Vários alvos"], tideheart_laser: ["Dano contínuo", "Foco"], bubble_shotgun: ["Dano em rajada", "Curto alcance"], vibration_zone: ["Aura de lentidão", "Pulsos de atordoamento"], current_cannon: ["Controle de grupo", "Atordoamento em área"], ink_veil: ["Suporte", "Reduz dano à Cidadela"] };
export const ARMORY_DISPLAY_NAME = locale === "pt-BR" ? names : englishNames;
export const ARMORY_CARD_PERK = locale === "pt-BR" ? perks : englishPerks;
export const ARMORY_ROLE_TAGS = locale === "pt-BR" ? tags : englishTags;
