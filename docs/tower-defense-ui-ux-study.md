# Estudo de UI/UX para Tower Defense

**Aplicação:** Deep Abyss TD · **Data:** 17/12/2026 · **Status:** pesquisa e proposta de design, não especificação aprovada.

## 1. Resumo executivo

O campo de batalha é a principal interface de um Tower Defense (TD). Um bom HUD não é o que exibe mais informações, mas aquele que dá ao jogador o mínimo necessário para entender a situação, decidir e executar, no momento apropriado. Dificuldade tática deve vir da economia, inimigos, terreno e sinergias; não de procurar controles, interpretar abreviações ou fechar painéis.

Para Deep Abyss TD, a direção recomendada é **board-first + tactical intelligence**: preservar o diorama como protagonista, manter vida, recursos, progresso e tempo acessíveis, aproximar ações frequentes da defesa selecionada e revelar detalhes conforme a necessidade. O objetivo não é reproduzir a interface de outro jogo, mas empregar padrões de interação comprováveis e criar uma linguagem visual própria de instrumentação abissal.

Prioridades propostas:

1. HUD vital persistente mesmo durante construção e seleção de magias.
2. Arsenal escaneável: identidade, função, custo e estado de compra antes de estatísticas secundárias.
3. Previsão por entrada de inimigos, integrada ao mapa, com ciclo global da onda inequívoco.
4. Posicionamento previsível: prévia, validade, motivo de bloqueio, custo e confirmação/cancelamento.
5. Ações rápidas contextuais no tabuleiro e inspeção detalhada sob demanda.
6. Acessibilidade, adaptação real para toque e proteção contra excesso de efeitos.
7. Validação por tarefas com jogadores e regressão automatizada, antes de substituir a arquitetura atual.

### Escopo e método

Benchmark qualitativo de quatro jogos representativos e um devlog de produção, apoiado por telas públicas, descrições de gameplay e referências de acessibilidade. Auditoria estática do repositório atual: `play/index.html`, `src/render/GameApp.ts`, `src/render/defense-cell-ui.ts`, `src/render/spawn-wave-preview.ts`, `src/render/supply-cards-ui.ts`, `src/game/defense-armory-meta.ts`, `src/game/placed-defense-tooltip.ts`, testes e documentação. O material diferencia observação, inferência e hipótese.

Limite: não foi possível abrir a versão local em execução nesta sessão, pois o ambiente negou a abertura da porta do Vite. As observações específicas do Deep Abyss vêm do código/documentação/testes lidos, não de uma sessão jogada ou de medições visuais. Nenhuma comparação pretende ser um ranking de qualidade dos jogos; nenhum resultado de teste de usuário é apresentado como fato.

## 2. Mental model do jogador

```mermaid
flowchart LR
  A[Observar ameaças] --> B[Planejar cobertura e orçamento]
  B --> C[Construir ou melhorar]
  C --> D[Observar o resultado]
  D --> E[Reagir à próxima ameaça]
  E --> A
```

A cada instante, o jogador precisa responder a um subconjunto de perguntas:

| Pergunta | Decisão | Interface apropriada |
|---|---|---|
| Ainda estou seguro? | Reagir ao risco de derrota | Vida da cidadela, dano recebido, ameaça próxima |
| Quanto posso gastar? | Construir, melhorar, guardar | Saldo, custo e disponibilidade |
| Qual inimigo vem agora e por onde? | Escolher contramedidas e posições | Previsão de ondas e indicadores de entrada |
| O que essa defesa faz? | Escolher função, não só dano | Ícone, papel e vantagem principal |
| Onde funciona melhor? | Posicionar | Alcance espacial, rota, footprint, validade |
| Este upgrade vale a pena? | Gastar agora ou depois | Comparativo atual → próximo, custo e efeito novo |
| Por que perdi vida? | Corrigir a estratégia | Sinal de vazamento e estado dos inimigos |
| O que aconteceu na partida? | Repetir com estratégia melhor | Resultado e resumo de desempenho |

### Hierarquia de atenção

- **P0 — sobrevida:** vida, aviso de perigo/ruptura, estados críticos e pausa. Deve ser legível sem desviar a atenção por muito tempo.
- **P1 — decisão econômica e temporal:** shells, ondas, tempo e controles de construção. Acesso imediato, estável, sem menu profundo.
- **P2 — contexto tático:** seleção de defesa, alcance, previsão de inimigos, upgrade, prioridade e magia. Exibir quando relevante.
- **P3 — aprendizagem e análise:** descrições extensas, atributos técnicos, histórico e enciclopédia. Revelação progressiva.
- **P4 — ambientação:** ornamentos, logotipos, texturas e animações. Nunca disputar contraste com P0–P2.

As informações competem entre si. Uma barra de HP, um mapa, dois toasts e seis cartões pulsando simultaneamente deixam de comunicar prioridade. Cada nível deve ter orçamento próprio de contraste, movimento e espaço.

## 3. Benchmark de jogos

As referências abaixo são para estudar funções e trade-offs. As imagens permanecem nas fontes originais; não devem virar assets, paletas ou composições copiadas na implementação.

### 3.1 Bloons TD 6 — arsenal primeiro

**Observação:** a edição analisada combina seleção persistente de unidades, saldo de dinheiro, vidas e rodada com melhorias ao selecionar uma unidade. No celular, o guia oficial da distribuição Netflix descreve colocação por arrastar do menu inferior e melhorias ao tocar uma torre [1–2].

**Problema resolvido:** muitos tipos de unidades e upgrades precisam ser descobertos e comparados sem abrir uma coleção separada de menus. O catálogo reduz o custo de encontrar a próxima peça e mantém a relação custo/saldo evidente.

**Trade-off:** um painel persistente consome espaço. Muitas árvores de upgrade, ícones e textos podem saturar o perímetro em telas pequenas.

