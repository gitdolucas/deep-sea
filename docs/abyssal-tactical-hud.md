# Deep Abyss TD — nova interface gráfica

**Direção de design:** Abyssal Tactical Instruments  
**Status:** conceito visual aprovado; especificação de implementação proposta  
**Branch de destino:** `codex/abyssal-tactical-hud`  
**Data:** 17/12/2026

## 1. Visão e proposta visual

A nova interface transforma o HUD de Deep Abyss TD em um instrumento tático de exploração abissal: uma barra superior informa o estado da partida, um arsenal horizontal oferece as defesas disponíveis e os indicadores espaciais explicam o que está acontecendo diretamente no tabuleiro.

O princípio central é **board-first**: o diorama 3D permanece como protagonista. A UI deve facilitar observar, decidir, construir e reagir, sem esconder a cena nem exigir que o jogador navegue por painéis para encontrar ações recorrentes.

![Mockup aprovado — barra superior, previsão da próxima onda junto ao spawn, ghost de posicionamento, painel contextual e arsenal inferior](assets/abyssal-tactical-hud/hud-concept.png)

*Conceito de interface aprovado na conversa, criado sobre a imagem do tabuleiro. Vida, shells, tempo, quantidade de inimigos, preços, alcance e ilustrações são exemplos visuais — não valores de configuração nem novos assets de gameplay. A aparência final das peças deve seguir os modelos, variantes e níveis reais do jogo.*

### O que muda

| Interface anterior | Nova direção |
|---|---|
| Informações de missão e arsenal concentradas em rails | HUD vital unificado no topo; arsenal horizontal na base |
| Painéis ocultos durante o posicionamento | Vida, economia e fase da onda permanecem visíveis |
| Cards com vários atributos | Miniatura, nome e preço em posições fixas; detalhes sob demanda |
| Prévia de inimigos separada/configurada por entrada | Informação espacial ancorada ao portal correspondente |
| Ações de defesa e construção dispersas | Barra contextual de construção e ações próximas à torre |
| Interface e cena competindo por espaço | Elementos compactos nas bordas; área central reservada ao jogo |

A composição horizontal corresponde à opção B do [estudo de UI/UX](tower-defense-ui-ux-study.md), escolhida como direção desta proposta após a aprovação do mockup. O estudo anterior sugeria comparar A e B; os benefícios de usabilidade da opção escolhida ainda precisam ser validados em partidas reais.

## 2. Organização da tela

| Região | Componente | Conteúdo e comportamento |
|---|---|---|
| Topo | **Vital HUD** | Cidadela, shells, onda, fase, tempo, pausa, velocidade e envio de onda |
| Centro | **Game Board** | Terreno, rotas, inimigos, defesas, seleção e efeitos; área livre de painéis fixos |
| Junto à entrada | **Next Wave** | Retratos e quantidades de inimigos por portal; detalhes ao inspecionar |
| Sobre célula | **Placement Preview** | Ghost, tile selecionado, área de efeito, validade e motivo de bloqueio |
| Acima do arsenal | **Placement Dock** | Defesa selecionada, nível inicial, função, alcance, custo contextual e cancelamento |
| Base central | **Armory** | Seis defesas existentes, seleção visual, preço, disponibilidade e atalhos |
| Inferior esquerdo (desktop) | **Spells** | Entrada para escolha de magia, estados de uso e mira |
| Junto a defesa existente | **Quick Actions** | Upgrade, targeting quando aplicável e Details |
| Sob demanda | **Details / dialogs** | Comparações de nível, atributos, salvage, configurações e confirmações |

### Hierarquia de atenção

1. **Sobrevivência:** vida da cidadela, risco imediato, derrota e pausa.
2. **Decisão:** saldo, onda, fase, ferramentas disponíveis e preço.
3. **Contexto tático:** alcance, inimigos, seleção, melhoria e magias.
4. **Detalhe:** atributos completos, ajuda, catálogo e estatísticas.
5. **Ambientação:** bordas, brilhos, partículas e animações decorativas.

Informações de detalhe nunca devem disputar contraste com indicadores de sobrevivência. A prioridade é a cena, não uma sobreposição permanente de informações.

## 3. HUD vital superior

A barra superior deve ser única, estável e legível em preparação, combate, construção e mira de magia. Agrupar os seguintes componentes, mantendo separadores discretos e alinhamento consistente.

