# Deep Abyss — guia de captura e roteiro de showcase

Base: `origin/main`, commit `4469a68`. Este é um plano de gravação, não um vídeo renderizado. Capture partidas reais; ações e vitórias abaixo são tomadas desejadas, não resultados já observados. Textos localizados são propostas de locução/legenda; nomes exibidos podem variar conforme idioma da interface.

## 1. O que mostrar

Objetivo: defender a Cidadela posicionando e melhorando defesas, lendo as prévias das ondas e usando conchas e magias no momento certo. Cada mapa muda entradas, curvas, relevo e cobertura. Uma partida completa não cabe em 90 s: grave várias partidas reais e monte cortes cronológicos por dificuldade, sem sugerir que são uma só partida contínua.

### Defesas jogáveis

| Defesa | Efeito real e imagem para capturar |
|---|---|
| Arc Spine | Raios saltam entre inimigos próximos; no nível 3 aplicam queimadura. Mostre um grupo na curva e os raios encadeados. |
| Bubble Machine Gun (`bubble_shotgun`) | Rajada curta de bolhas, eficaz em curta distância; nível 3 adiciona dano em área. Mostre rajada de lado e inimigos agrupados. |
| Tideheart Laser | Feixe sustentado; níveis superiores ampliam alvos, e o nível 3 perfura. Mostre alvo resistente sob fogo contínuo, depois a melhoria. |
| Vibration Zone | Lentidão de 30/40/50% nos níveis 1/2/3; dois pulsos atordoam e desgastam armadura. Nível 3 causa dano periódico. Grave a passagem pela aura e os dois pulsos. |
| Pressure Nautilus (`current_cannon`) | Projétil em arco causa dano na área e campo suspende inimigos temporariamente; raio e duração aumentam com nível. Grave disparo, impacto e descida. |
| Ink Veil | Nuvem reduz dano causado à Cidadela por inimigos afetados em 30/50/70%; nível 3 reduz armadura. Mostre nuvem e HUD da Cidadela antes/depois de um vazamento. |

Combos demonstráveis: Vibration + Laser = mais tempo sob feixe; Vibration + Arc = grupo desacelerado dentro da corrente elétrica; Nautilus + dano = grupo suspenso sob fogo. Confira resultados no material capturado antes de afirmar causa.

### Inimigos e variantes

| Espécie | Leitura de jogo / tomada |
|---|---|
| Stoneclaw | Caranguejo de grupos; armadura base reduz dano. Grave enxame e corrente do Arc. |
| Razoreel | Mais rápido que Stoneclaw; ameaça atravessar brechas. Grave corrida na rota e contenção por lentidão. |
| Abyssal Colossus | Muito resistente e lento; grave aproximação, barra de vida e fogo concentrado. |
| Skeleton Corsair | Pirata resistente; mostre em uma onda que realmente o contenha. |
| Abyssal Captain | Pirata resistente e mais lento; grave separado do Corsair para identificação. |

Nesta revisão, não há grupos de Skeleton Corsair ou Abyssal Captain nos JSONs de campanha, tutorial ou `data/maps`; não há tomada de campanha confirmada para eles. Use apenas cena identificada como demonstração, se disponível.

Cada espécie tem variantes `standard`, `swift`, `guard`, `heavy`, com modificadores próprios de vida, escudo e velocidade. Exemplos: Skitterclaw, Bastion Claw, Crag Crusher; Needlefin, Gilded Warden, Riptide Eel; Rift Strider, Obsidian Bulwark, Murk Leviathan. Grupos podem sobrescrever presença de armadura. Armadura quebrável tem barra própria; ao quebrar há pequeno bônus de velocidade. Inimigos gerados com armadura causam mais dano à Cidadela. Não apresentar mutações de `docs/enemy-mutations.md` como prontas: documento é conceito.

### Terreno

