# Rotas do painel: pedido, resposta e erros

Tudo fica em `/api/v1/equipe`. Os porquês estão em [Painel da equipe](Painel-da-Equipe.md), [Ganhos](Ganhos.md), [Faturas e saldo](Faturas-e-Saldo.md), [Suporte](Suporte.md) e [Regras](Regras.md). Aqui está o formato, para montar a tela.

## Vale para todas

- Só conta do tipo `equipe`: visitante recebe 401, e outra conta, 401 ou 403.
- Listas aceitam `limite` (até 100) e `cursor`, e respondem `{ itens, proximo, total }`. Mande `proximo` em `cursor`; `null` é o fim.
- Dinheiro vai em reais. Data e hora em ISO; `date` é o dia. `start` é a hora em número: 9,5 é 9h30.
- Quem grava aceita `Idempotency-Key`: a mesma chave devolve a mesma resposta. Fora disso: mostrar a chave Pix, publicar regra e desistir de encerrar.
- Tudo o que muda algo fica em `GET /auditoria`, com quem, quando e de qual IP.

Erro: `{ "error": "sem-fundo", "message": "Texto pronto para a tela.", "campo": "valor" }`. `campo` só aparece quando há um campo a corrigir.

| Resposta | Quando |
|---|---|
| 400 `dado-invalido` | Falta algo, texto curto ou fora do limite |
| 404 `nao-existe` | O id não é de ninguém |
| 409 | Outra pessoa mexeu antes. Leia de novo |
| 422 | A regra não deixa agora |

As tabelas abaixo só citam os erros próprios de cada rota.

## Início

### GET /painel
`?de=&ate=`, até um ano; sem datas, 30 dias. Responde `periodo`, `hoje`, `missoes`, `contas`, `dinheiro`, `porDia`, `filas` e `tarefasComFalha`.

### GET /filas
Os contadores, leves para repetir. As de dinheiro trazem `total`; `antecipacoes` traz também o prazo mais perto.
```json
{ "filas": { "recargas": { "quantos": 2, "desde": "2026-12-24T12:00:00Z", "total": 700 }, "antecipacoes": { "quantos": 1, "desde": "...", "total": 78.4, "ate": "2026-12-29T01:00:00Z", "atrasado": false }, "alertas": { "quantos": 1, "desde": "..." } } }
```
Filas: `cadastros`, `revisoes`, `documentos`, `carteiras`, `alertas`, `vinculos`, `turmas`, `horas`, `negadas`, `suspensoes`, `contestacoes`, `avaliacoes`, `retidos`, `suporte`, `lgpd`, `seguro`, `contas`, `recargas`, `pixDaSemana`, `antecipacoes`, `pixComFalha`, `faturasVencidas`, `encerramentos`, `camisetas`, `dicas`.

`pixComAlerta`: Pix à espera com chave trocada. Já contados em `pixDaSemana` e `antecipacoes`.

### GET /auditoria
`?grupo=&quem=&alvo=&de=&ate=&busca=`. Só o que a equipe fez. Grupos: `dinheiro`, `cadastros`, `contas`, `documentos`, `suspeitas`, `missoes`, `turmas`, `pedidos`, `regras`. `alvo` aceita o id de uma pessoa ou empresa.
```json
{ "itens": [{ "id": "762", "acao": "pix.feito", "quem": { "id": "...", "email": "equipe@exemplo.com" }, "alvo": "...", "nome": "Ana Paiva", "detalhe": { "centavos": 8000 }, "ip": "...", "em": "..." }], "proximo": null, "total": 1 }
```

## Recargas e saldo

### GET /dinheiro/caixa
De quem é o dinheiro que está na conta.
```json
{ "empresas": { "saldo": 2230, "quantas": 1, "devendo": 0, "reservado": 352 }, "pessoas": { "total": 80, "confirmado": 0, "naFila": 80, "retido": 0, "quantas": 0 }, "naoESeu": 2662 }
```

### GET /dinheiro/ganho
`?de=&ate=`; sem datas, o mês até hoje. `total` já é do Ponto União; `previsto` ainda pode mudar.
```json
{ "periodo": { "de": "2026-12-01", "ate": "2026-12-25" }, "total": 33.6, "missoes": { "taxa": 32, "base": 320, "quantas": 2 }, "antecipacoes": { "taxa": 1.6, "quantas": 1 }, "previsto": { "taxa": 16, "missoes": 1 }, "porMes": [{ "mes": "2026-12", "missoes": 32, "antecipacoes": 1.6 }], "empresas": { "itens": [{ "id": "...", "nome": "Mercado", "missoes": 2, "base": 320, "taxa": 32 }], "proximo": null, "total": 1 } }
```