**Para Deep Abyss:** manter seleção direta das seis defesas e atalhos; considerar um modo compacto que preserve nome, papel e custo. Não importar o tratamento visual, nem árvores de upgrades que não façam parte da mecânica.

### 3.2 Kingdom Rush — ponto primeiro

**Observação:** a captura pública da interface original apresenta controles globais junto ao perímetro e menu radial de construção ancorado em um local de construção. A página oficial confirma variedade de especializações, habilidades e heróis [3–4].

**Problema resolvido:** escolher o que fazer sem mover o foco para longe do local escolhido.

**Trade-off:** menus contextuais podem encobrir terreno e inimigos, exigem bom posicionamento próximo das bordas e perdem eficiência quando há muitas opções; construção em pontos predeterminados torna o padrão especialmente natural.

**Para Deep Abyss:** ações rápidas de uma defesa existente perto dela — upgrade, prioridade, detalhes. Como a construção é livre nos tiles permitidos, o arsenal-first continua sendo uma hipótese mais natural do que substituir todo o fluxo por menu radial.

### 3.3 Defense Grid: The Awakening — inteligência tática

**Observação:** os registros de gameplay mostram seleção de tile, lista de torres com atributos, upgrade contextual, previsão de ondas e uma visão tática de alcance e trajetos [5]. A descrição do estúdio relaciona tipos de torres, posição e sinergia [6].

**Problema resolvido:** quando terrenos, trajetos e propriedades únicas das torres têm grande peso, o jogador precisa compreender sua cobertura antes de gastar.

**Trade-off:** densidade técnica pode afastar iniciantes; múltiplas camadas táticas simultâneas encobrem as pistas visuais do mundo.

**Para Deep Abyss:** overlay de alcance e rota sob demanda, especialmente útil para mapas com múltiplas entradas e auras. Exibir a função espacial real da defesa (círculo, cone, impacto, saltos) em vez de utilizar o mesmo anel genérico para tudo.

### 3.4 Plants vs. Zombies — disponibilidade como estado

**Observação:** seleção inicial de um conjunto limitado de plantas, moeda solar e recarga por unidade determinam o que pode ser colocado; o lawn grid separa claramente as lanes. O catálogo Almanac oferece conhecimento complementar fora do combate [7–8].

**Problema resolvido:** o jogador vê suas ferramentas e a condição para usá-las em um espaço pequeno, enquanto o mapa organiza espacialmente as ameaças.

**Trade-off:** a simplicidade depende de um conjunto enxuto de opções ativas e de regras de colocação claras. Uma faixa de cartas excessivamente longa passa a exigir rolagem ou agrupamento.

**Para Deep Abyss:** tornar a indisponibilidade visual e semanticamente inequívoca; permitir inspeção de uma defesa cara antes da compra, distinguindo selecionar de gastar. Se houver recarga, deixar a recarga diferente de falta de recursos; não criar esse mecanismo só para copiar a referência.

### 3.5 Síntese comparativa (leitura qualitativa)

| Dimensão | Bloons TD 6 | Kingdom Rush | Defense Grid | Plants vs. Zombies |
|---|---|---|---|---|
| Seleção | Catálogo/arsenal | Ponto de construção | Ponto/tile + menu | Barra de cartas |
| Construção | Escolher unidade → colocar | Escolher ponto → escolher torre | Escolher tile → escolher torre | Selecionar carta → lane/tile |
| Inspeção | Painel de unidade | Controles contextuais | Estatísticas táticas | Catálogo e estados compactos |
| Economia | Global junto do combate | Global junto do combate | Global junto do combate | Próxima às cartas |
| O que estudar | Escalabilidade do arsenal | Proximidade da ação | Previsão e cobertura | Legibilidade e disponibilidade |
| Risco ao transplantar | Ocupação lateral excessiva | Sobreposição ao campo | Complexidade excessiva | Simplificação insuficiente para TD profundo |

O devlog oficial de *Kingdom Rush Genesis* de setembro de 2026 descreve uma revisão transversal da UI, incluindo telas de vitória/derrota e painéis em partida, além de adequação ao uso em PC [9]. Lição: consistência entre superfícies e adaptação por plataforma são problemas de produto, não apenas de CSS.

## 4. Taxonomia de interfaces

| Tipo | Exemplos | Uso recomendado |
|---|---|---|
| Não diegética (HUD) | Saldo, wave, HP, pausa | Informação precisa, leitura rápida e global |
| Espacial | Alcance, footprint, setas de rota, rótulo de spawn | Decisão que precisa de coordenadas no mapa |
| Diegética ou integrada ao mundo | Cristal deteriorado, níveis nos pedestais, silhueta e efeitos de status | Estado ambiental e feedback redundante ao HUD |
| Contextual | Ações rápidas da torre e painel de detalhes | Comandos locais ou informação temporária |
| Meta-jogo | Campanha, briefing, coleção, resultados, configurações | Escolha de missão, aprendizagem e progressão fora do tempo real |

Uma interface natural combina as cinco. Não confiar exclusivamente em sinais diegéticos para comunicar números, nem colocar toda informação no HUD. A vida pode ser demonstrada pelo estado da cidadela **e** pelo valor numérico.

## 5. Auditoria atual do Deep Abyss TD

Esta seção descreve o que foi encontrado na fonte em 17/12/2026. `docs/inventory-hud.md` é uma referência de intenção, mas partes dela estão desatualizadas em relação ao código; não tratá-la como especificação única.

