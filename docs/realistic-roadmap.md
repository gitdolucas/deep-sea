# Deep Abyss v2 • Roadmap de produção

**Objetivo** — transformar o tabuleiro num vale abissal contínuo, com fauna fantástica, bioluminescência e ondas densas. A criança precisa conseguir acompanhar uma rota até a cidadela, escolher onde construir e perceber o impacto da arma mesmo no pico da onda.

Primeiro experimento em [Drowned Terrace](../data/campaign/normal/map-10-drowned-terrace.json). O [MVP de 12 dias](realistic-mvp.md) cobre partes das etapas abaixo. A decisão de produzir a campanha vem depois de medir a demo. A causa da rejeição no Reddit continua sendo hipótese.

## Escopo e sequência

Estimativa de 45–80 dias úteis para uma pessoa experiente em dedicação integral, com reaproveitamento das ferramentas e modelos do projeto. Os 12 dias do MVP estão incluídos. Revisar no dia 12 conforme gargalos, retrabalho de arte e aparelhos disponíveis. Cada etapa entrega uma versão comparável à anterior.

| Etapa | Dias | Dependências | Entrega e condição de saída |
|---|---:|---|---|
| 1. Superfície | 3–5 | Mapa original | Laboratório isolado, altura por subcélula, paredes, grade de inspeção e câmera repetível. Sem fendas e sem mudanças nos JSON. |
| 2. Materiais e luz | 4–7 | 1 | Areia, rocha, sedimento, oclusão, cáusticas, névoa. Testar alto e baixo custo. Localizar as três entradas e a saída sem grade. |
| 3. Habitat | 3–5 | 1–2 | Distribuição por semente de rochas, vegetação e focos luminosos em lotes. Testar dez sementes com todos os caminhos livres. |
| 4. Multidão | 7–12 | 1 e uma criatura piloto | Comparar animação atual com instâncias e animação pré-calculada. Medir 50–2.000 criaturas. Escolher limite por dispositivo. |
| 5. Simulação | 4–7 | Perfil da etapa 4 | Indexar alvos por célula, reduzir cópias, reciclar projéteis. Mesmos resultados de combate em replays determinísticos. |
| 6. Fauna | 10–20 | Formato validado em 4 | Stoneclaw, Razoreel, Colossus, Corsair e Captain com movimento, dano, armadura, morte e níveis de detalhe. Variantes reconhecíveis em escala real. |
| 7. Arsenal | 7–12 | 4–6 | Cinco armas com poder coletivo, efeitos e limites por qualidade. Custo medido por ataque e sob fogo simultâneo. |
| 8. Campanha e QA | 7–12 | 1–7 | Balanceamento, editor, tutorial, 47 mapas, saves, testes em aparelhos reais e liberação gradual reversível. |

## Contrato de terreno

- Manter grade inteira X/Z, centro em (x,z), bordas em ±0,5. Usar [map-terrain](../src/game/map-terrain.ts) e [classificação de células](../src/game/map-cell-surface.ts) para altura, rampas, caminhos, decoração e cidadela. Construção e tiros continuam consultando a simulação.
- Gerar no carregamento. Começar com 4 subdivisões por eixo, comparar 2 e 8. Para 22 × 19 são 13.376 triângulos em 4× antes de paredes e entorno. Amostrar coordenadas globais nas arestas contínuas. Duplicar vértices em degraus, fechar paredes e preservar plano das rampas. Conter deslocamento perto de bases e rotas.
- Separar semente de aparência e versão do gerador dos dados da partida. Derivar máscaras de distância à rota, altura e inclinação. Misturar texturas em coordenadas do mundo. Partir de luz ambiente fria, fachos filtrados, bordas escuras e pontos vivos. Reservar os flashes mais intensos para combate. Reduzir movimento e testar contraste sem depender só da cor.
- Ao integrar em [board](../src/render/board.ts), preservar seleção, alcance, visão através de obstáculos, animação de entrada e tremor das células. Testar torre no alto, disparo bloqueado, projétil em arco e criatura cruzando rampa. Usar a grade sob demanda na preparação.
- Alocar buffers na troca de mapa. Liberar texturas e geometrias ao sair. Se a geração bloquear interação, pré-calcular máscaras ou mover dados puros para worker. Validar em dez trocas sucessivas.

## Escala, combate e economia