### GET /dinheiro/recargas
`?fase=`: `aguardando`, `conferencia`, `confirmada`, `diferente`, `recusada`, `vencida` ou `cancelada`. As que esperam vêm da mais antiga. `?busca=`: a empresa, por nome, razão social ou CNPJ, com ou sem pontos, sem diferença de acento ou maiúscula; todas as palavras precisam aparecer. No CNPJ, a partir de 3 números. Junto com `limite` e `cursor`; `total` é o do filtro.
```json
{ "itens": [{ "id": "...", "fase": "conferencia", "empresa": { "id": "...", "nome": "Mercado", "cnpj": "..." }, "unidade": { "id": "...", "nome": "Centro" }, "valor": 200, "recebido": null, "motivo": "", "por": "Sônia", "criadaEm": "...", "venceEm": "...", "informadaEm": "...", "informadaPor": "Sônia", "conferidaEm": null, "comprovante": { "tipo": "application/pdf" } }], "proximo": null, "total": 1 }
```

### GET /dinheiro/recargas/:id/comprovante
O arquivo. Abrir fica registrado.

### POST /dinheiro/recargas/:id/confirmar
Sem `recebido`, chegou o valor pedido. O saldo recebe o que chegou.
```json
{ "recebido": 180, "nota": "Chegou com valor menor" }
{ "id": "...", "fase": "diferente", "valor": 200, "recebido": 180, "motivo": "", "conferidaEm": "..." }
```
409 `ja-conferida` (com outro valor), `recarga-cancelada`.

### POST /dinheiro/recargas/:id/recusar
`{ "motivo": "Não achamos o Pix no extrato." }`, 10 letras ou mais; a empresa lê. Responde a recarga. 409 `ja-conferida`, `recarga-cancelada`.

### GET /dinheiro/empresas/:id/movimentos
`?unidade=&tipo=`: `recarga`, `missao`, `estorno`, `devolucao` ou `ajuste`. `corrigivel`, só nas entradas, é o máximo que `corrigir` aceita.
```json
{ "itens": [{ "id": "...", "unit": "...", "kind": "recarga", "value": 180, "by": "Sônia", "at": "2026-12-24T09:30", "text": "Pix", "corrigivel": 180 }], "proximo": null, "total": 1, "unidades": [{ "id": "...", "name": "Centro", "gone": false, "value": 2180, "last": "2026-12-24T09:30" }] }
```

### POST /dinheiro/unidades/:unidade/saldo
`Idempotency-Key` obrigatória. A empresa lê `motivo`; `nota` é só da equipe. Responde 201.
```json
{ "valor": 50, "motivo": "Devolução combinada por telefone", "nota": "" }
{ "id": "...", "unidade": "...", "valor": 50, "motivo": "...", "em": "...", "saldo": 2230 }
```
409 `chave-repetida`: a mesma chave com outros dados.

### POST /dinheiro/movimentos/:id/corrigir
`Idempotency-Key` obrigatória. Sem `valor`, tira tudo o que resta. Mesma resposta, com `valor` negativo.
```json
{ "valor": 50, "motivo": "Entrou com o valor errado", "mesmoAssim": false }
```
409 `sem-fundo`, com `falta`: a loja já gastou. Mostre quanto falta e repita, com a mesma chave, com `mesmoAssim: true`. 422 `valor`: mais do que resta.

## Pix das pessoas

### GET /dinheiro/repasses/semana
```json
{ "dia": "2026-12-25", "pagar": { "quantos": 29, "total": 6497 }, "antecipacoes": { "quantos": 1, "total": 78.4, "ate": "..." }, "comAlerta": { "quantos": 2, "total": 180 }, "proximo": { "dia": "2027-01-01", "quantos": 3, "total": 240 }, "semChave": [{ "conta": "...", "nome": "Ana Paiva", "total": 80 }] }
```

`comAlerta`: quantos dos que esperam têm chave trocada. Já estão em `pagar` e `antecipacoes`: não some de novo.

### Alerta de chave trocada
O dinheiro vai sempre para a chave de agora. Se ela mudou, a equipe confere antes de pagar. O campo `alerta` vem igual na lista, em um Pix, em `/chave`, no reenvio, na ficha da pessoa e na recusa. Nulo: nada a conferir.
```json
{ "alerta": { "motivo": "trocada-depois-do-pedido", "texto": "A chave Pix mudou depois deste pedido.", "trocadaEm": "2026-12-25T14:03:11.482Z", "quem": "pessoa", "anterior": "•••4725" } }
```
- `motivo`: `trocada-depois-do-pedido`, ou `trocada-recente`, dentro dos dias da regra `CHAVE_PIX_RECENTE_DIAS` (7; 0 deixa só o primeiro).
- `quem`: `pessoa` ou `equipe`. `anterior`: a chave de antes, sempre escondida.
- Só há alerta no Pix que espera ou voltou. Cadastrar a primeira chave não é troca.