| Região ou interação | Evidência atual | Avaliação/hipótese |
|---|---|---|
| Mission rail | Vida segmentada, Spells, ondas, speed, Send wave e saída; no mobile pode recolher | Boa separação conceitual; saída e controles críticos competem pela mesma atenção |
| Armory rail | Shells junto das cartas, 1–6, cards com efeito, range e preço; lista horizontal no narrow | Carteira próxima ao gasto é um acerto. Validar tempo de varredura e carga de texto |
| Miniaturas | `ensureDefenseInventoryGrid` cria mesh com nível 3; dados de alcance/efeito e custo são L1 | Risco de expectativas visuais erradas. Exibir L1; reservar L2/L3 para progressão/preview identificado |
| Disponibilidade | `refreshInventoryUi` distingue disponível, bloqueada, selecionada; falta de shells não desabilita o botão, tutorial/fim sim; tooltip e nome acessível explicam o estado | Preservar prévia sem compra; tornar o déficit imediatamente visível, especialmente sem hover. Documento antigo descreve o botão como desabilitado pela falta de saldo |
| Placement | CSS `hud--placement-minimal` oculta ambas as rails e dicas. Dock mantém cancelamento, painel de custo/insuficiência | Ganha campo de visão, mas pode ocultar vida, onda e controles temporais durante combate. Prioridade alta para protótipo compacto |
| Gestos | Tap curto, hold com zoom/lock, dwell e settle conforme intenção documentada. Projeção e seleção dependem da câmera | Bom potencial espacial. Validar latência percebida, acidentalidade, acesso a cancelar e comunicação do tile efetivamente travado |
| Torre selecionada | `DefenseCellUi` inclui Upgrade, Targeting quando aplicável e Details, ancorados no mapa; marcador de melhoria para torres elegíveis | Muito alinhado à ação contextual. Risco de múltiplos marcadores chamarem atenção ao mesmo tempo; medir colisão e toque |
| Detalhes | Drawer modal com foco, comparação atual/próxima, targeting e salvage; `stepScene` aplica `DEFENSE_FOCUS_TICK_SCALE` quando aberto | Conservar detalhe explícito como segunda camada, em vez de abrir automaticamente. Comunicar alteração temporária de velocidade e restauração |
| Onda | `syncWaveProgress` mostra quantidade de ondas e progresso de criação de inimigos; status distingue preparação, lançamento e limpeza. `SpawnWavePreview` lista inimigos por entrada | Diferencial promissor. Separar de forma inequívoca "onda iniciada", "todos entraram" e "onda concluída"; evitar tratar derrota como todas concluídas no HUD final |
| Spells | Superfície de escolhas, custo, efeito, seleção por área; status indica alvos e confirmação por toque; desabilita após uso conforme sessão | Boa base. Explicar limites por partida, tipo de alvo e efeitos, sempre a partir da simulação |
| Controle de tempo | Select com pausa, 0.15×–10×. Saída abre confirmação | Riquíssimo, porém pode custar cliques para pausar durante emergência; testar pausa dedicada e preservar valores avançados em menu |
| Feedback | HP pisca ao dano; ganhos de shells e dano em popups; vários efeitos de combate | Identidade forte. Avaliar legibilidade em ondas densas; agrupar/reduzir notificações repetidas |
| Acessibilidade | Aria, foco visível, inert, redução de movimento em partes da UI, alvo de 44px em marcador táctil | Base valiosa. `user-scalable=no` e `maximum-scale=1.0` merecem revisão, fontes pequenas precisam teste real e navegação integral do board sem mouse deve ser avaliada |
| Testes | Specs de HUD/ondas por spawn, touch, campanhas, detalhes/markers, tutorial e resultados | Reaproveitar; não inferir que os testes atuais foram executados nesta pesquisa |

### Divergências documentais úteis

- A tela de jogo agora está em `play/index.html`, não no `index.html` da landing page.
- A inspeção contextual de defesa já inclui quick actions, não apenas o drawer descrito originalmente.
- Os cartões sem saldo podem ser escolhidos para prévia, mas não autorizam uma compra inválida.
- A nomenclatura pública em `ARMORY_DISPLAY_NAME` usa **Pressure Nautilus** para a chave `current_cannon`. Conservar um nome por item em todas as superfícies; identificar divergências por fonte de verdade, não rebatizar arbitrariamente.
- Os docs mais antigos fixam números de MVP que já divergiram de dados/testes do jogo. Não usar esses valores em novos componentes diretamente; sempre ler as funções atuais.

## 6. Arquitetura de informação proposta

### 6.1 HUD persistente mínimo

Vida atual/máxima da cidadela, saldo em shells, onda atual/total, fase/contador, pause e velocidade. Disponíveis em preparação, combate, placement e mira de magia (exceto telas finais ou momentos realmente não interativos). Um jogador não deve olhar duas áreas para entender se é possível comprar uma defesa: custo no cartão e saldo estável na mesma vizinhança visual.

Evitar duplicar números em três lugares permanentemente. Mostrar a carteira de forma contextual no modo de compra como extensão do saldo, não uma segunda fonte de verdade.

### 6.2 Três modelos de composição a prototipar

| Modelo | Desktop | Mobile | Prós | Contras |
|---|---|---|---|---|
| A: rails compactas (evolução atual) | Missão lateral esquerda; arsenal lateral direita; minimização contextual | Status superior; arsenal inferior; detalhes em sheet | Migração menor; comparação simultânea; identidade conhecida | Pode reduzir área útil horizontal, sobretudo em notebook |
| B: barra de status + dock operacional | Status no topo; arsenal embaixo, ações perto da torre; detalhe lateral sob demanda | Mesmo mapa mental com dock paginável/rolável | Alto aproveitamento lateral; integra desktop e touch | Dock pode esconder terreno inferior e mapa vertical |
| C: HUD reduzido + ferramentas contextuais | Status topo; tecla/botão para abrir arsenal; painel colocado conforme seleção | Abertura por toque e ações em sheet | Imersão, pouca ocupação ao observar | Mais passos para reagir; menor descobribilidade |

**Recomendação inicial:** evoluir A (menor risco) e comparar com B em protótipo; C como modo minimalista opcional. Não substituir por radial-first apenas por preferência estética. Testar em mapas de uma e múltiplas entradas, inclusive com a cidadela e spawns próximos da borda.

### 6.3 Wireframes funcionais — original, não mockups finais

