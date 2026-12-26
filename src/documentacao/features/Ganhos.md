# Ganhos, Pix e gastos do autônomo

Endereço: `/api/v1/autonomo`. Só conta de autônomo. A conta desativada lê tudo, porque ainda tem o que receber, mas não grava (403 `conta-desativada`). Toda rota que grava aceita `Idempotency-Key`, menos `PUT /pix`.

## Como o dinheiro anda

1. A loja confirma as horas: nasce um **ganho**, uma vez por pessoa e missão. Ele grava a versão da regra e o dia do repasse (`repassePrevisto`). Trocar o dia no painel não muda esse dia; só vale para o que for confirmado depois.
2. Todo dia às 6h, `fecharRepasses()` junta em um Pix por pessoa os ganhos com o dia previsto até hoje. O que não pôde sair (retido, sem chave) passa para o próximo repasse. Quem não quer esperar antecipa.
3. O Pix é gravado como `enviando`, com id nosso, **antes** de chamar o banco. Se cair no meio, `conferirPendentes()` pergunta ao banco e só reenvia o que ele nunca recebeu, com o mesmo id.
   Com o provedor `manual`, quem manda é a equipe: o Pix fica `enviando` até `marcarPixFeito()` ou `marcarPixDevolvido()` (`pagamentos/pix-manual.service.js`). Marcar duas vezes não paga nem avisa duas vezes.
4. `pago`: avisa e manda o comprovante por e-mail (se a pessoa não desligou). `falhou`: os ganhos voltam para o próximo Pix, e a pessoa vê o motivo e confere a chave.

| Ganho | Entra no Pix? |
|---|---|
| Horas por confirmar ou em análise | Não. Aparece em `waiting` |
| Confirmado | Sim. `ready` |
| Retido pela equipe | Não, até ser liberado. `held` |

`GET /autonomo/base` já traz `next`, `paid`, `advances`, `holds`, `descontados` (retido que terminou em desconto, com `discount`) e `falhou` (o último Pix, se ele voltou, com `motivo`; os valores já estão em `next`). Cada item de missão traz `hours` e `bonus`: a missão antiga já não está na lista da tela.

## Pix em feriado

O dia do repasse que cai em feriado nacional, Carnaval ou Corpus Christi segue a regra `REPASSE_FERIADO`: `depois` (próximo dia útil, no início), `antes` (dia útil anterior; se já passou, vai para a semana seguinte) ou `manter`. A conta está em `utils/calendario.js`, no banco (`repasse_depois_de`) e no front (`lib/advance.js`). O dia fica gravado no ganho: trocar a regra não muda o que já foi prometido.

## Antecipar

A pessoa escolhe missões inteiras. A taxa é uma porcentagem (`TAXA_ANTECIPACAO_PCT`, 2 no início), arredondada **uma vez** sobre o total, em centavos. O prazo é o próximo dia útil (`ANTECIPACAO_DIAS_UTEIS`), às 22h (`ANTECIPACAO_ATE_H`), pulando fim de semana e feriado nacional. O Pix guarda versão da regra, porcentagem, taxa e prazo do pedido, e nunca é refeito.

A prévia devolve `total`, `pct`, `fee`, `net`, `ate`, `pix` e `next`. O prazo vem também em `until`, igual a `ate`, na prévia e em cada Pix antecipado. Mande o que a pessoa viu no pedido, em `visto: { fee, ate }`: se a regra mudou no meio, a resposta é 409 `regra-mudou`, com `novos`, e nada é gravado. Mostre os valores novos e peça a confirmação de novo.

`next` traz `date`, `total` e `later: [{ date, total }]`, porque depois de uma troca do dia pode haver valores em dias diferentes. Cada item traz `repasse`, o dia gravado, e `due`, o dia em que cai: é `repasse`, ou hoje, se ele já passou.

## Rotas

| Rota | Para quê |
|---|---|
| `GET /ganhos` | Resumo: `next`, `items`, `ready`, `waiting`, `held`, `advanced`, `planned`, `booked`, `received`, `sending`, `holds`, `descontados`, `falhou` |
| `GET /ganhos/extrato?tipo=&mes=&ano=&busca=&limite=&cursor=` | Todos os Pix. `tipo`: `tudo`, `repasse`, `antes`. A busca ignora acento |
| `GET /ganhos/extrato.csv` | Os mesmos filtros, ou `?id=` de um Pix só |
| `GET /ganhos/pix/:id` | Um Pix, para o comprovante. `date` é o dia do repasse; `paidOn`, o dia em que caiu, em Brasília. `paidOn` só vem no Pix pago, e é ele que diz o mês. Vale para todo Pix que a pessoa vê |
| `GET /ganhos/analise?periodo=` | `mes`, `anterior` ou `tudo`: funções, dias, lojas e semanas (vazias inclusive) |
| `GET /ganhos/informe?ano=` | Recebido por mês |
| `GET /antecipacoes/previa?missoes=id,id` | Valor, taxa e líquido antes de confirmar |
| `POST /antecipacoes` | `{ "missoes": ["id"], "visto": { "fee": 1.6, "ate": "2026-12-28T22:00" } }`. O valor é sempre o do banco |
| `GET`, `POST /contestacoes`, `DELETE /contestacoes/:id` | Valor já pago que veio errado |
| `POST /retidos/:id/contestar` | `{ "text": "..." }`, de 10 letras até `limites.contestacaoDoGanho`. Aceita `X-Feito-Em` |
| `GET`, `POST /gastos`, `PATCH`, `DELETE /gastos/:id` | Gastos, quanto guarda e quanto sobra |
| `GET`, `PUT /pix` | Chave Pix |