Pisos planos, plataformas, fossas, rampas, desníveis e caminhos múltiplos alteram posicionamento. Terreno pode bloquear linha de visão e atingir projéteis; disparo parabólico do Nautilus também pode colidir. Pulsos de vibração seguem regras de barreira do chão e alcance vertical; não pressupor que atravessam qualquer parede. Para prova visual: selecionar defesa com alvo atrás de relevo, mostrar bloqueio e reposicionar em linha limpa. Mostrar rampas conectando níveis em vez de descrever toda cor do cenário como mecânica.

### Magias / cartas

| Carta | Resultado | Cena |
|---|---|---|
| Freeze | Congela inimigos na área por 3 s; gelo reduz velocidade de quem entrar em 50%. | Grupo entra na área, congelamento, outro inimigo cruza gelo. |
| Armor Break | Remove armadura de inimigos na área. | Aproximar barras de armadura, lançar, mostrar remoção. |
| Defense Boost | Melhora defesas na área em um nível, até nível 3. | Enquadrar várias torres e indicadores de nível antes/depois. |
| Citadel Repair | Recupera até 5 HP da Cidadela. | HUD com dano → uso → HP recuperado. |

As três cartas de área têm raio de 2 células. Existe preço de compra no inventário da campanha e custo de lançamento na partida: não confundir ambos. No tutorial há usos gratuitos opcionais: Freeze em First Spark, Armor Break em Bubble Narrows, Defense Boost em Tideheart Reach e Repair em Citadel Crossroads.

## 2. Percurso de gravação

1. **Tutorial — First Spark:** colocar Arc Spine na curva indicada, iniciar onda, mostrar raio entre Stoneclaws, construir segunda torre e melhorar. Capturar Freeze opcional. Complementos: Bubble Narrows para bolhas/armadura; Resonant Bend para vibração; Tideheart Reach para laser/Boost; Citadel Crossroads para reparo.
2. **Normal 01 — Lantern Bend:** uma entrada, três ondas. Capturar duas Arc Spines na curva, depois Bubble contra Razoreels. Bom ponto de partida da campanha.
3. **Normal 10 — Drowned Terrace:** três rotas e terraços; procurar tomada mostrando relevo, curva e Pressure Nautilus segurando grupo.
4. **Normal 15 — Trench Threshold:** último mapa por ordem da campanha Normal; quatro entradas, oito ondas, passarela norte e fossa sul em alturas opostas. Capturar visão geral e Colossi finais. Ordem da campanha é critério de escolha, não prova empírica de dificuldade.
5. **Hard 01 — Breaker Shelf:** três rotas, sete ondas; contraste de plataforma oeste, canal leste e Colossus pelo norte.
6. **Hard 15 — Abyssal Lock:** último Hard por ordem; cinco entradas, 11 ondas, linhas de tiro separadas. Buscar onda final com Leviathan oeste, Bulwark leste e Strider no centro. Grave panorama antes de close.
7. **Nightmare 17 — Last Tide:** último Nightmare por ordem; nove entradas, 15 ondas, ataques pelos quatro lados. Grave panorama, prévia da onda e clímax. Não prometer vitória até acontecer. Nightmare 16 Grand Siege é alternativa para oito entradas.

Normal e Hard são sequenciais; Nightmare não é sequencial no seletor. Planeje desbloqueios, conchas, cartas e tentativas antes de gravar. Registre mapa, dificuldade, onda, idioma, versão/commit e timecode para cada tomada. Não use spawns forçados ou cenas de laboratório como se fossem gameplay real; se precisar usá-los, identifique como demonstração.

## 3. Filme principal — 90 segundos

Cada linha corresponde ao mesmo corte nas duas versões; narração é opcional. Reserve som da partida, cortes limpos, nomes legíveis e alguns segundos de respiro. Ajuste fala à duração sem acelerar gameplay.

