# Cozinheiro · V2 realista

**05 / 07** · Suporte de cura · Proposta de design para Deep Abyss

O gorro branco aparece entre os ombros da linha de frente. A mão livre busca a concha quando há um ferido.

[Arte de referência · página 13](../../../output/pdf/tripulacao-zumbi-v2.pdf#page=13) · grupo, posição 4 de 6, da esquerda para a direita.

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

## Referências de modelagem

### Vista frontal em pose T

![Cozinheiro de frente em pose T, com cutelo, colher e concha separados](../media/cozinheiro/t-pose-front.png)

O olho direito do Cozinheiro é esbranquiçado e o esquerdo brilha em ciano. As duas solas ficam no chão. A colher e a concha abaixo dos pés detalham os mesmos utensílios do bolso.

### Vestimentas

- **Gorro** · Algodão cru com copa alta, torta e furada.
- **Lenço** · Tecido vermelho com nó na frente do pescoço.
- **Mangas** · Tiras de pano claro rasgado acima dos cotovelos.
- **Avental** · Lona manchada com barra irregular e bolso sobre a barriga.
- **Calças** · Tecido vinho escuro e folgado até as botas.
- **Botas** · Couro baixo com fivelas largas e solas grossas.

### Acessórios

- **Broche** · Espiral dourada na alça direita do avental.
- **Correias** · Couro com fivelas laterais para ajustar o avental.

### Equipamentos

- **Cutelo** · Lâmina retangular com furo na ponta. A mão direita segura o cabo de madeira rebitado.
- **Colher** · Madeira escurecida com a parte côncava fora do bolso.
- **Concha** · Metal gasto com argola no cabo. A mão esquerda alcança a argola para puxar a concha.

### Oito vistas em pose T

![Cozinheiro em pose T de frente, nos dois perfis, de costas e em quatro ângulos de três quartos](../media/cozinheiro/t-pose-turnaround.png)

Confira a folga do avental sobre os joelhos e a distância entre o bolso e o punho. As cracas se concentram no ombro e na coxa direitos. As laterais e as costas são interpretações da arte original.

## Mecânica proposta

Entre os aliados feridos a até 1 casa, escolhe quem perdeu a maior fração de PV. Após erguer a concha por 0,8 s, restaura até 18 PV do corpo. Se o alvo sair do alcance, falha. Espera 5 s entre tentativas.

## Teste de aceitação

Ferir dois aliados em proporções distintas. Confirmar a escolha, o limite de PV e a ausência de autocura. Afastar o alvo antes do pulso deve impedir a cura.

[Tripulação e critérios comuns](README.md) · [Próxima ficha](arpoeiro.md)