### GET /dinheiro/repasses
`?alerta=sim` ou `nao`: só com, ou só sem alerta. Sem ele, todos.

`?situacao=`: `falhou` (padrão), `enviando`, `pago`, `todas`. `?tipo=`: `semanal`, `antecipado`, `todos`. Também `busca`, `de`, `ate`. Traz `soma` do filtro inteiro.
```json
{ "itens": [{ "id": "...", "conta": "...", "nome": "Ana Paiva", "tipo": "antecipado", "early": true, "date": "2026-12-25", "situacao": "enviando", "motivo": "", "total": 78.4, "fee": 1.6, "missoes": 1, "regraVersao": 1, "chave": "an•••@exemplo.com", "pixTipo": "email", "pedidoEm": "...", "pagoEm": null, "idBanco": "...", "ate": "...", "atrasado": false, "alerta": null }], "proximo": null, "total": 1, "soma": 78.4 }
```

### GET /dinheiro/repasses.csv
Os mesmos filtros. A chave sai escondida. As quatro últimas colunas são do alerta: qual é, quando trocou, quem trocou e a chave anterior.

### GET /dinheiro/repasses/:id
Um Pix, com `items`: as missões que ele paga.

### POST /dinheiro/repasses/:id/chave
A chave inteira, só enquanto há Pix a fazer. Cada consulta fica registrada; não guarde a resposta.
```json
{ "id": "...", "nome": "Ana Paiva", "tipo": "email", "chave": "ana@exemplo.com", "total": 80, "trocou": false, "alerta": null }
```
`trocou`: a pessoa mudou a chave depois do pedido, e esta é a nova. 409 `situacao` · 422 `sem-chave`.

### POST /dinheiro/repasses/:id/feito
Responde `{ "id", "situacao": "pago", "motivo", "pagoEm", "repetido" }`. Repetir não paga duas vezes. 409 `pix-devolvido`.

Pix com alerta pede a conferência: mande em `conferido` o `trocadaEm` que a tela mostrou, como veio. Fica na auditoria, com o que foi visto.
```json
{ "conferido": "2026-12-25T14:03:11.482Z" }
{ "error": "conferir-chave", "message": "A chave Pix mudou depois deste pedido. Confira antes de marcar como feito.", "alerta": { }, "chave": "no•••@exemplo.com", "pixTipo": "email" }
```
- 409 `conferir-chave`: tem alerta e faltou `conferido`. Também quando a chave mudou com a tela aberta.
- 409 `chave-trocada`: mudou de novo depois do que a equipe conferiu. A resposta já traz a situação nova.
- Depois da recusa, use outra `Idempotency-Key`: o pedido mudou.

### POST /dinheiro/repasses/feitos
Até 100. O que não deu não segura os outros.
```json
{ "ids": ["a", "b", "c"], "conferidos": [{ "id": "c", "conferido": "2026-12-25T14:03:11.482Z" }] }
{ "feitos": ["a", "c"], "falhas": [{ "id": "b", "error": "conferir-chave", "message": "...", "alerta": { }, "chave": "no•••@exemplo.com", "pixTipo": "email" }] }
```
Com alerta e fora de `conferidos`, o Pix não é marcado e volta em `falhas`, com o alerta.

### POST /dinheiro/repasses/:id/devolvido
`{ "motivo": "Chave não encontrada" }`, 5 letras ou mais; a pessoa lê. Mesma resposta de `feito`, com `situacao: "falhou"`.

### POST /dinheiro/repasses/:id/reenviar
Volta para a fila com a chave de agora. A resposta traz `alerta`. A taxa continua a do pedido. 409 `situacao` · 422 `sem-chave`, `sem-ganhos`.

### GET /dinheiro/ganhos
`?conta=` obrigatória: os valores de uma pessoa, com `ganho` (o id para reter), `pix` e `retido`.

### POST /dinheiro/ganhos/:id/reter
`{ "motivo": "..." }`. 409 `ja-paga`, `ja-retido`.

### GET /dinheiro/retidos
`?situacao=`: `abertos` (padrão), `analise`, `contestado`, `liberado`, `descontado`, `todos`. Item: `{ id, conta, nome, item, motivo, situacao, texto, desde, fim }`.

### POST /dinheiro/retidos/:id/liberar
Sem corpo. 422 `ja-respondida`.

