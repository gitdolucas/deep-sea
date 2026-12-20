# Stoneclaw • horda do dia 8

A demo agora inicia com a [Arc Spine do dia 10](arc-spine.md). O modo [Desvio](stoneclaw-traffic.md) mantém o teste do dia 9. Esta página registra o teste de carga original.

**Recomendação para o próximo passo** — manter instâncias com IK. Com 500 criaturas, o tempo mediano de CPU foi de 1,8 ms contra 6,9 ms com esqueletos individuais. Com 2.000, as instâncias sustentaram 60 FPS nas três rodadas e o modo de esqueleto caiu para 26,1 FPS na mediana. O maior patamar estável testado, com P95 até 18 ms em todas as rodadas, foi de 2.000 com instâncias e 500 com esqueletos. O limite das instâncias ainda pode ser maior.

## Zumbis na demo v2

Abra `/stoneclaw-horde.html?zombies` para **Patas** ou `/stoneclaw-horde.html?zombies&sharks` para **Tubarões**. Selecione I, II ou III, pause e alterne **Zumbis** para comparar as poses no mesmo instante. Nesses atalhos, **Patas** mostra um Stoneclaw no terreno e **Tubarões** mostra um nadador por vez. Arraste para girar a câmera.

Em **Mutações** (`/stoneclaw-horde.html?zombies&mutations`), o visual vale para a horda inteira. O botão também funciona durante o combate. A troca mantém rotas, velocidade, tamanho, PV, dano e colisões. As alterações são exclusivas da demo v2.

Os Stoneclaws zumbis arrastam duas patas do lado ferido. O nível I tropeça a cada duas passadas. Os maiores cedem a cada passada. Os tubarões tombam para um lado, recolhem uma nadadeira e compensam com um golpe atrasado da cauda.

Na câmera próxima, pedaços de carapaça e tecido se soltam e afundam. **Pausar** congela os fragmentos. Em combate, desligue **Efeitos** para ver só os movimentos. Os fragmentos são visuais e desaparecem sem alterar a colisão dos animais.

Ao morrer, os Stoneclaws soltam patas, pinças e placas da carapaça. Nos tubarões, a cabeça, as nadadeiras e a cauda se separam do tronco. Ossos afundam enquanto uma nuvem de sangue podre sobe e se dissipa.

Ative **Ver morte** em **Patas** ou **Tubarões** para repetir a animação do nível escolhido. A prévia não tira PV nem conta abates. O combate continua ao fundo. Clique de novo para encerrar a repetição.

## Mutações na demo v2

Abra `/stoneclaw-horde.html?mutations` para comparar 500 vagas de Stoneclaw e 108 de tubarões na curva oeste. Em **Patas** ou **Tubarões**, use I, II e III para seguir um indivíduo do nível escolhido. A demo exclui o Colossus e mantém os acompanhantes das ondas. A campanha continua com o boss.

| Nível | Escala | Ritmo da espécie | Stoneclaw · PV / dano | Tubarões · PV / dano |
|---|---|---|---|---|
| I | 1× | 100% | 36 / 3 | 42 / 6 |
| II | 2× | 72% | 72 / 6 | 84 / 12 |
| III | 4× | 48% | 144 / 12 | 168 / 24 |

A largura padrão do Stoneclaw passou de 10% para 13% de uma célula. Cada nível recebeu mais 30% de tamanho e 50% de velocidade sobre a primeira regulagem das mutações. A velocidade livre do nível I passou de 0,14 para 0,21 célula por segundo. O tubarão-tigre nada a 2,2 células por segundo. Os pequenos mudam de direção mais vezes dentro do canal. Os tubarões de cada nível nadam em alturas distintas para poderem se ultrapassar.