Desktop, opção A aprimorada:

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ CITADEL · HP [██████░░]       WAVE · 03/08 · CLEARING       PAUSE · 2×    │
├──────────────┬──────────────────────────────────────────┬─────────────────┤
│ MISSION      │                    SPAWN A [types × n]     │ SHELLS          │
│ next wave    │          ╭────────────────╮              │  armory         │
│ timing       │       ╭──╯     path       ╰──╮           │ [icon] role  $  │
│ spells       │       │      ● defense      │           │ [icon] role  $  │
│ [Send wave]  │       ╰──╮   [↑][aim][i]   ╭─╯           │ [icon] role  $  │
│              │      SPAWN B                CITADEL       │ ...             │
│              │                                          │                 │
└──────────────┴──────────────────────────────────────────┴─────────────────┘
```

Desktop durante a construção:

```text
┌──────────────────────────────────────────────────────────────┐
│ CITADEL HP    SHELLS     WAVE 03/08 · CLEARING    PAUSE · 2×  │
│                                                              │
│               legal tile  ▧      ╭── range ──╮              │
│                                  │ ghost  ▩  │              │
│                                  ╰───────────╯              │
│                   path   × unavailable                      │
│                                                              │
│        [defense L1] [cost → remaining] [Cancel]               │
└──────────────────────────────────────────────────────────────┘
```

Mobile (retrato):

```text
┌─────────────────────────────┐
│ HP n/n  Shells n   Wave n/n │
│ [Pause] [1×]  [Next / Send] │
│                             │
│  Spawn ─ enemy preview      │
│                             │
│        BOARD                │
│        [selected]           │
│                     Citadel │
│                             │
│ [Spells]                    │
│ [icon $] [icon $] [icon $] →│
│ [Armory / collapse]         │
└─────────────────────────────┘
```

Os números e barras ilustram o layout, não valores de balanceamento. Reservar safe area e considerar área útil para a câmera, não apenas aplicar overlay por cima da cena.

## 7. Inventário e cartas de defesa

O cartão é uma promessa: "se eu escolher isto, consigo produzir este efeito por este custo". A ordem visual deve permanecer estável independentemente do tipo de defesa.

1. Ícone/silhueta fiel ao L1 a construir.
2. Nome conciso e função distinguível rapidamente.
3. Custo (sempre na mesma região).
4. Principal vantagem: não apenas estatísticas que exigem cálculo mental.
5. Atalho, quando relevante ao dispositivo.
6. Estado: disponível, selecionada, insuficiência, bloqueio tutorial, fim da partida.
7. Atributos secundários na inspeção, não em todos os cards simultaneamente no modo compacto.

| Defesa | Função primária comunicável | Dado contextual mais útil |
|---|---|---|
| Arc Spine | Dano em cadeia | Número/alcance de saltos, alvos alcançáveis |
| Tideheart Laser | Dano sustentado concentrado | Feixes e mecânica de acumulação |
| Bubble Machine Gun | Dano de surto, curto alcance | Direção/dispersão, quantidade de projéteis |
| Vibration Zone | Redução de velocidade | Raio e intensidade do slow |
| Pressure Nautilus | Controle de área | Alcance do disparo, raio do impacto e duração |
| Ink Veil | Proteção contra vazamentos | Raio e redução de dano à cidadela |

Descrição baseada em metadados atuais; textos finais e valores vêm das funções do jogo. Evitar comparar cada defesa só por DPS: efeitos de controle, ataques em cadeia, armadura, foco e proteção não são comparáveis por um número simples. Se a UI exibir DPS nominal ou estimativa, rotular a hipótese (alvo único, antes de armor, sem efeitos situacionais), não tratá-lo como dano real.

### Estados claros

- **Disponível:** custo legível e affordance de seleção.
- **Insuficiente:** nome/ícone ainda legíveis, `Need N more shells`; permitir examinar/testar alcance sem realizar compra.
- **Selecionada:** outline + ícone/label; instrução de construção e cancel visível.
- **Bloqueada:** explicar regra (tutorial/mapa), não usar aparência idêntica à falta de saldo.
- **Adquirida:** confirmar placement e atualizar saldo, não alterar silenciosamente o estado do card.

Design visual não pode utilizar somente verde/vermelho para válido/inválido; usar contorno/símbolo e motivo curto. Um custo só deve aparecer como garantido se as regras da célula, economia e objetivo permitirem.

## 8. Fluxos de interação

### 8.1 Construção

```mermaid
flowchart TD
  A[Selecionar defesa] --> B[Prévia no tabuleiro]
  B --> C{Tile permitido e saldo suficiente?}
  C -->|Sim| D[Confirmar tap/click]
  D --> E[GameSession valida e compra uma vez]
  E --> F[Feedback: defesa + saldo atualizado]
  C -->|Não| G[Indicar motivo sem gastar]
  G --> B
  B --> H[Cancelar/Esc]
  H --> I[Restaurar estado normal]