### POST /dinheiro/retidos/:id/descontar
`{ "desconto": 20, "motivo": "..." }`. 422 `ja-respondida`, `desconto-alto`.

### GET /dinheiro/contestacoes
`?tipo=ganho` ou `fatura`, `?situacao=`: `analise`, `aceita`, `negada`, `retirada`. Item: `{ id, tipo, de, loja, role, date, valor, motivo, texto, situacao, resposta, credito, desde }`.

### POST /dinheiro/contestacoes/:id/decisao
```json
{ "decisao": "aceitar", "credito": 20, "resposta": "Você trabalhou uma hora a mais." }
{ "decisao": "negar", "resposta": "O horário confere com a entrada." }
```
409 `ja-respondida` · 422 `sem-chave`, `credito-alto`.

## Faturas e bloqueio

### GET /dinheiro/faturas
`?situacao=`: `vencida` (padrão), `aberta`, `paga`, `todas`; `?empresa=`. Item: `{ id, empresa, competencia, name, total, vencimento, left, state, pagaEm, metodo, notaFiscal }`.

### PUT /dinheiro/faturas/:id/nota-fiscal
`{ "numero": "123" }` → `{ id, notaFiscal }`.

### POST /dinheiro/empresas/:id/bloqueio
```json
{ "bloquear": true, "motivo": "A loja não respondeu à equipe" }
{ "id": "...", "situacao": "bloqueada", "motivo": "...", "origem": "equipe" }
```
Bloquear por cima da dívida é aceito: aí, pagar não solta. `{ "bloquear": false, "motivo": "Endereço conferido" }` libera, com `origem: null`; o motivo é obrigatório, com 10 letras ou mais, e fica só na auditoria. 409 `situacao`.

### GET /dinheiro/problemas
O que o banco avisou e não deu baixa: `{ id, tipo, alvo, detalhe, em }`.

## Cadastros

### GET /cadastros
`?situacao=`: `analise` (padrão), `revisao`, `recusado`, `corrigir`, `aprovado`. Pagina por `pagina`, a partir de 1, e responde só `{ total, itens }`.

### GET /cadastros/:id
Tudo, com o CPF inteiro e os arquivos. Abrir fica registrado.

### POST /cadastros/:id/decisao
```json
{ "decisao": "corrigir", "motivo": "Falta pouco. Veja abaixo.", "corrigir": ["selfie"], "motivos": { "selfie": "Ficou escura." } }
{ "decisao": "aprovar" }
{ "decisao": "recusar", "motivo": "O documento é de outra pessoa." }
```
422 `ja-decidido`, `cadastro-incompleto`.

## Contas

### GET /contas
`?area=autonomo` ou `empresa` (obrigatória), `situacao`, `origem` (`divida` ou `equipe`, das bloqueadas), `busca`.
```json
{ "itens": [{ "id": "...", "nome": "Mercado", "email": "...", "situacao": "bloqueada", "motivo": "...", "origem": "divida", "saidaPedidaEm": null, "criadoEm": "...", "missoesMarcadas": 3 }], "proximo": null, "total": 1 }
```

### GET /contas/:area/:id
A ficha. Abrir fica registrado.
```json
{ "id": "...", "area": "autonomo", "nome": "Ana Paiva", "email": "...", "celular": "...", "situacao": "ativa", "motivo": "", "saidaPedidaEm": null, "criadoEm": "...", "pix": { "tipo": "email", "pix": "an•••@exemplo.com", "alerta": null }, "podeTrocarChave": false, "emVerificacao": false, "suspensao": { "ate": "...", "motivo": "falta" }, "missoesFeitas": 12, "faltas": 1, "missoesMarcadas": 2, "alertasAbertos": 0, "pedidosAbertos": 1, "aReceber": 160, "naFila": 80 }
{ "id": "...", "area": "empresa", "nome": "Mercado", "razao": "...", "cnpj": "...", "email": "...", "telefone": "", "responsavel": "Sônia", "modo": "saldo", "situacao": "bloqueada", "motivo": "...", "saidaPedidaEm": null, "criadoEm": "...", "origem": "equipe", "avisoDoBloqueio": "A conta está bloqueada. Motivo: ...", "emVerificacao": false, "alertasAbertos": 0, "missoesMarcadas": 0, "faturasVencidas": { "quantas": 0, "total": 0 }, "unidades": [{ "id": "...", "name": "Centro", "gone": false, "value": 2000 }] }
```

