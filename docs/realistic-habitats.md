# Drowned Terrace • Terreno vivo

Abra `/terrain-lab.html` em 4×, semente 42. Use as nove câmeras abaixo para comparar as zonas do mapa. **Habitat** oculta malhas, partículas e sombras de contato. A textura continua visível. **Câmera inicial** volta ao mapa inteiro. As vistas usam coordenadas fixas para comparar sementes.

## Destroços

Na demo v2, abra `/stoneclaw-horde.html?wrecks` ou selecione **Destroços**. Escolha **Pesqueiro**, **Carga**, **Ossada**, **Bicicleta**, **Bote** ou **Sucata**. Arraste para girar e use a roda para ver os detalhes. As peças também aparecem no laboratório de terreno com **Habitat** ativo.

Os [naufrágios de Gili](https://www.divecentralgili.com/blog/2632016) e a [carcaça de baleia registrada em Monterey Bay](https://sanctuaries.noaa.gov/earthisblue/wk256-whale-fall.html) serviram como referências visuais. As peças têm escala ajustada para leitura na demo. Algas, cracas e esponjas crescem sobre as malhas. As pontas das algas acompanham a corrente. Os objetos ficam fora dos canais e não alteram a simulação.

As seis cenas compartilham um material. Quando a câmera se afasta, uma única malha com 1.082 triângulos representa o conjunto. De perto, cada local tem uma malha própria para descartar os grupos fora da câmera.

## Referências fotográficas e decisões

| Referência | O que observar | Aplicação na demo |
|---|---|---|
| [Areia e vegetação de Yiannis Issaris](https://www.living-postcards.com/yiannis-issaris-marine-ecologist-underwater-media-specialist-scientific-diver) | Cristas quase paralelas, com trechos de sedimento liso | Ondas com direção predominante e contraste variável. O centro dos canais fica mais claro e calmo. |
| [Pradaria do Báltico, Pekka Tuuri / GEOMAR](https://www.geomar.de/en/news/article/klone-alles-andere-als-identisch) | Bordas irregulares entre vegetação e areia | Manchas verdes em declives leves. Folhas em grupos, com bases fixas e pontas acompanhando a corrente. |
| [Recifes de Misool](https://www.misool.info/dive/) | Placas sobrepostas e leques com silhuetas distintas | Colônias salmão, âmbar e magenta nos paredões. A rocha escura separa os grupos. |
| [Coral bioluminescente, Scientific American](https://www.scientificamerican.com/article/glow-in-the-dark-animals-may-have-been-around-for-540-million-years/) | Pontos luminosos pequenos nas ramificações | Pulsação local nas pontas e bordas. Reservar halos maiores para entradas e destino. |
| [Bolhas de Brimstone, NOAA](https://commons.wikimedia.org/wiki/File:Bubbles_hires.jpg) | Jato claro sobre substrato vulcânico escuro | Nove grupos de chaminés com borda mineral e rajadas defasadas. Bolhas se dispersam com a altura. |

As fotos orientam composição e materiais. Todas as texturas e formas novas são procedurais. A mistura de ambientes rasos e profundos, a emissão de luz e a escala das colônias são escolhas artísticas para a câmera tática.

## Como a mistura funciona

A inclinação vem da normal interpolada, corrigida pela escala em Z. A superfície plana favorece areia e vegetação. Faixas intermediárias recebem crosta coralina. O basalto domina os paredões. Ruído de várias escalas desloca os limites e a interpolação suave evita degraus. Projeção triplanar preserva a escala de fraturas e poros nas faces íngremes.

Uma textura periódica RGBA de 512 × 512 guarda ondas, variação de cobertura, cavidades e variação do sedimento. A grama usa o mesmo campo de manchas do terreno. A distribuição vem da semente e as raízes usam a altura dos triângulos em repouso. A grama rasteira acompanha o deslocamento dos triângulos durante os pulsos sísmicos. As colônias maiores permanecem nas posições de repouso. Fontes seguem as nove marcações `vent_bubble` do mapa. Sem mudanças de rota, construção, dano ou campanha.

## Primeira versão • PR #62

Na câmera inicial do painel Codex, 1014 × 1281, semente 42, 4×, habitat ligado e grade desligada, uma coleta de 10 s após 2 s de aquecimento marcou 120 FPS, P50 de 8,3 ms, P95 de 9,1 ms, 10 chamadas e 97.190 triângulos. A mesma vista antes da mudança tinha 6 chamadas e 85.580 triângulos. A meta de 100 mil vale para 4×. A opção 8× ultrapassa esse teto. Falta medir em celular real.

## Diversidade do habitat

| Vista | Onde olhar | Referências de imagem |
|---|---|---|
| Corais | No alto do terraço, os sulcos contínuos do coral-cérebro, os ramos claros do chifre-de-veado e as lâminas amarelas do coral-de-fogo. Entre eles, esponjas ocas, anêmonas e rodolitos rosados. | [Coral-cérebro](https://reefguide.org/carib/pixhtml/groovedbrain2.html), [chifre-de-veado](https://scitechdaily.com/reef-building-corals-and-the-microscopic-algae-within-their-cells-genetically-evolve-in-tandem/), [Millepora](https://www.inaturalist.org/taxa/105880-Millepora-complanata) e [rodolitos](https://communities.springernature.com/posts/pink-stones-so-much-more-than-meets-the-eye) |
| Recife | Paredão leste com fraturas, lascas, crostas de algas calcárias e corais em placa. A iluminação usa as inclinações da textura nos três eixos. | [Recifes de Misool](https://www.misool.info/dive/) |
| Kelps | Floresta ao sul, com hastes longas, flutuadores e lâminas que acompanham a corrente. | [Santa Barbara Coastal LTER](https://sbclter.msi.ucsb.edu/index.html) |
| Prado | Folhas largas da erva-tartaruga entre tufos finos de capim-agulha. | [Erva-tartaruga](https://www.darnellseagrassecologylab.com/turtlegrass) e [ervas da lagoa Indian River](https://www.sjrwmd.com/waterways/indian-river-lagoon/seagrass/) |
| Gêiser e Fonte clara | Quinas minerais, plumas negras ou brancas, bolhas e vermes tubulares gigantes com pontas vermelhas. | [Fontes hidrotermais da NOAA](https://oceanservice.noaa.gov/facts/vents.html) e [colônia de vermes](https://www.sail-world.com/-83147/) |

A distribuição combina posições do mapa com agrupamentos desenhados para Drowned Terrace. O relevo do basalto usa o shader. As colônias têm volume próprio. A câmera permite zoom até 24×. As formas continuam estilizadas em aproximações extremas.

Na mesma vista inicial em 4×, a nova versão registrou 19 chamadas e 99.118 triângulos, a 120 FPS, P50 de 8,3 ms e P95 de 9,1 ms na coleta de 10 s. Esse resultado vale para a semente 42 no painel Codex, 1014 × 1281. O teste de combate foi visual, com 2.000 unidades ativas na vista Impacto. Falta medir em celular real.

## Grama rasteira e rochas

Abra `/terrain-lab.html#grama` ou escolha **Grama** para ver de perto a base dos vermes tubulares. A textura de fundo usa manchas de sedimento. Ao aproximar a câmera, quatro folhas curvas por tufo acompanham a corrente. A mesma máscara controla a cor do fundo e a densidade das folhas. A inclinação limita o crescimento e o centro das rotas fica livre.

Em **Rochas**, compare os afloramentos avermelhados e cinzentos. **Normal** controla a iluminação de poros, fraturas finas e fibras. **Bump** controla o relevo aparente das dobras e nervuras. Cada material usa uma textura periódica de 512 × 512 com normais em RGB e altura em alfa. Os dois controles também funcionam nas folhas curtas e altas. Desligue **Habitat** para isolar a superfície do terreno.

Na versão do PR #64, a vista geral usava só a textura para a cobertura rasteira. No painel Codex a 1014 × 1281, com semente 42, 4×, habitat ligado e grade desligada, a coleta de 10 s marcou 119,1 FPS, P50 de 8,3 ms, P95 de 9,2 ms, 20 chamadas e 99.838 triângulos. A aproximação acrescenta uma chamada com até 24 mil tufos visíveis por vez. A vista **Grama** registrou 193.378 triângulos no contador ao vivo. As vistas próximas podem ultrapassar 100 mil triângulos mesmo em 4×. Falta medir em celular real.

## Pradarias vistas de longe

Em **Panorama** (`/terrain-lab.html#panorama`), observe os bancos de grama dos dois lados do canal leste. A cor varia do verde-azulado ao verde-amarelado por região. As áreas mais densas recebem folhas até 2,4 vezes mais altas, com bases escuras e sombra suave no sedimento. Nas bordas, a vegetação fica curta e espaçada. **Câmera inicial** mostra a distribuição no mapa inteiro. **Grama** mostra as folhas junto aos vermes tubulares.

Na vista geral, cada ponto desenha um tufo com várias pontas. A posição das raízes acompanha o piso mesmo nos pulsos sísmicos. Ao aproximar, os tufos distantes diminuem enquanto as folhas em 3D crescem nas mesmas manchas. A vista **Panorama** permite observar essa sobreposição. As demos Stoneclaw usam os mesmos níveis de detalhe.

Com a câmera inicial em 4×, semente 42, habitat ligado e grade desligada, a coleta de 10 s no painel Codex a 1014 × 1281 registrou 120 FPS, P50 de 8,3 ms, P95 de 9,2 ms, 19 chamadas e 93.518 triângulos. O contador ao vivo em **Panorama** marcou 22 chamadas e 387.022 triângulos durante a sobreposição. O teto de 24 mil tufos em 3D continua valendo. A medição cobre a vista geral em desktop. Falta medir em celular físico.

## Correnteza e Vibration Zone

Em `/terrain-lab.html#panorama`, acompanhe as cristas claras e a sombra que percorre os bancos dos dois lados do canal. **Câmera inicial** mostra as ondas no mapa inteiro. **Grama** mostra a curvatura das pontas. As folhas largas, finas e rasteiras e os tufos distantes usam a mesma fase de onda nas coordenadas do mapa. A iluminação reforça a passagem da crista quando as folhas ocupam poucos pixels.

Em `/stoneclaw-horde.html?impact`, observe a grama em primeiro plano. Assim que a frente de impacto chega, as folhas se inclinam para fora e depois voltam à correnteza. O eco chega 0,72 s mais tarde, com 62% da força do pulso inicial. A grama e o fundo usam o mesmo nível emitido, alcance, atenuação e bloqueios do terreno. **Pausar** congela a correnteza e a resposta da grama. Em **Só carga**, a correnteza continua sem pulsos da torre.

Na vista geral do terreno em 4×, semente 42, habitat ligado e grade desligada, uma coleta de 10 s a 1920 × 1080 no painel Codex marcou 116,9 FPS, P50 de 8,3 ms, P95 de 9,2 ms, 19 chamadas e 93.518 triângulos. A resolução difere da medição anterior. O combate foi conferido visualmente. Falta medir em celular físico.

## Kelps e anêmonas na correnteza

Em `/terrain-lab.html`, escolha **Kelps** para acompanhar a onda da grama subindo pelas hastes. As pontas das folhas seguem com atraso. Em **Corais**, os tentáculos das anêmonas oscilam em arcos curtos, cada um no seu ritmo. Os pontos luminosos acompanham as pontas.

Em `/stoneclaw-horde.html?impact`, compare os dois kelps e a anêmona junto à fonte, à direita da torre. A colônia fica no alcance do nível I, fora das rotas. A vibração empurra as plantas para longe da torre e respeita a distância e os bloqueios do terreno. A partir da chegada da onda à base, a anêmona atinge a contração máxima em 55 ms e reabre em 560 ms. Os kelps atingem o pico de flexão em 320 ms e levam 1,19 s para voltar à correnteza. Quando o eco chega, os kelps ainda estão inclinados. **Pausar** congela as duas reações.

Com a câmera inicial do laboratório em 4×, semente 42, habitat ligado e grade desligada, a coleta de 10 s a 1920 × 1080 no painel Codex marcou 120 FPS, P50 de 8,3 ms, P95 de 9,2 ms, 19 chamadas e 97.711 triângulos. A medição cobre a vista geral no desktop. Falta medir em celular físico.