```

- Mouse: seleção por atalho ou clique, hover para prévia, clique para confirmar, Esc para cancelar. Opção de construção repetida apenas se for intencional, com saída inequívoca.
- Toque: teste o fluxo atual tap e hold contra prévia seguida de confirmação. Não depender de hover; diferenciar pan de construção e manter o ponto alvo visível fora do dedo. Se a câmera trava no tile, o ghost e o custo sempre correspondem ao alvo efetivo, não à posição bruta do ponteiro.
- Preview: footprint, alcance e cobertura de rota; aura/cadeia/dispersão distintos conforme a defesa. Tile ocupado, fora do mapa, na rota, decoração e saldo insuficiente devem ter explicações diferentes quando possível.
- Revalidação atômica na confirmação, inclusive se shells mudam enquanto o jogador mira. Nada é debitado no hover.
- Cancelamento não compra, fecha o estado corretamente e restaura navegação/foco anterior.

### 8.2 Defesa construída

Tocar/clicar → seleção e representação espacial → ações frequentes junto ao objeto (Upgrade, Targeting quando disponível, Details) → painel completo sob demanda. Seleção é diferente de edição e não deve bloquear vários controles sem razão.

**Upgrade:** nome e nível atual, próximo nível, custo, saldo restante, mudanças mais relevantes e novo atributo. Mostrar máximo sem botão de compra. Alternar visualmente o alcance atual e futuro na prévia, com legenda, quando útil. Não mostrar falso benefício para atributos que permanecem iguais.

**Targeting:** nome e descrição da prioridade atual; escolha/previsão fácil. Auras passivas que não selecionam alvos não devem oferecer um seletor de prioridade sem efeito. Verificar se cycling é rápido o bastante; se o teste revelar confusão, experimentar seletor direto para First, Last, Strongest, Weakest, Closest.

**Salvage:** preço de devolução e efeito irreversível antes da ação. Usar tratamento distinto de Upgrade; em caso de confirmação, pausar/reduzir tempo de forma explícita conforme regra de jogo. Não prometer undo sem suporte da simulação.

### 8.3 Onda e ritmo

| Estado | Indicador | Ação possível |
|---|---|---|
| Antes da primeira onda | Preparação inicial / composição / timer real, se houver | Construir e enviar conforme regra |
| Preparando próxima | Tempo até o próximo lançamento, composição por spawn | Construir, enviar antecipadamente quando permitido |
| Lançando | Onda atual/total; inimigos entrando | Construir/upgrade/spells conforme regras |
| Limpeza | Todos entraram; ameaças restantes em campo, se contador disponível | Reagir aos sobreviventes |
| Completa | Onda resolvida; próxima ou vitória | Próxima decisão |
| Derrota | Cidadela destruída; progresso real atingido | Resultado/repetir ou retornar |

Não confundir o progresso de **spawn** com o progresso de **eliminação**. Cada medidor precisa de nome e unidade. Na previsão, retratos e quantidade por entrada são P2; detalhes de armadura, velocidade e função ao inspecionar. Se uma emergência estiver em outra região, direcionar o olhar com um indicador de borda em vez de preencher a tela com setas.

### 8.4 Magias (Spells) e interrupções

- Mostrar todas as magias legalmente disponíveis, efeito, custo, limite de uso e por que estão bloqueadas. O HUD deve consultar regras da sessão.
- Separar conjuração global (ex.: reparo) e área: seleção → mira → área e quantidade de alvos → confirmação/volta. Mostrar claramente alvos e custo antes do gasto. Uma área vazia só é válida quando o jogo define um efeito útil nela.
- Após usar, aplicar feedback localizado e confirmar mudança no estoque/saldo/limite de conjuração. O custo entre campanha e partida não deve ser confundido.
- Pausa dedicada para reação imediata; seletor de velocidades avançadas ao lado. Comunicar quando a abertura do drawer muda a taxa de simulação e quando retorna ao valor escolhido. Nunca trocar velocidade silenciosamente.
- Esc/Botão voltar deve seguir uma ordem previsível: cancelar mira/placement → fechar detalhes → limpar seleção → menu de pausa, conforme regras aprovadas. Confirmar abandono da missão.

## 9. Feedback de combate e leitura espacial

| Evento | Sinal primário | Sinal redundante | Evitar |
|---|---|---|---|
| Construção válida | Ghost → modelo real | Som curto + saldo debitado | Flash intenso em toda a tela |
| Construção inválida | Marcador × e motivo no dock | Som discreto opcional | Apenas cor/silêncio |
| Inimigo morto | Reação/animação específica | Ganho de shells localizado | Popups sobre todos os objetos por longos períodos |
| Armadura/status | Símbolo e efeito na unidade | Tooltip/descrição no catálogo | Cores indistinguíveis e vários halos idênticos |
| Dano à cidadela | Variação de HP e alerta local | Som distinto e estado visual do cristal | Esconder estado durante placement |
| Melhoria disponível | Marcador discreto e contextual | Estado/custo no quick action | Todas as torres piscarem e saltarem continuamente |
| Boss/ameaça nova | Sinal de entrada + nome/ícone | Som/aviso curto; briefing opcional | Cutscene que retira controle sem aviso |
| Fim de onda | Atualizar fase de forma clara | Sinal breve e oportunidade de planejar | Modal na transição normal |

### Controle de ruído

A cena é abissal, com coral bioluminescente, brilho, partículas e ataques coloridos. Limitar a concorrência de animações: priorizar alertas críticos > feedback de ação > informação tática > ambiente. Consolidar ganhos em combate denso, permitir reduzir números de dano e animações decorativas, não depender de bloom para leitura. Garantir contraste de caminhos, inimigos, torres e indicadores nas cenas mais congestionadas. Mostrar barras de inimigo quando ajudam a decisão (seleção, elite/boss, dano recente, configuração); não necessariamente sobre todo inimigo sempre.

Clusters de overlays ancorados devem respeitar bordas, safe area e zonas ocupadas do HUD. Um marcador fora do viewport não pode virar alvo interativo invisível. Em sobreposição, priorizar seleção e risco real; agrupar, deslocar ou ocultar informação secundária.

## 10. Direção visual exclusiva para Deep Abyss TD

Conceito: **Abyssal Tactical Instruments**. Instrumentação oceânica discreta, contornos finos inspirados por material mineral, brilho bioluminescente controlado, números muito legíveis, ícones simples e miniaturas reais das defesas. Preservar a narrativa e a arte existentes; não adicionar molduras medievais, cartões de outros jogos ou reproduzir suas composições.

### Tokens candidatos (não aferidos em runtime)

| Papel | Candidato | Uso |
|---|---|---|
| Fundo | `#040A12` (existente) | Painéis e backing sólido |
| Superfície | `#0A1628` (existente) | Painéis semitransparentes apenas se legíveis |
| Texto primário | `#DCE8F0` (existente) | Valores e labels críticos |
| Texto secundário | `#8AA4B8` (existente) | Informação auxiliar, testar contraste |
| Seleção | `#3EE8FF` (existente) | Ativo, foco, ações primárias |
| Positivo | `#7AF8D2` (existente) | Disponível/confirmado com símbolo |
| Perigo | `#FF5C6C` (existente) | Dano/alerta crítico com texto/ícone |
| Advertência | `#FFCB75` (proposta) | Pré-alerta: custo insuficiente/ameaça |
| Especial | `#9B78F2` (proposta) | Aura, magia/efeito especial (não estado único) |

