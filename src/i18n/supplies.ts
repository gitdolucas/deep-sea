import { SUPPLY_CARDS, type SupplyCardId } from "../game/supply-cards.js";
import { tr } from "./runtime.js";

const names: Record<SupplyCardId, string> = { citadelRepair: "Reparo da Cidadela", armorBreak: "Quebra de Armadura", freeze: "Congelamento", defenseBoost: "Reforço de Defesa" };
const descriptions: Record<SupplyCardId, string> = {
  citadelRepair: "Restaura até 5 de vida da Cidadela.",
  armorBreak: "Remove a armadura inimiga em um raio de 2 casas.",
  freeze: "Congela inimigos em um raio de 2 casas por 3 s. O gelo reduz a velocidade de novos inimigos em 50%.",
  defenseBoost: "Aumenta em um nível as defesas em um raio de 2 casas, até o nível 3.",
};
export const supplyName = (id: SupplyCardId): string => tr(SUPPLY_CARDS[id].name, names[id]);
export const supplyDescription = (id: SupplyCardId): string => tr(SUPPLY_CARDS[id].description, descriptions[id]);
