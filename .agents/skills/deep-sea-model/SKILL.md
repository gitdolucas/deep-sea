---
name: deep-sea-model
description: Cria, ajusta e verifica modelos 3D da V2 realista do Deep Abyss em Blender e GLB a partir da Deep Sea Model Sheet. Use para converter arte, pose T, oito vistas e inventário em geometria, escala métrica, materiais PBR, postura, rig, animação e níveis de detalhe fiéis ao personagem ou objeto.
---

# Deep Sea Model · V2 realista

Exemplo: `$deep-sea-model Crie a Imediata V2 a partir da ficha, com trança articulada e pistola na mão direita.`

Comece pela [Deep Sea Model Sheet](../deep-sea-model-sheet/SKILL.md). Reutilize a ficha da V2 e complete as referências necessárias. Preserve o modelo clássico e os arquivos V1. Para criar, entregue geometria 3D editável e GLB real. Para ajustes, mantenha partes e contratos fora do escopo.

## 1. Extrair referências

Leia o Markdown, o PDF e o inventário. Veja em resolução original a arte, a frente e as oito vistas. Confira a versão do arquivo de autoria, o gerador existente e o consumidor Three.js. Uma ficha pode estar na main enquanto o GLB correspondente ainda está em outra branch. Localize o ID correto antes de iniciar outro modelo.

Execute na raiz do repositório com Python 3.10+. Troque a ficha de exemplo pela solicitada.

```sh
skill=.agents/skills/deep-sea-model
ficha=docs/enemies/zumbis-v2/canhoneiro.md
mkdir -p tmp/model
python3 "$skill/scripts/brief.py" "$ficha" > tmp/model/brief.json
```

O JSON reúne dados escritos, arquivos locais, metas de triângulos e medidas declaradas. Complete a análise visual seguindo [medidas e fidelidade](references/fidelity.md). Calibre a frente e um perfil e use `guides.py` para montar as referências em escala no Blender quando houver dimensões conhecidas. Para cada parte registre a referência, sua forma e posição, dimensões, material e resposta ao movimento. Separe valor documentado, medição de imagem e inferência. Em divergências, priorize instruções atuais do usuário, medidas e lateralidade da ficha, arte canônica e por fim detalhes inferidos das vistas geradas. Registre conflitos relevantes.

## 2. Construir no Blender

- Escolha a fonte editável V2 ou crie uma receita Blender Python específica do modelo. Para inimigos, use `assets/enemies/versions/v2/<id>/` e preserve IDs existentes. Exemplo: a ficha `canhoneiro.md` corresponde a `zombie-gunner`. Diretórios de outras categorias seguem a convenção da V2. Guarde alterações manuais antes de rodar um gerador que sobrescreva arquivos.
- Configure metros, +Z para cima e frente em -Y no Blender. Para personagens terrestres, posicione a origem no chão entre os apoios. Modele com medidas calibradas. Resolva volumes grandes em frente, perfil e costas antes de detalhes. Compare seções em várias alturas e corrija profundidade e equilíbrio. Mantenha o desenho visível de cima.
- Construa anatomia articulável, rosto, vestimentas e equipamentos em volume. Ajuste espessura, folgas e pontos de fixação. Dê geometria às peças que mudam a silhueta. Use UVs e mapas PBR para microdetalhes. Imagens de referência e guias de medição ficam fora da exportação.
- Separe pose de referência, repouso do rig e postura em jogo. Modele a distribuição de peso na pelve, coluna, ombros e apoios. Preserve articulações e encaixes na topologia e nos pesos. Para a tripulação, siga os clipes especificados na ficha e no índice V2. Sincronize contato, antecipação, ação e recuperação. Em objetos rígidos use os pivôs funcionais necessários.
- Gere os LODs da ficha, contando roupa, arma e acessórios no total. Preserve silhueta, escala, esqueleto, encaixes e marcações de eventos. Reduza primeiro detalhes internos e dobras pequenas. Não derive o orçamento do modelo clássico.
- Salve o `.blend` editável e exporte GLB com texturas, orientação +Z à frente e +Y para cima, ações e metadados que o projeto consome. Confira escala e eixo no carregador real. A integração de gameplay segue o escopo da tarefa.

## 3. Comparar a exportação com a ficha

Reimporte cada GLB em processo isolado. Ajuste `blender` para o binário disponível, o caminho e o orçamento conforme a ficha. Omita `--budget` quando não houver limite definido.

```sh
glb=assets/enemies/versions/v2/zombie-gunner/zombie-gunner.glb
blender -b --factory-startup --python-exit-code 1 -P "$skill/scripts/check_views.py" -- "$glb" tmp/model/near --rest --budget 12000
```

- Confira `metrics.json`, `sheet.png` e os oito PNGs. `--rest` usa o repouso gravado no rig. Se a pose diferir da prancha, gere também uma cópia temporária com a pose T e adereços removíveis ocultos. Compare a mesma pose e direção, com escala comum. Confira o equipamento separado e depois montado.
- Meça altura anatômica e apoios no arquivo de autoria. Os limites XYZ do script incluem todos os objetos visíveis. Verifique a cena e os clipes individualmente no laboratório V2 ou em prévia isolada do projeto. Inspecione as transições e a câmera do tabuleiro. Nomes de ações no relatório não comprovam movimento correto.
- Corrija proporções, materiais, recortes, deformações e encaixes divergentes na fonte. Reexporte e repita as medições. Verifique escalas, orientação, UVs, normais, triângulos degenerados, texturas, pesos, pivôs, limites por LOD e compatibilidade com o carregador. Rode verificadores específicos do modelo quando presentes.
- Entregue fonte, GLBs, evidência visual e comparação entre metas e medidas obtidas. Identifique detalhes estimados e diferenças remanescentes. Registre resultados no documento do modelo V2 e mantenha separadas as metas de design e as medições reais.
