# Medidas e fidelidade · V2

## Da imagem à escala

Use o PNG original sem redimensionar. Leia coordenadas em pixels com origem no canto superior esquerdo. Calibre cada vista independentemente. Em um humanoide, marque o chão entre os pés, o alto do crânio, queixo, ombros, cotovelos, punhos, pelve, joelhos e tornozelos. Exclua cabelo, chapéu, arma e a faixa de objetos soltos da altura anatômica. Para criatura ou estrutura, use uma dimensão vertical conhecida com extremos bem identificados. Não deduza metros de uma imagem sem escala.

Exemplo de medidas aproximadas na frente do Canhoneiro de 1254 × 1254. Salve em `tmp/model/points.json` e substitua os valores pelos marcos observados na referência atual.

```json
{
  "views": {
    "front": {
      "origin_px": [627, 1035],
      "top_px": 8,
      "points_px": {
        "queixo": [627, 126],
        "broche_direito": [555, 226],
        "fivela": [646, 480]
      }
    }
  }
}
```

```sh
python3 "$skill/scripts/brief.py" "$ficha" --measurements tmp/model/points.json > tmp/model/brief.json
```

Acrescente `height_m` na raiz do JSON somente se a ficha não tiver altura e houver outra fonte de escala. Acrescente vistas como `left`, `back` e `right` dentro de `views`. Cada uma usa sua própria origem e topo. O script converte marcos em deslocamento horizontal e cota vertical, em metros. Frente dá X e Z, perfil esquerdo dá Y e Z para personagem voltado a -Y no Blender. Inverta a horizontal das costas e do perfil direito. O lado direito anatômico aparece à esquerda na frente. Não espelhe acessórios.

Meça largura frontal e profundidade de perfil na mesma altura. Divida diferenças de pixels pela altura em pixels de cada corpo, multiplique pela medida em metros. Construa seções em torno do centro real de cada volume. A barriga e a coluna podem se deslocar em relação ao eixo dos pés. Valide com vistas diagonais antes de esculpir vincos. Escala de objetos isolados em uma faixa inferior pode ser ilustrativa. Para armas, confirme comprimento e diâmetro na arte em uso e nas mãos.

## Guias no Blender

Para um modelo novo, gere uma cena com imagens de fundo e marcos em metros. Execute a partir da raiz usada na extração. Cada perfil usa coordenadas do PNG de oito vistas completo. Para selecionar outro arquivo vinculado à ficha, inclua `"image": "nome.png"` na vista. Na frente, use a prancha individual. As guias são projeções 2D. Combine X da frente, Y do perfil e Z conferido nas duas vistas para posicionar o ponto real no volume.

```sh
blender -b --factory-startup --python-exit-code 1 -P "$skill/scripts/guides.py" -- tmp/model/brief.json tmp/model/guias.blend
```

Use vistas ortográficas alinhadas aos eixos. Oculte guias de outras vistas se necessário. Para um modelo existente, anexe apenas a coleção “Referências V2” ao arquivo de trabalho. Exclua toda a coleção da seleção de exportação. A cena de guias serve de base para modelar. Só entregue o modelo após construir e verificar a geometria.

## Ficha de observação

| Fonte | Extrair | Conferir na geometria |
| --- | --- | --- |
| Frente e rosto | Largura da mandíbula, cavidades, olhos, dentes, proporção cabeça/tronco, assimetrias | Perfil do queixo, expressão, abertura da boca e distâncias entre marcos |
| Perfil e costas | Curva da coluna, nuca, profundidade do peito, barriga, massas musculares, percurso de tiras | Seções de tórax e pelve, ângulos, folgas e continuidade |
| Arte em ação | Inclinação, perna de apoio, ombro carregado, orientação da arma, distância da mão ao corpo | Centro de massa sobre apoios, contato de punhos e pés, trajetória e colisões |
| Inventário | Cada peça, material, fixação, lado, sobreposição e mobilidade | Objeto, ilha UV ou região de malha identificável, pivô e peso adequados |
| Ficha técnica | Altura, medidas funcionais, orçamentos e eventos | Cotas reais no Blender, contagem no GLB, clipes e tempo em cena |

Exemplo do Canhoneiro: preservar mandíbula larga, olhos ciano, massa de barriga e antebraços, cracas à direita, camisa listrada rasgada à esquerda, broche, bolsa e faixa à direita. Testar o canhão no ombro direito, nas duas mãos e solto. Verificar que o recuo acompanha o tubo e passa longe da cabeça. Para outro personagem, substitua todas essas características pelas da sua ficha.

## Materiais e postura

- Compare cores em luz neutra e na iluminação subaquática. Separe pigmento, rugosidade, metalicidade, relevo e emissão. Não grave a luz da arte no albedo. Use cor base e emissão em sRGB, mapas de dados em espaço linear e ORM com oclusão em R, rugosidade em G e metalicidade em B.
- Distribua desgaste conforme a construção. Lona tem trama, tensão e bordas desfiadas. Couro dobra e gasta nas quinas. Metal exposto reflete de forma distinta de tinta, ferrugem, sal e cracas. Preserve ranhuras e rebites importantes para a silhueta. Direcione emissão aos sinais descritos na arte.
- Em repouso e marcha, confira alinhamento de sola ou prótese, flexão de joelho, queda do ombro, contrapeso do tronco e atraso de peças soltas. Para validar contato, amostre posição do apoio por quadro em relação ao deslocamento esperado. Para o punho, meça a distância ao encaixe durante o intervalo de pega. Observe penetração de roupa, arma, chapéu e cabelo.
- Compare a frente e pelo menos um perfil do render e da referência lado a lado ou por sobreposição com fundo isolado. Registre medidas em metros, diferenças e fonte. Uma silhueta coincidente não confirma materiais, lateralidade ou postura. Em caso de discordância, corrija primeiro massa e escala, depois encaixes e por fim superfície.
