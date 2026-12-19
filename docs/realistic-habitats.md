# Drowned Terrace • Terreno vivo

Abra `/terrain-lab.html` em 4×, semente 42. Use **Recife**, **Prado** e **Gêiser** para comparar três áreas da encosta leste. **Habitat** oculta malhas, partículas e sombras de contato. A textura continua visível. **Câmera inicial** volta ao mapa inteiro. As três vistas usam coordenadas fixas para comparar sementes.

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

Uma textura periódica RGBA de 512 × 512 guarda ondas, fibras, cavidades e variação do sedimento. A grama usa o mesmo campo de manchas do terreno. A distribuição vem da semente e as raízes usam a altura dos triângulos em repouso. Os pulsos sísmicos continuam deformando o solo, sem recalcular a vegetação. Fontes seguem as nove marcações `vent_bubble` do mapa. Sem mudanças de rota, construção, dano ou campanha.

## Leitura e custo

Na câmera inicial do painel Codex, 1014 × 1281, semente 42, 4×, habitat ligado e grade desligada, uma coleta de 10 s após 2 s de aquecimento marcou 120 FPS, P50 de 8,3 ms, P95 de 9,1 ms, 10 chamadas e 97.190 triângulos. A mesma vista antes da mudança tinha 6 chamadas e 85.580 triângulos. A meta de 100 mil vale para 4×. A opção 8× ultrapassa esse teto. Falta medir em celular real.

Para a próxima rodada de arte, comparar uma segunda espécie de coral em leque nas paredes com placas isoladas. Verificar se os três canais continuam fáceis de seguir com a horda ativa antes de aumentar a densidade. Evitar novas colunas luminosas perto da torre sísmica, onde o disparo e o jato já dividem o quadro.
