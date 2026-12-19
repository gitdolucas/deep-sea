# Vibration Zone no Drowned Terrace

Abra `/stoneclaw-horde.html?impact` ou escolha **Impacto** em **Combate**. **Reiniciar** volta ao começo da elevação do martelo. Pause no impacto ou use a roda para ver a onda alcançar os caminhos. **Bolhas** volta ao controle da [Bubble Machine Gun](razor-bubbles.md).

## Movimento

O martelo hidráulico fica na célula (9, 7), dentro da curva da segunda rota. A versão da demo usa o raio de quatro células do nível III. O peso sobe pelas guias, acelera na queda e atinge a bigorna em 1,2 s. Um anel de sedimento se desprende da base. A onda principal e o eco, separados por 0,72 s, usam o alcance vertical e o tempo de chegada da campanha. O ciclo dura 7 s.

Cada vértice afetado recebe uma elevação seguida de uma depressão menor. A malha mantém as coordenadas horizontais e recupera as alturas e normais originais depois do eco. As patas procedurais leem essa mesma superfície. O botão **Efeitos** desliga as partículas de sedimento sem interromper o movimento do chão. **Ondulação** continua controlando a rampa de teste.

Nesta demonstração, a Vibration Zone só altera a superfície e o apoio das patas. Dano, atordoamento e redução de velocidade da campanha ficam fora do teste. A balística das bolhas usa o relevo em repouso para manter o resultado independente da taxa de quadros.

## Desempenho local

A malha reaproveita os vértices existentes. Alcance e atraso são calculados uma vez por vértice. O modelo usa quatro chamadas de desenho e o sedimento acrescenta uma durante o impacto.

Chrome 159, Apple M4 Pro, mapa inteiro em 1280 × 720, DPR 1, efeitos ativos, 2.000 vagas de Stoneclaws e 108 Razor Eels iniciais. Após 2 s de aquecimento e 10 s de medição, o perfil registrou 60 FPS, P95 de 16,8 ms, pico de 27 chamadas e nenhum quadro acima de 25 ms. Ao final havia 1.868 Stoneclaws ativos e 132 na fila. O teste de layout móvel não mede desempenho em hardware móvel.

```sh
npm test -- tests/stoneclaw-vibration.test.ts tests/stoneclaw-bubbles.test.ts
ARC=1 ROUNDS=1 REPORT=impact node scripts/profile-shoal.mjs
```