O [caranguejo-real](https://www.newscientist.nl/nieuws/waarom-zijn-in-alaska-miljarden-krabben-verdwenen/) inspirou a carapaça larga dos níveis II e III, com sulcos, espinhos irregulares e olhos pequenos. O III tem cracas e pinças assimétricas articuladas.

Abra `/stoneclaw-horde.html?sharks` para seguir um exemplar. O seletor mantém os níveis de combate. A identificação visual segue os perfis do Florida Museum.

- I · [Tubarão-tigre](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/tiger-shark/) tem focinho arredondado, listras interrompidas e cauda assimétrica.
- II · [Tubarão-martelo](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/great-hammerhead/) tem dorsal alta e olhos nas pontas da cabeça achatada.
- III · [Tubarão-branco](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/white-shark/) tem tronco espesso, ventre branco e cauda em meia-lua.

A troca vale para a demo v2. As ondas e os atributos de combate continuam usando a chave interna `razoreel`. As malhas e a pigmentação são procedurais.

No cerco, os Stoneclaws podem subir uns nos outros. Os gigantes formam a base inicial. Quem chega depois pisa sobre quem já está no caminho. Indivíduos de mesmo porte se espalham sem interromper a marcha. A posição e a inclinação do corpo e o apoio das patas acompanham uma aproximação da superfície da carapaça. Pinças e espinhos ainda podem se cruzar. O contador **sobre carapaças** mostra quantos estão elevados. O teste de desvio do mapa original continua com separação lateral.

Nos pequenos, a passada acompanha a distância percorrida após as correções de trajetória. Em velocidade livre, são cerca de 5,9 ciclos por segundo. O modo **Ciclo gravado** tem outras 48 poses para essa passada e continua aproximando o apoio em terreno plano.

Com 2.000 Stoneclaws ativos, combate, efeitos e IK, a medição de 10 s no painel Codex em desktop registrou 92,8 FPS, P50 de 8,4 ms e P95 de 16,8 ms. Na auditoria de 85 s com Arc Spine, a fila permaneceu vazia e nenhum indivíduo saiu da rota. Os 1.444.772 apoios amostrados ficaram dentro da tolerância de 1 mm no plano de apoio. Falta medir em celular físico.

```sh
SIEGE=1 SECONDS_TO_TEST=85 COUNT=2000 ARC=1 node --import tsx scripts/verify-traffic.mjs
```

## Cidadela industrial 3×3

Abra `/stoneclaw-horde.html?citadel` ou escolha **Cidadela** no modo **Combate**. **Reiniciar** zera PV perdidos e contadores. **Grade** mostra a posição no mapa.

A demo deriva oito rotas das três entradas originais. O núcleo continua em (10, 14). Os oito setores ao redor compartilham a mesma barra. Stoneclaws acertam a parede ao alcance das garras e tubarões atingem a muralha com a cabeça no fim da curva. Cada contato causa dano uma vez e o próximo inimigo entra pelo spawn. Os impactos brilham no setor atingido.

Para sustentar o teste contínuo, a demo usa 4.200 PV (100 vezes os 42 da campanha). O dano de cada contato depende da espécie e do nível, conforme a tabela acima. Depois de uma queda, o próximo ataque começa com a cidadela restaurada. Os contadores acumulam até reiniciar. O arquivo da campanha segue intacto.

### Medição do cerco antes das mutações

No Chrome 159 com Apple M4 Pro, a vista geral a 1280×720 manteve 60 FPS na rodada de 10 segundos com IK, combate e efeitos. O tempo de quadro no percentil 95 foi 16,7 ms. Ao final dos 12 segundos de simulação, 1.826 dos 2.000 Stoneclaws estavam ativos e 174 aguardavam no spawn. Houve 96 ataques terrestres e 130 de enguias, com os oito setores atingidos. Desligar efeitos preservou a distribuição e o dano.

```sh
SIEGE=1 SECONDS_TO_TEST=12 COUNT=2000 ARC=1 node --import tsx scripts/verify-traffic.mjs
ROUNDS=1 ARC=1 REPORT=citadel node scripts/profile-shoal.mjs
```

## Como ver a marcha

Rode `npm run dev` e abra `/stoneclaw-horde.html?load`. A página usa o Drowned Terrace de 1 km², 500 indivíduos e **Instâncias + IK**. O [piloto individual](stoneclaw-v2.md) também tem um atalho.

- **Mapa** enquadra os três canais. **Canal** mostra o espaço lateral e a curva norte. **Patas** acompanha um indivíduo do nível selecionado.
- **Grade** revela os limites lógicos. Pause e alterne **Ondulação** para observar como o apoio muda na rampa. A roda aproxima. Arraste para girar.
- **Base** ajusta a largura de referência do nível I entre 11,7% e 14,3% de uma célula. Com 2.000 vagas e simulação ativa, o máximo é 13% para acomodar os gigantes.
- **Medir 10 s** reinicia a marcha e volta ao mapa. Após 2 s de aquecimento, a página mede 10 s com controles bloqueados. Redimensionar ou ocultar a aba cancela a coleta.

## Movimento e custo no teste original

Cada canal tem 36 variantes internas. O deslocamento lateral varia ao longo do percurso, com curvas arredondadas e margem para as patas. A posição é contínua e a distância considera as subidas. O tempo de uma volta é sincronizado entre trajetórias vizinhas para limitar acúmulo. As criaturas têm amplitudes, fases e tamanhos distintos. As trajetórias são determinísticas. Pode haver sobreposição, sobretudo perto da base e em alta densidade. Ainda não há colisão entre indivíduos.

Na fase de apoio, a pata mantém X e Z fixos e acompanha a altura do triângulo atual. A abertura de 87% da postura de repouso deixa alcance para contornar as curvas e o relevo. Cada indivíduo orienta a carapaça pelo plano sob o corpo. A ondulação afeta uma região da rampa norte na demonstração.

| Modo | Movimento | Desenho da horda |
|---|---|---|
| Instâncias + IK | Oito cadeias resolvidas por indivíduo visível a cada quadro. Tórax e pinças interpolam poses do GLB. | Uma chamada para as criaturas. Uma textura RGBA32F guarda as matrizes dos 23 ossos por instância. |
| Ciclo gravado | 48 poses no plano compartilhadas entre indivíduos. Mantém inclinação do corpo. As pontas podem deslizar ou flutuar. | Uma chamada para as criaturas e uma textura de poses fixa de 69 KiB. |
| Esqueleto + IK | Mesmos alvos das patas, com esqueleto e mixer Three.js individuais. | Uma chamada por criatura. Textura de ossos separada por esqueleto. |

A câmera ortográfica usa a mesma geometria nos três modos. Até 57 pixels de largura nominal, cada Stoneclaw usa 180 triângulos. Acima disso, usa o GLB com 7.236 triângulos. A malha reduzida preserva as oito cadeias e suas pontas. Sombras de contato usam mais uma chamada compartilhada. O teste de mapa inteiro inclui todas as criaturas. No zoom, a contagem em cena usa a interseção da câmera com uma esfera por indivíduo e a animação pula os que estão fora.

## Medições

Chrome 159.0.8154.112 headless, ANGLE Metal em Apple M4 Pro, 1280 × 720, DPR 1. Mesmo mapa, semente 42, subdivisão 4×, habitat e ondulação ligados, grade oculta. Três rodadas por cenário. A cadência do Chrome ficou limitada a cerca de 60 FPS.

Medianas das três rodadas. A coluna de P95 mostra cada rodada em ordem. A última coluna soma os quadros acima de 25 ms nas três janelas de 10 s. [Coletas em CSV](media/stoneclaw-v2/horde.csv).

| Modo | Ativos | FPS | P50 (ms) | P95 (ms) | CPU (ms) | Chamadas | Triângulos | Poses (KiB) | Heap (MiB) | Lentos |
|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|
| Instâncias + IK | 50 | 60,0 | 16,7 | 16,8 / 16,7 / 16,7 | 0,5 | 8 | 94680 | 71,9 | 5,7 | 0 |
| Instâncias + IK | 200 | 60,0 | 16,7 | 16,7 / 16,8 / 16,7 | 1,3 | 8 | 121980 | 287,5 | 6,0 | 0 |
| Instâncias + IK | 500 | 60,0 | 16,7 | 16,7 / 16,8 / 16,7 | 1,8 | 8 | 176580 | 718,8 | 6,8 | 0 |
| Instâncias + IK | 1000 | 60,0 | 16,7 | 16,8 / 16,7 / 16,7 | 3,4 | 8 | 267580 | 1437,5 | 7,4 | 0 |
| Instâncias + IK | 2000 | 60,0 | 16,7 | 16,8 / 16,8 / 16,8 | 5,3 | 8 | 449580 | 2875,0 | 9,0 | 0 |
| Ciclo gravado | 50 | 60,0 | 16,7 | 16,7 / 16,8 / 16,7 | 0,2 | 8 | 94680 | 69,0 | 5,7 | 0 |
| Ciclo gravado | 200 | 60,0 | 16,7 | 16,7 / 16,7 / 16,7 | 0,3 | 8 | 121980 | 69,0 | 6,1 | 0 |
| Ciclo gravado | 500 | 60,0 | 16,7 | 16,8 / 16,7 / 16,7 | 0,6 | 8 | 176580 | 69,0 | 6,3 | 0 |
| Ciclo gravado | 1000 | 60,0 | 16,7 | 16,7 / 16,8 / 16,8 | 0,7 | 8 | 267580 | 69,0 | 7,4 | 0 |
| Ciclo gravado | 2000 | 60,0 | 16,7 | 16,7 / 16,8 / 16,8 | 1,1 | 8 | 449580 | 69,0 | 9,1 | 0 |
| Esqueleto + IK | 50 | 60,0 | 16,7 | 16,7 / 16,7 / 16,7 | 1,5 | 57 | 94680 | 112,5 | 8,8 | 0 |
| Esqueleto + IK | 200 | 60,0 | 16,7 | 16,7 / 16,8 / 16,8 | 3,2 | 207 | 121980 | 450,0 | 16,0 | 0 |
| Esqueleto + IK | 500 | 60,0 | 16,7 | 16,7 / 16,7 / 16,7 | 6,9 | 507 | 176580 | 1125,0 | 30,5 | 0 |
| Esqueleto + IK | 1000 | 60,0 | 16,7 | 33,4 / 16,7 / 16,7 | 16,5 | 1007 | 267580 | 2250,0 | 54,8 | 90 |
| Esqueleto + IK | 2000 | 26,1 | 33,4 | 50,1 / 50,0 / 50,0 | 39,2 | 2007 | 449580 | 4500,0 | 102,3 | 782 |

CPU mede a mediana do tempo gasto na atualização e submissão do quadro, incluindo o relevo. O tempo isolado de GPU permanece desconhecido. A memória de poses é o tamanho dos dados de transformação. A coluna de heap usa uma leitura separada por cenário após coleta de lixo forçada no Chrome (Runtime.getHeapUsage, usedSize). Inclui a página. No CSV, retainedHeapBytes e backingStorageBytes vêm dessa coleta separada e se repetem nas três linhas da configuração. O campo heap registra o valor bruto após cada rodada, que pode incluir objetos descartados. Nenhuma das duas leituras representa a memória total da GPU.

Em duas coletas separadas no painel do Codex, com 500 e 2.000 instâncias com IK, cada janela de 10 s registrou 120,0 FPS, P50 de 8,3 ms, P95 de 9,0 ms e zero quadros acima de 25 ms. O painel estava aberto durante o teste automatizado. A área de desenho e a cadência de apresentação diferem entre os navegadores.

## Verificação

- `npm test -- tests/stoneclaw-horde.test.ts` cobre as 108 variantes, os limites de cada rota, a distribuição e o apoio nas curvas.
- `node --import tsx scripts/verify-shoal.mjs` testa o GLB e a malha reduzida. Em 725.790 poses amostradas, 3.483.883 apoios, pelo menos quatro simultâneos e nenhuma ponta fora do canal. Erro e deslizamento em apoio abaixo de 1 mm na escala do mapa. Na comparação com os esqueletos, a diferença máxima entre pontas foi de 0,091 mm. As verificações usam os dados das poses antes da rasterização.
- `node scripts/profile-shoal.mjs` requer Chromium do Playwright ou `DEEP_SEA_AUDIT_CHROME` apontando para o Chrome. Usa a porta 3196 e salva as coletas e capturas em `test-results/shoal/`. Para uma execução curta, use `ROUNDS=1 MODES=ik COUNTS=500,2000 node scripts/profile-shoal.mjs`.

A cena recicla cada indivíduo ao chegar à base. O teste mede a carga visual. Simulação de combate, dano, aquisição de alvos e celular real ficam para os [próximos passos do MVP](../realistic-mvp.md).
