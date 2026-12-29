# Missões do autônomo, listas e suspensão

Quem pode: só conta de autônomo ativa e com cadastro concluído. Toda rota que grava aceita `Idempotency-Key`.
O autônomo nunca recebe o código da loja, o nome de quem também reservou, nem que foi bloqueado: para ele, a missão de uma loja que o bloqueou não existe (404).

## Ver (`/api/v1/autonomo/missoes`)

| Rota | O que traz |
|---|---|
| `GET /` | Missões abertas para reservar: `{ itens, proximo, total, porDia }`. Sem `notes` nem `address` |
| `GET /historico` | O que já passou, do mais novo ao mais antigo. `pagas=true` ou `false`. Cada item tem `paidOn` |
| `GET /:id` | A missão inteira, mais `requisitos`, `falta`, `choque`, `seguidas`, `bookRules`, `pause`, `podeReservar`, `salva`, `aviseMe` e `mais` (outras da mesma loja) |

Filtros da lista: `dia`, `distancia` (1, 2, 5, 10, todas), `minimo` (reais), `funcoes`, `dias`, `periodos` (listas com vírgula), `liberadas`, `busca`, `lotadas=true`, `ordem` (`perto`, `valor`, `cedo`), `limite` (até 100), `cursor`.

- Filtro que não vem usa o que a pessoa salvou nas preferências. `funcoes=` vazio quer dizer todas. `filtros=nenhum` ignora tudo o que está salvo.
- Sem posição da pessoa ou da loja, `km` é `null` e a distância não esconde a missão.
- **Fora da lista:** a missão que ainda não abriu (`opensOn` depois de hoje) e a que bate com outra já reservada. As duas continuam em `/salvas` e no `GET /:id`, que dizem o motivo.
- `seguidas`: `{ max, scope, back }` quando a reserva passaria do limite. `scope` é `unidade` ou `empresa`; `back`, o primeiro dia em que a pessoa pode voltar ali. A missão continua na lista.
- `analise`: o que está com a equipe e impede a reserva nova. `{ tipo: "documento", doc, name, recusado }` ou `{ tipo: "carteira", funcoes, ate }`. Documento com foto e selfie valem para toda missão [EX]; a carteira, só para a função que ela libera.
- `startsAt` é o instante do começo. `date` e `start` são a hora do lugar; prazos se contam por `startsAt`.
- `settings.turmas`, na base, são as turmas presenciais de `GET /cursos`, com `left` e `mine`: a tela confere o horário e mostra a inscrição sem outro pedido.
- As vagas da base trazem `notes` e `address`: o detalhe abre com elas. As listas de `GET /autonomo/missoes` continuam sem.
- `settings.cepLocalizado`, na base, diz se a posição da pessoa já é conhecida.
- `busca` ignora acento e maiúscula, e procura em função, loja, unidade e endereço. Todas as palavras precisam aparecer.

## Agir (`/api/v1/missoes/:id`)

A resposta é sempre a missão atualizada. **[OFF]** aceita `X-Feito-Em`, a hora em que a pessoa tocou.

| Rota | Envia | Regra |
|---|---|---|
| `POST /reserva` | `ruleVersion` opcional | Lugar livre, missão já aberta, requisitos, sem suspensão, sem outra missão no horário e dentro do limite de seguidas. Se o prazo de confirmar já abriu, entra confirmada |
| `DELETE /reserva` | | Até 2 h antes* |
| `POST /presenca` [OFF] | | Entre 12 h e 2 h antes* |
| `POST /codigo` | `code`, `uso` (`entrada`, `saida`) | Só confere. Cinco erros travam por 15 minutos |
| `POST /entrada` [OFF] | `code` ou `manual: true`; `posicao` opcional | De 30 min antes* até o fim |
| `POST /posicao` | `latitude`, `longitude`, `precisao` opcional | Com o aplicativo aberto, de `presente` até o fim. Responde `{ seguir }`: `false` manda a tela parar. Só a equipe vê, e fica a última |
| `POST /saida` [OFF] | `code`; `posicao` opcional | Até `SAIDA_ATE_MIN` (30) depois do fim, na versão da missão; depois vira análise |
| `POST /horarios` [OFF] | `from`, `to`, `outDay`?, `reason`, `text` | Faltou registro. `hours` da tela é ignorado |
| `POST /horarios/aceitar` e `/revisao` [OFF] | | Só quando a loja informou outro horário |
| `POST /atraso` [OFF] | `minutes`: 10, 20, 30 ou 45 | Nas 2 h antes, até o fim |
| `POST /negada` [OFF] | `reason`, `text` | Na janela do check-in |
| `POST /extra/resposta` [OFF] | `ok` | Se bate com outra missão, recusa com `horario-ocupado` e `choque`, e o pedido continua aberto |
| `POST /avaliacao-loja` [OFF] | `stars` 0 a 5, `text` | Até 3 estrelas, o motivo é obrigatório. 0 é "agora não" |

*Os números são os iniciais. Valem os da versão gravada, como abaixo.

**Qual regra vale**
- A missão guarda a versão da publicação: abertura para reserva, entrada antecipada, tolerância e hora extra. Vem em `ruleVersion`, `rules` e `opensOn`. Com a versão, a tela sabe se o seguro e o curso da função valiam naquele dia (`GET /regras/:versao`).
- A reserva guarda a versão do instante em que foi feita: confirmar, cancelar, falta e suspensão. Vem na pessoa, em `ruleVersion` e `rules`; em quem perdeu o lugar, em `lostRules`.
- O limite de seguidas é o de agora, e só para a reserva nova. Trocar a regra nunca derruba reserva.
- `bookRules` é o que valerá se a pessoa reservar agora. Se `ruleVersion` for de uma versão com outros prazos, a reserva responde 409 `regra-mudou` com o `bookRules` novo.

