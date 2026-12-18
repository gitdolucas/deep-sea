# Manutenção das fichas técnicas

Toda mudança de mecânica, valores, custos ou interação de defesa ou mob deve revisar todas as fichas impactadas em `docs/defenses/` e `docs/enemies/` no mesmo PR. Confira código e testes, inclusive efeitos em entidades que compartilham regras. Revisores devem verificar o conteúdo das fichas e as justificativas; o CI detecta arquivos alterados, não consegue provar que o texto está correto.

## Inventário e fontes

`scripts/technical-sheets.json` associa cada ID ativo a uma ficha e cada fonte específica às fichas que deve disparar. A verificação compara esse inventário com `DefenseTypeKey` e `ENEMY_TYPE_KEYS` em `src/game/types.ts` e exige que todas as fichas ativas existam. As fontes principais são `combat-balance.ts`, `defense-build-costs.ts`, `defense-controller.ts`, `enemy-stats.ts`, `enemy-variants.ts`, `enemy-controller.ts` e os módulos específicos de combate; veja os links em cada ficha. O inventário inclui Ink Veil, implementada mas fora do arsenal da campanha. Jardim de Pólipos e Salpa Costureira são propostas de design, não entidades ativas: não fazem parte do registro até serem implementadas.

A auditoria inicial comparou atributos e variantes dos cinco mobs com `enemy-stats.ts` e `enemy-variants.ts`, e mecânicas das seis defesas com o código de combate. Corrigiu divergências encontradas em Arc Spine, Tideheart Laser, Ink Veil, Bubble Machine Gun, Vibration Zone, Stoneclaw e Abyssal Colossus. O material visual histórico nas fichas não é uma especificação de mecânica. Novas alterações ainda exigem revisão humana.

## Funcionamento

O job `Technical sheets / technical-sheets` compara o merge-base de `main` com o commit do PR. Cada arquivo não mapeado em `src/`, `data/` ou `tutorial/` exige revisão de todas as fichas ativas; isso inclui arquivos novos. Mudanças visuais ou de mapa que não afetem mecânicas podem usar as justificativas por ficha. Arquivos mapeados exigem as fichas listadas, incluindo mobs cuja descrição cite essa interação. `@defenses`, `@enemies` e `@all` expandem para grupos inteiros. O CI usa tanto o mapeamento da base quanto o do PR: remover ou reduzir um mapeamento não dispensa revisão no próprio PR. Uma ficha removida só deixa de ser exigida quando a entidade também sai do registro e do inventário. O verificador da base é usado no CI após sua primeira inclusão.

Para novo ID ativo, adicione ficha, registro e mapeamento no mesmo PR. Ao alterar fontes ou extrair código para outro arquivo, atualize o inventário; arquivos não mapeados ficam sujeitos à regra conservadora. Mudanças em mecânicas fora dos caminhos monitorados também devem atualizar as fichas manualmente e adicionar cobertura ao verificador. Uma mudança num arquivo não implica que todas as fichas atingidas precisem de texto novo: explique exceções no corpo do PR assim:

```markdown
<!-- technical-sheets-exceptions -->
- docs/enemies/stoneclaw.md: A alteração só reorganiza o código e mantém o dano e os demais atributos existentes.
<!-- /technical-sheets-exceptions -->
```

Use uma linha por ficha, com caminho exato e pelo menos 20 caracteres de justificativa. O bloco é revisável, não é aprovação automática: o revisor deve confirmar o motivo. Fichas novas não podem ser dispensadas por exceção. O job roda novamente ao editar o corpo do PR.

Para conferir localmente após registrar os commits do PR:

```sh
node --test scripts/check-technical-sheets.test.mjs
PR_BODY="$(cat /tmp/pr-body.md)" node scripts/check-technical-sheets.mjs origin/main
```

Sem exceções, omita `PR_BODY`. Após o merge deste workflow, configure a proteção de `main` para exigir o status `Technical sheets / technical-sheets` antes de fazer merge; o arquivo de workflow sozinho não ativa proteção de branch. Exija revisão de PR e proteja alterações do workflow e do mapeamento conforme as permissões do repositório. Sem essa configuração, o GitHub exibirá falhas, mas não impedirá o merge.
