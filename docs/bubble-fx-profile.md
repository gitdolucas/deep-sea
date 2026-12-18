# Bubble Machine Gun · antes e depois

**Pico das bolhas em Siege Meridian — 42 → 3 draw calls (−93%).** A mesma rajada agora desenha uma bolha translúcida por projétil, com reflexo e satélites curtos. Acerto vira pop e gotas ascendentes. Splash L3 ganha uma segunda frente no chão. Spawn usa pluma mais baixa e discreta.

| Medição | Antes | Depois |
|---|---:|---:|
| Draw calls de bolhas por frame, mediana | 16 | 2 |
| Draw calls de bolhas por frame, P95 | 35 | 3 |
| Draw calls de bolhas por frame, pico | 42 | 3 |
| Draw calls da cena inteira, P95 | 207 | 178 |
| Oito rajadas L3 em voo, 56 projéteis | 56 | 1 |
| Oito rajadas L3 acertando, 56 eventos de impacto | 136 | 2 |
| Buffers WebGL criados em 100 plumas de spawn, após aquecimento | 600 | 0 |
| Atualizações de buffers nessas 100 plumas | 600 `bufferData` | 100 `bufferSubData` |

Voo, plumas e ripples usam três lotes instanciados. Capacidades por cena de 384 projéteis visuais, 96 plumas e 128 pops. Em sobrecarga, splash e impacto substituem plumas menos prioritárias. Contatos quase coincidentes compartilham uma emissão visual. O descarte da cena libera os três lotes. [Render das bolhas](../src/render/bubble-attack-fx.ts) · [Shaders](../src/render/bubble-attack-shaders.ts).

## Comparação visual

| Momento do replay | Antes | Depois |
|---|---|---|
| 5,7 s · onda densa | [Antes](vfx/bubble-before-5.7.jpg) | [Depois](vfx/bubble-after-5.7.jpg) |
| 15,5 s · rajada L3 | [Antes](vfx/bubble-before-15.5.jpg) | [Depois](vfx/bubble-after-15.5.jpg) |

[Showcase L1–L3 em voo](vfx/bubble-showcase-flight.jpg) · [Showcase em viewport móvel, impacto e splash](vfx/bubble-showcase-mobile-pop.jpg).

## Como foi medido

- **Reprodução.** `node scripts/profile-bubble-fx.mjs` grava JSON e capturas em `test-results/bubble-profile`. O primeiro argumento substitui o diretório. O script usa Chromium do Playwright ou o executável informado em `DEEP_SEA_AUDIT_CHROME`. A mesma ferramenta lê o pool antigo e os lotes novos. [Script](../scripts/profile-bubble-fx.mjs).
- **Combate.** Chrome headless 159, Apple M4 Pro com ANGLE/Metal, 1280 × 720, DPR 1. Siege Meridian de captura, cinco torres, câmera fixa, semente igual. Simulação a 120 Hz. Medição a cada 12 passos, de 3,0 a 16,0 s, 131 amostras por versão. Cada valor incremental compara dois renders do mesmo instante, com os lotes de bolhas visíveis e ocultos. Inclui colunas de spawn.
- **Stress.** Cena isolada, mesma câmera e oito emissores L3. Cada cenário usa o render da respectiva versão. O teste de reciclagem renderiza uma pluma para aquecer e depois mede 100 emissões sequenciais, com expiração entre elas.
- **Gameplay.** Hash idêntico nos 131 estados amostrados. A comparação inclui fase da onda, HP da cidadela, conchas, HP/armadura e posição dos inimigos, mais posição e distância percorrida pelos projéteis. Nenhum arquivo de simulação foi editado.
- **Limites.** Os pares de consultas de tempo GPU oscilaram perto de zero no replay. Draw calls e estabilidade de buffers foram confirmados. Ganho de FPS ainda sem confirmação. Mobile verificado com viewport emulado de 390 × 844 CSS px em DPR 2. O erro de composição do Ink Veil continua no showcase geral.

**Validação.** Build concluído. 309 testes passaram, incluindo expiração, comparação de instâncias, prioridade de splash e origem no bico. O `tsc --noEmit` geral ainda aponta erros preexistentes em tipos Node e módulos de outros efeitos.
