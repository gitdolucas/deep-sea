# Stoneclaw • desvio nas três rotas

Rode `npm run dev` e abra `/stoneclaw-horde.html?traffic`. A URL sem parâmetros mostra a [Arc Spine do dia 10](arc-spine.md). A demo isolada começa com 2.000 Stoneclaws no Drowned Terrace, semente 42, terreno 4×, ondulação e **Instâncias + IK**. Campanha e saves permanecem intactos.

- **Canal** e **Grade** mostram como a horda ocupa a largura do caminho. **Patas** aproxima a câmera para conferir o apoio na rampa.
- Clique em um Stoneclaw para ver identificação, vida e rota. Ao chegar perto da base ele sai e outro entra no mesmo canal, com novo ID. A seleção termina na saída. O painel conta vivos e saídas por rota.
- **Reiniciar** repete a distribuição. **Só carga** desliga o desvio e mantém o tamanho atual para comparação. A URL `/stoneclaw-horde.html?load` abre o [teste do dia 8](stoneclaw-horde.md) com 500 indivíduos a 17%.

## Movimento e espaço

A simulação avança a 30 Hz. Cada criatura segue sua curva, cede espaço antes de encostar na vizinha e volta gradualmente à trajetória. A correção respeita os limites dos trechos da rota, inclusive nas curvas. Uma grade espacial restringe a busca à região do indivíduo e às oito regiões vizinhas. A seleção de alvos reaproveita esse índice.

Cada indivíduo ocupa um disco dimensionado pela escala do modelo. O raio de referência é 25, com alcance máximo de 23,12 nas poses gravadas do GLB. A aproximação inclui margem para as pinças. A largura nominal máxima depende da população para caber no canal.

| Stoneclaws | 50 | 200 | 500 | 1.000 | 2.000 |
|---|---:|---:|---:|---:|---:|
| Largura da célula | 20% | 20% | 19% | 14% | 10% |

A renderização interpola a posição entre passos. Durante o apoio, a pata mantém a posição horizontal e acompanha a altura do triângulo sob ela. Na fase de balanço, o novo ponto de pouso incorpora o desvio. As oito patas de cada Stoneclaw visível continuam com cinemática inversa.

## Verificação de seis minutos simulados

Com 2.000 indivíduos a 10%, o verificador conferiu o estado inicial e os 10.800 passos com uma grade independente. Encontrou **zero interseções entre discos e zero saídas laterais**. A menor distância entre centros foi 1,014 vezes a soma dos raios. A simulação fez em média 17.678 comparações de vizinhos por passo. As três rotas mantiveram 764, 634 e 602 indivíduos e registraram 887, 882 e 898 saídas.

O teste acompanhou as oito patas de um indivíduo a cada 17, totalizando 118 amostrados. Em 6.117.442 verificações de apoio, erro vertical e deslizamento ficaram abaixo de 1 mm. O teste avalia os discos e as poses antes da rasterização. Não mede interseções triângulo a triângulo.

## Desempenho

Chrome 159.0.8154.112 com ANGLE Metal no Apple M4 Pro, 1280 × 720, DPR 1. Três pares de medições na câmera **Mapa**, com 2 s de aquecimento e 10 s de coleta por execução. Mesma largura de 10%, 2.000 visíveis, IK e ondulação em ambos os modos. Cada quadro usou 8 chamadas de desenho e 449.580 triângulos.

| Rodada | Movimento | FPS | P50 (ms) | P95 (ms) | CPU P50 (ms) | Quadros acima de 25 ms |
|---|---|---:|---:|---:|---:|---:|
| 1 | Desvio | 60,0 | 16,7 | 16,7 | 5,1 | 0 |
| 1 | Só carga | 60,0 | 16,7 | 16,8 | 4,9 | 0 |
| 2 | Desvio | 60,0 | 16,7 | 16,7 | 5,0 | 0 |
| 2 | Só carga | 60,0 | 16,7 | 16,7 | 4,9 | 0 |
| 3 | Desvio | 60,0 | 16,7 | 16,7 | 5,1 | 0 |
| 3 | Só carga | 60,0 | 16,7 | 16,8 | 5,5 | 0 |

O heap JS da página com desvio reteve 10,6 MiB após coleta de lixo em uma execução separada. A coluna de CPU inclui atualização e envio do quadro. A cadência próxima de 60 Hz limita a comparação de FPS. Tempo isolado de GPU, combate e desempenho em celular real seguem em aberto. O teste a 390 × 844 verifica só os controles e o layout.

## Reprodução

```sh
npm test -- tests/stoneclaw-traffic.test.ts
node --import tsx scripts/verify-traffic.mjs
TRAFFIC=1 REPORT=verified node scripts/profile-shoal.mjs
```

O primeiro comando confere repetição com ritmos de quadro diferentes, reposição, seleção, limites e interpolação. O segundo aceita `COUNT`, `SPAN` em porcentagem e `SECONDS_TO_TEST`. O terceiro usa a porta 3196 e o Chromium do Playwright ou o Chrome indicado por `DEEP_SEA_AUDIT_CHROME`. As amostras ficam em `test-results/shoal/verified.json`.
