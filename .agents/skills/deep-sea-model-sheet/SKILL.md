---
name: deep-sea-model-sheet
description: Cria ou atualiza fichas visuais de personagens e objetos da V2 realista do Deep Abyss no padrão do Canhoneiro. Use para pose T frontal com adereços separados, turnaround de oito vistas, inventário de vestimentas, acessórios e equipamentos e integração em Markdown e PDF. Também atende pedidos de model sheet ou ficha de modelagem para outro personagem.
---

# Deep Sea Model Sheet · V2 realista

Exemplo de uso: `$deep-sea-model-sheet Faça a ficha da Imediata a partir da arte da tripulação.`

Trabalhe na V2 realista por padrão. Consulte a ficha antes de criar, revisar, editar, animar, otimizar ou exportar um modelo. Para revisão ou ajuste localizado, use somente as etapas pertinentes. Para construir ou alterar a geometria, materiais ou rig, continue com [Deep Sea Model](../deep-sea-model/SKILL.md) após reunir as referências. Ao voltar dessa skill, reaproveite a análise já feita.

Entregue os artefatos pedidos. Para uma ficha completa, produza dois PNGs, Markdown com inventário e PDF. Mantenha a tarefa na mesma entrega, conforme as instruções do projeto. O escopo é referência visual para modelagem. Alterações no jogo, no rig ou no GLB exigem pedido específico.

## Identificar o modelo

1. Localize a ficha pelo nome em `docs/enemies/` e confira a versão. Na tripulação V2, leia `docs/enemies/zumbis-v2/README.md`, a ficha e a página indicada por `#page=` em `output/pdf/tripulacao-zumbi-v2.pdf`. Confira o retrato ou a posição indicada no grupo. Use o Canhoneiro como exemplo de formato.
2. Priorize arte e ajustes fornecidos pelo usuário. Examine imagens com o visualizador e renderize a página de referência quando necessário. Distinga referências de design e de pose. Se não houver arte suficiente para identificar o personagem, solicite a imagem ou use a descrição quando o pedido for criar um conceito novo.
3. Registre silhueta, proporções, materiais, roupa, lado anatômico dos detalhes e objetos removíveis. Preserve próteses e apoios. Exemplo: o Corsário tem estaca na perna esquerda e sabre na mão direita. A estaca permanece no corpo e o sabre aparece separado.

## Gerar as imagens

Use ImageGen integrado com os [dois prompts adaptáveis](references/poses.md). Passe os arquivos de referência ao gerador. Primeiro confira a frente. Use o PNG aprovado como referência de identidade para a segunda geração. Reaproveite imagens existentes que já cumpram o pedido. Evite substituir arte fora do escopo.

Salve em `docs/enemies/media/<slug>/t-pose-front.png` e `t-pose-turnaround.png`, usando o nome do arquivo da ficha como slug. Para modelos fora dessa árvore, mantenha a convenção local. Confira cada vista antes de diagramar. Corrija somente a prancha com defeito. Identifique vistas inferidas como interpretação artística.

## Editar a ficha

Na ficha existente, atualize uma única seção `## Referências de modelagem` após o texto do modelo 3D. Preserve parâmetros, mecânica e testes. Para personagem sem ficha, crie Markdown com título, papel, origem da referência, características e medidas conhecidas. Use este formato, substituindo os campos entre chaves. Omita a linha de altura se desconhecida.

```markdown
# {Nome} · {Versão}

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | {altura em metros} |

## Referências de modelagem

### Vista frontal em pose T

![{Descrição da frente e peça separada}](../media/{slug}/t-pose-front.png)

{Nota sobre os lados anatômicos e pontos de apoio.}

### Vestimentas

- **{Peça}** · {Material, cor, corte e desgaste.}

### Acessórios

- **{Peça}** · {Posição no corpo, lado e fixação.}

### Equipamentos

- **{Objeto}** · {Material e como é carregado ou usado.}

### Oito vistas em pose T

![{Descrição das oito vistas}](../media/{slug}/t-pose-turnaround.png)

{O que conferir nas vistas e quais detalhes foram inferidos.}
```

Para criaturas, objetos e estruturas, adapte a postura à forma de repouso ou de montagem. Use dimensões, materiais, partes móveis e pontos de contato relevantes. Mantenha os nomes de arquivo e as três categorias do inventário quando usar o script. No PDF avulso, use `--neutral` para trocar o rótulo “pose T” por “pose de referência” no PDF. Preserve os marcadores de volumes existentes.

Uma linha por peça, em português. Ajuste os caminhos relativos e a quantidade à imagem. Use `Nenhum.` ou `Nenhuma.` para categoria vazia. Não classifique pele, feridas ou cracas como objetos. Mantenha notas e descrições concisas.

## Publicar e conferir

Use Python 3.10+ com ReportLab, Pillow e pypdf 6 no runtime disponível. Execute a partir da raiz do projeto. Aponte `skill` para a pasta desta skill. Troque `canhoneiro` pelo slug alvo nos comandos. O script lê as imagens e o inventário do Markdown e gera duas páginas. O modo avulso também permite revisar antes de integrar.

```sh
skill=.agents/skills/deep-sea-model-sheet
py=python3  # ajuste para o Python do runtime com as dependências
ficha=docs/enemies/zumbis-v2/canhoneiro.md
"$py" "$skill/scripts/model_sheet.py" "$ficha" --output tmp/pdfs/canhoneiro.pdf
pdftoppm -scale-to 1200 -png tmp/pdfs/canhoneiro.pdf tmp/pdfs/canhoneiro
```

Para a tripulação V2, integre no volume existente. O comando insere ou substitui as duas pranchas do modelo após a página original, recompõe marcadores e atualiza números de página nas fichas e no índice. Mantenha o identificador do personagem, mesmo quando a página física mudar.

```sh
"$py" "$skill/scripts/model_sheet.py" "$ficha" --collection output/pdf/tripulacao-zumbi-v2.pdf
```

Para modelos sem volume, use `--output output/pdf/<slug>.pdf` e vincule o PDF na ficha. Em coleções com outra estrutura, adapte a integração ao documento original. Não substitua um volume pelo PDF avulso.

- Renderize e inspecione ambas as páginas finais. Confira legibilidade, recortes, rótulos, correspondência de cada item e navegação. Corrija textos longos no Markdown e gere novamente.
- Confira links para imagens, âncoras, páginas seguintes, marcadores do PDF e o diff. Revise o índice para que o novo modelo seja fácil de encontrar. Mantenha arquivos temporários fora da entrega.
- Rode os testes das fichas conforme `docs/technical-sheet-maintenance.md` e reporte caminhos, verificações e inferências relevantes.
