import { locale } from "./runtime.js";

const exact: Record<string, string> = {
  Targeting: "Alvo", Range: "Alcance", Interval: "Intervalo", "Aura damage": "Dano de aura", "Base damage": "Dano base", "Direct damage": "Dano direto", Damage: "Dano", Chain: "Cadeia", Beams: "Raios", "Primary burn": "Queimadura inicial", "Bubbles / burst": "Bolhas / rajada", "Bubbles / volley": "Bolhas / disparo", "L3 splash": "Dano em área N3", "Slow in aura": "Lentidão na aura", "Armor damage per wave": "Dano à armadura por onda", "Aura damage linger": "Duração do dano da aura", "Blast radius": "Raio da explosão", "Field duration": "Duração do campo", "Citadel leak reduction": "Redução de dano à Cidadela", "Armor reduction in aura": "Redução de armadura na aura", First: "Primeiro", Last: "Último", Strongest: "Mais forte", Weakest: "Mais fraco", Closest: "Mais próximo", "0 · utility / aura": "0 · utilidade / aura", "Hitscan beam — continuous tick damage": "Raio instantâneo — dano contínuo", "Volley — contact projectiles": "Disparo — projéteis de contato",
};
const patterns: readonly [RegExp, string][] = [
  [/^(\d+(?:\.\d+)?) tiles$/, "$1 casas"],
  [/^up to (\d+) enemies · (.+) tile hops$/, "até $1 inimigos · saltos de $2 casas"],
  [/^(.+) every (.+)s for (.+)s$/, "$1 a cada $2 s por $3 s"],
  [/^\+(.+) splash damage$/, "+$1 de dano em área"],
  [/^(.+)% · (.+)× taken$/, "$1% · $2× de dano recebido"],
  [/^(.+) \(pre-armor\)$/, "$1 (antes da armadura)"],
  [/^(.+) every (.+)s$/, "$1 a cada $2 s"],
  [/^Chain: up to (\d+) enemies, hop radius (.+) tiles$/, "Cadeia: até $1 inimigos, raio de salto de $2 casas"],
  [/^Chain falloff: ×(.+) per hop \(floored vs armor\)$/, "Redução da cadeia: ×$1 por salto (dano mínimo contra armadura)"],
  [/^Primary hit burns for (.+) damage every (.+)s for (.+)s$/, "O primeiro golpe queima, causando $1 de dano a cada $2 s por $3 s"],
  [/^(.+) damage per (\d+) hits on the same enemy, with no cap$/, "$1 de dano a cada $2 acertos no mesmo inimigo, sem limite"],
  [/^Burst — (\d+) straight projectiles, (.+)s apart; locked to one path$/, "Rajada — $1 projéteis retos, com intervalo de $2 s; segue uma rota"],
  [/^L3 splash damage: \+(.+)$/, "Dano em área N3: +$1"],
  [/^Slow: (.+)% in aura$/, "Lentidão: $1% na aura"],
  [/^Two waves every (.+)s, dazing enemies from first contact until the echo ends$/, "Duas ondas a cada $1 s, atordoando inimigos do primeiro contato até o fim do eco"],
  [/^Armor damage: (.+) per wave$/, "Dano à armadura: $1 por onda"],
  [/^Aura damage every (.+)s, lingering for (.+)s after leaving$/, "Dano de aura a cada $1 s, persistindo por $2 s após sair"],
  [/^(.+)-tile blast: full damage in center, (.+)% in the rest of the area$/, "Explosão de $1 casas: dano total no centro, $2% no restante da área"],
  [/^(.+)s vortex field suspends enemies already inside or entering$/, "Vórtice de $1 s suspende inimigos dentro dele ou que entrem"],
  [/^Citadel leak reduction: (.+)% \((.+)× damage taken\)$/, "Redução de dano à Cidadela: $1% ($2× dano recebido)"],
  [/^Reduces enemy armor by (.+) in aura$/, "Reduz em $1 a armadura inimiga na aura"],
];
export function localizeDefenseCopy(text: string): string {
  if (locale !== "pt-BR") return text;
  if (exact[text]) return exact[text];
  for (const [pattern, replacement] of patterns) if (pattern.test(text)) return text.replace(pattern, replacement);
  return text;
}
