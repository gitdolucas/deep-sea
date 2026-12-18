# Captura real e montagem Remotion

A primeira montagem usa partidas reais capturadas em 1280×720, com interações automatizadas de armário, posicionamento e início da onda. Os mapas avançados foram abertos com progresso de teste no armazenamento local; as ondas e recursos são os do jogo. Metadados por arquivo registram tentativas, horários e erros. A gravação contém inícios de missão, não a partida inteira nem o desfecho das fases. A captura do navegador não inclui áudio do jogo: a edição usa a música já presente no projeto.

Os MP4 renderizados ficam locais e não são versionados; as gravações e a composição são versionadas. As duas composições duram 90 s, a 30 fps, com legendas em português ou inglês. A interface das gravações está em inglês. Não há locução. Esta primeira montagem ainda não cobre demonstrações individuais de cada defesa, magia ou inimigo; capture tomadas específicas antes de apresentar o vídeo como um catálogo completo.

## Reproduzir

1. `npm ci` e instale Chrome e o FFmpeg do Playwright (`npx playwright install ffmpeg`).
2. Inicie `npm run dev -- --host 127.0.0.1 --port 3018`.
3. `npm run showcase:capture` grava as cinco missões. Para uma só: `node scripts/capture-showcase-real.mjs tutorial` (ou `normal-01`, `normal-15`, `hard-15`, `nightmare-17`). Os arquivos são substituídos.
4. `npm run showcase:pt` e `npm run showcase:en` renderizam os MP4 em `output/`. Se necessário, acrescente `--browser-executable` com o caminho do Chrome.

As capturas de 25 fps são exibidas na composição de 30 fps; não representam 30 quadros independentes por segundo. Os segmentos são selecionados pelos tempos salvos nos JSONs de captura. Verifique orçamento, ações e enquadramento antes de usar novas gravações.