### POST /contas/:area/:id/situacao
`{ "situacao": "desativada", "motivo": "..." }` ou `{ "situacao": "ativa" }` → `{ id, area, situacao, motivo }`. Na empresa, também `origem`, `voltouBloqueada` e `avisoDoBloqueio`.
```json
{ "id": "...", "area": "empresa", "situacao": "bloqueada", "motivo": "Endereço em análise", "origem": "equipe", "voltouBloqueada": true, "avisoDoBloqueio": "A conta está bloqueada. Motivo: Endereço em análise. ..." }
```
Empresa que parou bloqueada **volta bloqueada**. O bloqueio da equipe volta sempre; o de dívida, só se ainda houver fatura vencida. Enquanto está desativada, a ficha traz `bloqueioGuardado`: `{ origem, motivo }` ou nulo.
 Não cancela missões marcadas: mostre `missoesMarcadas` antes. Desativar libera os lugares nas turmas que ainda não começaram. 422 `ja-esta`, `encerrada`.

### GET /vinculos
Gestores de contas antigas em que não deu para saber se quem abriu é sócio ou procurador. Ninguém aqui está travado. `procurador`: o cadastro dizia que havia procuração. `procuracao`: `ok`, `analise`, `falta` ou `suporte` (há alerta sobre ela).
```json
{ "itens": [{ "id": "id do gestor", "conta": "...", "nome": "Sônia", "email": "...", "papel": "dono", "vinculo": "", "desde": "...", "empresa": { "id": "...", "nome": "Mercado" }, "procurador": true, "procuracao": "falta" }], "proximo": null, "total": 1 }
```

### PUT /gestores/:id/vinculo
Vale para qualquer gestor, também para corrigir. `vinculo`: `socio`, `procurador` ou `convidado`. `motivo`: como você soube, com 10 letras ou mais.
```json
{ "vinculo": "procurador", "motivo": "Confirmado por telefone com o sócio" }
{ "id": "...", "vinculo": "procurador", "empresa": "...", "publica": false, "procuracao": "falta" }
```
`publica: false`: a pessoa para de publicar na hora e recebe um aviso com o que fazer. 409 `ja-esta` · 422 `sem-acesso`.

### PUT /pessoas/:id/chave-pix
Só com a conta desativada. `senha` é a de quem está no painel; `identidade`, como conferiu quem é.
```json
{ "tipo": "email", "chave": "nova@exemplo.com", "senha": "...", "identidade": "Chamada de vídeo com o documento na mão", "pedido": "id do pedido, se houver" }
{ "tipo": "email", "mudou": true, "de": "an•••@exemplo.com", "para": "no•••@exemplo.com" }
```
400 `chave-invalida` · 422 `conta-ativa`, `senha-incorreta`, `chave-de-outro`.

### GET /empresas/:id/encerramento
`situacao`, `pendencias`, `podePedir`, `devolver` e `pagar`.

### POST /empresas/:id/encerramento
`{ "motivo": "..." }`. 422 `empresa-com-pendencia`.

### DELETE /empresas/:id/encerramento
Desiste, enquanto não terminou.

### POST /empresas/:id/devolucao
`{ "valor": 80, "comprovante": "número do Pix" }`: o saldo que já voltou por fora.

## Documentos e carteiras

### GET /recusas
Os motivos prontos. `texto` é o que a pessoa lê; `devolve`, se o que valia antes volta.
```json
{ "itens": [{ "id": "ilegivel", "grupo": "envio", "nome": "Ilegível", "devolve": true, "texto": "Não deu para ler o arquivo. Envie de novo, com a imagem inteira e nítida." }], "notaMin": 10 }
```

### GET /documentos
`?situacao=analise` ou `pedidos`. Item: `{ id, doc, name, state, pedido, motivo, ate, enviadoEm, arquivo, anteriores, de, alertas }`. `anteriores`: o que valia antes, para comparar.

### POST /documentos/:id/decisao
`arquivo` é o id do que a equipe abriu.
```json
{ "decisao": "aprovar", "arquivo": "..." }
{ "decisao": "recusar", "recusa": "ilegivel", "motivo": "Falta o verso.", "ate": "2027-01-10", "arquivo": "..." }
{ "decisao": "recusar", "recusa": "adulterado", "nota": "A data foi montada por cima", "arquivo": "..." }
```
Na suspeita, `nota` é obrigatória e `motivo` não entra. Em documento de empresa, abre o mesmo alerta e trava publicações novas da empresa inteira, se `FRAUDE_BLOQUEIA_EMPRESA` valia ao marcar. Erro de envio devolve o anterior, menos na procuração. 409 `arquivo-trocado` · 422 `ja-decidido`.

### POST /contas/:id/documentos
Pede um documento: `{ "documento": "Comprovante de endereço", "motivo": "...", "ate": "2027-01-10" }`. 409 `em-analise`, `com-alerta` · 422 `nao-responsavel`.

