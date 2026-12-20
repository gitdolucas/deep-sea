# Canhoneiro · V2 realista

**03 / 07** · Artilharia de cerco · Proposta de design para Deep Abyss

O canhão sai do ombro e aponta para a muralha. A mudança de postura anuncia um disparo antecipado.

[Arte de referência · página 3](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=3) · grupo, posição 2 de 6, da esquerda para a direita.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 2,18 m |
| PV ao surgir | 324 |
| Marcha | 0,70× |
| Dano à Cidadela | 6 |
| Triângulos em milhares (perto / médio / longe) | 12 / 6 / 2 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Dorso largo, cabeça raspada e canhão de boca aberta no ombro direito. Camisa listrada esticada na barriga, cinto espesso e faixa curta. Destacar o tubo acima da linha das costas.

**Materiais** · Ferro fundido fosco com crostas nas abraçadeiras. Manter a boca do cano escura. Agrupar cracas sobre o braço exposto e concentrar o desgaste da lona nas costuras.

**Rig e acessórios** · Marcar ombro, empunhadura e boca do canhão. Na mira, transferir o peso para as duas mãos e alinhar o recuo ao eixo do tubo. A cabeça fica fora da trajetória.

**Animação** · Emerge sob a carga. Em repouso, reajusta a mão. Caminha com passos abertos e o ombro baixo. Ao ser atingido, dobra os joelhos. Na morte, o canhão rola para fora dos braços.

## Referências de modelagem

### Vista frontal em pose T

![Canhoneiro de frente em pose T, com o canhão separado abaixo das botas](../media/canhoneiro/t-pose-front.png)

A direita e a esquerda são as do personagem. Use a vista frontal para posicionar as cracas no braço e no joelho direitos, do mesmo lado do broche e da bolsa.

### Vestimentas

- **Camisa sem mangas** · Listras verticais em azul-marinho e marfim. O rasgo à esquerda expõe as costelas.
- **Calças** · Tecido azul-escuro com barras desfiadas na altura dos joelhos.
- **Faixa vermelha** · Amarrada sob o cinto, com as pontas soltas sobre o quadril direito.
- **Botas** · Couro escuro, cano dobrado, cadarços cruzados e solas grossas.

### Acessórios

- **Correias de couro** · Cruzam o peito e passam pelas costas.
- **Broche da tripulação** · Espiral dourada presa às correias no lado direito do peito.
- **Cinto** · Faixa larga de couro com fivela retangular de latão.
- **Brincos** · Uma argola dourada em cada orelha.

### Equipamentos

- **Bolsa de cinto** · Bolsa de couro com aba e fecho de latão, presa ao cinto sobre o quadril direito.
- **Canhão de ombro** · Tubo de ferro fundido fosco com boca escura e abraçadeiras de latão. O Canhoneiro o carrega no ombro direito e usa as duas mãos para mirar.

### Oito vistas em pose T

![Canhoneiro em pose T visto de frente, dos dois lados, de costas e em quatro ângulos de três quartos](../media/canhoneiro/t-pose-turnaround.png)

Na fileira superior, compare a altura dos ombros, do cinto e das solas. Nas vistas de três quartos, confira o volume da barriga e o percurso das correias. As laterais e as costas são interpretações da arte original.

## Matriz de alta resolução

[Blender editável](../../../assets/enemies/versions/v2/zombie-gunner/zombie-gunner.blend) · [GLB](../../../assets/enemies/versions/v2/zombie-gunner/zombie-gunner.glb) · [Oito vistas do GLB](../media/canhoneiro/sculpt-v2.png)

Abra `/canhoneiro-v2.html` com `npm run dev`. Arraste para girar, use a roda para aproximar e alterne **Argila** para conferir o volume sem textura. **Canhão** mostra ou oculta o conjunto separado abaixo dos pés.

| Medida no GLB reimportado | Resultado |
| --- | ---: |
| Altura do corpo em pose T | 2,180 m |
| Envergadura | 2,624 m |
| Triângulos do personagem vestido | 354.426 |
| Triângulos do canhão | 29.528 |
| Total da matriz | 383.954 |
| Cor base / normais | 4096 × 4096 / 2048 × 2048 |

Os pés estão em altura zero. O canhão tem pivô próprio abaixo do corpo para reproduzir a prancha frontal. Desconsidere os objetos marcados com `detachable` ao medir a altura. A cor usa projeções das pranchas sobre a geometria e conserva parte da iluminação da ilustração. A escultura é estática. A preparação para animação e os três níveis de detalhe do protótipo ainda dependem de retopologia e rig.

O [gerador](../../../scripts/sculpt-gunner-v2.py) usa as duas imagens desta ficha e recria os arquivos de autoria e intercâmbio. Preserve edições manuais antes de executá-lo. O [teste](../../../scripts/verify-gunner-sculpt-v2.py) importa o GLB e verifica dimensões, apoios, mãos, peças, texturas e faces degeneradas.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/sculpt-gunner-v2.py
blender -b --factory-startup --python-exit-code 1 -P scripts/verify-gunner-sculpt-v2.py
```

## Mecânica proposta

A uma casa e meia do fim da rota, para e mira por 1,2 s. Se concluir, causa 6 de dano à Cidadela e sai da onda. Atordoamento cancela o tiro. Nesse caso, só causa dano ao chegar.

## Teste de aceitação

Comparar disparo completo, mira interrompida e morte na mira. Esperar 6 de dano no tiro, 6 só no contato e 0 se morrer antes do disparo.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](imediata.md)