| Elemento | Apresentação | Regra funcional |
|---|---|---|
| **Citadel** | Escudo, HP atual/máximo e barra segmentada | Derivar da sessão; dano atualiza número e indicador, com feedback localizado |
| **Shells** | Ícone de concha e saldo destacado em dourado | Atualizar após gasto/ganho confirmado; sem débito durante prévia |
| **Wave** | Ícone, onda atual/total e estado textual | Distinguir preparação, spawn, limpeza e resolução |
| **Phase / Timer** | Badge com fase e contador quando aplicável | Exibir o significado real do tempo, sem inventar contagem em estados sem timer |
| **Pause** | Ação dedicada e estado inequívoco | Pausar e restaurar segundo as regras existentes |
| **Speed** | Multiplicador atual e seletor de velocidades | Reutilizar todas as velocidades suportadas, incluindo opções avançadas |
| **Send wave** | Botão primário ciano com ícone de play | Habilitar quando a sessão permitir; explicar indisponibilidade sem disparar ação |

A barra de vida deve oferecer uma leitura precisa do HP e atuar em conjunto com a representação 3D da cidadela.

![Referência artística existente — estados visuais de deterioração da cidadela](../assets/citadel/bastiao-abissal-estados.png)

*Arte de referência do projeto. As porcentagens da imagem ilustram a deterioração; o HUD deve acompanhar a vida efetiva e não pressupor que todos esses estados já estejam implementados.*

## 4. Arsenal inferior — Armory

O arsenal deve conter as seis defesas do jogo em ordem estável, sem introduzir novos tipos de torre.

| Defesa | Papel tático | Informação contextual |
|---|---|---|
| Arc Spine | Dano em cadeia | Alcance e saltos entre alvos |
| Tideheart Laser | Dano sustentado | Feixe e foco em alvo |
| Bubble Machine Gun | Dano de surto, curto alcance | Dispersão e projéteis |
| Vibration Zone | Controle, aura de lentidão | Área e intensidade de slow |
| Pressure Nautilus | Controle de área | Alcance, área de impacto e efeito de controle |
| Ink Veil | Suporte, redução de vazamentos | Área da aura e proteção da cidadela |

**Composição de cada card:** miniatura fiel à defesa a construir, nome, custo em shells, estado de disponibilidade e seleção, com atalho 1–6 quando relevante. Função e estatísticas adicionais aparecem no contexto de seleção, tooltip acessível ou detalhe; não devem tornar o dock permanentemente denso.

Exemplos dos assets já existentes no projeto:

| Arc Spine | Tideheart Laser | Bubble Machine Gun |
|:---:|:---:|:---:|
| ![Arc Spine — variante Basalto](../assets/defenses/arc-spine/basalto/arc-spine-inventory.png) | ![Tideheart Laser — Astrolábio](../assets/defenses/tideheart-laser/astrolabio/tideheart-laser-astrolabio-inventory.png) | ![Bubble Machine Gun — Craca](../assets/defenses/bubble-shotgun/craca/bubble-shotgun-craca-inventory.png) |

| Vibration Zone | Pressure Nautilus |
|:---:|:---:|
| ![Vibration Zone — Bronze Gong](../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-inventory.png) | ![Pressure Nautilus](../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-inventory.png) |

*Essas imagens demonstram a linguagem visual e variantes existentes. O renderer deve selecionar a miniatura correspondente ao modelo/variante e nível real. Ink Veil permanece no arsenal, utilizando seu modelo atual; o mockup acima já demonstra sua posição e identidade visual.*

### Estados

- **Disponível:** custo legível e seleção possível.
- **Selecionada:** outline ciano, destaque inequívoco e dock contextual associado.
- **Saldo insuficiente:** preço e nome continuam legíveis; mostrar o déficit. Permitir inspeção/prévia sem efetivar compra, conforme o comportamento atual.
- **Bloqueada:** explicar restrição do tutorial, missão, ou sessão; não confundir com falta de dinheiro.
- **Compra confirmada:** atualizar saldo, converter ghost em modelo real e aplicar feedback breve.
- **Sessão encerrada:** impedir compras e finalizar a interação.

Mostrar custo real do próximo objeto a construir (L1); não exibir miniatura de L3 como se fosse L1. Um card selecionado não equivale a uma compra.

## 5. Construção e leitura espacial

Ao escolher uma defesa, o jogador entra no modo de posicionamento sem perder acesso aos indicadores vitais.

- **Ghost:** prévia semitransparente da defesa, alinhada ao tile realmente selecionado.
- **Footprint:** borda do tile ou área ocupada.
- **Alcance:** contorno ciano tracejado e preenchimento sutil; para outras funções, representar a área real (aura, cone, impacto ou cadeia) quando essa informação for suportada.
- **Validade:** símbolo de confirmação e texto como `Valid placement`; para bloqueio, símbolo de erro com motivo (rota, decoração, ocupado, fora do mapa ou falta de shells).
- **Dock contextual:** nome, nível inicial, função, alcance/unidade e custo projetado; botão **Cancel** visível, com atalho Esc. A barra deve ocupar a faixa imediatamente acima do arsenal, sem encobrir o objeto escolhido.
- **Confirmação:** clique/toque segundo a interação existente, com validação atômica no domínio. Nenhuma compra no hover ou ao apenas selecionar um card.

