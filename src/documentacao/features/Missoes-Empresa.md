# Missões da empresa, modelos, pessoas e decisões da equipe

## Quem pode

| Papel | Pode |
|---|---|
| Dono | Tudo |
| Gerente | Publicar, editar, cancelar, cuidar das horas, avaliar e favoritar |
| Financeiro | Ver missões, equipe e valores. Não vê o código |

Quem cuida de uma unidade só alcança a dela. Recurso de outra empresa ou unidade responde 404. Toda escrita aceita `Idempotency-Key`; as ações da equipe da missão aceitam `X-Feito-Em`.

## Missões (`/api/v1/empresa/missoes`)

| Rota | Para quê |
|---|---|
| `GET /` | `aba` (`proximas`, `conferir`, `encerradas`), `unidade`, `funcao`, `dia`, `mes`, `busca`, `comVaga`, `limite` e `cursor`, ou `pagina` para abrir uma página pelo número. `inteiras=sim` traz também o recado e o endereço |
| `GET /api/v1/empresa/missoes.csv` | Planilha de Encerradas, 20 colunas (as duas últimas são a taxa e o total), com os mesmos filtros |
| `POST /previa` | Valor, saldo, limite do mês, missão igual e quantas pessoas conhecidas atendem. Não grava |
| `POST /` | Publica um ou vários dias. Tudo ou nada |
| `GET /dias` | `{ dias }`: os dias, de hoje em diante, que já têm missão. `unidade` é opcional. São os pontos do calendário de Publicar |
| `GET /:id` | Detalhe |
| `GET /:id/codigo` | O código, que também é o conteúdo do QR Code |
| `PATCH /:id` | `seats` e `notes`, antes de começar. Preço, taxa e limite de lugares são os da missão, não os de hoje |
| `DELETE /:id` | Cancela. A missão fica guardada. `{ "motivo": "..." }` é opcional, até 200 letras: um de `motivos.cancelamento` do `/v1/config`, ou o texto de "Outro". Fica guardado como texto, com o nome do dia. Só a equipe lê |

```json
{ "roleId": "caixa", "unit": "id-da-unidade", "days": ["2026-12-28"], "start": 14, "hours": 4, "seats": 2, "bonus": 10, "notes": "", "perks": ["lanche"], "needs": { "rating": 4.5, "trainings": ["caixa"], "seal": "" } }
```

`total` é opcional: é o valor que a tela mostrou, em reais e já com a taxa. Se o preço da função ou a taxa mudou nesse meio tempo, a resposta é `valor-diferente` (409), com `people`, `fee`, `total` e `rate` novos, e nada é publicado.

### Regras versionadas
Publicar lê `regrasAgora(transaction)` e grava `regra_versao`. A tela manda `ruleVersion`, a versão que ela mostrou (a prévia devolve a dela). Se a regra trocou e isso muda o total ou o dia em que a missão abre, a resposta é `regra-mudou` (409), com `ruleVersion`, `people`, `taxa`, `fee`, `total`, `rate` e `bookAhead` novos: a pessoa confere e publica de novo.

Depois de publicada, a missão segue a versão dela: tolerância, entrada antecipada, hora extra máxima, limite de lugares e abertura. A resposta traz `ruleVersion` e `rules` (`CHECKIN_FROM` e `TOLERANCE` em horas, `EXTRA_MAX`, `SEATS_MAX`).

### Taxa do Ponto União
A empresa paga o valor das pessoas mais a taxa (`taxa_pct`, gravada na missão ao publicar). A conta é por pessoa e por missão, arredondada ao centavo, em `utils/taxa.js`. Devolução e cobrança a mais são a diferença entre dois custos, então o saldo fecha no centavo. Missão antiga tem taxa 0. A taxa aparece só para a empresa e a equipe, nunca para o autônomo.

A prévia devolve `passaDoLimite` a todos. `limit` e `over` só vêm para quem tem `dinheiro` e cuida da empresa toda.

Ela também devolve `people` (valor das pessoas), `taxa` (porcentagem), `fee`, `total` e `resting`: quantas pessoas conhecidas estão no limite de missões seguidas nesta unidade. Elas não entram em `fits`.

Cada missão traz `taxa` e `opensOn`, o dia em que as pessoas passam a ver e reservar. Publicar antes desse dia é permitido.

Resposta: `{ "ids": ["..."], "batch": "..." }`. Valor da hora, endereço, autor e código são do servidor: o que a tela mandar é ignorado. Início de meia em meia hora, de 1 a 8 horas, até 20 lugares, dias até o fim do segundo mês à frente.

Com a fatura desligada, toda empresa paga antes: o total, com a taxa, sai do saldo ao publicar. Lugar retirado, lugar não ocupado, cancelamento, falta, entrada negada e horas não trabalhadas voltam, também com a taxa.

A lista traz `itens`, `proximo`, `total`, `numeros` (vagas, reservas e valor de toda a lista), `conferir` e `meses`.

## Equipe da missão (`/:id/pessoas/:pessoa/...`)

