# Estudo de VFX do Deep Abyss TD

A implementação de bolhas e a comparação no mesmo replay estão no [perfil antes e depois](bubble-fx-profile.md).

**Prioridade 1 — bolhas.** Na onda encenada, 24 colunas simultâneas já ocuparam todo o pool. No pico, os VFX de ataque somaram 49 draw calls. A captura mostra bolhas cobrindo inimigos, e o teste de reciclagem confirmou recriação de buffers mesmo com um único objeto no pool.

**Prioridade 2 — Ink Veil.** A aura ocupa muita tela, sobrepõe o tabuleiro e emite erro de blending. Foi o efeito mais caro no teste isolado de múltiplas instâncias.

**Prioridade 3 — Current Cannon.** O projétil faz 10 draw calls. O funil de impacto tem silhueta própria, mas a rotação quase some e o decal compete com a leitura do alvo.

## Onda com combate ativo

![Siege Meridian aos 5,7 s, com bolhas sobre a trilha, torres e feixes](vfx/battle-peak.jpg)

Captura acima no pico de custo incremental. Colunas brancas de spawn e acerto, projéteis azuis e anéis de impacto disputam a mesma área. Os feixes ainda indicam origem e alvo com clareza.

| Draw calls por frame | Mediana | P95 | Frame aos 5,7 s |
|---|---:|---:|---:|
| Cena completa | 160 | 207 | 216 |
| Ataques ocultos | 138 | 167 | 167 |
| Diferença no mesmo frame | **25** | **43** | **49** |

