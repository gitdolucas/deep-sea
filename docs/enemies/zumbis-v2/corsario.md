# Corsário · V2 realista

**02 / 07** · Corredor de vanguarda · Proposta de design para Deep Abyss

O pé empurra, a prótese bate e a lâmina avança rente ao chão. É o primeiro a sair da formação.

[Arte de referência · página 4](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=4) · grupo, posição 1 de 6, da esquerda para a direita.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 1,74 m |
| PV ao surgir | 72 |
| Marcha | 1,45× |
| Dano à Cidadela | 3 |
| Triângulos em milhares (perto / médio / longe) | 8 / 4 / 1,5 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Tronco inclinado, lenço com duas pontas longas e sabre curvo na direita. A perna esquerda termina numa estaca de madeira. Preservar o vão entre lâmina e prótese.

**Materiais** · Madeira escurecida pela água, aro de bronze e fio de aço gasto. Lona rasgada nas mangas e faixa vermelha desbotada. Deixar as costelas à sombra da camisa.

**Rig e acessórios** · Encerrar a cadeia esquerda na ponta rígida da estaca. Usar um ponto de apoio ali e outro na sola direita. Prender as pontas do lenço atrás da nuca.

**Animação** · Surge agachado. Em repouso, testa a estaca no solo. Alterna impulso longo à direita e apoio curto à esquerda. Cambaleia ao ser atingido e cai para o lado da prótese.

## Referências de modelagem

### Vista frontal em pose T

![Corsário de frente em pose T, com sabre curvo separado e estaca de madeira no lugar do pé esquerdo](../media/corsario/t-pose-front.png)

A estaca substitui a parte inferior da perna esquerda do Corsário, à direita de quem olha. A ponta da estaca e a sola da bota direita tocam o mesmo plano.

### Vestimentas

- **Lenço de cabeça** · Pano vermelho com duas pontas longas presas na nuca.
- **Camisa** · Lona clara aberta no peito e desfiada nas mangas.
- **Colete** · Azul-marinho com debrum dourado e botões de metal.
- **Faixa** · Tecido vermelho desbotado com nó no quadril esquerdo.
- **Calças** · Pano escuro rasgado na altura dos joelhos.
- **Bota direita** · Couro escuro com cano dobrado e fivela no peito do pé.

### Acessórios

- **Argolas** · Uma argola dourada em cada orelha.
- **Broche** · Espiral de latão no lado direito do colete.
- **Cinto** · Couro marrom com fivela quadrada acima da faixa.

### Equipamentos

- **Prótese esquerda** · Estaca de madeira escura presa por um aro de bronze abaixo do joelho. A ponta é rígida.
- **Sabre** · Lâmina fina de aço curvo. A guarda de latão protege os dedos da mão direita.

### Oito vistas em pose T

![Corsário em pose T de frente, nos dois perfis, de costas e em quatro ângulos de três quartos](../media/corsario/t-pose-turnaround.png)

Confira a altura do encaixe abaixo do joelho e o vão entre a faixa e a estaca. De costas, a prótese aparece à esquerda de quem olha. As laterais e as costas são interpretações da arte original.

## Mecânica proposta

Depois de percorrer 2 casas, recolhe o sabre por 0,5 s e avança a 1,5× da própria velocidade por 1 s. Faz isso uma vez. Atordoar durante o aviso consome a arrancada.

## Teste de aceitação

Comparar duas passagens pela rampa. Interromper só a segunda. Conferir a diferença de avanço, a ponta da estaca fixa no apoio e a continuidade da rota.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](canhoneiro.md)