| Rota | Corpo |
|---|---|
| `POST horas/confirmar` | |
| `POST /:id/horas/confirmar` | `{ "pessoas": ["id"] }`, tudo ou nada |
| `POST horas/informar` | `{ "from": "14:00", "to": "18:00", "outDay"? }` |
| `POST horas/propor` | `{ "from", "to", "text", "outDay"? }`. Nunca além do combinado |
| `POST horarios/aceitar` | |
| `POST` e `DELETE falta` | Suspende conforme `SUSPENSAO_DIAS`, na versão em que a pessoa reservou. A loja desfaz em até `FALTA_DESFAZER_H` (48 h) depois de marcar, na versão da reserva; a pessoa vem com `undoUntil`. Depois, `prazo-desfazer` |
| `POST entrada` e `POST saida` | |
| `POST extra` | `{ "hours": 1.5 }`, até o máximo da regra da missão (`extra-demais`). Se bate com outra missão ou com um curso presencial da pessoa: `sem-disponibilidade`, igual nos dois casos, sem dizer o motivo |
| `POST negada/resposta` | `{ "ok": true }` |
| `POST avaliacao` | `{ "stars": 5, "text": "" }`. Até 3 estrelas, o texto é obrigatório |

Todas devolvem a missão atualizada.

**Desfazer falta** (`desfazer-falta.service.js`) reverte tudo em uma transação: situação, saldo com a taxa, suspensão, contagem de faltas e pontuação. Se ela era a primeira de duas, a suspensão da segunda encurta. Fica na auditoria com quem desfez. As reservas que caíram não voltam sozinhas: a pessoa recebe a lista e reserva de novo, se houver lugar. A equipe usa `desfazerFaltaPelaEquipe(conta, participacaoId, { motivo }, ip)`: sem prazo, motivo de 10 letras ou mais.

Quem excluiu a conta continua nas missões como "Conta excluída", sem foto e com `gone: true`: não recebe nota, favorito nem bloqueio.

O check-in feito sem internet vai para conferência antes de a pessoa sair. Aceitar ou mudar o horário só depois da hora de saída informada (`nao-terminou`).

## Valor da hora e regras por função
Quem decide o valor é a regra `VALOR_HORA_TIPO`, geral ou da função:

| Tipo | O que vale | `pay` |
|---|---|---|
| `fixo` (padrão) | A tabela da função. `rate` é ignorado | `min` e `max` nulos |
| `minimo` | A tabela é o piso. A empresa pode pagar mais, até o teto | `min` é o valor da tabela |
| `sugerido` | A empresa escolhe, entre `VALOR_HORA_PISO` e `VALOR_HORA_TETO` | `min` e `max` das regras |

- `POST /previa` e `POST /` aceitam `rate`, em reais, com até duas casas, **antes do adicional**. Sem ele, vale a tabela. O adicional soma por cima e não conta para o teto.
- A prévia devolve `pay: { rate, kind, table, min, max }` e, se o valor não serve, `errors.valor`.
- Valor fora do que a regra permite: `valor-da-hora` (422), `campo: "rate"`, com `pay`. Regra trocada com a tela aberta: `regra-mudou` (409), também com `pay`.
- A missão guarda `valor_base_centavos` e a versão. Mudar lugares ou recado usa os dela. Só a empresa recebe `baseRate` e `rateKind`.
- Modelo e "Repetir a última" trazem `pay` com `was`, `changed` e `note`: o valor daquela vez e o aviso, se mudou.

Cada função pode ter regra própria. Quem lê regra com uma missão em mãos usa `daFuncao(valores, funcao)` ou `regrasDe(versao, funcao)`; em SQL, `regraSql(regra, coluna, colunaDaFuncao)`. `test/unidade/regra-por-funcao.test.js` reprova a leitura direta.

## Missão que passa de 24 horas
Com a hora extra, "08:00 às 09:00" pode ser 1 ou 25 horas. Só nesse caso a resposta é `dia-da-saida` (422), `campo: "outDay"`. `horas/informar`, `horas/propor`, `POST /missoes/:id/horarios` e a decisão da equipe aceitam `outDay: "2026-12-26"`. O `issue` e a `offer` devolvem o dia quando a missão pode chegar a 24 horas.

## Modelos (`/api/v1/empresa/modelos`)

`GET`, `POST` e `DELETE /:id`. Guardar o mesmo de novo devolve o que já existe. Até 100. O `GET` traz também `ultima`: a última missão publicada no alcance de quem usa, no formato do modelo, ou `null`.

## Pessoas (`/api/v1/empresa`)

| Rota | Para quê |
|---|---|
| `GET /pessoas?tipo=&busca=` | `favoritos`, `vieram` ou `bloqueados`. Cada pessoa com `rating`, `done`, `presence` e `trainings`, iguais aos do perfil |
| `GET /pessoas/:id` | Perfil de quem reservou ou trabalhou aqui, sem dado pessoal |
| `PUT` e `DELETE /favoritos/:id` | Quem publica |
| `PUT` e `DELETE /bloqueados/:id` | Só o dono. Tira dos favoritos; reservas feitas continuam |

## Equipe do Ponto União (`/api/v1/equipe/missoes`)

