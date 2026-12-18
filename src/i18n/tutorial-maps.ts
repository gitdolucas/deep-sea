import type { MapDocument } from "../game/map-types.js";
import { locale } from "./runtime.js";

const portuguese: Record<string, { name: string; description: string }> = {
  tutorial_01_first_spark: { name: "Primeira Faísca", description: "Posicione Arc Spine dentro da primeira curva. Seus raios saltam entre Stoneclaws próximos. Construa uma segunda torre e melhore-a antes do enxame final." },
  tutorial_03_bubble_narrows: { name: "Estreito das Bolhas", description: "Posicione a Metralhadora de Bolhas perto da curva compartilhada. Razoreels descem uma rampa da plataforma superior na onda 2. Reforce a curva antes do ataque final liderado por Stoneclaws blindados." },
  tutorial_05_tideheart_reach: { name: "Alcance Tideheart", description: "Construa o Laser Tideheart no pilar dentro da curva longa. Ele acompanha inimigos enquanto descem as plataformas. Reforce as duas rotas antes do Colosso blindado. Melhore as defesas e experimente o Reforço de Defesa na onda 5." },
  tutorial_06_citadel_crossroads: { name: "Encruzilhada da Cidadela", description: "Cubra primeiro os platôs norte e sul e depois fortifique as fossas leste e oeste. Use a Zona de Vibração para manter enxames ao alcance nos pisos e rampas conectados. Espalhe os Lasers Tideheart antes da chegada dos Colossos finais." },
};

export function localizeTutorialMap(document: MapDocument): MapDocument {
  const copy = locale === "pt-BR" ? portuguese[document.id] : undefined;
  return copy ? { ...document, ...copy } : document;
}