Não tornar todas as superfícies translúcidas. Em overlays sobre VFX brilhantes, utilizar backing opaco suficiente e contorno/sombra. Aferir contraste com a pior cena, não só com swatches planos.

### Tipografia e dimensionamento (pontos de partida)

- Display temática apenas em menu, fases e títulos curtos; não em valores legíveis sob pressão.
- UI sans (a atual é Ubuntu Sans) para dados, números tabulares e ações. Manter unidade em labels: tiles, s, shells, %, etc.
- Prototipar 16px base, 14–16px nos cartões compactos, 18–24px em vida/recursos e tamanho maior para título de resultado; ajustar por distância e densidade. Não impor 10px a dados necessários para sobreviver.
- Escala de espaçamento 4/8/12/16/24px como convenção inicial, sem criar lacunas que sacrifiquem tabuleiro.
- Controles touch críticos idealmente com área de 44×44 CSS px, mesmo que o glyph seja menor; separar ações irreversíveis do toque comum.
- Contraste de informação necessária: alvo de pelo menos 4,5:1 para texto/elementos comuns de gameplay e 3:1 para elementos grandes, conforme diretriz XAG 102 [10].

## 11. Responsividade e acessibilidade

Não basta compactar o desktop. Definir política de prioridade pela **área útil** real (viewport, razão de aspecto, orientação, safe areas, inputs disponíveis). O breakpoint de 720px existente é uma implementação a verificar, não lei de design.

| Contexto | Proposta |
|---|---|
| 1920×1080 / monitores largos | HUD nas extremidades, mapa central, comparação completa sob demanda |
| 1280×720 / notebook | Compactar cards e metadata, manter vital fixo e detail sob demanda |
| 768×1024 / tablet | Ajustar rail vs dock pela orientação e alcance do toque |
| 390×844 / smartphone retrato | Faixa superior vital, dock de cartas e sheet por necessidade; cancelamento fora do alcance do dedo sobre o alvo |
| 844×390 / smartphone paisagem | Evitar painel inferior alto; testar rail compacta com safe area e controles nas bordas |
| 320×640 / mínimo de teste | Sem clipping, sem scroll da página principal, sem perda de ações essenciais; conteúdo secundário pode rolar em sua região |

Acessibilidade é requisito do gameplay. As XAG recomendam contexto compreensível em controles [11]; no DOM do jogo web, WCAG 2.2 oferece referências de tamanho de alvo com exceções (AA 24×24; critério aprimorado AAA 44×44 [12–13]). O alvo interno de 44px é uma recomendação de design, não alegação de conformidade do produto.

- Foco visível, ordem previsível, atalhos explicados, suporte à navegação por teclado incluindo alvo espacial ou alternativa equivalente. Não interferir em atalhos do navegador/leitor de tela.
- Labels acessíveis de controles, status e custo; evitar `aria-live` atualizar a cada frame/kill. Anunciar eventos relevantes e agregados.
- Texto escalável/ opção de tamanho do HUD, contraste e legibilidade; investigar efeitos de zoom de navegador e manter operações de pinça do mundo distintas quando possível. Revisar `user-scalable=no`.
- Cor nunca é o único canal para invulnerabilidade, tempo, falta de dinheiro, dano ou seleção. Mostrar texto, padrão, forma/ícone e feedback sonoro opcional.
- Opções independentes: música, SFX, sons de alerta, redução de movimento e efeitos (partículas, números, flashes). `prefers-reduced-motion` deve ser respeitado também fora das transições CSS.
- Touch sem dependência de hover/hold obrigatório; alternativa simples para construir e inspecionar. Tooltips acionáveis sem hover em telas táteis.
- Dialogs mantêm foco e retorno ao acionador, e oferecem cancelamento; evitar bloqueio inadvertido do tabuleiro.
- Testar com leitor de tela, teclado, zoom, preferência de movimento reduzido, daltonismo simulado e jogadores reais. Não confundir testes automáticos de atributos com experiência acessível completa.

## 12. Interface fora da partida

| Tela | Objetivo | Informação essencial | Ação primária |
|---|---|---|---|
| Descent / seleção de missão | Decidir onde jogar | Região, progressão, dificuldade, bloqueios, missão seguinte | Dive / Continue |
| Briefing | Entender o desafio antes de entrar | Mapa, tipos de inimigo, entradas/rotas, condições especiais, conjunto de defesas | Dive |
| Tutorial | Aprender uma decisão por vez | Objetivo concreto e feedback da ação; controles disponíveis | Realizar ação no mundo |
| Catálogo | Aprender sem pressão | Defesa/variante, papel, efeitos, upgrades, limitações | Inspecionar/experimentar |
| Pausa | Controlar a sessão | Estado pausado, configurações, consequência de abandonar | Resume |
| Vitória | Entender o sucesso e continuar | Ondas, HP final, resultado, desbloqueio; métricas confiáveis | Próxima missão ou retornar |
| Derrota | Aprender sem punição visual | Progresso real, inimigos vazados, condições observadas | Retry |
| Configurações | Personalizar controle/visibilidade | Tamanho de UI, efeitos, volumes, input, idioma | Aplicar/voltar |

Tutoriais devem apresentar conteúdo no contexto da ação, sem texto concorrendo com inimigos; permitir reaprender e repetir quando apropriado. Ao mostrar resultados, evitar inferir causalidade sem telemetria: "8 inimigos vazaram" é observação; "você perdeu por não usar Laser" é hipótese, não fato.

