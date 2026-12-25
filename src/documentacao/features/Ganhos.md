# Ganhos, Pix e gastos do autônomo

Endereço: `/api/v1/autonomo`. Só conta de autônomo. Toda rota que grava aceita `Idempotency-Key`, menos `PUT /pix`.

## Como o dinheiro anda

1. A loja confirma as horas: nasce um **ganho**, uma vez por pessoa e missão.
2. Toda sexta, `fecharRepasses()` junta os ganhos livres em um Pix por pessoa. Quem não quer esperar antecipa.
3. O Pix é gravado como `enviando`, com id nosso, **antes** de chamar o banco. Se cair no meio, `conferirPendentes()` pergunta ao banco e só reenvia o que ele nunca recebeu, com o mesmo id.
4. `pago`: avisa e manda o comprovante por e-mail (se a pessoa não desligou). `falhou`: os ganhos voltam para o próximo Pix.

| Ganho | Entra no Pix? |
|---|---|
| Horas por confirmar ou em análise | Não. Aparece em `waiting` |
| Confirmado | Sim. `ready` |
| Retido pela equipe | Não, até ser liberado. `held` |

`GET /autonomo/base` já traz `next`, `paid`, `advances`, `holds`, `descontados` (retido que terminou em desconto, com `discount`) e `falhou` (o último Pix, se ele voltou, com `motivo`; os valores já estão em `next`). Cada item de missão traz `hours` e `bonus`: a missão antiga já não está na lista da tela.

## Rotas

| Rota | Para quê |
|---|---|
| `GET /ganhos` | Resumo: `next`, `items`, `ready`, `waiting`, `held`, `advanced`, `planned`, `booked`, `received`, `holds`, `descontados`, `falhou` |
| `GET /ganhos/extrato?tipo=&mes=&ano=&busca=&limite=&cursor=` | Todos os Pix. `tipo`: `tudo`, `repasse`, `antes`. A busca ignora acento |
| `GET /ganhos/extrato.csv` | Os mesmos filtros, ou `?id=` de um Pix só |
| `GET /ganhos/pix/:id` | Um Pix, para o comprovante |
| `GET /ganhos/analise?periodo=` | `mes`, `anterior` ou `tudo`: funções, dias, lojas e semanas (vazias inclusive) |
| `GET /ganhos/informe?ano=` | Recebido por mês |
| `GET /antecipacoes/previa?missoes=id,id` | Valor, taxa e líquido antes de confirmar |
| `POST /antecipacoes` | `{ "missoes": ["id"] }`. Nunca o valor |
| `GET`, `POST /contestacoes`, `DELETE /contestacoes/:id` | Valor já pago que veio errado |
| `POST /retidos/:id/contestar` | `{ "text": "..." }`, de 10 a 400 letras. Aceita `X-Feito-Em` |
| `GET`, `POST /gastos`, `PATCH`, `DELETE /gastos/:id` | Gastos, quanto guarda e quanto sobra |
| `GET`, `PUT /pix` | Chave Pix |

```json
{ "mission": "id", "pix": "id", "motivo": "Horas a menos", "texto": "Faltou uma hora" }
{ "tipo": "Transporte", "valor": 8.5, "data": "2026-12-24", "nota": "ônibus" }
{ "tipo": "email", "chave": "ana@exemplo.com", "senha": "..." }
```

Na chave Pix, `tipo` é opcional: a API descobre. Chave CPF só vale se for o CPF da conta. A resposta vem escondida (`an•••@exemplo.com`). A troca avisa por e-mail e no sino.

## Equipe (`/api/v1/equipe/dinheiro`)

| Rota | Para quê |
|---|---|
| `GET /repasses?situacao=` · `POST /repasses/:id/reenviar` | Pix que falhou |
| `GET /ganhos?conta=` · `POST /ganhos/:id/reter` | Segurar um valor, com motivo |
| `GET /retidos` · `POST /retidos/:id/liberar` ou `/descontar` | Terminar a análise |
| `GET /contestacoes?tipo=ganho` ou `fatura` · `POST /contestacoes/:id/decisao` | `aceitar` (com `credito`) ou `negar`, sempre com `resposta` |

Crédito de ganho sai em um Pix próprio, na hora; na tela ele vem com `credito: true`, no Pix e no item. Tudo fica na auditoria.

## Erros comuns

`nao-confirmada`, `retida`, `sem-chave`, `ainda-nao-pago`, `chave-de-outro`, `senha-incorreta` (422) · `ja-paga`, `ja-contestado` (409) · `chave-invalida` (400) · `pix-falhou` (502, e o valor já voltou).
