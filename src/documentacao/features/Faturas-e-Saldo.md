# Faturas, saldo e aviso do banco

Endereço: `/api/v1/empresa`. Só o Responsável e o Financeiro. Quem cuida de uma unidade vê o saldo, os estornos e as faturas separadas dela; a fatura da empresa inteira é de quem cuida de todas.

## Faturas

| Rota | Para quê |
|---|---|
| `GET /faturas?situacao=&ano=&itens=sim&limite=&cursor=` | Lista, `aberto`, `atual` (o mês que corre), `gastoMes` e `gastoPorMes` (12 meses) |
| `GET /faturas/:id` | Com as missões |
| `GET /faturas/:id/papel` e `/recibo` | `{ fatura, empresa }`: os dados que `billPaper` e `receiptPaper` do front desenham. **Ainda não há PDF** |
| `GET /faturas.csv` (`?id=` para uma) e `/gastos.csv?mes=&unidade=` | Planilhas |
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
| `POST /saldo/recargas` | `{ "unit": "id", "value": 200, "method": "Pix" }`, de 50 a 1.000.000, sem centavos |
| `GET /estornos?origem=&unidade=&motivo=` · `GET /estornos.csv` | O que voltou (`saldo`) ou não foi cobrado (`fatura`), por motivo |

O saldo só muda quando o banco avisa. `recargas`, em `GET /saldo` e na base, traz os códigos à espera de pagamento e os que venceram há até 7 dias.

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

Todas podem rodar duas vezes. Bloqueada, a empresa só não publica: continua pagando e baixando papéis. Pagou a última vencida, volta sozinha.

## Equipe (`/api/v1/equipe/dinheiro`)

`GET /faturas?situacao=&empresa=` · `PUT /faturas/:id/nota-fiscal` · `POST /empresas/:id/bloqueio` (`{ "bloquear": false }` dá 7 dias antes de bloquear de novo) · `GET /problemas`.

Erros: `ja-paga`, `ja-contestada`, `pagamento-informado`, `cobranca-encerrada` (409) · `nao-paga`, `credito-alto`, `ja-respondida`, `so-boleto` (422) · `fora-do-ar` (502) · `sem-permissao` (403).

## PDF

| Rota | Para quê |
|---|---|
| `GET /api/v1/empresa/faturas/:id.pdf` | A fatura, com uma linha por missão |
| `GET /api/v1/empresa/faturas/:id/recibo.pdf` | O comprovante. Antes de paga: 422 `nao-paga` |

Só para quem cuida do dinheiro, e cada um vê as faturas do seu alcance. O desenho está em `utils/papel-pdf.js`. O PDF não é nota fiscal. Emoji e letras fora do alfabeto latino são retirados.
