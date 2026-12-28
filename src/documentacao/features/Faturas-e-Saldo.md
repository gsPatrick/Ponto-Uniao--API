# Faturas, saldo e aviso do banco

Endereço: `/api/v1/empresa`. Só o Responsável e o Financeiro. Quem cuida de uma unidade vê o saldo, os estornos e as faturas separadas dela; a fatura da empresa inteira é de quem cuida de todas.

A empresa desativada lê tudo e paga o que deve (`cobranca` e `informada`). Contestar e pôr saldo respondem 403 `conta-desativada`. Pagar não reativa a conta.

## Faturas

| Rota | Para quê |
|---|---|
| `GET /faturas?situacao=&ano=&itens=sim&limite=&cursor=` | Lista, `aberto`, `atual` (o mês que corre), `gastoMes` e `gastoPorMes` (12 meses) |
| `GET /faturas/:id` | Com as missões |
| `GET /faturas/:id/papel` e `/recibo` | `{ fatura, empresa, papel }`: os dados que `billPaper` e `receiptPaper` do front desenham |
| `GET /faturas.csv` (`?id=` para uma) e `/gastos.csv?mes=&unidade=` | Planilhas |
| `GET /gastos?mes=&unidade=&limite=&cursor=` | A aba Gastos. `soma` (`pay`, `fee`, `total`, `hours`, `open`), `booked` (o reservado, só no mês que corre), `porUnidade`, `porFuncao`, `meses` e as missões em `itens`. Sem `mes`, o mês de hoje |
| `POST /faturas/:id/cobranca` | `{ "metodo": "pix" }` ou `"boleto"`. Repetir devolve o mesmo código enquanto ele vale |
| `GET /cobrancas/:id` | Situação, para a tela mudar quando o pagamento chegar. Traz `por`, `criadaEm`, `informadaEm` e `informadaPor` |
| `PUT`, `DELETE /cobrancas/:id/informada` | "Já paguei" e "ainda não paguei". Só boleto. Não dá baixa: avisa os outros gestores e impede gerar outro código por 5 dias (409 `pagamento-informado`) |
| `GET`, `POST /contestacoes`, `DELETE /contestacoes/:id` | `{ "bill": "id", "item": "id", "motivo": "Horas a mais" }` |

- Fecha no dia 1 com as horas confirmadas até o fim do mês. Confirmou depois, entra na próxima. Paga com saldo não entra.
- `separar` ligado: uma fatura por unidade.
- Contestação aceita vira crédito: na fatura aberta, na hora (o código antigo é cancelado); na paga, na próxima fatura, ou no saldo se a empresa paga antes.

## Saldo

| Rota | Para quê |
|---|---|
| `GET /saldo?unidade=&tipo=` · `GET /saldo.csv` | `wallet`, `units`, `soma` e os movimentos em `itens` |
| `POST /saldo/recargas` | `{ "unit": "id", "value": 200 }`, sem centavos. Mínimo, máximo e validade vêm das regras |
| `GET`, `DELETE /saldo/recargas/:id` | Ver uma recarga; cancelar a que ninguém informou como paga |
| `PUT`, `DELETE /saldo/recargas/:id/informada` | "Já paguei", também depois do prazo ou de uma recusa; e desfazer |
| `POST`, `GET /saldo/recargas/:id/comprovante` | Enviar e abrir o comprovante. Na recarga manual vem antes do "Já paguei", pela regra `RECARGA_COMPROVANTE` |
| `GET /estornos?origem=&unidade=&motivo=` · `GET /estornos.csv` | O que voltou (`saldo`) ou não foi cobrado (`fatura`), por motivo |

**A recarga é manual.** O saldo só sobe quando a equipe confirma, e entra o valor que chegou. `recargas`, em `GET /saldo` e na base, traz as abertas e as dos últimos 30 dias, com `fase`: `aguardando`, `conferencia`, `confirmada`, `diferente`, `recusada` (com `motivo`), `vencida` ou `cancelada`. Em `conferencia` ela não vence.

**Comprovante.** Com `RECARGA_COMPROVANTE` ligada (o padrão), `PUT /informada` sem arquivo responde 422 `falta-comprovante`. Vale a versão da regra de quando a recarga foi pedida. Cada recarga traz `automatica` (a Efí confirma sozinha, sem comprovante) e `pedeComprovante`.

**Regra gravada.** Cada recarga guarda `regra_versao`, o mínimo, a validade e os dados para pagar (`pix`) do momento do pedido. Sem dados cadastrados, `pix` é nulo e a empresa combina o pagamento com o Ponto União.

**Taxa.** Um lançamento só, com o total. `people` e `fee`, em cada item do saldo e dos estornos, abrem o valor. A taxa é a da missão, nunca a de hoje.

**Saldo ou fatura.** `FATURA_LIGADA` decide só a missão nova. Cada missão guarda `pagaAntes`, e as tarefas de fatura cobram as que nasceram com fatura.

Para a equipe (services, sem rota própria aqui): `confirmarRecarga`, `recusarRecarga`, `listarRecargas` e `abrirComprovante`, em `recarga-conferir.service.js`; `adicionarSaldo` e `corrigirSaldo`, em `saldo-equipe.service.js`. Repetir não dobra. Corrigir abaixo do reservado responde 409 `sem-fundo` com `falta`, e só passa com `mesmoAssim`.

## Aviso do banco (`POST /api/v1/pagamentos/aviso`)

Rota pública. O cabeçalho `X-Assinatura` leva o HMAC-SHA256 do corpo. Sem assinatura certa, 401.

```json
{ "tipo": "cobranca", "id": "cob-...", "situacao": "paga", "centavos": 8000, "em": "2026-12-24T12:00:00Z" }
```