## 13. Design system e arquitetura de implementação

**Componentes candidatos:** `VitalStat`, `ShellWallet`, `WaveStatus`, `WaveSpawnPreview`, `TimeControl`, `DefenseCard`, `DefenseQuickActions`, `DefenseDetails`, `UpgradeComparison`, `PlacementDock`, `SpellPicker`, `TacticalOverlay`, `StatusToast`, `MissionBrief`, `MatchResult`, `ConfirmDialog`, `HudPreferences`.

Os nomes indicam responsabilidade e não obrigam uma migração de framework. O domínio deve continuar independente da renderização. Reaproveitar HTML/DOM + Three.js + TypeScript/Vite. Não introduzir React global apenas para remodelar o HUD sem justificativa.

### Estado e fronteiras

```mermaid
flowchart TD
  D[GameSession / Economy / WaveDirector] --> V[Snapshot de leitura do HUD]
  V --> H[HUD e cards DOM]
  V --> P[Overlay projetado sobre Three.js]
  H --> I[Intent: selecionar, comprar, upgrade, spell]
  P --> I
  I --> D
  D --> F[Resultado validado / feedback]
  F --> H
  F --> P
```

- Derivar custo, níveis, cooldown, range, target modes e elegibilidade da simulação (`buildCostL1`, `buildDefenseUpgradeCompare`, `buildPlacedDefenseTooltipSpec`, economia e funções existentes). Nenhuma duplicação de regra em CSS/HTML.
- Separar estado de sessão (preparação, running, resultado) e modo de UI (idle, placement, selected, details, spell aim, pause/confirm). Definir transições permitidas e exclusão mútua de modos de interação, incluindo cancelamento e terminal.
- Segregar preferências persistentes (colapso, escala, efeitos) das decisões transitórias de jogo. Manter compatibilidade com preferências atuais ou migrá-las explicitamente.
- Atualizar DOM apenas quando dados visuais mudam; cachear miniaturas/render targets quando apropriado, medir custo de renderização de miniaturas animadas, pooling/limites em popups. Projeção espacial pode requerer atualização por frame, mas não reconstruir a árvore DOM a cada frame.
- Reservar zonas de UI na câmera, tratar resize/orientação e projeção. Garantir que clique em DOM não propague a compra no canvas por engano.
- Estados de falha/insuficiência devem refletir a resposta do domínio; nunca debitar recursos de forma otimista, antes de confirmar a compra.
- Sincronizar `docs/inventory-hud.md` e testes ao aprovar alterações. Não mudar regras de economia, progressão ou combate como efeito colateral do redesign.

## 14. Protocolo de playtest e métricas

Comparar baseline A (atual) com A compacta e B (dock). Primeiro testar tarefa a tarefa em protótipo; depois jogar as mesmas missões em builds equivalentes. Não comparar taxas de vitória em mapas diferentes sem controlar a dificuldade. Alternar ordem das versões para reduzir o efeito de aprendizagem. Recrutar inicialmente 5–8 pessoas com familiaridade variada com TD (amostra formativa, não inferência estatística); incluir mouse e touch.

| Tarefa | Medição | Critério inicial de aceitação (hipótese) |
|---|---|---|
| Identificar vida, saldo e onda em uma olhada | Correção e tempo; perguntar sem apontar | ≥90% acertos, até 3s para cada dado em teste formativo |
| Encontrar a defesa de slow | Tempo e escolhas erradas | ≥90% escolhas corretas; resultado melhor que baseline |
| Construir defesa válida | Tempo do primeiro intento até compra; tentativas | ≥90% sem orientação; nenhuma cobrança sem sucesso |
| Tentar tile bloqueado e cancelar | Erro identificado; gasto acidental | 100% das tentativas bloqueadas sem gastar; cancelamento em até uma ação acessível |
| Reconhecer entrada da próxima onda | Acurácia da rota/ameaça selecionada | ≥90% conseguem localizar a entrada correta |
| Fazer upgrade e explicar vantagem | Tempo e compreensão de nível/benefício | ≥90% explicam pelo menos uma mudança verdadeira |
| Pausar diante de emergência | Número de ações e tempo | Pausa acessível em uma ação; sem perturbar controle por engano |
| Usar magia de área no touch | Taxa de confirmação no alvo desejado | Sem confirmação acidental no script; entender onde/quem será afetado |
| Abandonar e retornar | Entender consequência/cancelar | Sem saída irreversível no primeiro toque involuntário |
| Navegar 5 min em onda densa | Observação de oclusão, fps, atraso visual | Reduzir colisões e ruído vs baseline; definir orçamento de performance por dispositivo antes de aprovar |

As metas acima são **propostas**, não benchmarks já alcançados. Com amostra pequena, relatar numeradores/denominadores (ex.: 7/8), mediana, variação, comportamento observado e falas autorizadas; não apresentar percentuais como precisão estatística. Capturar vídeo de teste somente com consentimento e não coletar informação pessoal desnecessária.

### Eventos de diagnóstico (se aprovados)

`defense_selected`, `placement_preview_started`, `placement_attempted`, `placement_result`, `placement_cancelled`, `upgrade_attempted`, `spell_aim_started`, `spell_cast_result`, `wave_sent`, `speed_changed`, `hud_panel_toggled`, `mission_result`. Propriedades mínimas: tipo de defesa, fase/nível, motivo categórico, layout variante, input, dimensões em faixas, tempo até ação. Não capturar nomes, texto livre, coordenadas precisas do usuário ou dados externos. O `src/analytics.ts` existente registra resultado de partidas em produção; não expandir telemetria em produção sem revisão e aprovação.

## 15. QA e critérios de entrega

Usar Vitest para modelo de estados, projeção/matemática quando determinística e regras de UI derivadas; Playwright para interação, foco, tamanhos e regressões. Há specs existentes `tests/e2e/mvp.spec.ts`, `defense-touch.spec.ts`, `defense-level-marker.spec.ts`, `tutorial.spec.ts`, `campaign-shop.spec.ts` e outros: ampliar conforme necessário em vez de recriar cobertura.

