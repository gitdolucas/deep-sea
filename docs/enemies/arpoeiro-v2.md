# Arpoeiro · Deep Abyss V2

Abra `/arpoeiro.html` com `npm run dev`. O laboratório usa o terreno e as rotas do Drowned Terrace da V2. A campanha e suas ondas permanecem intactas durante a revisão.

- **Estúdio** permite girar, aproximar, ver o perfil, trocar o nível de detalhe e pausar qualquer um dos 11 clipes. Use **Referência** para alternar entre [arte principal](media/arpoeiro/principal.jpg), [frente](media/arpoeiro/t-pose-front.png) e [oito vistas](media/arpoeiro/t-pose-turnaround.png).
- **Drowned Terrace** acompanha o Arpoeiro de 108 PV pela rota norte. A 3 casas do fim, ele prepara o disparo por 1 s enquanto caminha. A simulação registra 2 de dano no lançamento e 3 no contato. Interromper a mira cancela o tiro. O modelo segue sem arma após disparar. Use **Reiniciar** para repetir.
- **Horda × 200** mede a marcha de 200 Arpoeiros nas rotas. A cena começa no LOD 2. É um teste de renderização sem combate coletivo.

## Arquivos

[Blender editável](../../assets/enemies/versions/v2/harpooner/harpooner.blend) com malha de autoria de 38 mil triângulos antes dos acessórios, texturas incorporadas e ações a 30 fps. Os GLBs incluem cor, normal e rugosidade/metalicidade combinadas. A haste e a cabeça de duas farpas têm malhas e ossos próprios.

| Modelo | Triângulos com arma | Orçamento |
| --- | ---: | ---: |
| [LOD 0](../../assets/enemies/versions/v2/harpooner/harpooner-0.glb) | 8.970 | 9.000 |
| [LOD 1](../../assets/enemies/versions/v2/harpooner/harpooner-1.glb) | 4.479 | 4.500 |
| [LOD 2](../../assets/enemies/versions/v2/harpooner/harpooner-2.glb) | 1.586 | 1.600 |

## Rig e movimento

Frente em +Z no Three.js e −Y no Blender. Altura de referência de 2,05 m até o crânio, 2,08 m com cabelo. O esqueleto exportado tem 52 juntas. A cena Blender acrescenta oito controles de IK e polos. Os clipes guardam chaves FK calculadas com um solucionador de dois segmentos. Para editar com IK, alinhe o alvo e o polo à pose antes de aumentar a influência das restrições IK e Copy Rotation. A troca é manual.

- `Spawn` e `Idle` cobrem a saída da fenda e a busca visual contra a corrente.
- `Walk`, `Enraged` e `Unarmed` percorrem 1,26 m por ciclo no espaço do personagem. A rota usa a distância para avançar a fase das pernas, inclusive durante a mira. A escala do laboratório assume 1 casa/s como referência e aplica o fator 0,95.
- `Ability` isola a mira. `Attack` inclui mira, lançamento no quadro 30 e recuperação. A simulação resolve o dano uma vez. A janela visual do voo termina em 1,36 s. O controlador oculta `Shaft` e `DoubleBarb` depois disso e durante a marcha desarmada.
- `Hit`, `Stun`, `Float` e `Death` cobrem reação, interrupção, suspensão e queda. O rig movimenta as algas, a rede, as boias, a faixa e as duas mangas. A mão esquerda sustenta a parte dianteira do arpão.

A redução automática preserva a silhueta geral. Os dedos, os fios da rede e as bordas das mangas compartilham geometria na geração original. Revise essas regiões de perto. O terreno usa a normal média sob o personagem. O teste de apoio mede os tornozelos em piso plano e não garante contato perfeito de cada dedo nas curvas ou rampas.

## Origem e reprodução

Referências da [ficha 06](https://github.com/gitdolucas/deep-sea/blob/a0ebfca/docs/enemies/zumbis-v2/arpoeiro.md). A arte principal orientou pose, proporções e acabamento. A geração privada usada aqui veio do Meshy Workspace no Chrome, com quatro recortes em T sem arma, Meshy 7.5 Ultra 2K, textura Meshy 7 em 2K e melhoria de imagem. Uma geração consumiu 35 créditos. O formulário de imagem recebeu as vistas. Não houve chamada à API nem envio de prompt textual.

Texto de direção para futuras iterações em ferramentas com suporte a prompt:

> Deep Abyss undead harpooner, tall gaunt adult with long limbs, mottled sea-green skin, sunken cheeks and luminous turquoise eyes. Olive kelp hair, torn sailcloth shirt, weathered teal waistcoat, burgundy sash knotted on the left. Brass spiral brooch and hemp net with three cork floats on his right shoulder. Bare feet wrapped in rope. Full body T-pose, empty hands, no base. Keep the double-barbed harpoon separate. Preserve the asymmetry, wet materials and readable dark-fantasy silhouette.

O arquivo baixado se chama `Meshy_AI_Drowned_Mariner_Revenant_20261224_texture.glb` e tem 1.830.794 faces. SHA-256 `db38b63af6228eac8276585f17339064331d0748a39a8136b11b5fbee56daf9c`. Para reproduzir a redução, coloque esse original em `harpooner.local/source.glb`. A etapa de preparação apenas extrai as vistas no macOS. Os scripts de redução e autoria usam Blender 5.3.1. O gerador substitui os arquivos finais, então preserve antes qualquer alteração manual.

```sh
node scripts/prepare-harpooner.mjs
blender -b --factory-startup --python-exit-code 1 -P scripts/reduce-harpooner.py
blender -b --factory-startup --python-exit-code 1 -P scripts/build-harpooner.py
```

Para verificar os arquivos versionados sem regenerar:

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/check-harpooner.py
npm test -- tests/harpooner.test.ts
npm run build
```
