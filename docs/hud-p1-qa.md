# Deep Abyss TD — QA do HUD P1

Playtest integrado e checklist da seção 12 de `abyssal-tactical-hud.md`. Execução em 17/12/2026.

## Checklist de aceitação da PR

| Item da especificação | Resultado | Evidência |
|---|---|---|
| HUD vital legível nos estados da partida | OK | HP, shells, onda, progresso, pausa, velocidade e Send Wave verificados durante preparação, spawn, limpeza, inspeção, construção e mira. Capturas desktop e mobile. |
| Seis defesas, variantes e níveis existentes | OK | Arc Spine, Bubble Machine Gun, Vibration Zone, Tideheart Laser, Pressure Nautilus e Ink Veil, todas construídas e evoluídas de L1 a L3. Modelos, indicador de nível e aura de Ink Veil verificados. |
| Construção, saldo exato/insuficiente, cancelamento e troca de seleção | OK | Tile válido e rota proibida, saldo chegando a zero, custo faltante, troca de defesa, Escape, toque interrompido. Nenhum gasto indevido. |
| Upgrade, Targeting e Selling | OK | Custo e diferenças entre níveis comparados com as funções do jogo, targeting alternado quando disponível, venda confirmada pelo valor de salvage real. |
| Previsão individual por spawn | OK | Simulação com dez portais A–J, quantidades por tipo de inimigo, previsão fora do tabuleiro e lista alternativa para portais fora da vista. |
| Pausa, velocidade, envio de onda, vitória e derrota | OK | Partida pausada preserva tempo de simulação. Envio, spawn, limpeza, aceleração, vitória e derrota exercitados com o HUD real. |
| Magias globais e de área | OK | Citadel Repair bloqueado com HP cheio e consumido após dano. Freeze, Armor Break e Defense Boost exercitados com mira, alcance, elegibilidade, cancelamento e estoque real. Compra e carteira da campanha verificadas. |
| Mouse, teclado, toque, resize e acessibilidade | OK | Seis viewports e safe areas, controles principais de pelo menos 44 px, contraste do HUD vital ≥ 4,5:1, foco, Escape, modal, teclado no tabuleiro, rotação, zoom, toque e gesto de dois dedos sem compra. |
| Sobreposições espaciais e câmera | OK | Ações, indicadores de alcance, previsão e mira acompanham a projeção. Capturas verificadas em mapa multientrada e onda densa, com detalhes abaixo do HUD vital. |
| Regras, balanceamento, IA, mapas e progressão | OK | Revisão de diff e regressões de sessão, economia, combate, terreno, campanhas e tutorial. Nenhum valor de gameplay foi extraído do mockup. |
| Build, unitários, E2E e capturas | OK | Build, suíte unitária, bateria E2E relevante e capturas de partidas executadas pelo navegador. |

## Playtest integrado

- **Arsenal completo.** Partida de teste com as seis defesas habilitadas e shells iniciais calculadas a partir do custo real de construir e evoluir todas. Cada defesa passa por prévia, construção, inspeção, L2, L3 e venda. A confirmação concilia o saldo com o custo e o reembolso do jogo. Ao final, uma Arc Spine L3 derrota a primeira onda de Lantern Bend.
- **Onda densa.** Symmetric Circuit, tabuleiro original de dez portais e onda 7 original com 88 inimigos provenientes de sete portais. Durante a partida, previsão, pausa, zoom, Freeze, redimensionamento para mobile, limpeza e derrota. Capturas feitas durante o combate real, incluindo pelo menos 35 inimigos vivos simultaneamente.
- **Seis viewports.** 1920 × 1080, 1280 × 720, 768 × 1024, 390 × 844, 844 × 390 e 320 × 640. Safe areas emuladas com recortes laterais e inferiores em paisagem, superiores e inferiores em retrato. Testes de foco, contraste, controles, sobreposição e ausência de scroll involuntário.

Os cenários controlados alteram somente as fixtures da sessão de teste (arsenal, preparação, seleção de onda, saldo inicial e estoque de um consumível). Preços, alcance, dano, inimigos e regras são lidos da implementação existente.

## Correções de QA

- Inspeção com movimento reduzido acumulava zoom a cada abertura. O último frame da transição agora restaura o zoom de origem, inclusive após vender a defesa.
- A gaveta de detalhes podia cobrir o HP, e dicas sobrepostas ocultavam a torre inspecionada. A posição da gaveta e do painel de magias usa a altura medida do HUD vital. Dicas de gameplay são ocultadas durante construção, seleção, inspeção, mira e combate, liberando a visão da torre e da cidadela.
- O pan automático do cursor de teclado podia persistir após cancelar a mira. O pan anterior é recuperado ao sair da navegação pelo tabuleiro, respeitando a interação explícita do jogador com a câmera. Orientação e resize mantêm o enquadramento automático quando a câmera estava no zoom padrão.
- O teste de oclusão do marcador de nível ainda usava a assinatura removida pelo jogo em `fb8e1ac`. Atualizado para o comportamento atual, em que o marcador passa à frente de sua própria defesa e pode ser ocluído por outro objeto em primeiro plano.

Cobertura ampliada em `tests/e2e/hud-integrated.spec.ts` (dois playtests e uma regressão das dicas de missão) e `tests/e2e/hud-responsiveness.spec.ts` (regressões de câmera e capturas por viewport). Os probes de câmera e sessão preservam as opções de início da partida, incluindo a visibilidade das dicas na campanha. Nenhuma alteração de balanceamento, mapas, progressão, IA ou efeitos de magias foi feita nesta etapa.

## Execução e limites

- Build de produção aprovado com os avisos já existentes de tamanho de chunks.
- Testes unitários aprovados, 456 em 57 arquivos.
- 44 cenários E2E distintos aprovados. Bateria completa de 43 casos com um worker (4min30s), seguida da revalidação dos seis cenários afetados pelo ajuste visual e da nova regressão de dicas de missão.
- E2E executados em Chromium headless com ANGLE Metal na GPU Apple M4 Pro e um worker. A renderização por software e a execução concorrente provocaram timeouts na primeira bateria.
- `tsc --noEmit` mantém 47 diagnósticos preexistentes. O QA eliminou o erro de assinatura do teste de marcador e não introduziu diagnósticos novos.
- O mobile foi validado em navegador Chromium emulado, com gestos e safe areas via CDP. Aparelhos iOS/Android físicos e leitores de tela reais não foram utilizados.

A suíte relevante inclui `mvp`, `tutorial`, `campaign-shop`, `placement`, `defense-touch`, `defense-level-marker`, `tower-inspection`, `spawn-wave-preview`, `hud-responsiveness`, `terrain-height-tint`, `combat-audio` e `hud-integrated`. As capturas são geradas no diretório de resultados do Playwright durante os dois playtests e os testes de responsividade.
