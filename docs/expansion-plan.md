# Plano de expansão do Deep Abyss TD

Variar decisões de posicionamento, cobertura e gasto de conchas. Primeiro, testar terreno e alcance num mapa curto. Depois, variar a rota, o ritmo dos inimigos e os objetivos da fase.

## Etapa 1 — Mapa multinível e alcance das defesas

**Mapa piloto.** Terraced Trench. Rodar `npm run dev` e abrir `/play/?multilevel=1`. Patamares nas alturas 0 e 1, ligados por rampa. Uma unidade equivale à largura de uma célula. Mobs acompanham a inclinação da rampa. O pilar avulso tem topo plano para construir e abriga parte da curva baixa.

**Cobertura.** Manter o alcance horizontal de cada defesa no piloto. Tideheart Laser, Bubble Machine Gun e Arc Spine usam a mesma linha de visão. Bolhas estouram ao tocar no terreno. Arc Spine testa o terreno de novo a cada salto. Do alto, o laser cobre a rampa. No fundo, Bubble Machine Gun cobre a curva de perto. Vibration Zone segura inimigos na saída da curva. Ao posicionar ou selecionar uma defesa, mostrar o raio e destacar em ciano a rota em alcance. Âmbar marca trechos bloqueados pelo terreno. Durante a onda, traços em âmbar mostram os saltos barrados do Arc Spine. Combate e prévia usam a mesma regra de cobertura.

| Onda | O que testa |
| --- | --- |
| 1 | Rampa exposta. Tempo de tiro do laser no patamar alto. |
| 2 | Curva abrigada. Cobertura curta da Bubble Machine Gun no fundo. |
| 3 | Pressão nos dois trechos. Onde gastar as conchas restantes. |

**Segundo mapa.** Trench Traverse em `/play/?multilevel=trench`. A rota parte do nível 2 e cruza os níveis 1, 0 e −1. A última rampa sobe ao nível 0, onde fica a Cidadela. Dá para construir nas plataformas, no fundo e no pilar dentro da trincheira.

**Critério de teste.** Completar o mapa abrindo com laser no alto e, em outra partida, com shotgun no fundo. Cada abertura deve pedir reforços diferentes. Conferir se o laser perde o alvo atrás da rocha e se a prévia mostra esse trecho como bloqueado.

## Etapa 2 — Rotas e ritmo das ondas

### Comporta entre ondas

- **Regra.** Uma entrada, duas rotas. A posição da comporta muda só entre ondas. Na preparação, destacar no mapa o caminho que a próxima onda vai usar.
- **Decisão.** Investir na junção que cobre as duas rotas ou concentrar dano no caminho da próxima onda.
- **Primeiro teste.** Configurar a rota de cada grupo com o `pathId` já disponível. Alternar os caminhos em ondas sucessivas. Verificar se a prévia coincide com o trajeto e se há vantagem em reforçar a rota ativa mesmo com uma defesa na junção.

### Correnteza periódica

- **Regra.** Um trecho marcado acelera inimigos enquanto a corrente pulsa. Mostrar direção e sinalizar o próximo pulso antes de ele começar.
- **Decisão.** Usar Vibration Zone antes da corrente para segurar o grupo ou Arc Spine na saída para atingir vários inimigos próximos.
- **Primeiro teste.** Comparar o mesmo grupo com e sem pulso. Verificar se o aviso permite antecipar a aceleração e se mover a defesa para antes ou depois do trecho muda o resultado.

## Etapa 3 — Objetivo opcional e inimigo novo

### Estação de conchas

- **Regra.** Uma estação num desvio rende conchas ao fim de cada onda em que segue de pé. Inimigos que passam pelo desvio causam dano à estação e seguem para a Cidadela. Se a estação cair, acaba a renda extra e a partida continua.
- **Decisão.** Gastar cedo para proteger a renda futura ou guardar conchas para a defesa principal.
- **Primeiro teste.** Jogar com as duas prioridades. Mostrar HP e recompensa da estação. Ajustar o bônus até que ambas as estratégias permitam vencer e tenham efeitos visíveis no orçamento das ondas seguintes.

### Inimigo escavador

- **Regra.** Entrada e saída do túnel ficam marcadas no mapa. O inimigo mergulha no primeiro ponto, fica inalvejável no trecho subterrâneo e reaparece perto da Cidadela.
- **Decisão.** Concentrar dano antes do mergulho ou reservar cobertura na saída.
- **Primeiro teste.** Mostrar um escavador sozinho antes de misturá-lo ao cardume. Verificar se as torres perdem o alvo na entrada e podem retomá-lo na saída. Testar uma defesa em cada ponto.

## Progressão

Ensinar cada mecânica numa fase própria. Após os testes individuais, combinar duas por fase. Primeiro, terreno com comporta, para mudar quais posições cobrem a próxima onda. Depois, correnteza com escavador, para disputar cobertura entre a saída da corrente e a boca do túnel.

## Referências do projeto

- [Esquema de mapas](map-schema.md)
- [Alcance e seleção de alvos](../src/game/targeting-system.ts)
- [Rotas por grupo de onda](../src/game/map-types.ts)
- [Economia de conchas](economy.md)