Cenário de captura de Siege Meridian, cinco torres, combate de `GameApp`. Foram 131 amostras entre 3 e 16 s, a cada 0,1 s de simulação. Câmera fixa, resolução 1280 × 720, DPR 1. Cada amostra renderizou a mesma cena com os efeitos de ataque visíveis e ocultos. As colunas de spawn compartilham o grupo de bolhas e entram na diferença. Cenário, inimigos, ondas de Vibration Zone, animações das torres e cáusticas ficaram em ambos os passes. O cenário usa o modo de captura, que suprime partes do HUD, e a composição tem cinco torres, sem Ink Veil. [Cenário e composição](../src/render/promo-scenario.ts) · [Loop de captura](../src/render/GameApp.ts#L973).

Aos 5,7 s havia 14 inimigos, 24 colunas de bolha, quatro anéis de pop, três projéteis de bolha, um projétil e uma coluna do canhão, dois feixes e nenhum arco ativo. Em toda a amostra, observei até 13 projéteis de bolha vivos ao mesmo tempo com uma torre L3. Nos 14 pares de consultas de GPU, a diferença teve mediana de **−0,02 ms** e variou de **−1,12 a +1,21 ms**. Os pares ficaram ruidosos demais para atribuir um ganho de FPS à remoção dos ataques nesse cenário.

[Bolhas L3 em voo](vfx/battle-bubble.jpg) · [Impactos sobre a trilha](vfx/battle-impact.jpg) · [Showcase completo](vfx/showcase.jpg).

## Stress isolado

Chrome headless 159, Apple M4 Pro, ANGLE/Metal, Three.js 0.183.2. Camera perspectiva a 50°, 1280 × 720, DPR 1, MSAA ligado. Efeitos reais do render em cena vazia, um ou oito emissores em grade, mesma pose para todos os frames de cada ensaio. Contagem via `renderer.info.render`. GPU via `EXT_disjoint_timer_query_webgl2`, 16 draws por caso, incluindo o clear. A cena vazia deu 0,28 ms de mediana. Formato e área projetada variam por efeito. Valores perto do clear e inversões entre um e oito emissores têm baixa resolução prática nesta coleta.

| Efeito isolado | Draw calls 1 / 8 | Trabalho com 8 | GPU mediana 1 / 8 |
|---|---:|---|---:|
| Bubble Shotgun L3, voo | 7 / **56** | 728 pontos | 0,75 / **3,33 ms** |
| Bubble Shotgun L3, todos os projéteis acertam | 21 / **136** | 2.304 pontos, 5.824 triângulos | 7,42 / **3,11 ms** |
| Tideheart L3, três feixes | 3 / 24 | 48 triângulos | 0,29 / 0,24 ms |
| Arc Spine L3, seis alvos | 7 / 56 | 1.056 pontos, 6.144 triângulos | 0,28 / 0,12 ms |
| Current Cannon L3, voo | 10 / **80** | 6.696 segmentos, 512 triângulos | 0,32 / 0,73 ms |
| Current Cannon, coluna + decal | 2 / 16 | 6.928 triângulos | 0,44 / 0,42 ms |
| Ink Veil L3, aura | 3 / 24 | 512 pontos, 98.200 triângulos | **9,15 / 38,76 ms** |
| Vibration Zone L3, ondulação ativa | 1 / 1 | 1.792 triângulos | 0,32 / 0,32 ms |

- Sete acertos de Bubble L3 geram sete anéis, duas chamadas por anel transparente `DoubleSide`, mais sete colunas. O stress de oito rajadas solicita 56 de cada, recebe **24 colunas e 56 anéis**. O caso isolado de um emissor concentra áreas de sprites em torno de um acerto. Isso, o teto de colunas e a variação da consulta impedem usar os dois tempos como curva de escala.
- A tabela exclui animações de torre, inimigos e DOM. O teste do canhão fixou o decal em 2,2 tiles para a pose amostrada. O raio de splash L3 em combate é 2,9 tiles. [Balanço](../src/game/combat-balance.ts#L70).
- Reproduzir com `npm run dev`, `/visual-showcase.html` e `/promo.html?capture=1`. No isolado, chamar os mesmos criadores de FX da tabela abaixo. Usar semente fixa para arcos e faíscas, 1/8 emissores, idades congeladas e câmera idêntica dentro de cada par. No combate, avançar `captureFrame` a 1/120 s, medir a cada 12 passos e alternar visibilidade antes de cada desenho. Guardar draw calls, pontos, linhas, triângulos, tempo GPU e contagem ativa por efeito.

### Preset temporário de menor densidade

Teste A/B com oito emissores, duas rodadas por preset, em DPR 1 e 2. Alterei parâmetros na memória do navegador. No voo, usei 6 pontos por projétil, multiplicador de tamanho 2,8 e clamp de 2–52 px físicos. No splash, usei multiplicador de densidade 0,35, multiplicador de tamanho 2,8, teto de 36 px e duração de 0,437 s.

| Caso | Pontos padrão | Pontos teste | Draw calls nos dois |
|---|---:|---:|---:|
| Voo L3 | 728 | 336 (−54%) | 56 |
| Splash L3 | 2.304 | 312 (−86%) | 136 |

Reduzir densidade alivia a quantidade de sprites sobrepostos. O custo de submissão pede batching separado. As medianas GPU oscilaram entre rodadas. Em DPR 2, por exemplo, voo padrão deu 2,03–3,50 ms e o preset reduzido, 2,21–3,05 ms. Uso esses números como teste de sensibilidade, com leitura visual e ganho de GPU ainda por validar. O Ink Veil isolado continuou perto de 10 ms em DPR 2 ao trocar só as partículas de `multiply` para `normal`. Vale medir disco e domo em passes separados.

### Reciclagem de bolhas

Teste com **100 emissões sequenciais de uma coluna de spawn**. Renderizei cada emissão e deixei expirar antes da próxima. Interceptei `createBuffer`, `bufferData` e `deleteBuffer` no contexto WebGL.

| Momento | Objetos no pool livre | Geometrias registradas | Buffers criados | Uploads | Exclusões |
|---|---:|---:|---:|---:|---:|
| Após 100 emissões | 1 | 1 | 600 | 600 | 0 |
| Após `disposeBubbleColumnFx` | 0 | 0 | 600 | 600 | 6 |

A cada spawn, `fillColumnGeometry` troca seis atributos. O descarte do Three.js percorre os atributos atuais. O teste confirma que **594 buffers ficaram sem exclusão explícita até esse ponto**. O momento de recuperação desses recursos pelo navegador ou driver ficou sem medição. `renderer.info.memory.geometries` sozinho esconde o problema. [Criação de atributos](../src/render/bubble-column-fx.ts#L370) · [Pool e descarte](../src/render/bubble-column-fx.ts#L496).

## Bolhas

### Voo e emissão

**Leitura 2/5.** As rajadas têm cone claro, mas os contornos concêntricos viram novelos. À distância, a bolha L3 parece um conjunto de aros do tamanho do inimigo. Há 3/5/7 projéteis por tier, cada um com 13 pontos no padrão atual. Cada projétil tem um `Points`, material próprio, tamanho limitado em pixels físicos e culling desativado. Parsing das cores e cópia dos uniforms de preset rodam a cada frame. O pool cresce até o maior número visto na sessão.

**Proposta.** Uma bolha principal por projétil, com bordo fino, miolo translúcido, reflexo deslocado e 2–4 satélites menores. O rastro afina no sentido contrário ao disparo. L1→L3 se lê pela abertura do cone, número de projéteis, bicos laterais e qualidade do pop. Preservar pressão no bico, recoil, saída dos bicos animados e posição de colisão. Em zoom baixo, usar só a bolha principal e os satélites grandes.

**Implementação.** Um lote de quads instanciados para voo, com tamanho e formato coerentes em pixels CSS. Dados por instância guardam origem, direção, escala, tier e seed. Usar bounds conservadores por região, incluindo wobble. Cachear preset convertido e uniforms por revisão. Deixar geometria de alta densidade seletiva para câmera próxima. `EnemyTrails`, `VibrationZoneRipples` e os vents já usam buffers instanciados no projeto.

[Captura do voo L1](vfx/bubble-flight.jpg) · [Captura do voo L3](vfx/battle-bubble.jpg) · [Projéteis no render](../src/render/bubble-attack-fx.ts#L282) · [Pressão e bicos](../src/render/bubble-shotgun-tower.ts#L42).

### Pop, splash e spawn

**Leitura 2/5.** Capturei anel tão espesso que parece disco, mais uma coluna branca com bordas sobrepostas. O preset multiplica a duração base por oito. Coluna de bico/spawn dura **4,0 s**. Colunas de acerto/splash duram **2,56/3,04 s**. Acerto comum e splash já batem no clamp de 96 pontos por coluna. A mesma fila de 24 mistura spawn, bico e impacto, admitindo por ordem de chegada. Anéis criam material e geometria por evento, com fade em 0,39 s comum e 0,30 s splash.

**Proposta.** Acerto comum com pulso curto, bordo que se rompe e poucos glóbulos subindo. Splash L3 com borda mais larga e onda rasa no chão. Usar a área real de splash como referência visual. Spawn com pluma vertical fina, menos branca que o acerto. Bico com sopro curto acompanhando o tiro. Primeiro teste de duração, **0,25–0,45 s** no impacto e **0,5–0,8 s** no spawn. Priorizar impacto L3 visível sobre plumas ambientais e satélites, principalmente perto da trilha.

**Implementação.** Manter buffers fixos ou instanciar uma geometria base, com seed e parâmetros de emissão em atributos. Atualizar só faixas alteradas e animar idade no shader. Reaproveitar um lote de anéis de face única ou com `forceSinglePass` se a câmera exigir frente e verso. Agregar impactos no mesmo alvo ou tile em poucos frames, mantendo o primeiro pop e o sinal de splash. O render recebe todas as colisões e consolida só o feedback visual. Usar limites por cobertura em tela e classe de evento.

[Captura do pop L1](vfx/bubble-pop.jpg) · [Tuning das colunas](../src/render/bubble-column-fx-tuning.ts#L80) · [Evento do spawn](../src/game/game-session.ts#L110) · [Evento no acerto](../src/game/bubble-projectiles.ts#L141) · [Anéis](../src/render/bubble-attack-fx.ts#L365).

## Laser

**Leitura 4/5.** Tideheart tem núcleo claro, halo, origem presa aos cristais e alvo acompanhado. L1/L2/L3 usam até 1/2/3 feixes. Cada feixe é um quad reutilizado por torre. Dura 0,14 s enquanto o dano pinga a cada 0,10 s ou 0,08 s no L3. Na galeria, a ponta apenas afina. Em combate, identificar o inimigo atingido fica difícil quando vários feixes cruzam criaturas agrupadas.

**Proposta.** Manter linha reta, núcleo fino e halo curto. Pulso rápido na abertura, brilho compacto no ponto de contato, fade após perder o alvo. Intensidade do feixe principal maior que a dos secundários. Contact flash limitado por alvo para evitar estrobo a cada tick. Testar sobre areia clara, carapaça e neblina.

**Custo.** O feixe isolado ficou perto do clear. Antes de instanciar, medir os popups DOM criados por tick e hit e a alocação dos vetores do evento. Agregar números para leitura se a medição do HUD justificar. Compartilhar geometria unitária com ownership claro. Instanciar feixes só se muitas torres elevarem submissão ou sorting de transparência.

[Captura do laser](vfx/laser.jpg) · [Shader do feixe](../src/render/tideheart-laser-beam-fx.ts) · [Follow, descarte e popups](../src/render/GameApp.ts#L4004).

## Choque e ondas

### Arc Spine

**Leitura 3/5.** Zigue-zague distingue o choque do feixe. A linha branca parece solta na galeria, que exibe pontos de exemplo. Em combate, cadeia parte da torre e passa pelas posições coletadas no evento. Pode atingir 2/4/6 alvos. Há um ribbon por descarga, flash/pulsos na torre e um burst de 22 pontos por alvo. A cadeia dura 0,13–0,21 s. Faíscas duram 0,28 s, atualizam posições na CPU e enviam o atributo ao GPU a cada frame ativo.

**Proposta.** Primeira descarga curta e forte, saltos azul-violeta mais finos. Propagar um pulso visual ao longo de `pathT` em até poucos frames. Preservar todos os nós atingidos. Ancorar a origem na parte emissora e usar altura do corpo no contato. L3 ganha eco no primeiro alvo. Renderizar faíscas com idade e velocidade no shader, reunidas em um lote. Pool de ribbons dinâmica com seed por descarga. Cortar subdivisão de trechos curtos e faíscas secundárias fora da vista.

[Captura do arco](vfx/arc.jpg) · [Ribbon](../src/render/arc-spine-chain-fx.ts) · [Faíscas](../src/render/arc-spine-hit-sparkles.ts) · [Carga e pulsos](../src/render/arc-spine-tower.ts).

### Ondas de chão

**Vibration Zone · 4/5.** Dois anéis de contraste acompanham a batida do gongo. O efeito instanciado usa **1 draw call** para todos os emissores ativos. O shader mantém o centro aberto. Na areia clara e com câmera longe, a onda enfraquece. Reforçar o bordo claro/escuro e manter a trilha verde do inimigo lento como sinal de status. O módulo antigo de domo físico e seu painel de transmissão existem no repo. O caminho atual de `GameApp` usa gongo e `VibrationZoneRipples`. [Captura](vfx/vibration.jpg) · [Ondulação em lote](../src/render/vibration-zone-ripples.ts) · [Gongo](../src/render/vibration-gong-timing.ts).

**Current Cannon · 3/5.** Decal de choque tem raio por tier, núcleo rápido e frentes concêntricas. Clarear o bordo de maior alcance e reduzir haze e ondas internas concorrentes. Splash marca dano em área. A coluna marca a força no ponto primário. Pool de um quad por decal, `smoothstep` ou LUT nas envoltórias e fade de área conforme cobertura. A câmera deve mostrar a onda mesmo quando o cone vertical fica de perfil. [Captura do impacto em combate](vfx/battle-impact.jpg) · [Decal e shader](../src/render/cannon-attack-fx.ts#L309).

## Tornado e correntes

**Current Cannon · 2/5.** Trato como “tornado” o funil do Current Cannon. É a coluna cilíndrica do impacto primário, com crescimento, abertura, spokes e fade de 0,95 s. No showcase, parece um cone leitoso, com giro pouco legível. A altura cresce em torno do centro do cilindro. Em combate, lift e stun duram 1 s no alvo direto elegível. O Colossus recebe dano e o evento visual de impacto, com imunidade a lift/stun. O projétil usa casco procedural e **9 hélices de 94 vértices cada**, recalculadas e reenviadas pela CPU.

**Proposta.** Começar a espiral no chão em posição fixa, subir com o alvo e abrir no topo. Duas fitas de água espaçadas mostram rotação, com poucos traços subindo e miolo que preserva a silhueta do inimigo. Para Colossus, usar a assinatura de pancada/splash com coluna baixa, sem sugerir suspensão. Nas vítimas secundárias, o decal indica o splash. Para mesmo perfil de qualidade, passar rotação das hélices de voo ao shader do casco ou a uma única malha instanciada. Compartilhar geometria no funil, limitar tesselação pela cobertura e reduzir ruído por pixel.

[Captura do funil](vfx/cannon.jpg) · [Coluna](../src/render/cannon-column-hit-fx.ts) · [Hélice](../src/render/cannon-dna-helix-tuning.ts#L39) · [Alvo primário e imunidade](../src/game/damage-resolver.ts#L161).

## Ink Veil e efeitos auxiliares

| Efeito | Diagnóstico | Direção |
|---|---|---|
| **Ink Veil** · 2/5 | Domo aditivo roxo ocupa a tela. Disco e domo usam ruído e desligam depth test no preset. 12.275 triângulos por aura L3. Partículas em `MultiplyBlending` produzem erro de Three.js porque o material usa alpha sem premultiplicação. | Mancha baixa de tinta, bordo translúcido violeta, centro escuro, feixes e HP legíveis. Testar disco com ruído barato e apenas uma camada de névoa perto da câmera. Corrigir shader/composição de alpha e verificar sobre fundo claro/escuro antes de medir ganho. [Captura](vfx/ink.jpg) · [Aura](../src/render/ink-veil-aura.ts#L491) · [Preset](../src/render/ink-veil-tuning.ts#L158). |
| **Vents e algas** | Bolhas de decoração já usam um lote instanciado. Algas e corais usam deformação de vértice. Vents são persistentes, visualmente discretos na escala de tabuleiro. | Preservar lote. Limitar cobertura e densidade ambiental em ondas carregadas. Adotar reflexo de bolha semelhante, menor e menos intenso. [Decoração](../src/render/decoration-motion.ts). |
| **Cáusticas e névoa** | Cáustica em plano grande, cinco iterações por fragmento, persistente. É candidata a custo de fill rate. Contorno de modelos sólidos redesenha geometria. Ambos entram no fundo da medição de combate. | Medir A/B por câmera, DPR e dispositivo. Se o plano pesar, textura pequena de cáustica em duas fases, escala por qualidade e redução no horizonte. [Cáustica](../src/render/seabed-overlay.ts) · [Contorno](../src/render/cartoon-outline.ts#L95). |
| **Slow, enrage e armadura** | Trilhas verde/vermelha instanciadas. Fragmentos de armadura usam meshes individuais com teto de 72. Queda de inimigo também anima modelo e corpo. | Manter trilhas como referência de batching. Medir rajadas de quebra de armadura. Instanciar fragmentos repetíveis se virar pico. Preservar cor e perfil de movimento por status. [Trilhas](../src/render/enemy-trails.ts) · [Fragmentos](../src/render/enemy-armor-break-fx.ts). |
| **Cidadela** | Flash, pedras e cristais nos marcos de dano. Detritos usam dois lotes instanciados, com movimento CPU. | Medir colapso durante combate pesado. Garantir contraste do objetivo antes e depois do flash. [Destruição](../src/render/citadel-destruction.ts). |
| **HUD, alcance e construção** | Popups de dano/concha usam DOM. Anéis de alcance, seleção e pegada de build comunicam regras do tabuleiro. | Testar contagem de nós/transições em combate. Papel do HUD fica claro com FX atrás dele e aura visível só no espaço necessário. [HUD e render](../src/render/GameApp.ts). |

## Ordem de execução e critérios

1. **Bolhas e ferramentas.** Corrigir churn de buffers, medir o mesmo teste de 100 emissões e dar identidade a voo, bico, spawn, pop e splash. Dar chaves únicas aos controles Leva. O showcase reportou **75 chaves duplicadas**, incluindo `Reset` e presets de tamanho de pontos. A galeria atual de bolhas usa L1 sintético e separa o voo da torre visível. Acrescentar amostras L1/L2/L3 com bicos reais, acerto comum e splash, sob a mesma câmera do jogo. [Leva](../src/render/BubbleAttackFxLeva.tsx) · [Amostra](../src/render/visual-showcase-app.ts#L176).
2. **Ink Veil.** Corrigir erro de composição, prototipar disco simplificado e medir cobertura sobre alvo, chão e outras auras. Comparar 1/4/8 auras e duas sobreposições concentradas.
3. **Current Cannon e Arc Spine.** Coluna presa ao chão, aparência de vórtex, hélice em GPU e faíscas em lote. Medir impactos consecutivos e cadeia máxima. Validar o Colossus na mesma sequência.
4. **Laser e Vibration Zone.** Ajustar contato do feixe e contraste do gongo. Priorizar revisão visual e estabilidade em zoom. Medir mudanças de HUD e baseline do mapa separadamente.

### Metas propostas para a primeira implementação

- **Bolhas.** Oito rajadas L3 em voo em até **4 draw calls**. Oito rajadas L3 acertando em até **8 draw calls** para pop, splash e coluna. Após warm-up de 100 emissões sequenciais, **zero novos buffers** com capacidade fixa. Se houver overflow, manter contato primário e sinal de splash. Medir picos de pontos e cobertura além das chamadas.
- **Água e eletricidade.** Projétil do Current Cannon em até **3 draw calls por instância** no primeiro protótipo. Zero reenvio de vértices de hélice durante movimento estável. Vibration Zone mantém 1 chamada ativa. Arc Spine mantém todos os contatos e reduz a submissão de faíscas por alvo.
- **Leitura.** Em câmera padrão, zoom distante e viewport móvel, distinguir forma do laser, eletricidade, bolha, onda de piso e coluna de stun. Testar alvos sobre areia, trilha e fundos escuros. Cores dão apoio à forma e ao timing. Efeitos preservam o alvo, o caminho e as barras de vida.
- **Performance.** Orçamentos iniciais para o frame total de **16,7 ms a 60 fps no desktop** e **33,3 ms a 30 fps no celular-alvo**. Repetir P50/P95/P99 após warm-up, com 1/4/8/16 torres, DPR 1 e 2 e pelo menos um Android intermediário e um iPhone físico. Registrar tempo CPU/GPU, draw calls, pico de instâncias, ocupação e descarte de eventos, bytes enviados, memória após restart e erros no console.
- **Regressão.** Campanha, tutorial, captura e showcase usam os mesmos sinais. Repetir spawn em massa, duas rajadas alinhadas, impactos L3 simultâneos, alvo atrás de geometria, venda/upgrade durante efeito, restart e mudança de zoom. Confirmar mesmos alvos, dano, alcance, CC e cooldowns. Rodar `npm test` e validar manualmente a leitura a 1× e 2×.

Auditoria de 15/12/2026 no workspace local. **306 testes unitários passaram.** GPU medida em um Mac. Mobile físico, FPS final e efeito de uma implementação em código seguem sem validação. As notas de leitura avaliam clareza no tabuleiro e identidade por arma nas capturas, em escala de 1 a 5.
