# Jardim de Pólipos

- **Tipo** · Defesa de apoio com armadilhas de uso único
- **Status** · Proposta de design. Valores iniciais para protótipo.

Um recife vivo do Pacto Abissal brota sobre o ponto onde um inimigo cai. O pólipo se fecha na areia e estoura quando outro inimigo entra na área. Vale construir onde já acontecem abates, com espaço para o resto do cardume passar pelo mesmo trecho.

## Regras

1. Quando outra defesa abate um inimigo dentro do alcance do Jardim, nasce um pólipo na posição exata do abate, sobre a rota da vítima. Se dois Jardins puderem plantar, o mais próximo com vaga recebe o broto. Em empate, vale o Jardim colocado primeiro.
2. Cada Jardim planta até sua capacidade. Um broto novo exige pelo menos meia casa de distância de outro pólipo na mesma rota, medida ao longo do caminho.
3. O pólipo arma após **0,35 s**. O primeiro inimigo da mesma rota a entrar no raio de **0,75 casa** detona a armadilha. Vale cruzar em qualquer sentido. Quem já estava dentro do círculo ao armar precisa sair e entrar para acionar.
4. O estouro atinge inimigos no mesmo raio, inclusive numa rota vizinha. O dano passa pela armadura antes de chegar ao HP. Abates de pólipos rendem a recompensa normal. Para plantar outro broto, o golpe final precisa vir de outra defesa.
5. Pólipos somem quando estouram, quando a onda acaba ou quando o Jardim é vendido. O dano de cada pólipo é definido quando ele nasce. Ao reduzir a capacidade com um downgrade, retire primeiro os pólipos mais antigos.

## Níveis

| Nível | Alcance de plantio | Pólipos ativos | Dano por estouro | Custo em conchas |
| --- | ---: | ---: | ---: | ---: |
| L1 | 2 casas | 2 | 12 | 35 |
| L2 | 2,5 casas | 3 | 16 | 70 |
| L3 | 3 casas | 4 | 20 | 140 |

## Leitura no tabuleiro

- Jardim com base baixa de coral e bocas que crescem a cada nível. Ao posicionar ou inspecionar, realçar o trecho de rota onde pode plantar.
- Broto fechado enquanto arma. Pólipo aberto com contorno luminoso quando pronto. No estouro, anel rente ao chão com o raio real do dano.

## Teste de jogo

- Na mesma curva, compare um Jardim ao lado da Bubble Machine Gun com outro antes do primeiro ponto de abate. O primeiro deve plantar onde o grupo seguinte passa.
- Abata a [Salpa Costureira](../enemies/salpa-costureira.md) à frente do cardume. Confira o broto na posição do abate. Se o grupo passar pelo broto enquanto ele arma, use a [Maré de Retorno](../spells/mare-de-retorno.md) para trazê-lo de volta.
- Confira um broto por abate onde dois Jardins se sobrepõem. Um estouro que derruba vários inimigos deve consumir um pólipo, contar cada abate uma vez e encerrar o efeito.

[Progressão de defesas](../upgrades.md) · [Dano e armadura](../combat.md#4-damage-calculation)