| Chegou | O que acontece |
|---|---|
| Repetido ou fora de ordem | Nada muda |
| Valor diferente | Não dá baixa. Vai para `GET /api/v1/equipe/dinheiro/problemas` |
| De um código já vencido ou cancelado | Vale: o dinheiro entrou |
| De uma fatura já paga | A cobrança fica paga e a equipe é avisada para devolver |

**Não há banco contratado.** O modo `simulado` nunca move dinheiro, o código diz "DEMONSTRACAO SEM VALOR" e ele é recusado em produção. Fora de produção, a equipe confirma uma cobrança em `POST /api/v1/pagamentos/simular/cobrancas/:id`.

## Tarefas

| Serviço | Quando | O que faz |
|---|---|---|
| `fecharRepasses()` | Sexta | Um Pix por pessoa |
| `fecharFaturas()` | Dia 1 | Fecha o mês |
| `avisarVencimentos()` | Todo dia | 3 dias antes, no dia e depois de vencer |
| `bloquearAtrasadas()` | Todo dia | Bloqueia com mais de 5 dias de atraso |
| `conferirPendentes()` | 5 minutos | Pergunta ao banco o que ficou sem resposta |

Todas podem rodar duas vezes. Bloqueada, a empresa só não publica: continua pagando e baixando papéis. Pagou a última vencida, volta sozinha, se o bloqueio foi por dívida (veja "Conta bloqueada").

## Equipe (`/api/v1/equipe/dinheiro`)

`GET /recargas?fase=&busca=` · `GET /recargas/:id/comprovante` · `POST /recargas/:id/confirmar` (`recebido`, se veio outro valor) · `POST /recargas/:id/recusar` (`motivo`).
`POST /unidades/:unidade/saldo` e `POST /movimentos/:id/corrigir` pedem `Idempotency-Key`. A empresa lê `motivo`; `nota` é só da equipe. Corrigir o que a loja já gastou responde 409 `sem-fundo` com `falta`; com `mesmoAssim: true`, segue e a loja fica devendo.
O aviso de empresa bloqueada usa o texto de `textoBloqueio`.

`GET /faturas?situacao=&empresa=` · `POST /faturas/:id/confirmar` · `POST /faturas/:id/recusar` (`motivo`) · `PUT /faturas/:id/nota-fiscal` · `POST /empresas/:id/bloqueio` (`{ "bloquear": false, "motivo" }` dá 7 dias antes de bloquear de novo; a resposta traz `origem`) · `GET /problemas`.

Erros: `ja-paga`, `ja-contestada`, `pagamento-informado`, `cobranca-encerrada` (409) · `nao-paga`, `credito-alto`, `ja-respondida`, `so-boleto` (422) · `fora-do-ar` (502) · `sem-permissao` (403).

## PDF

| Rota | Para quê |
|---|---|
| `GET /api/v1/empresa/faturas/:id.pdf` | A fatura, com uma linha por missão |
| `GET /api/v1/empresa/faturas/:id/recibo.pdf` | O comprovante. Antes de paga: 422 `nao-paga` |

Só para quem cuida do dinheiro, e cada um vê as faturas do seu alcance. O desenho está em `utils/papel-pdf.js`. O PDF não é nota fiscal. Emoji e letras fora do alfabeto latino são retirados.

## Conta bloqueada

`empresas.bloqueio_origem` diz quem bloqueou, e chega à tela como `contaOrigem`. Nulo conta como `equipe`.

| Origem | Quem põe | Como sai |
|---|---|---|
| `divida` | `bloquearAtrasadas()` | Ao pagar a última vencida, ou com o crédito que zera a fatura (`liberarSePagou`), ou pela equipe |
| `equipe` | `POST /empresas/:id/bloqueio` | Só pela equipe. Pagar não solta |

A equipe pode bloquear por cima da dívida: a origem passa a ser `equipe`, e a auditoria guarda `antes`. Já bloqueada pela equipe: 409 `situacao`. Liberar pede motivo.

Desativar guarda o bloqueio (`bloqueio_origem` e `bloqueio_motivo`), e reativar devolve: `faturas/bloqueio-guardado.service.js`. O da equipe volta sempre; o de dívida é conferido na hora, com a empresa travada, e não volta se tudo foi pago.

`textoBloqueio(empresa)`, em `faturas/bloqueio-texto.service.js`, dá `{ divida, vencida, texto, caminho }` para publicar, prévia, encerramento e painel. Por dívida e com fatura vencida, diz para pagar, seja qual for o modo. Pela equipe, diz o motivo e leva ao suporte; a fatura vencida é citada à parte, sem prometer que pagar libera. Os textos são da chave `bloqueio` do painel, e a empresa lê os do dia em que o bloqueio nasceu (`empresas.bloqueio_versao`), também depois de desativar e reativar. Frase que acusa não sai. `GET /empresa` traz tudo em `contaBloqueio`.

## Quem assina o papel
`papel` traz `{ titulo, observacao, rodape, contato, emissor: { razao, cnpj, endereco }, nomeDaTaxa }`. Tudo vem do painel (`empresa`, `contatos` e `papeis`), e o que está vazio não aparece. Quem monta é `conteudo/emissor.service.js`.
- **A fatura** usa a versão de quando fechou. `faturas.pagador` guarda como a empresa e as unidades se chamavam. **O comprovante** usa a versão do dia do pagamento.
- **As planilhas** são tiradas na hora: a coluna da taxa tem o nome de agora.
- **O Pix e o informe do trabalhador** também trazem `papel`, sem `nomeDaTaxa`.
- Trocar `papeis` pede senha: uma observação na fatura poderia mandar pagar em outra conta.