**Recebido e a caminho.** Recebido é só o Pix `pago`. O `enviando` vem à parte, com `{ total, n }`: `sending` no resumo e `aCaminho` nos gastos, na análise e no extrato (no total e em cada mês). O devolvido fica fora dos dois, porque o valor volta para o próximo Pix. No extrato, `total` e `n` contam todos os Pix da lista; `soma` e `missoes`, só o que saiu. A planilha traz só o que saiu, menos com `?id=`. Nas `semanas`, `situacao` diz qual ainda espera o envio.

**Voltou só uma parte.** O Pix fica com o que a pessoa recebeu. O resto entra em `items` do resumo com `id` e `key` próprios, `note: "Voltou de um Pix"` e o mesmo `mission`. Para antecipar, mande sempre `mission`.

O mês de um Pix é o do pagamento, em Brasília: o do dia 31 pago à 0h30 do dia 1º entra no mês novo, e no informe do ano novo. O que ainda não saiu fica no mês do dia dele.

```json
{ "mission": "id", "pix": "id", "motivo": "Horas a menos", "texto": "Faltou uma hora" }
{ "tipo": "Transporte", "valor": 8.5, "data": "2026-12-24", "nota": "ônibus" }
{ "tipo": "email", "chave": "ana@exemplo.com", "senha": "..." }
```

Na chave Pix, `tipo` é opcional: a API descobre. Chave CPF só vale se for o CPF da conta. A resposta vem escondida (`an•••@exemplo.com`). A troca, feita pela pessoa ou pela equipe, avisa por e-mail e no sino, e nenhuma preferência desliga. O Pix que ainda não saiu também vai para a chave nova. Conta desativada não troca sozinha: a equipe usa `conferirChave()` e `gravarChave()`, depois de confirmar a identidade.

## Equipe (`/api/v1/equipe/dinheiro`)

| Rota | Para quê |
|---|---|
| `GET /repasses?situacao=&tipo=&busca=&de=&ate=` | Pix, com `atrasado`, `ate`, `regraVersao` e a chave escondida |
| `GET /repasses/semana` | Quanto falta, quanto já foi e quem está sem chave |
| `GET /repasses.csv` | Planilha para conferir. A chave sai escondida |
| `GET /repasses/:id` · `POST /repasses/:id/chave` | Um Pix. A chave inteira só sai no segundo, e fica na auditoria |
| `POST /repasses/:id/feito` · `POST /repasses/feitos` (`ids`, até 100) | A equipe já pagou. Com alerta de chave trocada, pede `conferido`. Repetir não paga duas vezes; no lote, um que mudou não atrapalha os outros |
| `POST /repasses/:id/devolvido` (`motivo`, `valor` se voltou só uma parte) · `POST /repasses/:id/reenviar` | O banco devolveu; volta para a fila |
| `GET /ganhos?conta=` · `POST /ganhos/:id/reter` | Segurar um valor, com motivo |
| `GET /retidos` · `POST /retidos/:id/liberar` ou `/descontar` | Terminar a análise |
| `GET /contestacoes?tipo=ganho` ou `fatura` · `POST /contestacoes/:id/decisao` | `aceitar` (com `credito`) ou `negar`, sempre com `resposta` |

Crédito de ganho sai em um Pix próprio, na hora; na tela ele vem com `credito: true`, no Pix e no item. Tudo fica na auditoria.

### Chave trocada

O alerta nasce em `pagamentos/chave-alerta.service.js`, e só lá: a lista, o filtro, os contadores e o "feito" usam a mesma conta. A última troca fica em `autonomos` (`pix_trocado_em`, `pix_trocado_por`, `pix_anterior`, esta escondida). `exigirConferencia()` roda com a fila da pessoa travada: a troca feita no mesmo instante é vista. Os formatos estão em [Painel-Rotas](Painel-Rotas.md).

## Erros comuns

`nao-confirmada`, `retida`, `sem-chave`, `ainda-nao-pago`, `chave-de-outro`, `senha-incorreta` (422) · `ja-paga`, `ja-contestado`, `regra-mudou` (409) · equipe: `conferir-chave`, `chave-trocada` (409) · `chave-invalida` (400) · `pix-falhou` (502, e o valor já voltou).
