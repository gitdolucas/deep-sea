# Deep Abyss TD — produção do showcase

Dois filmes de 90 segundos em 1920 × 1080, a 30 fps, com títulos em português brasileiro ou inglês. São 28 tomadas, distribuídas em 22 cenas. Veja a [lista de cenas e mecânicas](../docs/showcase-roteiro.md).

## Gerar localmente

1. Execute `npm ci`. Use o Chrome instalado ou instale Chromium com `npx playwright install chromium`. Para a tipografia do corte original, use Impact e Arial. Os scripts usam FFmpeg e FFprobe do Remotion ou os programas do sistema. Para indicar outros binários, defina `FFMPEG_BIN` e `FFPROBE_BIN`.
2. Execute `npm run showcase:capture`. A captura inicia um Vite temporário. Cada cena gera um MP4 limpo e um JSON em `remotion/media/`. Para refazer apenas duas cenas, use `npm run showcase:capture -- quake stun`. Para conferir ângulos em baixa resolução, use `npm run showcase:capture -- --samples quake stun` e abra `output/contact/`.
3. Execute `npm run showcase:check -- --sources` para conferir os arquivos e relatórios. Gere a trilha com `npm run showcase:score`.
4. Execute `npm run showcase:pt` e `npm run showcase:en`. Em um Mac com Chrome local, pode-se adicionar `-- --browser-executable="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --gl=angle --concurrency=3` a cada comando.
5. Execute `npm run showcase:check` para validar duração, quadros, formato e áudio dos dois filmes. Execute `npm run showcase:clips` para exportar e validar também 22 clipes por idioma em `output/showcase-clips/{pt,en}/`. A exportação recodifica cada cena para começar no quadro exato.
6. Abra `/remotion/preview.html` no servidor de `npm run dev`. Troque o idioma sem perder a posição, escolha uma cena ou baixe o filme completo. Os arquivos finais são `output/showcase-pt.mp4` e `output/showcase-en.mp4`. Os arquivos de mídia gerados ficam na worktree, fora do build público e do Git.

## Como funciona

- `remotion/edit.js` define mapas, ondas, posicionamento, órbitas, alvos, feitiços, cortes e impactos. Cada feitiço aparece em uma partida separada. A abertura intercala três mapas. A sequência final termina antes da tela de resultado.
- `remotion/formations.js` avança sessões reais do jogo a passos fixos. As decisões usam os planos de campanha de `tests/fixtures/` ou compras específicas da tomada. As ondas anteriores rodam sem renderização. Não há inimigos injetados. Os planos da Zona de Vibração rodam a 0,8× e 0,9× para destacar os dois pulsos.
- `GameApp.captureFrame` desenha a partida sem HUD. A câmera de captura desativa as silhuetas quadriculadas de oclusão. As regras de combate e a câmera normal permanecem iguais.
- `remotion/Showcase.tsx` compõe texto central, desfoque, cor, zoom e tremor. `scripts/score-showcase.mjs` cria uma trilha instrumental estéreo de 120 BPM e sincroniza amostras de `assets/audios/combat/` com a mesma lista de impactos. Sem locução. O áudio é mixado na edição.
- O JSON por cena registra tipo, posição e nível final de cada torre, mapa, onda, contagem de quadros, pico de inimigos vivos, máximo de atordoados amostrado a cada três quadros, efeito do feitiço, alvo seguido, saldo e estado da partida. O efeito é a quantidade de alvos ou, no reparo, a vida restaurada.

## Reproduzir as formações

A captura usa as compras dos testes de campanha nas ondas anteriores. Quando o plano pede economia, algumas ondas passam sem novas compras. Na preparação da onda filmada, o script mantém torres compatíveis, rebaixa e vende as demais, compra as novas e aplica as melhorias. As formações com `boost` usam o feitiço de área uma vez. Na cena sobre o próprio feitiço, a melhoria acontece em quadro. Todas as transações usam o saldo da sessão.

- `node --import tsx --test remotion/formations.test.mjs` joga as ondas finais do Difícil 01, Difícil 15 e Pesadelo 17 até o resultado e exige vitória.
- `npm run showcase:check -- --sources` valida o limite de 30% de Tideheart por tomada, os níveis registrados e a presença dos cinco tipos de torre nas formações de dez defesas. Só a primeira torre do tutorial fica no nível 1. Use o relatório da captura em resolução integral, pois as prévias de ângulo ficam separadas em `output/contact/`.
