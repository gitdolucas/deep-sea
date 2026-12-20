# Cozinheiro · V2 realista

**05 / 07** · Suporte de cura · Proposta de design para Deep Abyss

O gorro branco aparece entre os ombros da linha de frente. A mão livre busca a concha quando há um ferido.

[Arte de referência · página 7](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=7) · grupo, posição 4 de 6, da esquerda para a direita.

## Parâmetros do protótipo

| Parâmetro | Meta |
| --- | --- |
| Altura em pé | 1,65 m |
| PV ao surgir | 180 |
| Marcha | 0,85× |
| Dano à Cidadela | 3 |
| Triângulos em milhares (perto / médio / longe) | 9 / 4,5 / 1,6 |

Altura até o topo do crânio. Marcha relativa ao Stoneclaw da mesma rota. Dano total máximo por unidade. Sem armadura adicional.

## Modelo 3D

**Silhueta e equipamento** · Silhueta baixa e redonda. Gorro alto e torto, lenço no pescoço, avental com bolso cheio de talheres. Manter o cutelo retangular na direita, separado da barriga.

**Materiais** · Algodão cru manchado de ferrugem e lodo nas dobras. Lâmina escurecida com furo perto da ponta. Quebrar a linha dos ombros com poucas colônias de cracas.

**Rig e acessórios** · Prender o bolso à barriga. Separar concha e cutelo para que a mão esquerda alcance o cabo da concha sem cruzar a lâmina. Dar folga ao avental sobre os joelhos.

**Animação** · Emerge endireitando o gorro. Na espera, ajusta o cinto. Anda com balanço lateral curto. O impacto sacode os talheres. Na queda, o cutelo se solta e o gorro flutua.

## Mecânica proposta

Entre os aliados feridos a até 1 casa, escolhe quem perdeu a maior fração de PV. Após erguer a concha por 0,8 s, restaura até 18 PV do corpo. Se o alvo sair do alcance, falha. Espera 5 s entre tentativas.

## Teste de aceitação

Ferir dois aliados em proporções distintas. Confirmar a escolha, o limite de PV e a ausência de autocura. Afastar o alvo antes do pulso deve impedir a cura.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](arpoeiro.md)
