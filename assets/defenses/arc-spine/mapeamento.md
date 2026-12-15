# Arc Spine

`arc_spine` é uma defesa bioelétrica de dano em cadeia. Ocupa uma célula. Funciona melhor quando Stoneclaws passam agrupados, especialmente em curvas e junções. Contra inimigo isolado, só acerta o primário. [Ficha de design](../../../docs/defenses/arc-spine.md) · [Arsenal](../../../src/game/defense-armory-meta.ts)

## Combate atual

| Característica | L1 | L2 | L3 |
| --- | ---: | ---: | ---: |
| Custo para atingir o nível, em conchas | 30 | +60 | +120 |
| Investimento acumulado | 30 | 90 | 210 |
| Reembolso ao desmontar | 15 | 45 | 105 |
| Reembolso ao baixar 1 nível | — | 60 | 120 |
| Alcance primário, em células | 3,75 | 5 | 5 |
| Raio de cada salto, em células | 2,5 | 4,0625 | 5 |
| Alvos por descarga, incluindo o primário | 2 | 4 | 6 |
| Dano bruto por alvo, em ordem | 12 → 9 | 15 → 12 → 9 → 7 | 18 → 14 → 11 → 9 → 7 → 5 |
| Dano bruto total com cadeia cheia | 21 | 43 | 64 |
| Recarga | 1,275 s | 1,02 s | 0,85 s |
| DPS bruto direto no primário | 9,41 | 14,71 | 21,18 |
| Queimadura | — | — | 2 a cada 0,5 s, até 6 pulsos |

Dano, alcances e recargas vêm do código atual. O documento de combate registra a referência anterior de 8/10/12 de dano e 1,5/1,2/1 s de recarga. [Balanceamento](../../../src/game/combat-balance.ts) · [Cadeia](../../../src/game/defense-controller.ts) · [Custo](../../../src/game/defense-build-costs.ts) · [Economia](../../../src/game/defense-economy.ts) · [Referência anterior](../../../docs/combat.md)

- **Disparo instantâneo.** A torre escolhe um alvo dentro do alcance primário. Cada salto parte da última vítima, procura o inimigo vivo mais próximo ainda inédito e pode sair do alcance da torre. Empate de distância favorece o menor ID. A sequência inteira resolve na mesma atualização da simulação. [Resolução de dano](../../../src/game/damage-resolver.ts) · [Seleção da cadeia](../../../src/game/defense-controller.ts)
- **Dano por salto.** Multiplica o dano base por `0,8^n` e arredonda para baixo. Armadura efetiva reduz cada acerto direto, com mínimo de 1. Ink Veil L3 pode reduzir essa armadura. [Dano e armadura](../../../src/game/combat-damage.ts) · [Estado do inimigo](../../../src/game/enemy-controller.ts)
- **Queimadura L3.** Só no primário. Até 12 de dano em seis pulsos, sem redução de armadura. Reaplicar repõe os pulsos e preserva o intervalo em andamento. A queimadura soma com o DoT da Vibration Zone L3. [Pulsos de DoT](../../../src/game/enemy-controller.ts) · [Atualização da sessão](../../../src/game/game-session.ts)
- **Prioridade.** Construção começa em `first`, o inimigo mais avançado na rota. Alterna por `last`, `strongest`, `weakest` e `closest`. Forte/fraco usa HP atual. A prioridade só vale para o primário. [Prioridade](../../../src/game/targeting-system.ts) · [Compra](../../../src/game/game-session.ts)
- **Tabuleiro e economia.** Construção em célula livre, fora de caminho, decoração e cidadela. Pode mover uma célula por vez. Mover ou mudar de nível reinicia a recarga. Eliminação rende 8 conchas pelas regras gerais do jogo. [Células válidas](../../../src/game/map-controller.ts) · [Ações](../../../src/game/game-session.ts) · [Recompensa](../../../src/game/damage-resolver.ts)

## Progressão visual

| Nível | Pedestal | Emissor | Efeito previsto no design |
| --- | --- | --- | --- |
| L1 | Apoio baixo de basalto em cunha | Um halo inclinado e aberto, com faixa de cobre e terminais ciano | Descarga pelo terminal do halo |
| L2 | Plinto octogonal com cristais na borda | Halo externo reforçado e segundo halo amplificador | Descarga em cadeia e anel de alcance na prévia |
| L3 | Base escalonada com contrafortes, cobre e incrustação ciano | Três halos abertos e concêntricos | Descarga em cadeia e faíscas de impacto |

No jogo, cada nível usa seu modelo Halo. A prévia de construção e a thumb do inventário usam L1. O sprite do atlas serve como visual alternativo se o modelo falhar. A barra de recarga acompanha a altura da torre, e os terminais mudam de brilho conforme seleção e prontidão. O raio parte do ponto `ArcSpineEmitter` no terminal como VFX por 0,13 s no L1, 0,15 s no L2 e 0,21 s no L3, com faíscas de impacto por 0,28 s. Azul elétrico no primeiro golpe, azul-violeta claro nos demais. Prévia e foco mostram alcance ciano e raio de salto laranja. [Modelos](../../../src/render/arc-spine-models.ts) · [VFX e anéis](../../../src/render/GameApp.ts) · [Cores e duração](../../../src/render/constants.ts) · [Faíscas](../../../src/render/arc-spine-hit-sparkles.ts)

## Modelos Halo

| Nível | Blender | GLB | Triângulos |
| --- | --- | --- | ---: |
| L1 | [BLEND](halo/arc-spine-halo-l1.blend) | [GLB](halo/arc-spine-halo-l1.glb) | 434 |
| L2 | [BLEND](halo/arc-spine-halo-l2.blend) | [GLB](halo/arc-spine-halo-l2.glb) | 884 |
| L3 | [BLEND](halo/arc-spine-halo-l3.blend) | [GLB](halo/arc-spine-halo-l3.glb) | 1.250 |