```mermaid
flowchart TD
    A[Selecionar defesa] --> B[Prévia: ghost, tile e área]
    B --> C{Tile e saldo válidos?}
    C -->|Sim| D[Confirmar construção]
    D --> E[GameSession valida a ação]
    E -->|Aceita| F[Construir + atualizar saldo]
    E -->|Rejeitada| G[Explicar motivo]
    C -->|Não| G
    G --> B
    B --> H[Cancelar / Esc]
    H --> I[Voltar ao modo normal]
```

No toque, garantir prévia e confirmação sem depender de hover; preservar o fluxo de câmera/gestos do jogo. Cancelar não pode debitar recursos, deixar ghost residual ou impedir a seleção de outra defesa.

## 6. Seleção, níveis e melhorias

Ao selecionar uma defesa construída, o tabuleiro mostra sua seleção e alcance. Ações frequentes ficam próximas à defesa: **Upgrade**, **Targeting** (apenas quando suportado) e **Details**.

A inspeção detalhada deve informar:

- Nome, variante e nível atual.
- Atributos e efeitos reais do nível atual.
- Próximo nível, custo e comparação clara dos atributos/efeitos que mudam.
- Estado de saldo, limite de nível e motivo de indisponibilidade.
- Prioridade de targeting atual e opções permitidas.
- Salvage e valor de devolução, com consequência antes de executar.

![Referência existente de conceitos de evolução da Arc Spine](../assets/defenses/arc-spine/conceitos-3d-l1-l3.png)

*Referência artística de evolução; preservar suporte multinível presente na main. A UI deve consultar a definição de níveis/regras do jogo, e não assumir estatísticas, aparência ou nível máximo a partir desta arte.*

O drawer de detalhes só abre sob demanda. Se sua abertura alterar temporariamente a velocidade de simulação, comunicar o estado e restaurar a velocidade escolhida ao fechar. Ações contextuais não devem cobrir a rota ou disputar posição com a prévia de entrada; tratar colisões e bordas do viewport.

## 7. Próxima onda e inteligência tática

O indicador **Next Wave** é associado espacialmente ao portal de entrada por linha ou marcador discreto. Exibe retratos e quantidade de cada tipo previsto, com detalhes acessíveis por clique/toque/hover.

Para mapas com múltiplos spawns:

- Um indicador por entrada relevante, usando a composição real atribuída à entrada.
- Posicionamento adaptativo para evitar sobreposições, bordas e HUD.
- Se o portal estiver fora da área visível, evitar um elemento interativo invisível; indicar a direção ou oferecer detalhes de maneira acessível.
- Não somar os inimigos de todas as entradas e repetir a informação em cada portal.

| Estado | Significado para o jogador |
|---|---|
| Preparation | Tempo/condições para a próxima onda |
| Spawning | Inimigos estão entrando; progresso de spawn, se exibido |
| Clearing | Spawn finalizado; ainda há inimigos em campo |
| Complete | Onda verdadeiramente resolvida |
| Defeat / Victory | Resultado real da partida, sem falsificar progresso |

O contador de inimigos que entraram não equivale a inimigos eliminados. O botão de envio antecipado só deve iniciar uma onda quando a sessão autorizar.

## 8. Spells e feedback de combate

O botão **Spells** abre a escolha de magias sem poluir a barra principal. Reaproveitar as cartas, regras de aquisição/uso, efeitos e limites já existentes.

| Freeze | Armor Break | Citadel Repair | Defense Boost |
|:---:|:---:|:---:|:---:|
| ![Arte Freeze](../public/assets/supply-cards/freeze.jpg) | ![Arte Armor Break](../public/assets/supply-cards/armorBreak.jpg) | ![Arte Citadel Repair](../public/assets/supply-cards/citadelRepair.jpg) | ![Arte Defense Boost](../public/assets/supply-cards/defenseBoost.jpg) |

*Assets de supply cards existentes. Não representam garantia de disponibilidade em todas as partidas.*

- Apresentar nome, efeito, custo, disponibilidade, limite de uso e motivo de bloqueio.
- Magia de área: seleção, mira/área real, informação de alvos quando suportada, confirmação e cancelamento.
- Magia global: apresentação clara do efeito e confirmação conforme regra atual.
- Após conjuração, atualizar o estado apenas com base no resultado da sessão.
- Manter HP, shells, fase, tempo e pausa acessíveis durante a mira.