### GET /carteiras
`?situacao=`: `analise`, `aceita`, `recusada`. `anterior` é a que valia antes da troca, ou `null`.
```json
{ "itens": [{ "id": "...", "conta": "...", "nome": "Ana Paiva", "situacao": "analise", "funcoes": [{ "id": "caixa", "name": "Operador de caixa" }], "aceitas": [], "recusa": "", "motivo": "", "enviadaEm": "...", "ate": "2026-12-30", "decididaEm": null, "arquivo": { "id": "...", "tipo": "application/pdf", "tamanho": 44, "endereco": "/v1/arquivos/.../conteudo" }, "anterior": null }], "proximo": null, "total": 1 }
```

### POST /carteiras/:id/decisao
```json
{ "decisao": "aceitar", "funcoes": ["caixa"] }
{ "decisao": "recusar", "recusa": "suspeita", "nota": "As datas não batem com o contrato" }
```
Sem `funcoes`, aceita todas as pedidas. 400 `funcao` · 422 `ja-decidido`.

## Suspeitas

### GET /pessoas/:id/suspeita
O que marcar vai causar, pela regra de agora. `reservas` é o mesmo de `GET /pessoas/:id/reservas`.
```json
{ "trava": true, "jaTravada": false, "regraVersao": 1, "alertas": { "abertos": 0, "confirmados": 0 }, "reservas": { "agora": [], "futuras": [] } }
```

### GET /pessoas/:id/reservas
`agora`: já começou, não dá para cancelar, e vem com o contato da loja. `futuras`: da mais próxima à mais distante. `status` diz se confirmou presença.
```json
{ "agora": [{ "id": "...", "status": "presente", "mission": "...", "role": "caixa", "date": "2026-12-25", "time": "9h às 13h", "place": "Mercado", "unit": "Centro", "contact": { "phone": "...", "email": "..." } }], "futuras": [{ "id": "...", "status": "reservada", "mission": "...", "role": "caixa", "date": "2026-12-27", "time": "9h às 13h", "place": "Mercado", "unit": "Centro", "startsAt": "..." }] }
```

### POST /pessoas/:id/reservas/cancelar
Chame depois de marcar a suspeita. Até 100; `motivo` só a equipe lê. Para tentar de novo, mande só os de `naoDeu`, com outra chave.
```json
{ "reservas": ["a", "b"], "motivo": "Conta em verificação" }
{ "canceladas": ["a"], "naoDeu": [{ "id": "b", "motivo": "ja-entrou", "texto": "A pessoa já entrou nesta missão." }] }
```
Motivos: `nao-encontrada`, `ja-cancelada`, `ja-saiu`, `missao-cancelada`, `ja-entrou`, `ja-comecou`, `erro`.

### GET /alertas
`?situacao=`: `aberto` (do mais antigo), `confirmado`, `limpo`; `conta` (id da pessoa ou da empresa) e `busca` (nome da pessoa ou da empresa). `area` diz de quem é: em `empresa`, `empresa` traz o id, `nome` é o da empresa, e `conta` é quem enviou. `esperaHoras` só nos abertos. `outros`: quantos mais seguram a conta. `solta`: limpar este devolve as reservas, ou as publicações da empresa.
```json
{ "itens": [{ "id": "...", "area": "autonomo", "conta": "...", "empresa": null, "nome": "Ana Paiva", "origem": "carteira", "alvo": "...", "doc": "", "recusa": "suspeita", "nota": "...", "situacao": "aberto", "trava": true, "regraVersao": 1, "abertoPor": "...", "abertoPorEmail": "...", "abertoEm": "...", "decididoPor": null, "decididoPorEmail": "", "decididoEm": null, "decisaoNota": "", "outros": 0, "solta": true, "esperaHoras": 5 }], "proximo": null, "total": 1 }
```

### POST /alertas/:id/decisao
```json
{ "decisao": "limpar", "nota": "A pessoa mostrou o original", "aceitar": true, "funcoes": ["caixa"] }
{ "decisao": "confirmar", "nota": "A pessoa não respondeu" }
```
Com `aceitar`, o arquivo passa a valer; sem ele, volta o anterior, menos na procuração. Na empresa bloqueada, limpar o alerta não desbloqueia. Reserva cancelada não volta. 422 `ja-decidido`.

## Missões

