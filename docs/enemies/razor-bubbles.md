# Razor Eel e Bubble Machine Gun

Rode `npm run dev` e abra `/stoneclaw-horde.html` em **Combate**. A demo usa o Drowned Terrace da campanha normal com semente 42. Os ajustes ficam restritos à demo v2.

| Câmera | O que observar |
|---|---|
| Torres | Bubble Machine Gun em (8, 3) e [Arc Spine](arc-spine.md) em (9, 3) |
| Razor Eel | Ondulação, inclinação e curvas em uma enguia da primeira rota |
| Bolhas | Saída para baixo, perda de velocidade e impactos na subida |
| Sucção | Turbina traseira e movimento da água depois de cada giro |
| Superfície | Coluna de água inteira e ondas onde as bolhas perdidas estouram |
| Mapa | Medição com as três rotas visíveis |

## Movimento e alvos

Ao iniciar ou reiniciar o teste de carga, a demo distribui os Stoneclaws e 54 Razor Eels pelas três rotas. Depois disso, os inimigos só retornam na entrada da própria rota. Se a célula de entrada estiver cheia, os Stoneclaws aguardam em fila, sem ocupar espaço nem receber dano. O painel separa ativos e fila.

Cada onda de Razor Eels dura 5 s, com intervalo de 5 s. A partir da segunda onda, as enguias entram aos poucos por cada spawn. Cada uma tem 84 PV e percorre 2,2 células por segundo. Durante o intervalo a Bubble Machine Gun procura Stoneclaws. Se a área ficar vazia, o canhão aguarda até ter um alvo ao alcance. A contagem à esquerda mostra o alvo e o tempo até a troca. A câmera **Razor Eel** mostra a torre no intervalo e volta a seguir a enguia na próxima onda.

Os projéteis em voo conservam a trajetória e a categoria de alvo. A torre antecipa o movimento dos Stoneclaws em 0,3 s. Ao tocar o leito, a bolha perde a velocidade vertical e sobe. As duas defesas descontam os mesmos PV. A reposição dos Stoneclaws usa o mesmo mecanismo de separação da Arc Spine. O contador da horda continua contando apenas os Stoneclaws. A Arc Spine exige contato com o solo na aquisição, a cada salto e ao aplicar queimadura. A Bubble Machine Gun mira as enguias na curva ao lado das torres.

A curva cúbica começa até 1,1 célula antes da esquina e ocupa no máximo 49% de cada trecho vizinho. A tabela de distâncias leva em conta o relevo. A altura de nado segue a média local do fundo. Cada uma das 19 amostras do corpo percorre a mesma curva, com oscilação lateral crescente até a cauda. A mudança de direção entre os pontos à frente e atrás da enguia determina a inclinação para dentro da curva. O limite é 90° em cada sentido. O pico observado neste mapa foi 71°.

## Rajadas

Durante a onda, a torre antecipa a posição da enguia em 0,55 s. O laser verde marca o ponto de interceptação previsto. O tambor dispara por 48 passos a 60 Hz e descansa quatro. Correções grandes de inclinação suspendem o disparo até a mira se estabilizar. Cada bolha causa 1 de dano por inimigo. Uma colisão com enguia afeta apenas essa enguia. No chão, o impacto atinge o Stoneclaw e até dois vizinhos mais próximos dentro de 4,6 raios do alvo. Os três recebem dano antes de qualquer reposição. No nível III a rajada mantém o dano bruto de seis tiros de 31. Os dois primeiros níveis acompanham o alvo por um trecho maior da curva para concentrar o dano.

O seletor à esquerda muda o canhão imediatamente, inclusive em pausa. Ele preserva os disparos em voo, os contadores e o nível da Arc Spine. O canhão inicia no nível III. **Reiniciar** mantém o nível escolhido. Resultados dos primeiros 12 s no mesmo mapa com 54 vagas de enguias e 2.000 vagas de Stoneclaws.

| Nível | Montagem | Tubos | Bolhas por rajada | Disparos | Acertos diretos | Acertos em área adicionais | Dano | Abates |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| I | Compacta | 2 | 96 | 1.146 | 632 | 423 | 1.055 | 26 |
| II | Dois cilindros de pressão | 4 | 132 | 1.570 | 716 | 508 | 1.224 | 32 |
| III | Blindagem e aletas luminosas | 6 | 186 | 2.232 | 1.098 | 644 | 1.742 | 43 |

No nível III, os Stoneclaws receberam 383 impactos diretos e 644 em área. As Razor Eels receberam 715 impactos diretos. As bolhas abateram 36 Stoneclaws e 7 enguias.

## Sucção e flutuação

Uma spline Catmull-Rom com oito pontos conduz as partículas em espiral até a grade traseira. O primeiro segmento acompanha o eixo do canhão. Os demais preservam as posições anteriores no mundo, com comprimento fixo, amortecimento e limite de correção angular de 8° por elo em relação ao eixo amortecido. O fluxo se alinha de novo depois da virada. A extração de oxigênio é um efeito visual.

Cada bolha sai de um tubo com velocidade e direção próprias. O arrasto reduz a velocidade horizontal e a flutuação inverte a componente vertical. Só a subida causa dano. A primeira colisão com um dos sete volumes ao longo da enguia encerra o tiro. A superfície fica na altura 9, acima das partículas que atingem 6,22. O efeito de expansão na subida é visual.

O cardume usa uma chamada de desenho com duas opções de detalhe. A sucção, o laser, as bolhas, os impactos e as ondas compartilham outra chamada. A simulação reutiliza 1.302 projéteis. O botão **Efeitos** preserva a trajetória, a colisão e o dano.

## Medição local

Chrome 159 no Apple M4 Pro, 1280 × 720, DPR 1. Com o mapa inteiro, ambas as torres no nível III, efeitos ativos e 2.000 vagas de Stoneclaws com desvio e oito patas procedurais, a medição final registrou 60,0 FPS, P95 de 16,8 ms, CPU P50 de 5,7 ms e pico de 18 chamadas. Nenhum quadro passou de 25 ms. A janela de 10 s vem após 2 s de aquecimento. Ao final dos 12 s havia 1.841 Stoneclaws ativos e 159 na fila. Esse teste de desktop não mede desempenho em celular.

## Reprodução

```sh
npm test -- tests/stoneclaw-bubbles.test.ts tests/stoneclaw-combat.test.ts
SECONDS_TO_TEST=16 ARC=1 node --import tsx scripts/verify-traffic.mjs
ARC=1 ROUNDS=1 REPORT=spawn node scripts/profile-shoal.mjs
```

O perfil usa a porta 3196. A variável `DEEP_SEA_AUDIT_CHROME` permite indicar o Chrome local. Os resultados ficam em `test-results/shoal/spawn.json`.