Feedback de combate: dano à cidadela recebe prioridade sobre efeitos decorativos; ganho/gasto de shells deve ser perceptível; alertas, barras de inimigos e números de dano precisam ser legíveis em ondas densas. Usar movimento breve e localizado, evitando flashes de tela inteira e painéis intrusivos.

## 9. Design system — Abyssal Tactical Instruments

A identidade é de instrumentação subaquática: navy profundo, superfícies minerais, contornos azul-petróleo, ciano bioluminescente e ouro para os recursos. A ambientação deve complementar os materiais do tabuleiro, sem substituir a arte original.

| Token | Cor candidata | Aplicação |
|---|---|---|
| `surface-base` | `#040A12` | Fundo de alto contraste |
| `surface-panel` | `#0A1628` | Painéis e cards |
| `text-primary` | `#DCE8F0` | Números, nomes e ações |
| `text-muted` | `#8AA4B8` | Descrição secundária |
| `accent-cyan` | `#3EE8FF` | Seleção, foco, ação primária |
| `status-positive` | `#7AF8D2` | Sucesso e validade |
| `status-danger` | `#FF5C6C` | Perigo, danos e erros |
| `resource-gold` | `#FFCB75` | Saldo e custos; tom ilustrativo |
| `accent-special` | `#9B78F2` | Magias e efeitos especiais |

Valores são pontos de partida, não cores extraídas precisamente do mockup ou um padrão já validado. Reutilizar tokens existentes e conferir o contraste sobre o cenário real.

- **Tipografia:** UI sans consistente (preservar Ubuntu Sans se continuar sendo a fonte vigente); números tabulares, labels curtos e unidades explícitas. Valor vital 18–24 px e corpo 14–16 px como ponto de partida.
- **Superfícies:** bordas finas e cantos moderados; backing escuro suficiente sob um cenário brilhante. O brilho ciano é reservado a seleção/ação, não aplicado a todos os cards.
- **Espaçamento:** escala inicial 4/8/12/16/24 px.
- **Ícones:** silhuetas consistentes e legíveis, complementadas por texto onde o significado não for evidente.
- **Acessibilidade:** nunca depender exclusivamente de cor; combinar símbolo, label, foco e contraste. Reduzir movimento e efeitos segundo preferências.
- **Idioma:** preservar a nomenclatura e o idioma atuais do jogo (por exemplo `Citadel`, `Shells`, `Wave`, `Spells` e nomes públicos das defesas); não rebatizar entidades nesta PR.

## 10. Layout responsivo

Desktop/notebook: barra vital no topo, dock horizontal centralizado no rodapé, magias no canto inferior e indicadores no mundo. Reservar altura de UI na composição da câmera, preservando o portal, a rota e a cidadela.

Tablet e mobile: manter a mesma hierarquia, mas reorganizar os controles:

- Retrato: status vital compacto acima; controles de tempo sempre acessíveis; arsenal inferior rolável e detalhes em sheet.
- Paisagem: reduzir altura do dock, considerar controles compactos nas extremidades de acordo com o espaço da cena.
- Priorizar área de toque recomendada de 44×44 CSS px para controles importantes; preservar safe areas.
- Sem scroll da página principal, clipping, controles essenciais escondidos ou dependência exclusiva de hover.
- Ajustar a projeção de labels à orientação e aos painéis abertos; nenhum clique em DOM deve propagar uma compra ao canvas.
- Suportar teclado, foco visível, Esc para cancelamento/fechamento, labels acessíveis e redução de movimento.

Testar 1920×1080, 1280×720, 768×1024, 390×844, 844×390 e 320×640. O mockup aprovado representa desktop; o comportamento mobile é uma especificação proposta, ainda sem mockup final ou teste real.

## 11. Arquitetura e implementação

A nova interface deve mudar a apresentação e a organização das interações, não as regras de balanceamento. Reutilizar a arquitetura presente no jogo: TypeScript, Three.js, DOM/CSS e componentes/renderer já existentes.

| Área | Referências iniciais no código |
|---|---|
| Estrutura do HUD | `play/index.html`, `src/render/GameApp.ts` |
| Defesas, papel e nomenclatura | `src/game/defense-armory-meta.ts` |
| Inspeção, targeting e melhorias | `src/render/defense-cell-ui.ts`, `src/render/defense-level-marker.ts`, `src/game/placed-defense-tooltip.ts` |
| Previsão por entrada | `src/render/spawn-wave-preview.ts` e respectivo CSS |
| Magias | `src/render/supply-cards-ui.ts`, módulos de supply cards e efeitos associados |
| Fonte de verdade | `GameSession`, economia, componentes de ondas, regras de construção e combate |