| Tempo | Imagem real | Português | English |
|---|---|---|---|
| 00–06 | Visão da Cidadela, fenda, primeira onda. | “Nas profundezas, cada rota leva à Cidadela.” | “In the depths, every route leads to the Citadel.” |
| 06–15 | First Spark: construir Arc, iniciar onda, raio salta. | “Aprenda a posicionar defesas e interromper a invasão.” | “Learn to place defenses and stop the invasion.” |
| 15–24 | Lantern Bend: bolhas e melhoria na curva. | “Combine ataques, melhore suas torres e proteja cada curva.” | “Combine attacks, upgrade your towers, and defend every bend.” |
| 24–33 | Drowned Terrace: transição ampla → relevo → Nautilus. | “Plataformas, fossas e rampas mudam suas linhas de tiro.” | “Ledges, trenches, and ramps change your lines of fire.” |
| 33–42 | Close em Freeze e Armor Break, cortes separados. | “Congele a onda. Quebre a armadura na hora certa.” | “Freeze the wave. Break armor at the right moment.” |
| 42–51 | Trench Threshold: quatro frentes e Colossus. | “No fim do Normal, várias frentes exigem atenção.” | “At the end of Normal, multiple fronts demand attention.” |
| 51–61 | Breaker Shelf → Abyssal Lock, ataque em rotas distintas. | “No Hard, divida suas defesas entre alturas e entradas.” | “On Hard, spread your defenses across heights and entrances.” |
| 61–72 | Laser + vibração; Strider, Bulwark e Leviathan se possível. | “Segure os mais rápidos. Concentre fogo nos mais resistentes.” | “Hold back the fast. Focus fire on the toughest.” |
| 72–84 | Last Tide: panorama das nove entradas → batalha. | “No Nightmare, o cerco chega de todos os lados.” | “On Nightmare, the siege comes from every side.” |
| 84–90 | Clímax real → logo ou tela final. | “Deep Abyss. Defenda as profundezas.” | “Deep Abyss. Defend the depths.” |

## 4. Clipes isolados

Gravar 8–15 s úteis por item, mais 2–3 s de margem em cada ponta. Mesmo conteúdo em PT/EN com textos e interface localizados; guardar gameplay limpo sem legendas. Formato sugerido: 16:9 em 1920×1080 para leitura do mapa; adaptar versões verticais após testar enquadramento.

- **Tutorial:** posicionar → iniciar onda → primeira corrente → upgrade. PT “Aprenda a defender” / EN “Learn to defend”.
- **Seis defesas:** um clipe por defesa, mostrando antes → ação → consequência; incluir níveis 1 e 3 quando efeito mudar. Usar nomes da tabela.
- **Cinco inimigos:** um clipe por espécie, mostrando entrada, movimento e reação sob fogo. Uma montagem extra de variantes compara standard/swift/guard/heavy com identificação na tela.
- **Quatro magias:** um clipe por carta, com estado anterior, lançamento e efeito; Repair inclui HUD.
- **Terreno:** duas tomadas lado a lado ou consecutivas: disparo bloqueado por desnível e linha livre; depois uma rampa.
- **Progressão:** Normal 01 → Normal 15 → Hard 15 → Nightmare 17; mostrar nome/dificuldade de cada mapa.
- **Apresentação:** Cidadela, ondas, variedade de mapas e logo; cenas reais, sem alegar funcionalidades não observadas.

## 5. Montagem Remotion e checklist

O repositório nesta revisão não contém dependências Remotion nem composição pronta. Primeiro grave e catalogue os arquivos reais. Depois crie composição de 90 s com fontes e cortes catalogados, parâmetros de idioma (`pt-BR` / `en`), legendas e locução por idioma; exporte duas versões. Faça composições separadas para cada clipe, usando os mesmos arquivos de origem e rótulos traduzidos. Fixe FPS e dimensões, confira duração, áudio, cortes e legibilidade em ambas as saídas. Preserve gravações originais e licenças de música/voz.

Fontes primárias: `src/game/defense-armory-meta.ts`, `src/game/combat-balance.ts`, `src/game/enemy-stats.ts`, `src/game/enemy-variants.ts`, `src/game/supply-cards.ts`, `src/game/tutorial-spells.ts`, `src/game/map-terrain.ts`, `src/render/levels.ts`, `tutorial/*.json`, `data/campaign/**/*.json`. `docs/combat.md` contém números desatualizados em relação ao código; priorize implementação. Fichas que descrevam conceitos não comprovam funcionalidade jogável.
