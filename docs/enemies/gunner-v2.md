# Canhoneiro · modelo 3D da V2

Abra `/gunner-lab.html` com `npm run dev`. Arraste para girar, use a roda para aproximar e mova a barra de tempo para pausar em um quadro. Selecione **Disparo** e avance até a metade para conferir os dois punhos e a boca do canhão. O seletor de detalhe preserva a fase da animação.

[Blender editável](../../assets/enemies/versions/v2/zombie-gunner/zombie-gunner.blend) · [Cinco vistas](media/gunner-v2/views.png) · [Ficha de referência](https://github.com/gitdolucas/deep-sea/blob/888d2725d5506bfa7a213c16838381356b5709b4/docs/enemies/zumbis-v2/canhoneiro.md)

![Canhoneiro com canhão no ombro direito, cracas no braço, camisa listrada e faixa vermelha](media/gunner-v2/canhoneiro.jpg)

## Modelo

O topo do crânio fica a 2,18 m em pé. Em repouso, com os joelhos flexionados e o peso no ombro direito, a altura do conjunto no primeiro quadro é de 2,09 m. O pivô fica no chão entre as botas. A frente é −Y no Blender e +Z no GLB.

| Arquivo | Triângulos | Limite | Atlas |
| --- | ---: | ---: | ---: |
| [Perto](../../assets/enemies/versions/v2/zombie-gunner/zombie-gunner.glb) | 11.694 | 12.000 | 640 × 512 |
| [Médio](../../assets/enemies/versions/v2/zombie-gunner/zombie-gunner-lod1.glb) | 5.896 | 6.000 | 320 × 256 |
| [Longe](../../assets/enemies/versions/v2/zombie-gunner/zombie-gunner-lod2.glb) | 1.904 | 2.000 | 160 × 128 |

Cada GLB contém uma malha, 19 ossos e um material PBR. O atlas inclui cor base, normal, emissão dos olhos e textura ORM (oclusão, rugosidade e metalicidade). As cracas, dentes, fivelas e abraçadeiras são peças fechadas da mesma malha. O inspetor sinaliza essas peças e a combinação de superfícies suaves com arestas marcadas. Ambas são intencionais.

## Movimento

| Clipe | Duração a 30 fps | Ação |
| --- | ---: | --- |
| `Idle` | 75 quadros | Ajusta a mão sobre o tubo enquanto sustenta a carga. |
| `Walk` | 38 quadros | Alterna apoios largos e mantém o ombro direito baixo. |
| `Spawn` | 45 quadros | Ergue o tronco a partir de uma posição agachada. |
| `Hit` | 16 quadros | Flexiona os joelhos e recua o peito. |
| `Ability` | 72 quadros | Traz a arma às duas mãos, dispara aos 1,2 s e volta ao ombro. |
| `Death` | 54 quadros | Solta o canhão, que rola ao lado do corpo durante a queda. |

O osso `Cannon` controla o tubo. `GripSocket` marca a empunhadura esquerda. Use a posição de `Muzzle` como origem visual do tiro e o vetor de `Cannon` para `Muzzle` como direção. O instante do disparo está em `shotSeconds` no rig. O pulso luminoso é exclusivo da prévia. A marcha roda no lugar, com `strideMeters` de 0,82 m por ciclo na escala de autoria.

A prévia é isolada. A regra de parar a uma casa e meia da Cidadela, cancelar a mira por atordoamento e causar dano uma única vez continua como proposta da ficha para a integração de combate.

## Reprodução

O gerador recria o Blender e os três GLBs. Guarde uma cópia de edições manuais antes de executar na raiz do projeto com Blender 5.3.1 e as dependências instaladas.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/build-gunner-v2.py
node scripts/verify-gunner-v2.mjs
```

O verificador percorre os clipes a 120 amostras por segundo. O maior desvio de apoio foi 0,34 mm no plano, excluídas as transições. Entre 0,94 s e 1,57 s do disparo, o desvio máximo dos punhos em relação aos encaixes foi 1,41 mm. O recuo axial medido de 1,2 s a 1,3 s foi 13 cm. O teste também confere a distância do centro do crânio ao eixo da arma e o contato independente da arma e do corpo com o piso ao fim da queda.
