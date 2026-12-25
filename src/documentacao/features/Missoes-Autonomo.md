# Missões do autônomo, listas e suspensão

Quem pode: só conta de autônomo ativa e com cadastro concluído. Toda rota que grava aceita `Idempotency-Key`.
O autônomo nunca recebe o código da loja, o nome de quem também reservou, nem que foi bloqueado: para ele, a missão de uma loja que o bloqueou não existe (404).

## Ver (`/api/v1/autonomo/missoes`)

| Rota | O que traz |
|---|---|
| `GET /` | Vagas abertas: `{ itens, proximo, total, porDia }`. Sem `notes` nem `address` |
| `GET /historico` | O que já passou, do mais novo ao mais antigo. `pagas=true` ou `false`. Cada item tem `paidOn` |
| `GET /:id` | A missão inteira, mais `requisitos`, `falta`, `choque`, `pause`, `podeReservar`, `salva`, `aviseMe` e `mais` (vagas da mesma loja) |

Filtros da lista: `dia`, `distancia` (1, 2, 5, 10, todas), `minimo` (reais), `funcoes`, `dias`, `periodos` (listas com vírgula), `liberadas`, `busca`, `lotadas=true`, `ordem` (`perto`, `valor`, `cedo`), `limite` (até 100), `cursor`.

- Filtro que não vem usa o que a pessoa salvou nas preferências. `funcoes=` vazio quer dizer todas. `filtros=nenhum` ignora tudo o que está salvo.
- Sem posição da pessoa ou da loja, `km` é `null` e a distância não esconde a vaga.
- `startsAt` é o instante do começo. `date` e `start` são a hora do lugar; prazos se contam por `startsAt`.
- `settings.cepLocalizado`, na base, diz se a posição da pessoa já é conhecida.
- `busca` ignora acento e maiúscula, e procura em função, loja, unidade e endereço. Todas as palavras precisam aparecer.

## Agir (`/api/v1/missoes/:id`)

A resposta é sempre a missão atualizada. **[OFF]** aceita `X-Feito-Em`, a hora em que a pessoa tocou.

| Rota | Envia | Regra |
|---|---|---|
| `POST /reserva` | | Vaga livre, requisitos, sem suspensão, sem outra missão no horário. Com menos de 12 h já entra confirmada |
| `DELETE /reserva` | | Até 2 h antes |
| `POST /presenca` [OFF] | | Entre 12 h e 2 h antes |
| `POST /codigo` | `code`, `uso` (`entrada`, `saida`) | Só confere. Cinco erros travam por 15 minutos |
| `POST /entrada` [OFF] | `code` ou `manual: true`; `posicao` opcional | De 30 min antes até o fim |
| `POST /saida` [OFF] | `code`; `posicao` opcional | Até 30 min depois do fim |
| `POST /horarios` [OFF] | `from`, `to`, `reason`, `text` | Faltou registro. `hours` da tela é ignorado |
| `POST /horarios/aceitar` e `/revisao` [OFF] | | Só quando a loja informou outro horário |
| `POST /atraso` [OFF] | `minutes`: 10, 20, 30 ou 45 | Nas 2 h antes, até o fim |
| `POST /negada` [OFF] | `reason`, `text` | Na janela do check-in |
| `POST /extra/resposta` [OFF] | `ok` | `choque` diz se bate com outra missão |
| `POST /avaliacao-loja` [OFF] | `stars` 0 a 5, `text` | Até 3 estrelas, o motivo é obrigatório. 0 é "agora não" |

```json
{ "from": "22:00", "to": "00:30", "reason": "esqueci", "text": "Fui embora correndo." }
```

`issue.auto: true` marca o acerto que o servidor abriu sozinho: a pessoa ainda pode corrigir por `POST /horarios`. A saída informada não pode estar no futuro. Depois da revisão, `issue.decisao` traz `{ resultado, motivo, hours }`, com `from` e `to` quando a equipe definiu outro horário.

**Sem internet, a pessoa não perde o que fez.** Código errado, hora fora da janela ou registro com mais de 24 h, vindos da fila, viram `analise` com `issue`, e a loja confere. Com internet, o mesmo caso dá erro na hora. O check-out que chega depois completa o mesmo `issue`. Se a loja marcou falta antes, a falta fica, mas o registro entra no histórico e a loja é avisada.

## Listas (`/api/v1/autonomo`)

`GET /salvas`, `GET /avise-me` e `GET /lojas-escondidas`. `PUT` e `DELETE` em `/salvas/:id`, `/avise-me/:id` e `/lojas-escondidas/:empresa` devolvem `{ salvas, aviseMe, lojasBloqueadas, lojasEscondidas }`. Esconder a loja apaga os "avise-me" dela, não mexe nas reservas e não avisa ninguém.

## Suspensão (`/api/v1/autonomo/suspensao`)

`GET /` → `{ pause: { mission, on, until, appeal, denied }, mission }` ou os dois `null`. `denied` só vem quando a equipe não aceitou a última justificativa: `{ reason, text, on, motivo, em }`. A pessoa pode justificar de novo, e então `denied` some. `PUT /justificativa` com `reason` (`saude`, `transporte`, `familia`, `loja`, `erro`, `outro`) e `text`; `DELETE` retira. No dia `until` a pessoa já pode reservar.

## Erros comuns

`lotada`, `ja-reservada` (409) · `requisitos` (422, com `falta`) · `suspensa` (422, com `ate`) · `horario-ocupado` (422, com `choque`) · `cedo`, `prazo`, `ja-comecou`, `ja-terminou`, `cancelada`, `perdeu-lugar`, `situacao` (422) · `codigo` (400) · `muitas-tentativas` (429).

## Para outras partes da API

| Função | Uso |
|---|---|
| `missoes/requisitos.service.js` `fichaDe(contaId, transaction)` | `{ nota, feitas, faltas, presenca, cursos, conquistas }` em uma consulta |
| `missoes/vaga-aberta.service.js` `avisarQueAbriu(missao, transaction, { menos })` | Depois de liberar lugar em missão que estava lotada |
| `missoes/lista-autonomo.service.js` `missoesDaBase({ conta, autonomo })` | O `missions` de `/autonomo/base` |
| `missoes/acerto.service.js` `horasDoRelato(missao, p, from, to)` | Horas de um acerto, a mesma conta dos dois lados |
| `suspensao/suspensao.service.js` `suspensaoAtiva`, `verPausa` | O `pause` da base |
| `autonomo-listas/autonomo-listas.service.js` `listasDe(contaId)` | `salvas`, `aviseMe` e `lojasBloqueadas` da base |
