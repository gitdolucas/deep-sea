# Razor Eel e Bubble Machine Gun

Rode `npm run dev` e abra `/stoneclaw-horde.html` em **Combate**. A demo usa o Drowned Terrace da campanha normal com semente 42. Os ajustes ficam restritos à demo v2.

| Câmera | O que observar |
|---|---|
| Impacto | Martelo da [Vibration Zone](vibration-zone.md), deformação do leito e eco |
| Torres | Bubble Machine Gun em (8, 3) e [Arc Spine](arc-spine.md) em (9, 3) |
| Razor Eel | Ondulação, inclinação e curvas em uma enguia viva, inclusive durante a pausa de spawn |
| Bolhas | Saída para baixo, perda de velocidade e impactos na subida |
| Sucção | Turbina traseira e movimento da água depois de cada giro |
| Superfície | Coluna de água inteira e ondas onde as bolhas perdidas estouram |
| Mapa | Medição com as três rotas visíveis |

## Movimento e alvos

Ao iniciar ou reiniciar o teste de carga, a demo distribui os Stoneclaws e 108 Razor Eels pelas três rotas, com 42, 34 e 32 enguias respectivamente. Depois disso, os inimigos só retornam na entrada da própria rota. Se a célula de entrada estiver cheia, os Stoneclaws aguardam em fila, sem ocupar espaço nem receber dano. O painel separa ativos e fila.

O spawn de Razor Eels alterna 10 s ativo e 10 s pausado. As enguias em cena continuam nadando até morrer ou chegar à base. Cada uma tem 42 PV e nada a 2,2 células por segundo quando a rota está livre. Quando o spawn volta, novas enguias entram aos poucos. As sobreviventes mantêm posição e PV. O painel mostra o número de enguias vivas e o tempo até a próxima troca.

O corpo, a ondulação e os volumes de colisão ficaram 25% menores. A enguia mede 0,42 célula de comprimento. Cada rota recebe o dobro de enguias no mesmo tempo de percurso. O cardume inicial mantém 4.536 PV no total. O canhão concentra o jato contra as enguias com 35% menos dispersão. A cadência e a dispersão contra Stoneclaws continuam iguais.

A cada passo de 1/60 s, a Bubble Machine Gun procura uma Razor Eel ao alcance e com linha de visão, inclusive durante a pausa de spawn. Se nenhuma puder ser interceptada, a torre mira no Stoneclaw visível mais próximo e o acompanha até que apareça uma enguia ou o alvo deixe de ser válido. O alcance nos níveis I, II e III é de 4, 5 e 6 células. A câmera **Razor Eel** acompanha uma enguia viva e só volta à torre se o cardume estiver vazio.

Os projéteis em voo conservam a trajetória e a categoria de alvo. A torre antecipa o movimento dos Stoneclaws em 0,3 s. Ao tocar o leito, a bolha perde a velocidade vertical e sobe. As duas defesas descontam os mesmos PV. A reposição dos Stoneclaws usa o mesmo mecanismo de separação da Arc Spine. O contador da horda continua contando apenas os Stoneclaws. A Arc Spine exige contato com o solo na aquisição, a cada salto e ao aplicar queimadura. Entre as enguias elegíveis, a torre prefere as que vão passar pela curva ao lado das torres.

A curva cúbica começa até 1,1 célula antes da esquina e ocupa no máximo 49% de cada trecho vizinho. A tabela de distâncias leva em conta o relevo. A altura de nado segue a média local do fundo. Cada uma das 19 amostras do corpo percorre a mesma curva, com oscilação lateral crescente até a cauda. A mudança de direção entre os pontos à frente e atrás da enguia determina a inclinação para dentro da curva. O limite é 90° em cada sentido. O pico observado neste mapa foi 71°.

## Troca antecipada

A torre estima onde cada bolha vai passar na subida, considerando a dispersão dos tubos, o leito e o movimento previsto do alvo. Cada acerto previsto vale 2 PV. Para Stoneclaws, a estimativa inclui até dois vizinhos dentro da área de impacto. O dano real só ocorre na colisão.

Assim que o dano em voo cobre os PV restantes, a torre interrompe a rajada daquele alvo. No próximo passo de 1/60 s, procura outra enguia e, na falta dela, um Stoneclaw. Se todos os alvos elegíveis já têm dano suficiente a caminho, o painel indica **Aguardando impacto**. O contador **Trocas antecipadas** registra mudanças de alvo antes do abate.

Uma interceptação, um desvio ou uma onda da Vibration Zone pode invalidar a previsão. O alvo então volta a disputar a mira. Um novo inimigo na mesma vaga começa sem herdar os disparos atribuídos ao anterior.

## Rajadas

A torre antecipa a posição da enguia em 0,55 s. O tambor distribui as bolhas por 52 passos a 60 Hz. A torre segue atirando durante o giro enquanto houver um alvo que precise de mais dano. Nos três níveis, cada bolha causa 2 de dano por inimigo. O contador soma apenas os PV retirados. Uma colisão com enguia afeta apenas essa enguia. No chão, o impacto atinge o Stoneclaw e até dois vizinhos mais próximos dentro de 4,6 raios do alvo. Os três recebem dano antes de qualquer reposição. Uma rajada completa de nível III dispara 186 bolhas, com até 372 de dano direto.

