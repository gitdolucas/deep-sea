# Capitão Abissal · V2 realista

**01 / 07** · Chefe de escolta · Proposta de design para Deep Abyss

Antes de acelerar a escolta, o Capitão ergue o lampião. A chama se apaga quando ele cai.

[Arte de referência · página 1](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=1) · retrato individual.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 2,30 m |
| PV ao surgir | 900 |
| Marcha | 0,65× |
| Dano à Cidadela | 9 |
| Triângulos em milhares (perto / médio / longe) | 18 / 9 / 3 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Tricórnio largo, rosto de osso e barba de tentáculos. Uma concha com coral cobre o ombro direito. Sabre na mão direita, lampião na esquerda. Manter espaço entre a luz e o casaco.

**Materiais** · Casaca azul quase preta, galões de latão gastos nas quinas e faixa vinho. Ventosas claras sobre pele úmida. Conter o brilho ciano no vidro e nas órbitas.

**Rig e acessórios** · Articular a barba em três grupos. Suspender o lampião pela argola e limitar o balanço antes de tocar o joelho. Fixar a concha à clavícula.

**Animação** · Surge com o sabre baixo. Na espera, os tentáculos se abrem. Marcha de peito alto. Ao sofrer impacto, protege a luz. Na queda, a chama se apaga antes de o chapéu tocar o fundo.

## Referências de modelagem

### Vista frontal em pose T

![Capitão Abissal de frente em pose T, com sabre e lampião espectral separados](../media/capitao-abissal/t-pose-front.png)

A concha com coral fica no ombro direito do Capitão, à esquerda de quem olha. O sabre vai na mão direita e o lampião, na esquerda. Alinhe as solas das duas botas.

### Vestimentas

- **Tricórnio** · Feltro azul com galão gasto e espiral de latão.
- **Casaca** · Lã azul quase preta com abas rasgadas e galões dourados.
- **Camisa** · Babados de linho claro na gola e nos punhos.
- **Faixa** · Tecido vinho com nó no quadril esquerdo.
- **Botas** · Couro com fivelas e placas sobrepostas nas canelas.

### Acessórios

- **Ombreira direita** · Concha em espiral com coral vermelho e franjas douradas.
- **Ombreira esquerda** · Placas menores de latão com rebites.
- **Broche** · Espiral dourada na correia à direita do tronco.
- **Cinto** · Couro escuro com fivela retangular sobre a faixa.
- **Anel da barba** · Aro de latão no tentáculo externo esquerdo.

### Equipamentos

- **Sabre** · Lâmina curva lascada e guarda de latão na mão direita.
- **Lampião** · Armação de latão com chama ciano. A mão esquerda segura a argola superior.

### Oito vistas em pose T

![Capitão Abissal em pose T de frente, nos dois perfis, de costas e em quatro ângulos de três quartos](../media/capitao-abissal/t-pose-turnaround.png)

Confira o espaço entre as ventosas e o babado. A aba do tricórnio deve passar acima do coral ao virar a cabeça. As laterais e as costas são interpretações da arte original.

## Mecânica proposta

Ao cair para 50% de PV ou menos, ergue o lampião por 1 s. Os três aliados mais próximos num raio de 2 casas ganham 20% de velocidade por 3 s, uma vez por encontro. O Capitão fica de fora. Derrubá-lo cancela o efeito.

## Teste de aceitação

Colocar quatro aliados ao alcance. Só três aceleram. Abater o chefe durante o aviso e depois durante o efeito. Nos dois casos, ninguém mantém o bônus.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](corsario.md)
