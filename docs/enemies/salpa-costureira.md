# Salpa Costureira

- **Tipo** · Inimigo de suporte e cura
- **Status** · Proposta de design. Valores iniciais para protótipo.

Salpa translúcida corrompida pelo Murk. Segue o cardume e fecha feridas de outro inimigo com um fio bioluminescente. Quando a Salpa aparece atrás de uma linha de Stoneclaws, o jogador pode concentrar dano na frente e arriscar a cura ou ajustar a prioridade das torres para derrubar o suporte.

## Atributos

| Parâmetro | Valor inicial |
| --- | --- |
| HP base / HP ao surgir | 18 / 54 com multiplicador de onda de 1× |
| Velocidade base | 1,6 casa/s |
| Dano à Cidadela | 3 na versão padrão |
| Armadura padrão | 0 |
| Alcance do fio | 2 casas |
| Preparação | 0,75 s |
| Cura | 8 HP por pulso, até 3 pulsos com intervalo de 0,5 s |
| Intervalo entre fios | 2 s após o fim ou rompimento do fio |

## Comportamento

1. A Salpa escolhe um aliado ferido de outra espécie na mesma rota e dentro do alcance. Prioriza a maior fração de HP perdido. Em empate, escolhe o mais próximo. Cada aliado recebe até um fio por vez.
2. O fio aparece durante a preparação. Se a dupla continua dentro do alcance ao fim de **0,75 s**, sai o primeiro pulso. Os próximos pulsos chegam a cada **0,5 s**. Cada pulso restaura HP do corpo até o máximo do aliado. Os dois seguem pela rota durante a cura.
3. O fio termina após o terceiro pulso, quando o aliado recupera todo o HP ou quando um dos dois morre ou sai do alcance. Freeze e o levantamento do Pressure Nautilus interrompem o fio quando atingem a Salpa. Depois de **2 s**, uma Salpa viva pode procurar outro alvo.

## Leitura no tabuleiro

- Corpo translúcido em forma de barril e três bolsas luminosas fáceis de ver de cima. O fio pisca entre a Salpa e o alvo enquanto prepara a cura.
- Cada pulso viaja pelo fio e acende a barra de HP do aliado. Quando o fio se rompe, as duas pontas se retraem em direção aos corpos.

## Teste de jogo

- Introduza uma Salpa atrás de dois Stoneclaws. Mostre o primeiro fio com espaço para o jogador reagir. Compare mirar no primeiro inimigo com mirar no último usando Tideheart Laser enquanto ambos estiverem ao alcance.
- Confira que a cura para no HP máximo e atua só na barra do corpo. Mate a Salpa durante a preparação e confirme que o primeiro pulso é cancelado.
- Use a [Maré de Retorno](../spells/mare-de-retorno.md) só sobre a Salpa quando ela estiver atrás do alvo. Separe a dupla além de 2 casas e confira o rompimento do fio. Abata a Salpa à frente de outro grupo para plantar um pólipo do [Jardim de Pólipos](../defenses/jardim-de-polipos.md).

[Atributos dos inimigos](../../src/game/enemy-stats.ts) · [Prioridade das torres](../combat.md#1-targeting)