A cada troca de alvo, a torre interpola o giro pelo caminho mais curto, a inclinação, a velocidade de saída das bolhas e a força de sucção. A curva `smoothstep` acelera no início e freia no fim. O movimento dura no mínimo 0,16 s e se estende conforme a diferença de ângulo e de pressão. Se o alvo mudar durante o giro, a nova transição começa na posição e pressão atuais. A torre continua calculando o ponto de interceptação a cada passo e pode errar disparos durante a virada.

O seletor à esquerda comanda uma transição reversível de 1 s por nível. Do I ao III, a montagem passa pelo II em 2 s no total. O canhão começa no III. A pausa congela a montagem e **Reiniciar** já equipa o nível escolhido. A troca preserva os disparos em voo, os contadores e o nível da Arc Spine.

Os tubos se estendem em pares. Ao subir de nível, o novo par só dispara depois de totalmente estendido. Ao descer, o par que começa a recolher deixa de disparar. O segundo par gira de 90° para 60° para abrir espaço ao terceiro. A simulação usa a mesma escala e orientação do tambor para lançar cada bolha. O neon da base, do tambor e das peças móveis muda gradualmente com a abertura dos cilindros e da blindagem. Ao inverter a montagem, a cor volta pelo mesmo percurso. O vórtice traseiro conserva o azul original nos três níveis.

Resultados históricos com 1 de dano por bolha, anteriores ao dano da [Vibration Zone](vibration-zone.md), nos primeiros 20 s no mesmo mapa com 108 vagas de enguias e 2.000 vagas de Stoneclaws.

| Nível | Montagem | Neon | Tubos | Bolhas por rajada | Disparos | Acertos diretos | Acertos em área adicionais | Dano | Abates |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| I | Compressor com manômetro | Azul | 2 | 96 | 2.215 | 1.267 | 173 | 1.440 | 16 |
| II | Dois cilindros de oxigênio | Amarelo | 4 | 132 | 3.046 | 1.600 | 178 | 1.778 | 17 |
| III | Blindagem articulada e aletas luminosas | Vermelho | 6 | 186 | 4.292 | 2.080 | 316 | 2.396 | 48 |

No nível III, os Stoneclaws receberam 158 impactos diretos e 316 em área. As Razor Eels receberam 1.922 impactos diretos. As bolhas abateram 16 Stoneclaws e 32 enguias.

## Sucção e flutuação

Uma spline Catmull-Rom com oito pontos conduz as partículas em espiral até a grade traseira. O primeiro segmento acompanha o eixo do canhão. Os demais preservam as posições anteriores no mundo, com amortecimento e limite de correção angular de 8° por elo em relação ao eixo amortecido. O fluxo se alinha de novo depois da virada. A distância do pivô ao ponto de interceptação, dividida pelo alcance do nível, controla a força da sucção até o máximo de 100%. Tiros longos alongam e alargam o funil, aceleram o giro e intensificam as bolhas na entrada. A sucção ganha força mais rápido do que desacelera e volta ao repouso sem alvo. A extração de oxigênio é um efeito visual.

Cada bolha sai de um tubo com velocidade e direção próprias. O arrasto reduz a velocidade horizontal e a flutuação inverte a componente vertical. Só a subida causa dano. A primeira colisão com um dos sete volumes ao longo da enguia encerra o tiro. A superfície fica na altura 9, acima das partículas que atingem 6,22. O efeito de expansão na subida é visual.

O cardume usa uma chamada de desenho com duas opções de detalhe. A sucção, as bolhas, os impactos e as ondas compartilham outra chamada. A simulação reutiliza 1.302 projéteis. O botão **Efeitos** preserva a trajetória, a colisão e o dano.

## Medição local

Chrome 159 no Apple M4 Pro, 1280 × 720, DPR 1. Com o mapa inteiro, ambas as torres no nível III, efeitos ativos e 2.000 vagas de Stoneclaws com desvio e oito patas procedurais, a medição anterior à inclusão da Vibration Zone registrou 60,0 FPS, P95 de 16,7 ms, CPU P50 de 5,6 ms e pico de 22 chamadas. Nenhum quadro passou de 25 ms. A janela de 10 s vem após 2 s de aquecimento. Ao final dos 12 s havia 1.868 Stoneclaws ativos e 132 na fila. Esse teste de desktop não mede desempenho em celular.

Antes da Vibration Zone, em 120 s simulados no nível III, com o mesmo cardume de 108 enguias e 25.753 bolhas em cada teste, ampliar as janelas de 5 para 10 s elevou o dano de 14.507 para 26.111. Os abates de enguias passaram de 209 para 183 e os de Stoneclaws de 91 para 385. Há mais tempo livre para dano em área depois que as enguias saem do alcance. O orçamento inicial de PV foi preservado, mas o resultado do combate mudou.

## Reprodução

```sh
npm test -- tests/stoneclaw-bubbles.test.ts tests/stoneclaw-combat.test.ts
SECONDS_TO_TEST=20 ARC=1 node --import tsx scripts/verify-traffic.mjs
ARC=1 ROUNDS=1 REPORT=mechanism node scripts/profile-shoal.mjs
```

O perfil usa a porta 3196. A variável `DEEP_SEA_AUDIT_CHROME` permite indicar o Chrome local. Os resultados ficam em `test-results/shoal/mechanism.json`.