```mermaid
flowchart LR
    A[GameSession e regras] --> B[Estado de leitura da UI]
    B --> C[HUD, Armory, Spells]
    B --> D[Overlays projetados sobre a cena 3D]
    C --> E[Intenção do jogador]
    D --> E
    E --> A
    A --> F[Resultado validado e feedback]
    F --> B
```

- Separar estado da sessão (preparação, combate, resultados) e modo de interação (idle, placement, selected, details, spell aim, pause).
- Um único fluxo de confirmação por ação: custo, elegibilidade, alcance, tipo, níveis, targeting, timer e composição da onda derivados das regras atuais.
- Preferências de layout e escala independentes de estado de gameplay.
- Atualizar DOM quando informações mudarem e projetar overlays sem reconstruir grandes listas a cada frame.
- Preservar compatibilidade com mapas, diferentes números de entradas, variantes, níveis e tutorial.
- Revisar documentação de inventário/HUD e testes junto da mudança.

## 12. Plano de implementação e critérios de aceite

| Etapa | Escopo |
|---|---|
| P0 — estrutura | Nova barra superior, arsenal inferior, estados e componentes reutilizados |
| P0 — placement | Preview, dock contextual, validade, cancelamento e HUD vital persistente |
| P1 — contexto | Previsão projetada por spawn, inspeção, níveis, quick actions, magias |
| P1 — responsividade | Notebook, touch, teclado, câmera, safe areas, foco e contraste |
| P1 — QA | Testes e capturas por estado/viewport, playtest das tarefas críticas |
| P2 — refinamento | Controle de ruído, animações, opções de HUD e evolução de briefing/resultados |

### Checklist da PR

- [ ] HUD vital permanece legível em preparação, spawn, limpeza, seleção, construção e mira de magia.
- [ ] As seis defesas e suas variantes/níveis existentes funcionam; nenhum preço ou atributo é hardcoded a partir do mockup.
- [ ] Construção válida, saldo exato/insuficiente, tile inválido, cancelamento e troca de seleção não causam compras indevidas.
- [ ] Upgrade, targeting aplicável e salvage refletem as regras atuais.
- [ ] Next Wave identifica corretamente cada spawn, inclusive mapas multientrada.
- [ ] Pausa, velocidade, envio de onda e estados de vitória/derrota continuam consistentes.
- [ ] Magias globais/de área funcionam, com limites de uso e custo reais.
- [ ] Mouse, teclado, touch e redimensionamento não provocam overflows, cliques através do HUD ou perda de controles essenciais.
- [ ] Sobreposições espaciais acompanham o tabuleiro e não encobrem sistematicamente a defesa, o portal ou a cidadela.
- [ ] Nenhuma alteração de balanceamento, IA, progressão, mapa ou mecânica é introduzida inadvertidamente.
- [ ] Build, testes unitários e E2E relevantes passam; capturas reais de desktop e mobile revisadas.

Usar `npm run build`, `npm test` e `npm run test:e2e` conforme o ambiente. Ampliar os testes existentes de MVP, touch, níveis, tutorial e campanha. Validar a legibilidade em ondas densas e executar tarefas de identificação do HP/saldo, construção, upgrade, cancelamento, reconhecimento do spawn e pausa.

## 13. Escopo e referências

**Dentro da primeira evolução:** interface da partida, organização visual e interações existentes representadas no conceito.  
**Fora do escopo inicial:** novos sistemas de gameplay, rebalanceamento, redesign da campanha/loja, substituição de modelos, troca de framework, telemetria nova. Esses itens exigiriam suas próprias decisões.

A implementação deve ser comparada com a referência visual do início deste documento, mas **fidelidade ao gameplay e legibilidade têm prioridade sobre a reprodução pixel a pixel de uma imagem conceitual**.

- Mockup aprovado: [hud-concept.png](assets/abyssal-tactical-hud/hud-concept.png)
- Pesquisa, benchmark e referências: [Estudo de UI/UX para Tower Defense](tower-defense-ui-ux-study.md)
- Documentação existente: [Inventory HUD](inventory-hud.md), [Style Bible](style-bible.md)
- Assets visuais: `assets/defenses/`, `assets/citadel/` e `public/assets/supply-cards/`

> Este documento é um handoff de design, não uma evidência de features implementadas. Nenhuma alteração no código do jogo foi feita para criá-lo; o mockup e as propostas de responsividade/acessibilidade serão validados na branch de implementação.
