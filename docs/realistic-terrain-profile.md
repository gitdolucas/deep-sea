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
