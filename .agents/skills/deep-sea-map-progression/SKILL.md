---
name: deep-sea-map-progression
description: Planeja, cria e ajusta mapas do tutorial progressivo de Deep Abyss TD em /tutorial. Use para ensinar decisões de defesa fase a fase, ordenar desbloqueios de armas e inimigos, introduzir armaduras e graduar a dificuldade.
---

# Tutorial progressivo do Deep Abyss TD

## Sequência da campanha

1. Leia os mapas já criados em `tutorial/`, na raiz do repositório. Continue da última missão. Use IDs estáveis e únicos, inclusive em relação a `data/maps/`. Para novos mapas, use `tutorial/NN-nome.json`, com `NN` em ordem crescente.
2. Registre para cada missão o ID, pré-requisito, arsenal na entrada, inimigos, variantes e uma decisão que o jogador deve aprender a tomar. Diga em qual onda ela aparece e como o jogador percebe o resultado. Use a vitória na missão anterior como pré-requisito padrão. Baseie o arsenal da próxima missão nos desbloqueios até aquele ponto.
3. A primeira missão oferece só Arc Spine (`arc_spine`) contra Stoneclaw (`stoneclaw`) sem a camada de armadura extra. Prefira uma rota legível com espaço para posicionar torres perto de uma curva. Apresente o encadeamento com um grupo pequeno e depois use intervalos menores para mostrar a diferença.
4. Entre fases, aumente primeiro a pressão ligada à lição. Para ensinar cobertura, abra outra rota com chegadas espaçadas. Sobreponha as chegadas quando dividir as defesas já for uma decisão conhecida. Uma missão pode consolidar conteúdo sem liberar algo novo.
5. Ensaie a primeira aparição de cada variante blindada em baixa densidade, com tempo de preparo e espaço para usar uma resposta já disponível. Em mapas posteriores, misture grupos com e sem armadura e defina quais chegam juntos. Deixe Colossus e combinações exigentes para depois de o jogador aprender a sustentar dano e dividir cobertura.

## Como ensinar em cada fase

- **Apresente.** Dê tempo de preparo, conchas para uma abertura viável e uma primeira onda que deixe o efeito visível. Se uma dica ajudar numa ação imediata, use a `description` exibida no briefing. Para Arc Spine, faça a curva e o espaçamento dos Stoneclaws mostrar por que o encadeamento funciona ali.
- **Deixe praticar.** Repita a decisão com uma variação legível, como outro intervalo entre inimigos. Nas primeiras fases, deixe margem na cidadela ou no orçamento da preparação seguinte para corrigir uma colocação ruim. Introduza armas novas contra ameaças conhecidas e inimigos novos com respostas já disponíveis.
- **Combine.** Peça a mesma decisão junto de algo já aprendido. Aumente densidade, simultaneidade ou resistência conforme a lição. Evite introduzir arma, inimigo, rota extra e blindagem na mesma onda. Use o playtest para localizar o salto de dificuldade e ajustar a pressão que o causou.

Exemplo de sequência. Ajuste os marcos ao progresso já definido para o jogo.

| Missão | Arsenal na entrada | Inimigos | Lição e aumento de pressão |
| --- | --- | --- | --- |
| 01 | Arc Spine | Stoneclaw sem camada extra | Cobrir uma curva e encadear quando o grupo se junta |
| 02 | Arc Spine | Stoneclaw sem camada extra | Repetir a abertura em duas rotas com chegadas alternadas |
| 03 | + Bubble Shotgun | Stoneclaw sem camada extra | Aproveitar alcance curto contra um grupo denso |
| 04 | Mesmo arsenal | + Razoreel sem camada extra | Cobrir a passagem de Razoreel e manter o dano contra Stoneclaw |
| 05 | Mesmo arsenal | Stoneclaw com e sem camada extra, Razoreel sem camada extra | Observar a quebra da armadura em grupo pequeno e depois lidar com variantes misturadas |

## Construção e balanceamento

- Consulte `docs/map-schema.md` e `src/game/map-types.ts` para o formato. Use `docs/waves.md`, `docs/combat.md` e `docs/economy.md` para a intenção de design. Confira custos, alcance, velocidade e dano no código vigente (`src/game/defense-build-costs.ts`, `combat-balance.ts`, `enemy-controller.ts`, `enemy-stats.ts`) antes de dimensionar ondas. Registre diferenças que afetem o mapa.
- A variante extra é `waves[*].groups[*].armored: true`. Use `false` ou omita a chave para a variante base. Para misturar variantes do mesmo inimigo na mesma onda, declare grupos distintos. A variante base ainda pode ter redução de dano própria da espécie. A camada extra absorve dano antes da vida e aumenta o dano à cidadela mesmo depois de quebrada.
- Calcule o que `startingShells` compra entre as armas liberadas. Reserve `prepTime` e tiles úteis para ao menos uma abertura viável. A nova arma deve caber no orçamento antes da onda que ensina seu uso. Em mapas avançados, planeje como recompensas e custos permitem cobrir outra rota ou melhorar uma defesa.
- Alinhe o primeiro waypoint com seu spawn e vincule `spawnId` e `pathId` pelos `spawnPoints[*].pathIds`. Use cada spawn ao longo do mapa. Separe rotas independentes com uma faixa de areia e só compartilhe tiles em junções intencionais. Distribua decorações pelo tabuleiro e preserve tiles de construção em pontos de defesa relevantes. Consulte `.cursor/skills/deep-sea-map-strategy/SKILL.md` para detalhes de geometria e coreografia.
- Estime a chegada ao ponto de combate usando `delay + índice * interval + distância / (velocidade * speedMultiplier)`, com índice começando em zero e distância percorrida pela rota até o ponto. Compare o primeiro e o último inimigo de cada grupo. Se o Colossus tiver função de tanque, faça-o entrar no alcance antes dos acompanhantes. Confirme o encontro no playtest.

## Validação e integração

- Quando pedirem um plano, entregue a tabela de missões e as decisões de desbloqueio. Quando pedirem mapas, grave os JSON em `tutorial/` e rode `npm run validate-map -- tutorial/<arquivo>.json` em cada mapa alterado. Resolva erros e revise os avisos sobre spawns, junções e decorações. O script padrão de espalhar decorações aponta para `data/maps/`.
- Faça playtest no Map Builder com o arsenal previsto. Reproduza a abertura ensinada e uma abertura plausível de iniciante. Confira se a diferença entre as duas fica visível, se há tempo para corrigir o primeiro erro nas fases iniciais e se a última onda é vencível com as armas desbloqueadas. Compare com o mapa anterior para encontrar picos de pressão. Registre o arsenal, a posição de abertura e a onda em que houve dificuldade.
- Para disponibilizar a campanha no jogo, confira registro e ordem em `src/render/levels.ts`, navegação em `src/render/main.ts` e `src/render/descent-menu.ts`, e vitórias persistidas em `src/render/campaign-progress.ts`. Defina `availableDefenses` com as armas compráveis na ordem dos atalhos. O `MapDocument.defenses` só pré-posiciona torres. O arsenal, os atalhos e `GameSession.tryPurchaseDefenseL1` usam `availableDefenses`. Teste save vazio, derrota, vitória, recarga e replay, incluindo tentativas de acessar missões ou comprar armas adiantadas.
