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
| `GET /` | `aba` (`proximas`, `conferir`, `encerradas`), `unidade`, `funcao`, `dia`, `mes`, `busca`, `comVaga`, `limite` e `cursor`, ou `pagina` para abrir uma página pelo número |
| `GET /api/v1/empresa/missoes.csv` | Planilha de Encerradas, 18 colunas, com os mesmos filtros |
| `POST /previa` | Valor, saldo, limite do mês, missão igual e quantas pessoas conhecidas atendem. Não grava |
| `POST /` | Publica um ou vários dias. Tudo ou nada |
| `GET /dias` | `{ dias }`: os dias, de hoje em diante, que já têm missão. `unidade` é opcional. São os pontos do calendário de Publicar |
| `GET /:id` | Detalhe |
| `GET /:id/codigo` | O código, que também é o conteúdo do QR Code |
| `PATCH /:id` | `seats` e `notes`, antes de começar |
| `DELETE /:id` | Cancela. A missão fica guardada |

```json
{ "roleId": "caixa", "unit": "id-da-unidade", "days": ["2026-12-28"], "start": 14, "hours": 4, "seats": 2, "bonus": 10, "notes": "", "perks": ["lanche"], "needs": { "rating": 4.5, "trainings": ["caixa"], "seal": "" } }
```

`total` é opcional: é o valor que a tela mostrou, em reais. Se o preço da função mudou nesse meio tempo, a resposta é `valor-diferente` (409), com o `total` e o `rate` novos, e nada é publicado.

Resposta: `{ "ids": ["..."], "batch": "..." }`. Valor da hora, endereço, autor e código são do servidor: o que a tela mandar é ignorado. Início de meia em meia hora, de 1 a 8 horas, até 20 vagas, dias até o fim do segundo mês à frente.

Empresa que paga antes: o total sai do saldo ao publicar. Vaga retirada, cancelamento, falta, entrada negada e horas não trabalhadas voltam.

A lista traz `itens`, `proximo`, `total`, `numeros` (vagas, reservas e valor de toda a lista), `conferir` e `meses`.

## Equipe da missão (`/:id/pessoas/:pessoa/...`)

| Rota | Corpo |
|---|---|
| `POST horas/confirmar` | |
| `POST /:id/horas/confirmar` | `{ "pessoas": ["id"] }`, tudo ou nada |
| `POST horas/informar` | `{ "from": "14:00", "to": "18:00" }` |
| `POST horas/propor` | `{ "from", "to", "text" }`. Nunca além do combinado |
| `POST horarios/aceitar` | |
| `POST` e `DELETE falta` | Suspende por 3, 7 ou 15 dias; desfazer reverte |
| `POST entrada` e `POST saida` | |
| `POST extra` | `{ "hours": 1.5 }`, até 2 |
| `POST negada/resposta` | `{ "ok": true }` |
| `POST avaliacao` | `{ "stars": 5, "text": "" }`. Até 3 estrelas, o texto é obrigatório |

Todas devolvem a missão atualizada.

Quem excluiu a conta continua nas missões como "Conta excluída", sem foto e com `gone: true`: não recebe nota, favorito nem bloqueio.

O check-in feito sem internet vai para conferência antes de a pessoa sair. Aceitar ou mudar o horário só depois da hora de saída informada (`nao-terminou`).

## Modelos (`/api/v1/empresa/modelos`)

`GET`, `POST` e `DELETE /:id`. Guardar o mesmo de novo devolve o que já existe. Até 100. O `GET` traz também `ultima`: a última missão publicada no alcance de quem usa, no formato do modelo, ou `null`.

## Pessoas (`/api/v1/empresa`)

| Rota | Para quê |
|---|---|
| `GET /pessoas?tipo=&busca=` | `favoritos`, `vieram` ou `bloqueados` |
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

## Erros comuns

`empresa-bloqueada`, `empresa-encerrando`, `sem-permissao` (403) · `nao-existe` (404) · `chave-repetida`, `valor-diferente` (409) · `saldo-insuficiente`, `horario`, `vagas`, `ja-comecou`, `missao-cancelada`, `situacao`, `nao-comecou`, `atraso-avisado`, `nao-terminou`, `fora-da-hora`, `extra-pedida`, `ja-avaliou`, `bloqueada`, `codigo-encerrado`, `ja-decidido`, `missao-aberta`, `conta-excluida`, `modelos-demais` (422).

## Números do Início

`GET /api/v1/empresa/base` traz `numeros.porUnidade`: `{ [idUnidade]: { seats, taken, people, hours, rating, gastoMes } }`, para o filtro por unidade. `gastoMes` vem `null` para quem não cuida do dinheiro.
