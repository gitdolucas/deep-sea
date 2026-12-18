# Maré de Retorno

- **Tipo** · Carta de magia de área
- **Status** · Proposta de design. Valores iniciais para protótipo.

O Tideheart inverte a corrente por um instante. Inimigos pegos na área recuam pela própria rota e voltam a avançar depois. Serve para ganhar outra passagem pelas defesas ou empurrar um grupo de volta sobre uma armadilha.

## Conjuração

| Parâmetro | Valor inicial |
| --- | --- |
| Seleção | Célula do tabuleiro durante a onda |
| Raio de seleção | 2 casas |
| Recuo | Até 2 casas de distância ao longo da rota |
| Tempo de recuo | 0,35 s |
| Custo na partida | 70 conchas |
| Preço na loja da campanha | 500 conchas |
| Limite | Uma conjuração por partida, compartilhada com as demais magias |

## Regras

1. Ao confirmar, a carta seleciona os inimigos vivos que já entraram na rota, estão no raio e têm espaço para recuar. Só gasta conchas e o uso de magia se pelo menos um inimigo puder se mover.
2. Cada alvo recua pelo próprio caminho, inclusive nas curvas e junções. O recuo termina após 2 casas percorridas ou no início da rota, o que chegar primeiro.
3. Durante a puxada, o recuo tem prioridade sobre a marcha. Torres continuam atacando, e efeitos ativos seguem contando sua duração. No fim, cada sobrevivente volta a avançar quando seus efeitos permitirem.
4. O deslocamento pode disparar um pólipo armado do [Jardim de Pólipos](../defenses/jardim-de-polipos.md) na passagem. Também pode romper o fio da [Salpa Costureira](../enemies/salpa-costureira.md) se separar a dupla além do alcance de cura.

## Leitura no tabuleiro

- Na mira, mostrar o círculo de seleção, os inimigos que serão movidos e setas sobre o trecho de recuo de cada rota afetada.
- Ao conjurar, espuma e partículas correm para trás pela rota. A animação acompanha os inimigos na curva e marca onde podem voltar a avançar.

## Teste de jogo

- Mire no encontro de duas rotas e atinja um inimigo em cada uma. Confira se ambos recuam pelo caminho de origem e se a prévia aponta os destinos corretos.
- Lance perto da entrada. Confira o limite no primeiro ponto da rota e que uma mira composta só de inimigos nesse ponto fica indisponível.
- Deixe um cardume passar por um pólipo enquanto ele arma. Puxe o grupo de volta após o pólipo abrir. O contato durante o recuo deve detonar o pólipo antes do fim da puxada.

[Cartas de suprimento](../../src/game/supply-cards.ts) · [Rotas dos mapas](../map-schema.md)
