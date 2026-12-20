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

## Mecânica proposta

A uma casa e meia do fim da rota, para e mira por 1,2 s. Se concluir, causa 6 de dano à Cidadela e sai da onda. Atordoamento cancela o tiro. Nesse caso, só causa dano ao chegar.

## Teste de aceitação

Comparar disparo completo, mira interrompida e morte na mira. Esperar 6 de dano no tiro, 6 só no contato e 0 se morrer antes do disparo.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](imediata.md)
