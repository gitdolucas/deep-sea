# Tripulação zumbi · Deep Abyss V2 realista

[**Abrir as sete fichas ilustradas em PDF**](../../../output/pdf/tripulacao-zumbi-v2.pdf)

O Capitão ocupa o retrato individual. As fichas 02 a 07 seguem a arte da tripulação da esquerda para a direita. Cada ficha abre com a arte de referência. A prancha A mostra a pose T frontal, os objetos de mão separados e o inventário. A prancha B reúne oito vistas sem os objetos de mão.

| Ficha | Modelo | Função | PV | Marcha | Dano máximo à Cidadela | Modelagem |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 01 | [Capitão Abissal](capitao-abissal.md) | Chefe de escolta | 900 | 0,65× | 9 | [Inventário e vistas](capitao-abissal.md#referências-de-modelagem) · [PDF 2–3](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=2) |
| 02 | [Corsário](corsario.md) | Corredor de vanguarda | 72 | 1,45× | 3 | [Inventário e vistas](corsario.md#referências-de-modelagem) · [PDF 5–6](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=5) |
| 03 | [Canhoneiro](canhoneiro.md) | Artilharia de cerco | 324 | 0,70× | 6 | [Inventário e vistas](canhoneiro.md#referências-de-modelagem) · [PDF 8–9](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=8) |
| 04 | [Imediata](imediata.md) | Atiradora de precisão | 144 | 1,05× | 4 | [Inventário e vistas](imediata.md#referências-de-modelagem) · [PDF 11–12](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=11) |
| 05 | [Cozinheiro](cozinheiro.md) | Suporte de cura | 180 | 0,85× | 3 | [Inventário e vistas](cozinheiro.md#referências-de-modelagem) · [PDF 14–15](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=14) |
| 06 | [Arpoeiro](arpoeiro.md) | Caçador de longo alcance | 108 | 0,95× | 5 | [Inventário e vistas](arpoeiro.md#referências-de-modelagem) · [PDF 17–18](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=17) |
| 07 | [Contramestre](contramestre.md) | Guarda de linha | 360 | 0,60× | 6 | [Inventário e vistas](contramestre.md#referências-de-modelagem) · [PDF 20–21](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=20) |

Direita e esquerda seguem o ponto de vista do personagem. Para definir assimetrias e apoios, use a vista frontal e a descrição da ficha. As laterais e as costas são interpretações artísticas. A escala dos objetos isolados foi ajustada para caber na prancha.

## Como ler os valores

Estas fichas propõem modelos, animações e mecânicas para prototipagem. O [roadmap da V2](https://github.com/gitdolucas/deep-sea/blob/9d485c7d9854fbb95a0a338d144ef54614cd6cc5/docs/realistic-roadmap.md) já prevê o Corsário e o Capitão. Os outros cinco nomes são de trabalho. As fichas do [Corsário clássico](../skeleton-corsair.md) e do [Capitão clássico](../abyssal-captain.md) continuam descrevendo os modelos e atributos existentes.

- **PV** correspondem ao corpo no início da rota, sem armadura ou modificadores de onda. O ponto de partida foi o Stoneclaw padrão de 36 PV e 3 de dano na [tabela de referência](https://github.com/gitdolucas/deep-sea/blob/9d485c7d9854fbb95a0a338d144ef54614cd6cc5/src/game/enemy-stats.ts). O Corsário foi redesenhado para abrir a onda. O Capitão conserva os 900 PV e 9 de dano clássicos.
- **Marcha** usa como unidade a velocidade de um Stoneclaw na mesma trajetória, antes de bônus ou controle. O Corsário anda 45% mais rápido. A simulação controla o deslocamento. A duração da passada acompanha a distância percorrida.
- **Dano máximo** soma tiro e contato. Ao fim da rota, aplicar o saldo previsto uma única vez e retirar a unidade. Uma mira interrompida não gera disparo. Um ataque já resolvido permanece contabilizado.
- **Alcance** entre atores é a distância horizontal entre pivôs, em casas. Para disparos contra a Cidadela, medir o trajeto restante até o ponto de contato. Em empate, escolher o menor ID de surgimento. Ao morrer, cancelar ações pendentes. Bônus iguais não se acumulam.

## Entrega 3D proposta

1. **Escala e vistas.** Usar metros no arquivo de autoria, com pivô no solo entre os apoios e frente em `+Z`. Medir em pé sem chapéu, cabelo ou arma. Produzir frente, perfil, costas e vista superior. Definir a escala coletiva no tabuleiro com a câmera da horda. Preservar as proporções entre personagens.
2. **Superfícies.** Preparar arquivo Blender editável e GLB com cor base, normal, oclusão, rugosidade, metalicidade e máscara de emissão. Concentrar o brilho nos olhos e no lampião. Distinguir os zumbis por postura e equipamento mesmo em escala de cinza. Manter o broche em espiral como insígnia da tripulação.
3. **Movimento.** Compartilhar o esqueleto bípede e acrescentar controles por acessório. Prever `Spawn`, `Idle`, `Walk`, `Hit`, `Ability` e `Death`. Sincronizar os eventos de combate com os tempos da ficha. Nas rampas, ajustar os apoios à superfície. Na morte, separar a duração visual da retirada do alvo da simulação.
4. **Detalhe e custo.** Os três orçamentos por personagem incluem armas e roupa. São metas em milhares de triângulos, sem medição de GLB. No nível médio, simplificar cordas, adornos e dobras. No distante, manter o perfil da arma, cabeça e gesto de preparação. Reservar emissão intensa para sinais de combate.

## Validação conjunta

No Drowned Terrace, começar com sete unidades, uma por modelo. Conferir o apoio na rampa norte e a leitura dos avisos na curva e junto à muralha. Depois misturar os sete a uma onda com 200 atores. Comparar a mesma partida com efeitos ligados e desligados. Vida, disparos, mortes e dano à Cidadela devem coincidir. Medir tempo de quadro e chamadas de desenho antes de aprovar os níveis de detalhe.

O registro de [fichas ativas](../../technical-sheet-maintenance.md) permanece inalterado até a implementação.
