# Tubarões e Bubble Machine Gun

Rode `npm run dev` e abra `/stoneclaw-horde.html` em **Combate**. A demo usa o Drowned Terrace da campanha normal com semente 42. Os ajustes ficam restritos à demo v2.

| Câmera | O que observar |
|---|---|
| Impacto | Martelo da [Vibration Zone](vibration-zone.md), deformação do leito e eco |
| Torres | Bubble Machine Gun em (8, 3) e [Arc Spine](arc-spine.md) em (9, 3) |
| Tubarões | Acompanhe o tigre (I), o martelo (II) ou o branco (III) com o seletor de nível. |
| Bolhas | Saída para baixo, perda de velocidade e impactos na subida |
| Sucção | Turbina traseira e movimento da água depois de cada giro |
| Superfície | Coluna de água inteira e ondas onde as bolhas perdidas estouram |
| Mapa | Medição com as três rotas visíveis |

## Movimento e alvos

A demo distribui 108 tubarões pelas três entradas, com 42, 34 e 32 indivíduos respectivamente. As oito rotas da cidadela recebem 76 tigres, 24 martelos e oito brancos no total. Os comprimentos são 0,42, 0,84 e 1,68 célula. Os níveis mantêm [vida, velocidade e dano da demo](stoneclaw-horde.md). A entrada de reforços alterna 10 s de atividade e 10 s de pausa. Os sobreviventes continuam em cena até chegar à muralha ou perder todos os PV.

A cada passo de 1/60 s, a Bubble Machine Gun procura um tubarão ao alcance com linha de visão. A torre prioriza quem vai passar pela curva próxima e reduz a dispersão do jato em 35%. Quando nenhum tubarão pode ser interceptado, ela acompanha o Stoneclaw visível mais próximo. O alcance nos níveis I, II e III é de 4, 5 e 6 células. A mira para alvos terrestres antecipa o movimento em 0,3 s. Os projéteis em voo conservam a trajetória e a categoria de alvo.

A rota arredonda as esquinas e segue a altura média do terreno. As 19 amostras do corpo formam uma coluna móvel. O focinho e as brânquias atravessam a curva juntos. A batida lateral cresce atrás da primeira dorsal e continua durante a espera. Em nado livre, o corpo inclina até 0,64 radiano para dentro da curva. A Vibration Zone pode virar o tubarão durante o atordoamento.

## Rajadas

A torre antecipa a posição do tubarão em 0,55 s. O tambor distribui as bolhas por 52 passos a 60 Hz. A torre segue atirando enquanto gira e só para quando fica sem alvo. Cada bolha causa 1 de dano por inimigo. Uma colisão com um tubarão afeta apenas esse indivíduo. No chão, o impacto atinge o Stoneclaw e até dois vizinhos mais próximos dentro de 4,6 raios do alvo. Os três recebem dano antes de qualquer reposição. No nível III a rajada mantém o dano bruto de seis tiros de 31.

A cada troca de alvo, a torre interpola o giro pelo caminho mais curto, a inclinação, a velocidade de saída das bolhas e a força de sucção. A curva `smoothstep` acelera no início e freia no fim. O movimento dura no mínimo 0,16 s e se estende conforme a diferença de ângulo e de pressão. Se o alvo mudar durante o giro, a nova transição começa na posição e pressão atuais. A torre continua calculando o ponto de interceptação a cada passo e pode errar disparos durante a virada.

O seletor à esquerda comanda uma transição reversível de 1 s por nível. Do I ao III, a montagem passa pelo II em 2 s no total. O canhão começa no III. A pausa congela a montagem e **Reiniciar** já equipa o nível escolhido. A troca preserva os disparos em voo, os contadores e o nível da Arc Spine.

Os tubos se estendem em pares. Ao subir de nível, o novo par só dispara depois de totalmente estendido. Ao descer, o par que começa a recolher deixa de disparar. O segundo par gira de 90° para 60° para abrir espaço ao terceiro. A simulação usa a mesma escala e orientação do tambor para lançar cada bolha. O neon da base, do tambor e das peças móveis muda gradualmente com a abertura dos cilindros e da blindagem. Ao inverter a montagem, a cor volta pelo mesmo percurso. O vórtice traseiro conserva o azul original nos três níveis.

Resultados anteriores ao dano da [Vibration Zone](vibration-zone.md), nos primeiros 20 s no mesmo mapa com 108 vagas de enguias e 2.000 vagas de Stoneclaws.

| Nível | Montagem | Neon | Tubos | Bolhas por rajada | Disparos | Acertos diretos | Acertos em área adicionais | Dano | Abates |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| I | Compressor com manômetro | Azul | 2 | 96 | 2.215 | 1.267 | 173 | 1.440 | 16 |
| II | Dois cilindros de oxigênio | Amarelo | 4 | 132 | 3.046 | 1.600 | 178 | 1.778 | 17 |
| III | Blindagem articulada e aletas luminosas | Vermelho | 6 | 186 | 4.292 | 2.080 | 316 | 2.396 | 48 |

No nível III, os Stoneclaws receberam 158 impactos diretos e 316 em área. As Razor Eels receberam 1.922 impactos diretos. As bolhas abateram 16 Stoneclaws e 32 enguias.

## Sucção e flutuação

Uma spline Catmull-Rom com oito pontos conduz as partículas em espiral até a grade traseira. O primeiro segmento acompanha o eixo do canhão. Os demais preservam as posições anteriores no mundo, com amortecimento e limite de correção angular de 8° por elo em relação ao eixo amortecido. O fluxo se alinha de novo depois da virada. A distância do pivô ao ponto de interceptação, dividida pelo alcance do nível, controla a força da sucção até o máximo de 100%. Tiros longos alongam e alargam o funil, aceleram o giro e intensificam as bolhas na entrada. A sucção ganha força mais rápido do que desacelera e volta ao repouso sem alvo. A extração de oxigênio é um efeito visual.

Cada bolha sai de um tubo com velocidade e direção próprias. O arrasto reduz a velocidade horizontal e a flutuação inverte a componente vertical. Só a subida causa dano. Dez volumes acompanham o perfil do corpo. Um segmento adicional cobre a cabeça do martelo entre os olhos. O primeiro contato encerra o tiro. A superfície fica na altura 9, acima das partículas que atingem 6,22. O efeito de expansão na subida é visual.

Cada espécie usa uma chamada de desenho com duas opções de detalhe. A sucção, as bolhas, os impactos e as ondas compartilham outra chamada. A simulação reutiliza 1.302 projéteis. O botão **Efeitos** preserva a trajetória, a colisão e o dano.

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
