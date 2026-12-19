# Arc Spine • combate do dia 10

Rode `npm run dev` e abra `/stoneclaw-horde.html`. A câmera **Torres** enquadra a bobina na célula (9, 3) do Drowned Terrace. Os 2.000 Stoneclaws continuam ativos nas três rotas. **Mapa** mostra a população inteira.

Na versão com [Razor Eel e Bubble Machine Gun](razor-bubbles.md), a bobina só atinge inimigos no solo. Os níveis da Arc Spine ficam à direita. As medições abaixo registram o ensaio original do dia 10.

## Níveis da bobina

**Reiniciar** reproduz a evolução automática. A torre começa no nível I, sobe entre 3 e 4 s e sobe de novo entre 7 e 8 s. Os botões **I**, **II** e **III** permitem escolher o nível e interrompem a sequência automática. A troca passa por cada nível intermediário. Uma transição já iniciada termina antes da próxima. **Pausar** congela a animação e o combate.

Uma só malha contém a base, o núcleo de cobre e o terminal. O núcleo desliza dentro da base. O topo e o ponto de emissão acompanham a mesma curva de altura. O nível ativo muda depois de 1 s de movimento por etapa, junto com a cor do anel neon e a potência das descargas.

| Nível | Anel | Posição do núcleo | Descargas por salva | Máximo de alvos distintos | Dano bruto inicial por descarga |
|---|---|---|---:|---:|---:|
| I | Azul | Recolhido | 1 | 6 | 24 |
| II | Amarelo | Intermediário | 2 | 12 | 36 |
| III | Vermelho | Estendido | 3 | 18 | 48 |

São ajustes da demo isolada. Campanha, economia e saves permanecem intactos.

## Dano e apresentação

A torre inicia uma salva a cada 0,85 s em média. As descargas saem do topo com intervalo de quatro passos a 30 Hz, cerca de 133 ms. A primeira mira o inimigo visível mais próximo. As seguintes procuram outros grupos na curva. Cada descarga alcança até seis criaturas contando a primeira. Cada salto busca a vizinha elegível mais próxima, com linha de visão e raio de cinco células. Uma vaga atingida fica reservada até a próxima salva, mesmo em caso de reposição.

Cada salto retém 85% do dano bruto anterior. A armadura reduz o dano em 2. O painel soma os PV efetivamente removidos, limitados à vida restante. Contra Stoneclaws com 36 PV, a sequência do nível III causa 36, 36, 32, 27, 23 e 19 pontos. O primeiro sobrevivente de cada cadeia do nível III recebe queimadura de 2 pontos a cada 0,5 s por até 3 s. Clique em um indivíduo para ver a vida.

Após um abate ou uma chegada à base, a criatura só retorna na célula inicial da própria rota, com ID novo. Se faltar espaço, aguarda na fila da rota. Os apoios antigos e a queimadura expiram com o ID. O contador de saídas registra só chegadas à base. O raio preserva a posição do impacto se o alvo morre.

Cada nível aumenta a espessura, a ramificação, a duração e o número de faíscas. Um lote de 384 instâncias desenha os raios, ondas de impacto e até 108 faíscas em uma chamada. **Efeitos** liga e desliga essa apresentação sem reiniciar nem interromper o cálculo de dano. **Desvio** abre a [simulação sem torre](stoneclaw-traffic.md). **Só carga** reproduz o [teste visual](stoneclaw-horde.md).

## Medições anteriores à mudança de respawn

**Medir 10 s** usa o nível III no mapa inteiro, com 2 s de aquecimento. A simulação encerra a coleta no passo 360. O dano registrado inclui o aquecimento. Os contadores ao vivo continuam avançando.

Chrome 159.0.8154.112, ANGLE Metal no Apple M4 Pro, 1280 × 720, DPR 1. Três pares com semente 42, terreno 4×, ondulação, 2.000 visíveis a 10% da célula, desvio e oito patas com IK.

| Rodada | Efeitos | FPS | P50 (ms) | P95 (ms) | CPU P50 (ms) | Pico de chamadas | Quadros acima de 25 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Ativos | 60,0 | 16,7 | 16,7 | 5,8 | 11 | 0 |
| 1 | Inativos | 60,0 | 16,7 | 16,8 | 5,4 | 10 | 0 |
| 2 | Ativos | 60,0 | 16,7 | 16,7 | 5,5 | 11 | 0 |
| 2 | Inativos | 60,0 | 16,7 | 16,7 | 5,5 | 10 | 0 |
| 3 | Ativos | 60,0 | 16,7 | 16,7 | 5,5 | 11 | 0 |
| 3 | Inativos | 60,0 | 16,7 | 16,7 | 5,6 | 10 | 0 |

As seis execuções chegaram ao passo 360 com **43 descargas, 258 acertos, 6.642 de dano e 158 abates**. A última salva tinha disparado só a primeira descarga. CPU mede atualização e submissão do quadro. A cadência de 60 Hz limita a comparação de FPS. Tempo exclusivo de GPU e desempenho em celular real seguem em aberto.

Em seis minutos simulados no nível III, a torre completou 424 salvas, 1.272 descargas, 7.632 acertos e 5.071 abates. A verificação independente dos 10.800 passos encontrou zero interseções entre discos e zero saídas laterais. Em 6.117.353 verificações de apoio de 118 indivíduos amostrados, erro vertical e deslizamento ficaram abaixo de 1 mm.

Com a evolução automática, foram 7.548 acertos e 5.021 abates no mesmo intervalo. A verificação de separação, corredores e apoio também passou.

## Reprodução

```sh
npm test -- tests/stoneclaw-combat.test.ts
ARC=1 node --import tsx scripts/verify-traffic.mjs
ARC=auto node --import tsx scripts/verify-traffic.mjs
ARC=1 REPORT=levels node scripts/profile-shoal.mjs
```

O perfil usa a porta 3196 e Chromium do Playwright ou Chrome via `DEEP_SEA_AUDIT_CHROME`. Saída em `test-results/shoal/levels.json`. O teste compara dano, acertos, abates e saídas com efeitos ativos e inativos. Verifica seleção manual dos níveis, câmeras e controles em 390 × 844.
