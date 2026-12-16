# Deep Abyss TD · SFX de combate

Lote 1. São 11 efeitos com três variações cada. Os masters WAV são PCM mono de 48 kHz e 24 bits. Os 33 OGG Vorbis para o jogo usam a mesma taxa e ocupam 206 kB.

- [Masters WAV](../assets/audios/combat/)
- [Clipes OGG para o jogo](../public/assets/audios/combat/)
- [Prévia MP3](../output/deep-sea-combat-sfx.mp3)
- [Gravação da mix em partida](../output/deep-sea-combat-mix-partida.mp3)

A prévia usa o primeiro take de cada efeito. Ordem de escuta → Arc Spine e elos, Bubble Shotgun e estouro, Vibration Zone, Current Cannon e impacto, Ink Veil, Tideheart Laser, impacto e quebra de armadura.

## Gatilhos e mix

Cada nome recebe os sufixos `-01.ogg`, `-02.ogg` e `-03.ogg`. Ganhos na escala linear de `GainNode`. Prioridade 1 é a mais alta da tabela. Limite de vozes por efeito, compartilhado entre as variantes.

| Efeito e nome de arquivo | Duração | Ganho | Prioridade | Vozes | Gatilho |
|---|---:|---:|---:|---:|---|
| Arc Spine · `arc-spine-fire` | 206 ms | 0,085 | 3 | 3 | `GameApp.applyCombatVfx`, na descarga primária com `chainLightningVfx` e ao menos um alvo. |
| Elos da Arc Spine · `arc-spine-chain` | 112 ms | 0,049 | 3 | 2 | No mesmo evento, um estalo curto por elo adicional até o limite de vozes. |
| Bubble Shotgun · `bubble-shotgun-fire` | 244 ms | 0,080 | 3 | 3 | `GameApp.syncBubbleAttackFx`, uma vez por rajada no evento `bubble_shotgun_muzzle`. |
| Estouro da Bubble Shotgun · `bubble-shotgun-impact` | 153 ms | 0,051 | 3 | 2 | Na mesma função, agrupar os contatos de `consumeBubblePopFx()` da janela de áudio. |
| Vibration Zone · `vibration-zone-pulse` | 592 ms | 0,069 | 3 | 1 | `GameApp.syncDefenses`, um som no início da ondulação de `VibrationZoneRipples`, compartilhado pelos emissores. O clipe inclui o eco de 180 ms. |
| Current Cannon · `current-cannon-fire` | 319 ms | 0,093 | 3 | 2 | `GameApp.syncCannonAttackFx`, na primeira observação do projétil em voo. |
| Impacto do Current Cannon · `current-cannon-impact` | 414 ms | 0,083 | 3 | 2 | `GameApp.applyCombatVfx`, quando houver `evt.cannonBlast`, inclusive quando o campo cair fora dos inimigos. |
| Ink Veil · `ink-veil-release` | 473 ms | 0,067 | 3 | 2 | `GameApp.syncDefenses`, uma vez por névoa criada, ao ficar visível com áudio disponível. A aura é contínua. |
| Tideheart Laser · `tideheart-laser-fire` | 362 ms | 0,081 | 3 | 2 | `GameApp.fireTideheartVolley`, uma vez por rajada audível, com intervalo mínimo de 240 ms por torre. O ataque cristalino abre um synth grave sustentado. |
| Impacto em armadura · `armor-hit` | 214 ms | 0,105 | 2 | 3 | `EnemyController.applyDamage`, quando a armadura absorver dano e ainda tiver HP. |
| Quebra de armadura · `armor-break` | 479 ms | 0,158 | 1 | 2 | Na transição em que a armadura chega a zero, usando o sinal `armorBroken` de `onDamageApplied`. A quebra ocupa o lugar do impacto no golpe final. |

[`game-sfx.ts`](../src/render/game-sfx.ts) pré-carrega os clipes no mesmo contexto da trilha e alterna as três variantes por efeito. O mixer aceita até 10 vozes de torre, com duas vagas extras para impactos em armadura e mais duas para quebras. Os alertas da Cidadela usam o fluxo de interface, fora desse limite. Impactos de bolhas e armadura têm janela de 65 ms para reduzir sobreposição. O jogo registra o dano absorvido antes da remoção do inimigo.

## Validação

- [Teste em partida](../tests/e2e/combat-audio.spec.ts) soltou uma onda de 16 Stoneclaws blindados com as seis torres. O Chromium tocou os 11 efeitos, com a trilha em loop e cada disparo antes do respectivo impacto.
- O pico da gravação da mix foi de −11,5 dBFS, sem normalização. A escuta em alto-falante físico de celular segue pendente.

## Produção

Todos os clipes do lote foram sintetizados para o Deep Abyss TD com osciladores, ruído filtrado e envelopes próprios. Nenhum sample ou biblioteca sonora de terceiros foi usado. A trilha original do jogo serviu de referência na checagem da mixagem.

Para recriar os arquivos, execute `node scripts/render-combat-sfx.mjs` com FFmpeg compilado com `libvorbis` e `libmp3lame`. Use a variável `FFMPEG_BIN` se precisar apontar para outro executável. O script usa sementes fixas e também gera a prévia.
