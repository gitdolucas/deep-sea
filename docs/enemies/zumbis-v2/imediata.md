# Imediata · V2 realista

**04 / 07** · Atiradora de precisão · Proposta de design para Deep Abyss

A trança branca marca a direção da marcha. O braço estendido indica qual torre está na mira.

[Arte de referência · página 10](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=10) · grupo, posição 3 de 6, da esquerda para a direita.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 1,82 m |
| PV ao surgir | 144 |
| Marcha | 1,05× |
| Dano à Cidadela | 4 |
| Triângulos em milhares (perto / médio / longe) | 10 / 5 / 1,8 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Postura ereta, gola alta com pontas douradas e casaca aberta em duas abas. Pistola na direita, mão esquerda na cintura. Projetar a trança clara para fora do ombro esquerdo.

**Materiais** · Lã azul-marinho com bordas desfiadas. Separar as mechas em massas de prata fosca. Reservar o latão polido para o mecanismo da pistola e o broche em espiral.

**Rig e acessórios** · Dar à trança três articulações com atraso na curva. Usar pivô no punho e marcador no cano. Limitar a elevação do ombro para a gola nunca cobrir o rosto.

**Animação** · Surge com a pistola erguida. Na espera, vira o queixo. Passos estreitos mantêm o tronco estável. O impacto afasta o cotovelo. Ao tombar, a trança assenta por último.

## Referências de modelagem

### Vista frontal em pose T

![Imediata de frente em pose T, com pistola de pederneira separada](../media/imediata/t-pose-front.png)

A trança passa sobre o ombro esquerdo da Imediata, à direita de quem olha. A pistola fica na mão direita. Apoie os saltos e a frente das duas botas no chão.

### Vestimentas

- **Casaca** · Lã azul-marinho com gola alta, galões dourados e duas abas longas de forro vinho.
- **Camisa** · Linho claro plissado no peito e nos punhos.
- **Faixa** · Pano vermelho com pontas longas no quadril esquerdo.
- **Calças** · Tecido escuro ajustado por dentro das botas.
- **Botas** · Couro de cano alto com dobra, fivela e salto.

### Acessórios

- **Argolas** · Um aro de ouro em cada orelha.
- **Laço** · Fita vermelha no centro do babado da gola.
- **Broche** · Espiral dourada na lapela esquerda, junto à trança.
- **Presilha da trança** · Contas de metal dourado acima da mecha solta.
- **Cinto** · Correia de couro em diagonal com fivela de latão.

### Equipamentos

- **Pistola de pederneira** · Cabo curvo de madeira, cano de aço e mecanismo de latão. A mão direita envolve a coronha.

### Oito vistas em pose T

![Imediata em pose T de frente, nos dois perfis, de costas e em quatro ângulos de três quartos](../media/imediata/t-pose-turnaround.png)

Confira a passagem da trança pela gola e o espaço para levantar o braço esquerdo. A abertura traseira da casaca permite separar as abas durante a passada. As laterais e as costas são interpretações da arte original.

## Mecânica proposta

Uma vez, mira por 0,8 s na torre mais próxima em um raio de uma casa e meia. Segue andando. O tiro adia o próximo ataque dela em 0,5 s. Atordoar a Imediata ou perder o alvo cancela a ação.

## Teste de aceitação

Usar duas torres a distâncias diferentes. Medir o atraso só na mais próxima. Conferir que projéteis em voo continuam e que uma interrupção não transfere a mira.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](cozinheiro.md)