### GET /missoes
`?quando=`: `proximas`, `acontecendo`, `encerradas`, `canceladas`, `todas`; `empresa`, `funcao`, `de`, `ate`, `comVaga`, `busca`.
```json
{ "itens": [{ "id": "...", "state": "proxima", "role": "caixa", "name": "Operador de caixa", "date": "2026-12-27", "start": 9, "hours": 4, "rate": 20, "seats": 2, "reservadas": 1, "feitas": 0, "faltas": 0, "valor": 0, "prepaid": true, "empresa": { "id": "...", "nome": "Mercado" }, "unidade": { "id": "...", "nome": "Centro" } }], "proximo": null, "total": 1 }
```

### GET /missoes/:id
A missão com as pessoas e `casos: [{ id, person, status }]`. O código da entrada não sai.

### GET /missoes/casos/:id
Os dois lados: `mission`, `person`, `historico` (quem, quando) e `suspensoes`.

### GET /missoes/horas
Horários em disputa, do mais antigo. Item das três filas: `{ id, participacao, desde, person, place, unit, caso, mission }`. Aqui o `cursor` é um texto: devolva como veio.

### POST /missoes/horas/:id/decisao
`{ "decisao": "pessoa", "motivo": "..." }`, `"loja"`, ou `{ "decisao": "outro", "from": "09:00", "to": "13:00", "motivo": "..." }`. 422 `ja-decidido`.

### GET /missoes/negadas
Entradas negadas em revisão.

### POST /missoes/negadas/:id/decisao
`{ "decisao": "certa", "motivo": "..." }` ou `"falta"`. 422 `ja-decidido`.

### GET /missoes/suspensoes
Faltas justificadas, com `on` e `until`. O `id` é o da suspensão; `participacao` abre o caso.

### POST /missoes/suspensoes/:id/decisao
`{ "decisao": "aceitar", "motivo": "..." }` ou `"negar"`. Aceitar tira a falta e encurta a suspensão da falta seguinte. 422 `ja-decidido`, `missao-aberta`.

### GET /missoes/faltas
`?conta=&empresa=&busca=`: as faltas registradas, da mais nova. Item: `{ id, person, place, unit, marcadaEm, mission }`.

### GET /missoes/faltas/:id
O que muda se a equipe desfizer. `cobra` é o lugar que a loja volta a pagar; `saldoDepois` pode ficar negativo. Sem saldo pago antes, os dois saldos são `null`.
```json
{ "id": "...", "person": { "id": "...", "name": "Ana Paiva" }, "place": "Mercado", "unit": "Centro", "mission": { "id": "...", "role": "caixa", "name": "Operador de caixa", "date": "2026-12-25", "start": 9, "hours": 4 }, "marcadaEm": "...", "lojaAte": "...", "podeDesfazer": true, "volta": "confirmada", "cobra": 88, "saldo": 2088, "saldoDepois": 2000, "suspensao": { "ate": "..." }, "outraSuspensao": null }
```
`outraSuspensao` continua valendo, e pode encurtar. 422 `situacao`: já não há falta.

### POST /missoes/faltas/:id/desfazer
Sem prazo. `{ "motivo": "A loja marcou a pessoa errada" }`, que os dois lados leem → `{ "id", "status": "confirmada" }`. 422 `missao-cancelada`, ou a falta já foi desfeita.

## Turmas

### GET /turmas
`?situacao=`: `proximas`, `marcar` (terminou e falta dizer quem veio, com `porMarcar`), `passadas`, `canceladas`.
```json
{ "itens": [{ "id": "...", "name": "Caixa na prática", "text": "...", "curso": "caixa", "place": "Rua Exemplo, 10", "how": "Leve um documento.", "when": "Seg, 28/12, 9h às 12h", "date": "2026-12-28", "start": 9, "hours": 3, "seats": 20, "left": 19, "taken": 1, "canceled": false, "reason": "", "started": false, "over": false }], "proximo": null, "total": 1 }
```

### GET /turmas/:id
A turma com `people: [{ conta, name, stage, em, marcadaEm }]`. `stage`: `inscrita`, `presente`, `concluiu` ou `faltou`.

### POST /turmas
201. Sem `seats`, vale a regra de agora. `curso` diz qual função a conclusão libera; vazio, nenhuma.
```json
{ "name": "Caixa na prática", "text": "", "curso": "caixa", "place": "Rua Exemplo, 10", "how": "", "date": "2026-12-28", "start": 9, "hours": 3, "seats": 20 }
```
400 `data`, `curso`.

### PUT /turmas/:id
Os mesmos campos, todos. Menos lugares do que inscritos não tira ninguém. Mudou dia, hora ou lugar: os inscritos são avisados. 422 `turma-cancelada`, `turma-passou`.

### POST /turmas/:id/cancelar
`{ "motivo": "..." }`, que os inscritos leem. 422 `turma-concluida`: tire a marca antes.