- Preparação, spawn, limpeza, próxima onda, pausa, vitória, derrota;
- Saldo insuficiente/exato, clique inválido, toque no limite, troca de seleção, cancelamento, fechamento/reabertura;
- Todas as seis defesas e níveis 1–3; aura sem targeting inútil; custo/benefício coerentes com regras;
- Multi-spawn, boss, inimigo blindado, tela cheia de VFX;
- HUD vital permanece acessível durante placement e spell aim; sem clipping/sobreposição indevida;
- Mouse, touch, teclado, resize/orientação, safe areas, escalabilidade e reduced motion;
- Estado de pausa/restauração, gerenciamento de foco, cancel e mensagens acessíveis;
- Clique/tap em painel não interage com tile subjacente; compra validada uma única vez;
- Sem regressões de campanha, progresso, abertura da missão ou resultados;
- Testar baixa performance: nenhum gasto duplicado em múltiplos frames, overlays continuam estáveis.

Capturas de referência por estado e viewport devem ser renderizadas e inspecionadas na versão em execução. A auditoria estática deste documento não substitui esse teste.

## 16. Roadmap recomendado

| Prioridade | Entrega | Evidência esperada |
|---|---|---|
| P0 — fundações | Definir hierarquia, modelo de modo de UI, fontes de verdade; visualizar baseline | Matriz de estados aprovada, capturas e task baseline |
| P0 — riscos de gameplay | Vital strip durante placement/mira; explicação do custo/validade; miniatura L1; distinção spawn/onda | Testes de compra, cancelamento, fases e leitura crítica |
| P1 — eficiência | Prototipar A e B, cards compactos com detalhes sob demanda, quick actions e pausa | Playtests comparativos; escolha fundamentada em tarefas |
| P1 — acessibilidade e mobile | Hit targets, zoom/escala, contraste, teclado, redução de efeitos, safe areas | Testes dos viewports, checklist humano e avaliações reais |
| P2 — inteligência tática | Melhorar previsão de ameaças, área de efeito correta, análise de sinergia e alertas de borda | Decisões melhores sem aumentar o ruído |
| P2 — meta e polimento | Briefings, resultados instrutivos, catálogo, consistência e identidade | Continuidade entre telas e ausência de regressões |

**Próxima ação recomendada:** capturar o estado atual, construir dois wireframes navegáveis (sem alterar regras), escolher um pequeno conjunto de tarefas e conferir a primeira evolução em uma onda de verdade. A decisão de layout não deve ser estética isolada. Não aprovar a implementação inteira antes dessa comparação.

## 17. Fontes e referências

Consultadas em 17/12/2026. Fontes de produto/contexto não são estudos controlados de usabilidade; os efeitos esperados aqui são inferências de design a validar. Imagens públicas são para referência crítica e não devem integrar o jogo.

1. Ninja Kiwi — [Bloons TD 6, apresentação e screenshots oficiais (Steam)](https://store.steampowered.com/app/960090/Bloons_TD_6/).
2. Netflix Help — [How to play Bloons TD 6](https://help.netflix.com/en/node/718990757024356). Descreve o fluxo móvel de colocar/upgrade/vender, não todas as versões de desktop.
3. Ironhide Game Studio — [Kingdom Rush, apresentação oficial (Steam)](https://store.steampowered.com/app/246420/).
4. Josh Bauer — [User Interface Analysis of Tower Defence Games](https://joshbauer94.wordpress.com/2014/11/08/user-interface-analysis-of-tower-defence-games/). Fonte secundária visual da versão histórica.
5. MobyGames — [Defense Grid: The Awakening, galeria de screenshots](https://www.mobygames.com/game/39581/defense-grid-the-awakening/screenshots/windows/). Fonte secundária visual, inclui tela tática, reconhecimento de ondas e construção.
6. Hidden Path Entertainment — [Defense Grid: The Awakening, apresentação oficial (Steam)](https://store.steampowered.com/app/18500/Defense_Grid_The_Awakening/).
7. PopCap — [Plants vs. Zombies GOTY, apresentação oficial (Steam)](https://store.steampowered.com/app/3590/Plants_vs__Zombies_GOTY_Edition/).
8. [Plants vs. Zombies (video game)](https://en.wikipedia.org/wiki/Plants_vs._Zombies_(video_game)), descrição secundária de seleção, moeda e recarga. [Screenshot público do jogo](https://www.gamewatcher.com/news/2014-09-05-plants-vs-zombies-game-of-the-year-edition-available-on-origin-for-free).
9. Ironhide — [Genesis Devlog #28: The Rework](https://www.ironhidegames.com/News/Details/522), 11/09/2026.
10. Microsoft — [Xbox Accessibility Guideline 102: Contrast](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/102).
11. Microsoft — [Xbox Accessibility Guideline 114: UI context](https://learn.microsoft.com/en-in/gaming/accessibility/xbox-accessibility-guidelines/114).
12. W3C — [Web Content Accessibility Guidelines (WCAG) 2.2, target size minimum](https://www.w3.org/TR/WCAG22/#target-size-minimum).
13. W3C — [Understanding SC 2.5.5: Target Size (Enhanced)](https://www.w3.org/WAI/WCAG21/Understanding/target-size).

**Referências internas:** `docs/inventory-hud.md`, `docs/style-bible.md`, `docs/combat.md`, `docs/waves.md`, `docs/economy.md`, `docs/upgrades.md`, `play/index.html`, `src/render/GameApp.ts`, `src/render/defense-cell-ui.ts`, `src/render/spawn-wave-preview.ts`, `src/render/supply-cards-ui.ts`, `src/game/defense-armory-meta.ts`, `src/game/placed-defense-tooltip.ts`, specs de `tests/e2e/`.
