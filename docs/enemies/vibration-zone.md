# Vibration Zone no Drowned Terrace

Abra `/stoneclaw-horde.html?impact` ou escolha **Impacto** em **Combate**. **Reiniciar** volta ao começo da elevação do martelo. Pause no impacto ou use a roda para ver a onda alcançar os caminhos. **Bolhas** volta ao controle da [Bubble Machine Gun](razor-bubbles.md).

## Níveis

Os botões **I**, **II** e **III** controlam a prensa. Cada etapa leva 1 s. A estrutura sobe pelas guias, os cilindros se estendem e o neon muda de cor. Inverter a troca percorre a mesma animação a partir da posição atual. **Reiniciar** mantém o nível escolhido. A demo abre no nível III.

| Nível | Modelo | Neon | Raio em células | Dano por frente | Força | Salto | Empurrão |
|---|---|---|---:|---:|---:|---:|---:|
| I | Prensa compacta | Azul | 2 | 4 PV | 36% | 0,090 | 0,274 |
| II | Quatro cilindros externos | Amarelo | 3 | 6 PV | 66% | 0,165 | 0,502 |
| III | Coroa blindada | Vermelho | 4 | 8 PV | 100% | 0,250 | 0,760 |

A força controla a amplitude do relevo, a quantidade de sedimento e o arremesso. As duas últimas colunas mostram a altura do salto do Stoneclaw acima do piso e o deslocamento radial inicial da Razor Eel em unidades da cena. O nível completo no instante da batida determina a onda e o eco. Trocar de nível durante o percurso preserva o alcance e a força da onda em andamento.

## Movimento

O martelo hidráulico fica na célula (9, 7), dentro da curva da segunda rota. O peso sobe pelas guias, acelera na queda e atinge a bigorna em 1,2 s. Um anel de sedimento se desprende da base. A onda principal e o eco, separados por 0,72 s, usam o alcance vertical e o tempo de chegada da campanha. O ciclo dura 7 s.

Cada vértice afetado recebe uma elevação seguida de uma depressão menor. A malha mantém as coordenadas horizontais e recupera as alturas e normais originais depois do eco. As patas procedurais leem essa mesma superfície. O botão **Efeitos** desliga as partículas de sedimento sem interromper o movimento do chão. **Ondulação** continua controlando a rampa de teste.

## Contato e recuperação

Cada frente varre o deslocamento do inimigo entre dois passos da simulação. A onda e o eco atingem cada inimigo uma vez por passagem. Como a demo não separa armadura e vida, o dano à armadura de cada nível sai diretamente dos PV. No nível III, um inimigo que permanece ao alcance pode perder até 16 PV por ciclo. O painel conta impactos, dano efetivo e abates da Vibration Zone.

Os Stoneclaws sobem em arco, caem no mesmo ponto e cambaleiam com estrelas sobre a cabeça. Enquanto estão no ar, a Arc Spine não os seleciona. Durante o atordoamento, os vizinhos desviam do ponto de queda.

As Razor Eels recebem um impulso radial. Se o eco também as alcançar, ele acrescenta 0,28 unidade no nível III, com redução proporcional nos demais níveis. Uma spline cúbica preserva o movimento de entrada. O corpo amolece, a cauda afunda e algumas enguias viram de barriga para cima. Ao acordar, cada uma recupera a inclinação e retorna à rota em 0,86 s. A cabeça conduz a curva e a cauda acompanha com até 0,12 s de atraso. As enguias atrás cedem espaço e continuam ondulando. A mira, as colisões e o modelo usam a mesma curva.

A recuperação começa entre 3,22 e 4,22 s após o início de cada ciclo. A variação depende do inimigo e do ciclo. O eco preserva o horário de despertar. **Efeitos** controla as estrelas e o sedimento. A balística das bolhas usa o relevo em repouso para manter o resultado independente da taxa de quadros.

## Desempenho local

A malha reaproveita os vértices existentes. Alcance e atraso são calculados uma vez por vértice para cada nível. O modelo usa seis, sete ou oito chamadas de desenho nos níveis I, II e III e o sedimento acrescenta uma durante o impacto.

Chrome 159, Apple M4 Pro, mapa inteiro em 1280 × 720, DPR 1, nível III, efeitos ativos, 2.000 vagas de Stoneclaws e 108 Razor Eels iniciais. Após 2 s de aquecimento e 10 s de medição, o perfil registrou 60 FPS, P95 de 16,8 ms, pico de 32 chamadas e nenhum quadro acima de 25 ms. Ao final havia 1.836 Stoneclaws ativos e 164 na fila. A torre registrou 1.392 impactos em Stoneclaws e 45 em enguias, com 11.376 de dano e 26 abates. Desligar os efeitos preservou os resultados de combate. O teste de layout móvel não mede desempenho em hardware móvel.

```sh
npm test -- tests/stoneclaw-vibration.test.ts tests/stoneclaw-bubbles.test.ts
ARC=1 ROUNDS=1 REPORT=levels node scripts/profile-shoal.mjs
```