1. Registrar primeiro o custo de [animação individual](../src/render/enemy-models.ts), barras, armadura e partículas. Comparar com uma malha instanciada por espécie e nível de detalhe. Gravar posições e normais por quadro em textura (VAT), variando fase por indivíduo. Medir memória e qualidade de interpolação. Manter esqueleto para chefes se ataques precisarem de pontos de contato. Alternativa econômica para distâncias grandes é um atlas animado.
2. Separar inimigos vivos, em entrada, morrendo e quantidade total da onda. Em Symmetric Circuit, 239 entradas na onda 12 incluem 132 em cinco segundos. Reproduzir a onda e medir o pico real com defesas fixas. Não extrapolar capacidade pelo total.
3. Medir [seleção de alvos](../src/game/targeting-system.ts), [bolhas](../src/game/bubble-projectiles.ts) e [sessão](../src/game/game-session.ts). Consultar células próximas antes de alcance, visibilidade e desempate por ID. Preservar passo de combate, ordem de dano, ricochetes e efeitos de área. Comparar vida, escudo, posição, mortes, conchas e cidadela por passo com a referência.
4. Prototipar Arc Spine encadeando um grupo. Depois, rajadas de bolhas, canhão de correnteza, laser perfurante e ondas sísmicas. Aproveitar [lotes de efeitos existentes](bubble-fx-profile.md). Agrupar faíscas e sons sobrepostos. Sob carga reduzir só apresentação, preservando dano e feedback de ameaças.
5. Projetar orçamento por onda de vida efetiva, dano possível à cidadela, tempo de exposição e renda. Dividir recompensa entre unidades pequenas, manter bônus de elite. Simular aberturas barata e avançada. Conferir primeira compra, primeiro upgrade, variedade de soluções e taxa de vitória por dificuldade. Introduzir grupos, blindagem e chefes em ondas distintas no tutorial.

## Desempenho e decisão de lançamento

Metas exploratórias de **simultâneos**. Em celular intermediário, 200–300 a pelo menos 30 FPS. Em notebook integrado, 500 a 60 FPS. Em desktop dedicado, explorar 1.000–2.000 a 60 FPS. Fixar modelos de referência no piloto. Preservar mesma simulação em todos os perfis. Se necessário, reduzir densidade de projeto para todos.

- Repetir três vezes por aparelho, câmera, resolução, DPR, semente e sequência fixos. Separar geração, primeiro quadro, cena parada, deslocamento, onda e combate. Medir P50/P95 de quadro, CPU da simulação e submissão, GPU por consulta assíncrona quando disponível, chamadas, triângulos e memória estimada. Registrar ausências. Repetir por dez minutos no celular para observar aquecimento.
- Orçamento de quadro de 16,7 ms a 60 Hz e 33,3 ms a 30 Hz. Buscar P95 próximo do orçamento e registrar quadros acima do dobro. Reservar margem para combate. Cortar primeiro partículas, resolução interna, complexidade de material e detalhe distante. Evitar alocações por quadro. Repetir o teste após cada corte.
- Pedir a cinco jogadores que apontem rotas, base e posições válidas antes de explicar. Meta inicial de quatro acertos em cinco pessoas. Comparar vídeos curtos da mesma jogada com cada visual, alternando ordem. Registrar compreensão e preferência separadamente.
- Integrar atrás de opção reversível. Testar tutorial, seleção de mapas, compra, derrota, vitória, recarga e replay. Validar mapas e comparar saves e resultados com a versão clássica. Liberar primeiro como opção experimental. Reverter renderizador se houver perda de leitura, divergência de simulação ou queda persistente de desempenho.

## Extensões com orçamento próprio

**Layouts procedurais (+10–20 dias úteis)** — gerar grafo de entradas e junções, rasterizar caminhos, reservar áreas de construção, escolher cotas e rampas, povoar decoração e ondas. Rodar validador, verificar conectividade, espaço de defesa, cobertura e economia. Limitar tentativas e usar mapa autoral de reserva. Salvar semente e versão para replay. Começar fora da campanha.

**Deformação física em combate (a estimar)** — separar ondulação cosmética de mudança real da superfície. Antes de alterar altura lógica, provar atualização local de colisões, visibilidade, trajetória, apoio de torres, navegação, editor e replay. Abandonar se houver divergência ou custo excessivo.
