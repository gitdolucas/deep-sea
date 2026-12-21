# Arpoeiro · V2 realista

**06 / 07** · Caçador de longo alcance · Proposta de design para Deep Abyss

A haste quase vertical vira uma linha de mira. O Arpoeiro pode atingir a Cidadela antes de alcançar o portão.

[Arte de referência · página 16](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=16) · grupo, posição 5 de 6, da esquerda para a direita.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 2,05 m |
| PV ao surgir | 108 |
| Marcha | 0,95× |
| Dano à Cidadela | 5 |
| Triângulos em milhares (perto / médio / longe) | 9 / 4,5 / 1,6 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Membros longos, ombros caídos e pés descalços. Rede com boias no ombro direito, algas pendentes e arpão de duas farpas. Inclinar a haste para fora do corpo na vista de cima.

**Materiais** · Pele fina sobre tendões, fibras de cânhamo inchadas e ponta de ferro picada. Usar malha aberta só na borda da rede. No centro, sugerir a trama por textura.

**Rig e acessórios** · Fixar a haste na mão esquerda e guiar a direita por um segundo ponto de pega. Separar a ponta para o lançamento. Agrupar algas em tiras largas atrás do pescoço.

**Animação** · Sai da fenda apoiado na haste. Em repouso, vira a cabeça contra a corrente. Anda curvado e descalço. Recolhe o pescoço ao sofrer dano. Ao morrer, dobra os joelhos e a rede afunda.

## Referências de modelagem

### Vista frontal em pose T

![Arpoeiro de frente em pose T, com arpão de duas farpas separado](../media/arpoeiro/t-pose-front.png)

A rede cobre o ombro direito do Arpoeiro, à esquerda de quem olha. As cordas contornam as pernas sem cobrir os dedos. Os dois pés descalços apoiam-se no chão.

### Vestimentas

- **Camisa** · Lona crua rasgada nas mangas e aberta no peito.
- **Colete** · Tecido verde-petróleo com botões de latão e barra curta.
- **Faixa** · Pano vinho com nó e pontas no quadril esquerdo.
- **Calças** · Tecido escuro e estreito com rasgos sobre os joelhos.

### Acessórios

- **Broche** · Espiral de latão que prende a rede à direita do peito.
- **Boias** · Esferas de cortiça presas aos fios da rede por nós.
- **Amarras** · Cordas de cânhamo nas canelas e no peito dos pés.
- **Cordão da cintura** · Fibras trançadas acima da faixa vermelha.

### Equipamentos

- **Rede** · Malha de cânhamo de trama larga sobre o ombro direito. Outra seção desce pelo quadril direito.
- **Arpão** · Haste de madeira com voltas de corda e duas farpas de ferro em sequência. A mão esquerda sustenta a haste e a direita guia o lançamento.

### Oito vistas em pose T

![Arpoeiro em pose T de frente, nos dois perfis, de costas e em quatro ângulos de três quartos](../media/arpoeiro/t-pose-turnaround.png)

Confira o espaço entre o cotovelo e as boias. Separe as tiras de alga que caem da nuca dos fios da rede para que possam mover-se sem prender o braço. As laterais e as costas são interpretações da arte original.

## Mecânica proposta

A 3 casas do fim da rota, mira por 1 s sem parar. O arpão causa 2 de dano à Cidadela. O contato posterior causa os 3 restantes. Interromper a mira elimina os 2 iniciais. Não há segundo arremesso.

## Teste de aceitação

Abater antes do lançamento, logo depois e deixar passar. Esperar 0, 2 e 5 de dano. Com mira interrompida e chegada ao portão, esperar 3. Conferir a mão vazia após o tiro.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](contramestre.md)