Base fixa e anéis articulados, com paleta PBR embutida. L1 balança devagar e dispara com um recuo curto. L2 alterna o movimento dos dois anéis e dispara em dois tempos. L3 oscila em três fases, recua em sequência e dispara dois pulsos no chão. Na recarga, os anéis ganham brilho e o L3 preenche duas trilhas no chão em direções opostas. Arcos nos terminais, pulsos e descarga em cadeia são VFX separados. [Render dos modelos](halo/arc-spine-halo-render.png) · [Thumb L1](halo/arc-spine-halo-inventory.png)

## Conceitos 3D

Uma [prancha com seis renders](conceitos-3d-l1-l3.png) segue os modelos 3D de [Stoneclaw](../../enemies/stoneclaw/stoneclaw.png), [Razoreel](../../enemies/razoreel/razoreel.png) e [Abyssal Colossus](../../enemies/abyssal-colossus/abyssal-colossus.png). A usa coral orgânico, terracota e pedra clara. B usa basalto em facetas escuras, cobre e cristais turquesa. A versão Halo herda a paleta de B.

## Modelos anteriores Basalto

| Nível | Blender | GLB | Triângulos | Largura × profundidade × altura, em células |
| --- | --- | --- | ---: | --- |
| L1 | [BLEND](basalto/arc-spine-basalto-l1.blend) | [GLB](basalto/arc-spine-basalto-l1.glb) | 408 | 0,470 × 0,470 × 0,655 |
| L2 | [BLEND](basalto/arc-spine-basalto-l2.blend) | [GLB](basalto/arc-spine-basalto-l2.glb) | 652 | 0,636 × 0,636 × 1,047 |
| L3 | [BLEND](basalto/arc-spine-basalto-l3.blend) | [GLB](basalto/arc-spine-basalto-l3.glb) | 1.356 | 0,861 × 0,892 × 1,143 |

Modelos estáticos, com um material de paleta por nível, texturas PBR embutidas e pivô no chão. Faces ocultas interpretadas a partir da vista ¾. Raios e faíscas ficam para VFX. Cobre, cristais, glifos e a faixa emissiva do pedestal fazem parte da geometria. A inspeção confirmou malhas fechadas, UVs, transformações aplicadas e zero faces degeneradas. Cristais, rochas e ornamentos são peças fechadas reunidas em uma malha por nível. [Render dos GLBs](basalto/arc-spine-basalto-render.png)

<details>
<summary>Prompt usado no ImageGen integrado</summary>

```text
Use case: stylized-concept. Create ONE landscape 3:2 contact sheet of SIX original video-game tower asset renders for Deep Abyss TD, titled exactly “ARC SPINE”. Top header labels exactly “L1”, “L2”, “L3” left to right. Small row labels at left exactly “A · CORAL” and “B · BASALTO”. No other text.

Reference images 1–3 (crab, eel, colossus) control the visual medium: match these ACTUAL simple Blender flat-shaded low-poly enemy meshes closely. They use a small number of large planar polygon faces, clean hard edges, simple chunky primitives, matte solid palette materials, highly legible silhouettes, almost no surface texture. Look like actual small low-triangle meshes made for the same game, in closely matched orthographic 3/4 slightly elevated camera, soft directional studio light, visible angular facets. Reference image 4 (prior pixel sheet) is tower design/identity and tier progression only. Translate its jagged bioelectric spine and cyan emitters into the very simple low-poly 3D language of images 1–3. The six renders show only towers, no enemies, characters, props, scenery, or weapons as separate objects.

Precise layout: three equal columns and two equal rows with comfortable clear gutters, exactly one isolated full tower including its own pedestal in each cell. Uniform clean warm-charcoal/navy studio background and restrained contact shadows, no scenery. Same camera, consistent world scale and floor alignment across a row; towers distinctly grow from small to taller to tallest. Bases all fit a single build tile in spirit. Leave enough room for L3 silhouettes. Keep all six forms clean and legible at thumbnail size.

Column L1, both versions: short single crooked jagged antenna on a low round coral disk encircled by one visible tarnished copper band. Dark dim pedestal; tiny cyan tip and at most one restrained spark. Column L2: clearly taller SINGLE primary spine, still a jagged antenna, with several chunky cyan amplifier crystal nodes attached along it; visibly wider explicitly OCTAGONAL pedestal, crystal nodes neatly set into rim, a few angular glyph marks, slightly stronger rim emission. Column L3: tallest full multi-spine array, 3–4 clearly separated spines pointing inward, on a thick stepped segmented anvil-like pedestal with conductive angular inlay and brightest cyan rim; a few crisp restrained angular cyan arcs bridge the spine tips. Leave the silhouette readable. Pedestals provide the clearest progression across all columns: round disk → octagon → stacked arc anvil.

Row A CORAL: organically asymmetrical chunky jagged coral spines, muted terracotta/copper and warm pale stone, small flat mint-cyan cores. Row B BASALTO: angular dark slate/teal stone spines with upright clean geometry and bright turquoise faceted crystal insets, still a distinct visible copper band on the circular L1 base. Both approaches feel underwater through palette and angular coral/crystal geometry. Restrained electric blue/cyan accents, never conceal polygons. No tiny intricate sci-fi greebling, photographic texture, fog, soft smooth geometry, bright halos, painted strokes, pixel art, range circles, wireframes, or exploded diagrams. Strong simple geometry of the supplied enemy model renders. Six complete different tower assets in one sheet, concept renders only.
```

</details>