| Rota | Decisão |
|---|---|
| `GET /horas`, `POST /horas/:id/decisao` | `pessoa`, `loja` ou `outro` (com `from` e `to`) |
| `GET /negadas`, `POST /negadas/:id/decisao` | `certa` ou `falta` |
| `GET /suspensoes`, `POST /suspensoes/:id/decisao` | `aceitar` ou `negar` |
| `GET /casos/:id` | A missão, a pessoa e cada mudança |

Toda decisão leva `motivo` (10 letras ou mais), fica na auditoria e avisa a pessoa e a loja. Justificativa aceita tira a falta e não conta como cancelamento.

## Empresa em verificação

A equipe suspeitou de um documento da empresa. O alerta guarda `empresa_id`, e a trava vale para todos os gestores e unidades, na regra (`FRAUDE_BLOQUEIA_EMPRESA`) de quando foi marcado.

- **Trava** publicar e aumentar lugares, com 422 `conta-em-verificacao`. Na prévia, `errors.conta`. Na base, `settings.verificacao`.
- **Não trava** missão no ar, reserva, entrada, saída, horas, hora extra, pagamento, recarga, cancelamento nem suporte.
- A conferência é `exigirEmpresaVerificada`, dentro da transação e com a unidade travada. Quem marca trava a empresa e depois as unidades: espera quem já publicava, e ninguém publica depois do alerta.
- Bloqueada também: vale o texto do bloqueio (403 `empresa-bloqueada`). Soltar um não solta o outro, e o aviso só promete publicar quando nada mais segura.
- Limpar um alerta não solta se houver outro. O encerramento espera, com a pendência `verificacao`.
- Nenhuma resposta, aviso, e-mail ou cópia dos dados diz "fraude".

## Procurador sem procuração

Quem abriu a conta com procuração (`gestores.vinculo = 'procurador'`) só publica e só aumenta lugares com ela aprovada. Sócio e vínculo vazio não dependem dela.

- **Convidado:** também espera, se a empresa teve procurador e não tem sócio validado. Validado é o sócio que está na empresa, com a conta em uso e o contrato social aprovado. O procurador que saiu ainda conta: ele não se livra da regra tirando a si mesmo. O texto diz que a empresa precisa enviar a procuração.
- **Vale:** aprovada pela equipe, também a que foi aprovada junto com o cadastro. **Não vale:** faltando, em análise, recusada, pedida de novo (é assim que a equipe trata a vencida) ou com alerta.
- **Trava** com 422 `sem-procuracao`, `doc` e `estado`: `falta`, `analise` ou `suporte`. O texto diz o que fazer. Na prévia, `errors.conta`. Na base, `settings.semProcuracao`: `{ estado, texto }` ou nulo, para a pessoa que entrou.
- **Continua:** missões no ar, presença, horas, recarga, cancelar, menos lugares e suporte.
- Regra `PROCURADOR_PRECISA_PROCURACAO`, a de agora. A conferência é `exigirProcuracao`, logo depois de `exigirEmpresaVerificada`, com a unidade travada.
- Contam as procurações de todos os gestores: tirar o papel de quem enviou a última não faz a de antes voltar a valer.

## Erros comuns

`empresa-bloqueada`, `empresa-encerrando`, `sem-permissao` (403) · `nao-existe` (404) · `chave-repetida`, `regra-mudou`, `valor-diferente` (409) · `conta-em-verificacao`, `sem-procuracao`, `saldo-insuficiente`, `valor-da-hora`, `horario`, `dia-da-saida`, `vagas`, `ja-comecou`, `missao-cancelada`, `situacao`, `nao-comecou`, `atraso-avisado`, `nao-terminou`, `fora-da-hora`, `extra-pedida`, `extra-demais`, `sem-disponibilidade`, `prazo-desfazer`, `ja-avaliou`, `bloqueada`, `codigo-encerrado`, `ja-decidido`, `missao-aberta`, `conta-excluida`, `modelos-demais` (422).

## Números do Início

`GET /api/v1/empresa/base` traz `numeros.porUnidade`: `{ [idUnidade]: { seats, taken, people, hours, rating, missoes, abertas, gastoMes } }`, para o filtro por unidade. `gastoMes` vem `null` para quem não cuida do dinheiro.

Contam tudo, também o que a base não traz (ela só leva 60 dias para trás e 14 para a frente):

- `missoes`: todas, menos as canceladas. `abertas`: as que ainda não acabaram. Vêm no total e em cada unidade.
- `registros` (`horarios`, `avaliacoes`, `publicadas`): só no total. São as contagens de Documentos, em Meus dados. O gerente também recebe.

Em `missions[].people` da base e do detalhe, `ruleVersion` é a versão das regras de cada reserva: "suspensa por tantos dias" usa a da época.

Em `settings` da base: `ultima` é a última missão publicada, para "Repetir a última" (`null` se não houve). `unidadesAntigas` (`[{ id, nome }]`) são as removidas, para a missão, o extrato e a fatura de antes continuarem com o nome. Quem cuida de uma unidade não recebe as das outras.