```json
{ "from": "22:00", "to": "00:30", "reason": "esqueci", "text": "Fui embora correndo." }
```

`issue.auto: true` marca o acerto que o servidor abriu sozinho: a pessoa ainda pode corrigir por `POST /horarios`. A saída informada não pode estar no futuro. Depois da revisão, `issue.decisao` traz `{ resultado, motivo, hours }`, com `from` e `to` quando a equipe definiu outro horário.

**Sem internet, a pessoa não perde o que fez.** Código errado, hora fora da janela ou registro com mais de 24 h, vindos da fila, viram `analise` com `issue`, e a loja confere. Com internet, o mesmo caso dá erro na hora. O check-out que chega depois completa o mesmo `issue`. Se a loja marcou falta antes, a falta fica, mas o registro entra no histórico e a loja é avisada.

## Listas (`/api/v1/autonomo`)

`GET /salvas`, `GET /avise-me` e `GET /lojas-escondidas`. `PUT` e `DELETE` em `/salvas/:id`, `/avise-me/:id` e `/lojas-escondidas/:empresa` devolvem `{ salvas, aviseMe, lojasBloqueadas, lojasEscondidas }`. Esconder a loja apaga os "avise-me" dela, não mexe nas reservas e não avisa ninguém.

## Suspensão (`/api/v1/autonomo/suspensao`)

Duas causas, em `kind`: `falta` (24 h, 72 h e 7 dias, contadas da hora do registro) e `sem-confirmar` (24 h desde o fim do prazo, sem contar falta). `endsAt` é o minuto em que termina; `until`, o dia. Com a falta, as reservas que ainda não começaram caem na tarefa `reservas-suspensas`. Só a falta aceita justificativa (`so-falta`).

`GET /` → `{ pause: { mission, on, until, endsAt, hours, kind, rules, appeal, denied }, mission }` ou os dois `null`. `denied` só vem quando a equipe não aceitou a última justificativa: `{ reason, text, on, motivo, em }`. A pessoa pode justificar de novo, e então `denied` some. `PUT /justificativa` com `reason` (`saude`, `transporte`, `familia`, `loja`, `erro`, `outro`) e `text`; `DELETE` retira. No dia `until` a pessoa já pode reservar.

## Erros comuns

`lotada`, `ja-reservada` (409) · `requisitos` (422, com `falta`) · `regra-mudou` (409, com `bookRules`) · `suspensa` (422, com `ate` e `fim`) · `fora-da-janela` (422, com `abre`) · `seguidas` (422, com `max`, `escopo` e `volta`) · `reserva-caiu`, `so-falta` (422) · `documento-em-analise`, `documento-recusado`, `carteira-em-analise` (422, com `analise`) · `horario-ocupado` (422, com `choque`) · `cedo`, `prazo`, `ja-comecou`, `ja-terminou`, `cancelada`, `perdeu-lugar`, `situacao` (422) · `codigo` (400) · `muitas-tentativas` (429).

## Para outras partes da API

| Função | Uso |
|---|---|
| `missoes/requisitos.service.js` `fichaDe(contaId, transaction)` | `{ nota, feitas, faltas, presenca, cursos, conquistas }` em uma consulta |
| `utils/seguidas.js` `passaDasSeguidas(missoes, nova, { max, pausaDias })` | Só a conta: `null` ou `{ max, volta }`. `max` 0 desliga |
| `missoes/seguidas-unidade.service.js` `seguidasNaUnidade(contaId, missao, valores, transaction)` | A mesma conta com o banco e o escopo. Na reserva, com a pessoa travada |
| `missoes/janela.service.js` `abreEm`, `foraDaJanela`, `naJanelaSql`, `semChoqueSql` | Quando a missão abre e se bate com outra |
| `suspensao/suspender.service.js` `suspenderPor(missao, p, { motivo, horas, inicioEm }, transaction)` | Suspende e avisa, com a versão da reserva |
| `missoes/vaga-aberta.service.js` `avisarQueAbriu(missao, transaction, { menos })` | Depois de liberar lugar em missão que estava lotada |
| `missoes/lista-autonomo.service.js` `missoesDaBase({ conta, autonomo })` | O `missions` de `/autonomo/base` |
| `participacao/missao-ler.service.js` `lerParaAutonomo`, `lerParaEmpresa` | As missões de uma lista, só com as colunas do formato. Campo novo em `missao-formato` entra aqui também |
| `missoes/acerto.service.js` `horasDoRelato(missao, p, { from, to, outDay })` | Horas de um acerto, a mesma conta dos dois lados |
| `suspensao/suspensao.service.js` `suspensaoAtiva`, `verPausa` | O `pause` da base |
| `autonomo-listas/autonomo-listas.service.js` `listasDe(contaId)` | `salvas`, `aviseMe` e `lojasBloqueadas` da base |

## Conta em verificação e cancelamento pela equipe
- `emAnalise` olha primeiro `contaEmVerificacao` (`alertas/alertas.service.js`). Vale para toda reserva nova, com o erro `conta-em-verificacao`. A reserva feita segue normal.
- `cancelar-reservas.service.js`: a equipe cancela reservas futuras. A participação fica `perdeu` com `antes: "equipe"`, que não conta como falta, cancelamento, suspensão nem missão seguida.
- O saldo não muda no cancelamento: o valor segue reservado para quem assumir, e `devolverSobras` devolve o que ficar vazio.
- O motivo vai só para a auditoria. A loja recebe apenas "Um lugar ficou livre".
- `turmaNoHorario` impede reservar, e aceitar hora extra, em cima de uma turma presencial: `horario-de-turma`.
