# Contramestre · V2 realista

**07 / 07** · Guarda de linha · Proposta de design para Deep Abyss

A corrente estica e a âncora sobe diante do peito. Pela posição dos braços, dá para saber quando vale guardar a rajada.

[Arte de referência · página 9](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=9) · grupo, posição 6 de 6, da esquerda para a direita.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 1,98 m |
| PV ao surgir | 360 |
| Marcha | 0,60× |
| Dano à Cidadela | 6 |
| Triângulos em milhares (perto / médio / longe) | 12 / 6 / 2 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Gorro escuro, barba branca bifurcada, braços grossos e faixa diagonal. As duas mãos seguram a argola. Manter os dois braços da âncora visíveis além do contorno das botas.

**Materiais** · Ferro oxidado com cracas nas pontas. Polir só o contato entre elos. Lã grossa nas mangas, couro encharcado no cinto e barba dividida em duas tranças presas por anéis.

**Rig e acessórios** · Fixar a argola entre as mãos e limitar a rotação da âncora. Animar a curva da corrente com três controles. Nos níveis distantes, substituir os elos internos por uma faixa.

**Animação** · Arranca a âncora do fundo ao surgir. Em repouso, deixa a corrente ceder. Passos pesados puxam a carga. Absorve impactos nos cotovelos. Na morte, perde a pega e cai de joelhos.

## Mecânica proposta

Na primeira vez que chega a 60% de PV ou menos, estica a corrente por 0,6 s. Reduz em 40% o dano recebido por 2 s enquanto anda. Atordoamento derruba a guarda. A âncora continua presa ao modelo.

## Teste de aceitação

Aplicar golpes de 10 antes, durante e depois da guarda. Esperar perdas de 10, 6 e 10 PV. Repetir com atordoamento e confirmar que a postura não volta.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](capitao-abissal.md)