### POST /turmas/:id/marcas
Uma ou várias pessoas. `marca`: `presente`, `concluiu`, `faltou` ou `null`, que desfaz. `concluiu` libera a função no perfil.
```json
{ "contas": ["a", "b"], "marca": "concluiu" }
```
422 `cedo`, `turma-cancelada`.

## Pedidos

### GET /pedidos
`?grupo=`: `suporte`, `lgpd`, `seguro`, `conta`; `?situacao=`: `esperando` (padrão), `respondidos`, `encerrados`, `todos`; `busca` por nome, empresa ou assunto.
```json
{ "itens": [{ "id": "...", "tipo": "suporte", "assunto": "Pagamento", "texto": "O meu Pix não caiu ainda.", "onde": "", "data": "2026-12-25", "situacao": "enviado", "conversa": [], "grupo": "suporte", "de": { "id": "...", "area": "autonomo", "nome": "Ana Paiva", "email": "...", "celular": "", "situacao": "ativa" }, "atualizadoEm": "...", "apagado": false }], "proximo": null, "total": 1 }
```

### GET /pedidos/:id
Um pedido, com a conversa e os anexos. Abrir fica registrado.

### PATCH /pedidos/:id
`{ "situacao": "atendimento" }` ou `"encerrado"`. 422 `situacao`.

### POST /pedidos/:id/mensagens
`{ "texto": "...", "anexos": ["id"] }`: um dos dois basta. 422 `encerrado`, `anexo-nao-chegou`.

### POST /anexos
`{ "nome": "comprovante.pdf" }` → `{ id, enviarPara, metodo, maximoMb }`. Mande o conteúdo em `enviarPara` e o `id` na mensagem. 429 `muitas-tentativas`.
No envio: 400 `arquivo`, 413 `grande-demais`, 502 `fora-do-ar`. No 502, guarde o texto digitado e tente de novo.

### GET /anexos/:id
O arquivo; `?mini=sim` dá a miniatura da imagem.

### DELETE /anexos/:id
Tira um que ainda não foi enviado.

### POST /revisoes/:id/decisao
`{ "aceita": true, "resposta": "..." }`. Aceitar reativa a conta, e a resposta traz `conta` com a situação em que ela ficou: a empresa que parou bloqueada volta bloqueada. 422 `ja-decidido`.

### GET /avaliacoes
Notas contestadas.

### POST /avaliacoes/:id/decisao
`{ "aceita": true, "resposta": "..." }`. Aceitar retira a nota. 422 `ja-decidido`.

### GET /camisetas
`?estado=`: `pedida` (padrão), `separada`, `pronta`, `entregue`, `recusada`.

### PATCH /camisetas/:id
`{ "estado": "separada" }`, sem pular etapa, ou `{ "estado": "recusada", "motivo": "..." }`. 422 `etapa`.

### GET /dicas
`?situacao=`: `analise`, `publicada`, `recusada`.

### POST /dicas/:id/decisao
`{ "decisao": "publicar", "assunto": "..." }` ou `{ "decisao": "recusar", "motivo": "..." }`. 422 `ja-decidido`.

## Regras e textos

### GET /regras
Cada regra com nome, explicação, unidade, limites, valor inicial e atual, e `textosACorrigir`.

### POST /regras/previa
O que mudaria e o que segue como está, sem salvar.
```json
{ "base": 1, "valores": { "FALTA_DESFAZER_H": 24 } }
{ "versao": 1, "mudancas": [{ "regra": "FALTA_DESFAZER_H", "nome": "Prazo para desfazer uma falta", "unidade": "h", "vale": "reserva", "antes": 48, "depois": 24, "quando": "Vale para as reservas feitas depois da troca." }], "mudouNoMeio": [], "textosACorrigir": [], "pedeSenha": false, "continuam": { "missoes": 0, "reservas": 1, "ganhos": 0, "antecipacoes": 0, "recargas": 0 } }
```

### POST /regras
`{ "base": 1, "valores": { "FALTA_DESFAZER_H": 24 }, "motivo": "...", "senha": "só se pedeSenha" }`. 409 `regra-mudou` · 422 `nada-mudou`, `pede-senha`, `senha-incorreta`.

### GET /regras/historico
`?regra=&quem=&de=&ate=`. Item: `{ versao, em, por, motivo, mudancas }`.

### GET /regras/versoes/:versao
Uma versão inteira.

### GET /conteudos
O valor de cada texto, se foi trocado, e as `{chaves}` que ele aceita.

### PUT /conteudos/:chave
`{ "valor": ... }`, no formato da chave. Chave `{assim}` errada ou aberta: 400.

### DELETE /conteudos/:chave
Volta ao texto do código.
