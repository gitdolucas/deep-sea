import { tr } from "../i18n/runtime.js";
/**
 * Short tactical hints for the mission HUD (see docs/combat.md, enemy pages).
 * Shown in rotation at the bottom of the play screen.
 */
export const GAMEPLAY_TIPS: readonly string[] = [
  tr("Armor reduces each hit: damage is max(1, base − armor), so chip damage always lands.", "A armadura reduz cada golpe: dano é máx(1, base − armadura), então sempre há dano mínimo."),
  tr("Arc Spine: chain lightning jumps to nearby foes—bunch enemies inside the chain ring for extra hops.", "Arc Spine: raios saltam entre inimigos próximos. Agrupe-os dentro do alcance para atingir mais alvos."),
  tr("Arc Spine chain damage falls off each hop, but every hit still respects the same armor rule.", "O dano de Arc Spine diminui a cada salto, mas cada golpe segue a mesma regra de armadura."),
  tr("Tideheart Laser: steady beam damage—strong when a target stays in the beam on long path segments.", "Laser Tideheart: dano contínuo, forte quando o alvo permanece no raio em trechos longos."),
  tr("Bubble Machine Gun: a burst sweeps along one route; watch for L3 splash on contact.", "Metralhadora de Bolhas: uma rajada varre uma rota; no nível 3, causa dano em área no contato."),
  tr("Vibration Zone: slows enemies and stuns them with two periodic ripples—great setup for chains and beams.", "Zona de Vibração: reduz a velocidade e atordoa inimigos com dois pulsos periódicos, preparando-os para raios."),
  tr("Stoneclaw: light armor and slow pace—efficient feeds are chain hits and sustained chip.", "Stoneclaw: armadura leve e movimento lento; use ataques em cadeia e dano contínuo."),
  tr("Razoreel: faster than Stoneclaw—layer slows or early damage so they do not stack on the citadel.", "Razoreel: mais veloz que Stoneclaw. Combine lentidão e dano antecipado para impedir que se acumulem na Cidadela."),
  tr("Abyssal Colossus has heavy armor. Focus your strongest hits on it.", "O Colosso Abissal tem armadura pesada. Concentre seus ataques mais fortes nele."),
  tr("Kills drop shells; spend in prep so defenses are in place before the next wave.", "Inimigos derrotados deixam conchas. Gaste-as na preparação antes da próxima onda."),
  tr("Send wave only during prep—use the downtime to preview range rings and place carefully.", "Envie ondas apenas durante a preparação. Aproveite a pausa para conferir alcances e posicionar defesas."),
  tr("Hover a placed tower for full stats: range, cadence, armor math, and signature mechanics.", "Passe o cursor sobre uma torre para ver alcance, cadência, armadura e mecânicas."),
];
