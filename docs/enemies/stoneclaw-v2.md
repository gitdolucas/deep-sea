# Stoneclaw • piloto do dia 7

Rode `npm run dev` e abra `/stoneclaw-lab.html?view=ramp`. Em **Rampa**, use **0,25×** e gire a câmera até ver as pontas das patas de lado. Pause, arraste o controle de fase e alterne **Ondulação** para comparar o apoio no mesmo ponto da passada. **Modelo** mostra o ciclo no plano. **Mapa** mostra a escala no Drowned Terrace de 1 km².

[Modelo editável](../../assets/enemies/versions/v2/stoneclaw/stoneclaw.blend) · [GLB](../../assets/enemies/versions/v2/stoneclaw/stoneclaw.glb) · [Ciclo em vídeo](media/stoneclaw-v2/walk.mp4)

## Movimento

O pivô fica no chão sob o centro da carapaça. A marcha lateral avança 6,39 m por segundo ao longo da rampa norte de 33°. A demo percorre oito ciclos em cada sentido. O modelo mede aproximadamente 40,6 × 35,8 × 13,2 m na primeira pose. Uma malha, um material, 23 ossos e 7.236 triângulos de um orçamento de 8.000. A inspeção do Blender sinaliza as peças rígidas separadas e o sombreamento facetado, ambos intencionais.

O GLB guarda um ciclo plano de um segundo. Na demo, só o tórax e as pinças usam as trilhas gravadas. Cada uma das oito patas tem um encaixe fixo e dois segmentos de comprimento constante. A cinemática inversa muda somente suas rotações. Durante 60% da passada, a ponta compensa o deslocamento do corpo. Nos outros 40%, ela levanta e avança. O tórax acompanha o desnível médio.

Cada ponta consulta a altura no triângulo renderizado, inclusive quando a ondulação altera os vértices. A busca usa as linhas e colunas da malha e a diagonal de cada quadrilátero. A ondulação só deforma uma faixa da demo. O mapa lógico e a campanha permanecem intactos. Veja a [comparação com hordas do dia 8](stoneclaw-horde.md).

## Reprodução

- `blender -b --factory-startup --python-exit-code 1 -P scripts/build-stoneclaw-v2.py` regenera os dois arquivos do modelo com Blender 5.3.1.
- `node --import tsx scripts/verify-stoneclaw.mjs` carrega o GLB e verifica 480 quadros por cenário no plano, na rampa original e na rampa ondulada. Nos 1.440 quadros, os encaixes ficaram fixos, pelo menos quatro patas mantiveram apoio e o erro vertical máximo em apoio ficou abaixo de 0,01 mm na escala do mapa.
- `npm test -- tests/stoneclaw-lab.test.ts` compara as alturas com interseções de raios na geometria do Three.js e confere a restauração da rampa.
- `node scripts/capture-stoneclaw.mjs` grava 24 quadros, compara o início e o fim do ciclo, confere a ondulação e testa as câmeras e a tela estreita. Usa Chromium do Playwright e FFmpeg. Os executáveis podem ser indicados por `DEEP_SEA_AUDIT_CHROME` e `FFMPEG_BIN`.
