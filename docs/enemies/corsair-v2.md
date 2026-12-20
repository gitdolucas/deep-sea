# Corsário · modelo 3D da V2

Abra `/corsair-lab.html` com `npm run dev`. Arraste para girar a câmera e use a roda para aproximar. O seletor troca o nível de detalhe sem reiniciar a animação. A barra de tempo pausa o movimento para inspecionar um quadro.

[Modelo editável](../../assets/enemies/versions/v2/skeleton-corsair/skeleton-corsair.blend) · [Cinco vistas](media/corsair-v2/views.png) · [Ficha de referência](https://github.com/gitdolucas/deep-sea/blob/888d272/docs/enemies/zumbis-v2/corsario.md)

![Corsário em repouso com o sabre na direita e a mão esquerda sobre o joelho da prótese](media/corsair-v2/corsario.jpg)

## Geometria

A altura de referência até o crânio é 1,74 m em pé, excluindo cabelo e lenço. No primeiro quadro de repouso, a pose agachada completa mede 1,46 m de altura. O pivô fica no solo entre os apoios. A frente é −Y no Blender e +Z no GLB.

| Arquivo | Triângulos | Limite | Atlas |
| --- | ---: | ---: | ---: |
| [Perto](../../assets/enemies/versions/v2/skeleton-corsair/skeleton-corsair.glb) | 7.970 | 8.000 | 640 × 512 |
| [Médio](../../assets/enemies/versions/v2/skeleton-corsair/skeleton-corsair-lod1.glb) | 3.976 | 4.000 | 320 × 256 |
| [Longe](../../assets/enemies/versions/v2/skeleton-corsair/skeleton-corsair-lod2.glb) | 1.410 | 1.500 | 160 × 128 |

Cada GLB inclui uma malha, 17 ossos e um material com cor, normal, emissão dos olhos e textura ORM (oclusão, rugosidade e metalicidade). Os acessórios e os dentes são peças fechadas da mesma malha. O sombreamento suave nos membros e as arestas marcadas na lâmina e nos rasgos são intencionais.

## Movimento

| Clipe | Quadros a 24 fps por ciclo | Leitura |
| --- | ---: | --- |
| `Idle` | 54 | Tronco inclinado, pontas do lenço em movimento e um toque da estaca no piso. |
| `Walk` | 22 | A bota sustenta o corpo por 62% do ciclo e a estaca por 46%, com sobreposição nas trocas. |
| `Spawn` | 32 | Ergue o corpo a partir de uma posição mais baixa. |
| `Hit` | 12 | Recua o peito e levanta o sabre. |
| `Ability` | 36 | Recolhe a lâmina durante 0,5 s e acelera a passada por 1 s. |
| `Death` | 32 | Tomba pelo lado da estaca e termina de costas. |

Os clipes rodam no lugar. Para integrar a marcha, avance um ciclo a cada 0,64 m de rota na escala de autoria, conforme `strideMeters` no rig. A ponta da estaca coincide com a extremidade de `Shin.L`. O apoio da sola fica 9,5 cm abaixo da origem de `Boot.R` em repouso de autoria. A prévia repete os seis clipes para inspeção. A implementação das ondas, a velocidade da arrancada na rota e o ajuste dos pés às rampas ficam para a integração com a simulação. O [Corsário clássico](skeleton-corsair.md) continua em uso na campanha.

## Reprodução e verificações

Com as dependências instaladas e Blender 5.3.1, execute na raiz do projeto. O gerador recria o arquivo Blender e os três GLBs. Guarde edições manuais em outra cópia antes de regenerar.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/build-corsair-v2.py
node scripts/verify-corsair-v2.mjs
```

A verificação lê as texturas incorporadas, confere o orçamento de geometria e compara as arestas por posição nas costuras de UV. O Three.js avalia 120 instantes por clipe e por nível de detalhe. Na fase de apoio em piso plano, excluindo os 5% de ciclo junto a cada transição, o erro máximo em três eixos foi de 0,30 mm em relação à trajetória esperada.
