# MVP de 12 dias • Vale abissal

Parte do [roadmap v2](realistic-roadmap.md). Uma pessoa, doze dias úteis. O primeiro recorte é o terreno isolado. A segunda entrega acrescenta uma espécie e uma arma para verificar a margem restante. Não alterar campanha, saves nem a economia global.

**Mapa fixo** — [Drowned Terrace, Normal 10](../data/campaign/normal/map-10-drowned-terrace.json), 22 × 19, três canais, quatro rampas e dez regiões de terreno. A rota norte sobe e desce. Usar a mesma câmera e a semente 42 para comparações.

| Dia | Implementação | Evidência esperada ao fim do dia |
|---|---|---|
| 1 | Criar página independente no Vite. Importar JSON original. Câmera orbital, enquadramento repetível e contadores. | Referência de custo sem combate, resolução e dispositivo registrados. |
| 2 | Amostrar alturas e terreno por célula. Gerar 2×, 4× e 8×, fechar degraus e marcar limites. | Testes de determinismo, continuidade, rampas e centros de construção. |
| 3 | Construir máscaras de canais, sedimento e rocha. Suavizar curvas visualmente. | Grade sobreposta confere com todos os caminhos. Nenhuma rota muda de célula. |
| 4 | Introduzir grão, estrias, sombras de contato, luz aquática e contraste de profundidade. | Capturas perto e longe. Conferir inclinações com câmera baixa. |
| 5 | Distribuir habitat e bioluminescência por semente. Reaproveitar malhas e buffers. | Três entradas e destino legíveis. Regenerar dez vezes sem crescimento persistente de recursos. |
| 6 | Medir cena isolada, variar subdivisão e efeitos. Rever em tela estreita e desktop. | Tabela de custo, limites da medição e escolha de qualidade. Corrigir terreno antes de adensar cena. |
| 7 | Preparar um [Stoneclaw detalhado](enemies/stoneclaw-v2.md) com carapaça, garras e caminhada. Definir pivô e escala em rampa. | Silhueta reconhecível no zoom de jogo. Captura de um ciclo completo. |
| 8 | [Comparar instâncias, animação pré-calculada e referência com esqueleto](enemies/stoneclaw-horde.md). | Mesmo percurso com 50, 200, 500, 1.000 e 2.000 atores. Registrar memória e teto estável. |
| 9 | [Simular desvio entre Stoneclaws nas três rotas](enemies/stoneclaw-traffic.md). Separar teste visual de carga e simulação com alvos reais. | Contagem de vivos e saídas por rota, passo fixo e replay repetível. |
| 10 | [Adicionar uma Arc Spine e dano encadeado](enemies/arc-spine.md). Limitar faíscas, manter todos os acertos. | Grupos atingidos visíveis. Mesmo dano com efeitos ligados e desligados. |
| 11 | Executar matriz de carga em notebook e celular real. Ajustar qualidade e testar toque, retomada e reinício. | P95, quadros lentos, erros, memória, aquecimento e gargalo por aparelho. |
| 12 | Comparar versão clássica e piloto, colher leitura e preferência, rever esforço. | Vídeos equivalentes, tabela final, decisão de avançar, ajustar ou parar e riscos restantes. |

## Protocolo de medição

1. Iniciar com `npm run dev` e abrir `/terrain-lab.html`. Fixar resolução de referência em 1280 × 720, DPR 1. Anotar navegador, GPU, energia e taxa de atualização. Repetir em celular real. Emulação só valida layout.
2. Medir construção separadamente. Aquecer pelo menos 2 s. Capturar ao menos 10 s por cenário em primeiro plano, três repetições. Descartar rodada com troca de aba ou redimensionamento. Fixar câmera, semente e qualidade ao variar um fator.
3. Comparar relevo 2×, 4×, 8× e habitat ligado/desligado. Depois comparar render clássico e novo nas mesmas condições. No teste de hordas repetir sem ataques e com ataques. Registrar contagem simultânea, P50/P95 dos intervalos, FPS médio, chamadas e triângulos. Medir CPU e GPU separadamente quando disponíveis. VSync pode mascarar diferenças.
4. Meta inicial de terreno em 4× com até 20 chamadas e 100 mil triângulos, P95 até 18 ms em desktop a 60 Hz e 35 ms em celular a 30 Hz. Meta para cena completa de 500 atores em notebook a 60 FPS e 200 em celular a 30 FPS. Acima disso é exploração. Nenhuma meta equivale a resultado medido.

## Decisões e cortes

- **Dia 6** — se canais confundirem, aumentar contraste e remover vegetação invasiva. Se a GPU saturar, reduzir resolução, material e detalhe do entorno antes de perder legibilidade. Se geração travar, medir as etapas antes de introduzir worker.
- **Dia 10** — se simulação dominar, limitar busca por vizinhança e testar contra referência. Se animação dominar, reduzir amostras e detalhe distante. Se atrasar, cortar variações cosméticas e escala máxima antes de cortar testes.
- **Dia 12** — avançar quando quatro de cinco pessoas localizarem entradas e base, medições reais sustentarem perfil mínimo e nenhum teste de percurso ou dano divergir. Sem aparelho, registrar validação pendente. Manter demo isolada enquanto houver dúvida.

Ficam para produção os demais inimigos e armas, progressão, balanceamento global, layouts gerados, deformação física e migração dos mapas.

Medição inicial disponível no [relatório do terreno](realistic-terrain-profile.md).
