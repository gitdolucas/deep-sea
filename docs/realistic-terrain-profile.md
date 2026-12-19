# Drowned Terrace • Primeira medição do terreno

**Escolha provisória de 4×.** Na semente 42, o cenário completo usa 6 chamadas e 85.284 triângulos. A opção 8× adiciona 40.496 triângulos e ultrapassa a meta de 100 mil do [MVP](realistic-mvp.md). O custo maior em geometria vem do habitat, que adiciona 63.044 triângulos em qualquer subdivisão. Testar primeiro simplificação das rochas e das plantas em aparelhos mais lentos.

## Como repetir

- Rodar `npm run dev` e abrir `/terrain-lab.html`. Arrastar para girar, usar roda ou pinça para aproximar. Câmera inicial restaura a vista. Grade mostra os limites lógicos. Os anéis turquesa indicam entradas e a pérola dourada marca o destino. Habitat alterna pedras, plantas, partículas, marcadores e respectivas sombras. Semente avança a variação. Recarregar restaura 42.
- Escolher subdivisão e usar **Medir 10 s**. O botão reposiciona a câmera, bloqueia controles, aquece por 2 s e mede intervalos entre quadros. Trocar de aba ou redimensionar cancela a coleta.
- Para repetir a matriz, executar `node scripts/profile-terrain.mjs` com Chromium do Playwright instalado e porta 3192 livre. Nesta coleta foi usado `DEEP_SEA_AUDIT_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/profile-terrain.mjs`. Script inicia e encerra seu próprio servidor.

## Resultados

Commit da demo `1fb3f64`. Chrome 159.0.8154.112 headless, ANGLE Metal em Apple M4 Pro, WebGL 2, 1280 × 720, DPR 1. Câmera fixa, semente 42, grade oculta, três rodadas por configuração. Algumas rodadas coincidiram com verificações do projeto. FPS médio e P50 iguais nas três repetições. P95 listado por rodada.

| Subdivisão | Habitat | FPS | P50 (ms) | P95 (ms) | Chamadas | Triângulos | Geração JS (ms) |
|---|---|---:|---:|---|---:|---:|---|
| 2× | Sim | 60,0 | 16,7 | 16,7 / 16,8 / 16,7 | 6 | 75.068 | 80,4 / 79,3 / 98,8 |
| 4× | Sim | 60,0 | 16,7 | 16,7 / 16,7 / 16,7 | 6 | 85.284 | 78,0 / 96,1 / 89,4 |
| 8× | Sim | 60,0 | 16,7 | 16,7 / 16,8 / 16,8 | 6 | 125.780 | 94,9 / 88,2 / 100,8 |
| 4× | Não | 60,0 | 16,7 | 16,7 / 16,7 / 16,7 | 1 | 22.240 | 90,5 / 82,0 / 90,0 |

A geração inclui malha, texturas e habitat mesmo quando oculto. Exclui compilação de shaders e envio inicial à GPU. Em 4×, o piso jogável representa 13.376 triângulos, o resto do terreno inclui paredes e entorno. Partículas em pontos entram nas chamadas, fora da contagem de triângulos.

No painel do Codex, uma coleta separada em 1014 × 1281, 4× com habitat, marcou 120,0 FPS, P50 de 8,3 ms e P95 de 9,1 ms. O teste em viewport 390 × 844 verificou controles e dez regenerações sem erros de console ou de página.

## Limites e próxima decisão

A cadência de apresentação pode esconder diferenças. Faltam tempo isolado de GPU, memória ao longo das trocas, comparação com render clássico, teste térmico em celular real e carga de combate. A geração síncrona pode provocar pausa ao trocar a semente. Mantê-la fora do combate.

A grade e as rotas vêm do mapa original. A semente varia textura, relevo de detalhe e habitat. Os patamares ainda têm contorno geométrico. Revisar leitura com jogadores, especialmente na rampa norte, antes da primeira onda de Stoneclaws. Nenhuma alteração em campanha, editor ou colisões.

## Segunda medição • Encostas de 1 km²

Versão `1b89142` da demo. O mapa jogável representa 1.000 × 1.000 m. As 22 × 19 células lógicas continuam inteiras e equivalem a cerca de 45,45 × 52,63 m cada. A régua horizontal acompanha o zoom ortográfico. Roda aproxima no cursor, arraste gira e botão direito desloca. A campanha e suas unidades de movimento continuam intactas.

O gerador mantém as coordenadas X/Z de centros e bordas. Calcula a elevação de cada nó compartilhado a partir dos planos vizinhos, com transição irregular junto às escarpas. Preserva o eixo de cada caminho e o centro das fundações. Os limites continuam visíveis com Grade. A transição visual entre cotas ocupa parte das duas células vizinhas. Antes de usar em combate, comparar essa encosta com as descontinuidades que a colisão lógica ainda considera verticais.

As opções 2×, 4× e 8× agora indicam a resolução de base. Linhas e colunas de terraços e seu entorno imediato recebem quatro subdivisões adicionais. A malha divide vértices e normais entre células. O material usa uma textura periódica de fraturas e poros com gradientes de altura e uma máscara de canais, cobertura e sombras gerada por semente. Pedras e pólipos menores reforçam a escala.

Mesmo protocolo, hardware, resolução e semente da coleta anterior. O enquadramento mudou para incluir o novo formato quadrado. Os testes de projeto rodaram durante parte da coleta.

| Base | Habitat | FPS | P50 (ms) | P95 (ms) | Chamadas | Triângulos | Geração JS (ms) |
|---|---|---:|---:|---|---:|---:|---|
| 2× | Sim | 60,0 | 16,7 | 16,8 / 16,7 / 16,8 | 6 | 63.156 | 103,1 / 82,4 / 90,2 |
| 4× | Sim | 60,0 | 16,7 | 16,8 / 16,8 / 16,7 | 6 | 85.580 | 98,2 / 113,0 / 125,4 |
| 8× | Sim | 60,0 | 16,7 | 16,8 / 16,7 / 16,7 | 6 | 150.492 | 105,8 / 109,0 / 121,2 |
| 4× | Não | 60,0 | 16,7 | 16,7 / 16,7 / 16,7 | 1 | 49.640 | 102,8 / 126,1 / 92,4 |

Manter 4×. A malha de terreno passou de 22.240 para 49.640 triângulos, enquanto o habitat caiu de 63.044 para 35.940. Saldo de +296 triângulos (+0,35%) e seis chamadas no total. A geração síncrona mediana com habitat passou de 89,4 para 113,0 ms. Os dados incluem variação de carga do computador. Geração ocorre ao carregar, ao mudar a semente ou ao trocar a resolução.

No Codex, 1014 × 1281, uma coleta de 10 s marcou 118,7 FPS e P95 de 9,2 ms contra 120,0 FPS e 9,1 ms na primeira versão. O teste de layout em 390 × 844 e dez trocas de semente passou novamente. As medições mostram cadência no M4 Pro. Ainda falta medir custo isolado de GPU, celular físico e combate.
