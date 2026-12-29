# Rotas do painel: pedido, resposta e erros

Tudo fica em `/api/v1/equipe`. Os porquês estão em [Painel da equipe](Painel-da-Equipe.md), [Ganhos](Ganhos.md), [Faturas e saldo](Faturas-e-Saldo.md), [Suporte](Suporte.md) e [Regras](Regras.md). Aqui está o formato, para montar a tela.

## Vale para todas

- Só conta do tipo `equipe`: visitante recebe 401, e outra conta, 401 ou 403.
- Listas aceitam `limite` (até 100) e `cursor`, e respondem `{ itens, proximo, total }`. Mande `proximo` em `cursor`; `null` é o fim.
- Dinheiro vai em reais. Data e hora em ISO; `date` é o dia. `start` é a hora em número: 9,5 é 9h30.
- Quem grava aceita `Idempotency-Key`: a mesma chave devolve a mesma resposta. Fora disso: mostrar a chave Pix, publicar regra e desistir de encerrar.
- `/gateway`, `/donos` e `/acessos` são só do dono, até para ler: o resto da equipe recebe 403 `so-o-dono`. Não aceitam `Idempotency-Key`, porque o corpo leva senha.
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
`?de=&ate=`, até um ano; sem datas, 30 dias. Responde `periodo`, `hoje`, `missoes`, `contas`, `dinheiro`, `porDia`, `conta`, `filas` e `tarefasComFalha` (`nome`, `em`, `erro` e `titulo`, o que a tela mostra). 400 `dado-invalido`: datas trocadas ou mais de um ano.
```json
{ "hoje": { "missoes": 12, "acontecendo": 4, "vagasAbertas": 9, "semCheckin": { "missoes": 1, "pessoas": 2 } }, "conta": { "comeco": 140, "entrou": { "total": 140, "recargas": 100, "faturas": 0, "adicionado": 50, "correcoes": -10 }, "saiu": { "total": 32, "pix": 25, "empresas": 7 }, "fim": 248 } }
```
- `hoje.semCheckin`: missões acontecendo com alguém que passou da tolerância sem check-in. A lista é `GET /missoes?quando=acontecendo&semCheckin=true`.
- `conta` fecha: `comeco` + `entrou.total` - `saiu.total` = `fim`. Sem `ate`, `fim` é agora. `recargas` é o que chegou, e não o que foi pedido. `adicionado`: saldo posto direto pela equipe. `correcoes` diminui o que entrou. `empresas`: saldo devolvido no encerramento.
- `conta` é o movimento do sistema, e não o saldo do banco: tarifa do banco e retirada do dono não são registradas e não estão nela. A tela precisa dizer isso. Pix que voltou deixa de contar como saída desde o dia em que foi feito.

### GET /agenda
O que fazer, para quem e até quando, em uma chamada. Uma linha por fila e por prazo, já na ordem. Sem parâmetros.
```json
{ "em": "2026-12-25T15:00:00Z", "quantos": 31, "itens": [{ "id": "antecipacoes-hoje", "fila": "antecipacoes", "acao": "Pagar antecipação", "quando": "hoje", "prazo": "2026-12-26T01:00:00Z", "desde": "2026-12-25T10:00:00Z", "quantos": 2, "nomes": ["Ana Paiva", "Bia Reis"], "mais": 0, "total": 180, "alertas": 1 }] }
```
- `quando`: `atrasado`, `hoje`, `amanha`, `semana` (até 7 dias), `depois` ou `livre`, sem prazo. No dia de Brasília.
- `prazo`: o mais perto da linha. Existe em `antecipacoes` (hora combinada), `pixDaSemana` (fim do dia do Pix), `pixParados`, `faturasVencidas` (vencimento), `carteiras` (regra `CARTEIRA_ANALISE_DIAS`, gravada no envio) e `lgpd` (gravado no pedido). As outras 21 filas têm um prazo interno, nas regras `PRAZO_..._H`, que começa desligado: enquanto for `null`, mostre `desde`.
- Prazo interno: horas corridas desde que o caso passou a esperar, pela regra que valia nessa hora. Trocar a regra não mexe no que já espera. É só da equipe: autônomo e empresa nunca veem.
- Nas listas dessas 21 filas, cada item traz `responderAte` (`null` sem prazo) e `atrasado`. É o mesmo `prazo` da agenda. Pedido de dados (`lgpd`) usa o `prazo` dele, e `responderAte` vem `null`.
- `nomes`: até 3, sem repetir; empresa, no que é dela. "e mais `mais`". `total` é `null` na fila sem dinheiro.
- `alertas`: quantos têm a chave Pix trocada. `pixComAlerta` não vira linha, porque os mesmos Pix já estão nas outras.
- A soma de `quantos` e de `total` de uma fila é a mesma de `GET /filas`.

### GET /fotos/:id/:tamanho
A imagem do campo `foto`: use o endereço como veio. `tamanho`: `64`, `128` ou `512`. 404: sem foto, conta excluída, ou o arquivo não é foto de perfil nem logo.

### GET /filas
Os contadores, leves para repetir. As de dinheiro trazem `total`; `antecipacoes` e as filas com prazo interno trazem `ate`, o prazo mais perto (`null` sem prazo), e `atrasado`.
```json
{ "filas": { "recargas": { "quantos": 2, "desde": "2026-12-24T12:00:00Z", "total": 700 }, "antecipacoes": { "quantos": 1, "desde": "...", "total": 78.4, "ate": "2026-12-29T01:00:00Z", "atrasado": false }, "alertas": { "quantos": 1, "desde": "..." } } }
```
Filas: `cadastros`, `revisoes`, `documentos`, `carteiras`, `alertas`, `vinculos`, `turmas`, `horas`, `negadas`, `suspensoes`, `contestacoes`, `avaliacoes`, `retidos`, `suporte`, `lgpd`, `seguro`, `contas`, `recargas`, `pixDaSemana`, `antecipacoes`, `pixComFalha`, `faturasVencidas`, `encerramentos`, `camisetas`, `dicas`, `comunidade`, `pixParados`.

`pixParados`: do automático, à espera do limite, do saldo, do acesso ou da conferência da chave.

`pixComAlerta`: Pix à espera com chave trocada. Já contados em `pixDaSemana`, `antecipacoes` e `pixParados`: não some.

### GET /uso
Quantas vezes cada tela abriu, só de quem ligou "Ajudar a melhorar o aplicativo". `?dias=` (1 a 366, começa em 30) e `?area=` (`autonomo` ou `empresa`). Devolve `{ de, ate, total, telas: [{ area, tela, vezes }], aparelhos: [{ aparelho, vezes }], instalado }`. Não existe de quem é: a tabela não guarda conta, sessão nem IP. O prazo de guarda é a regra `USO_GUARDA_MESES`.

### GET /auditoria
`?grupo=&quem=&alvo=&de=&ate=&busca=`. Só o que a equipe fez. Grupos: `dinheiro`, `cadastros`, `contas`, `documentos`, `suspeitas`, `missoes`, `turmas`, `pedidos`, `comunidade`, `regras`. `alvo` aceita o id de uma pessoa ou empresa: é o histórico da ficha. Planilha baixada aparece com o final `.planilha`, os filtros usados e quantas linhas saíram. `valor`: quanto dinheiro a ação moveu, em reais, ou nulo. Leia dele, e não de `detalhe`: cada ação guarda o valor com um nome. `frase`: a ação em palavras, de `config/acoes-da-equipe.js`; vazia, mostre o grupo. A `busca` procura também na frase: "confirmou recarga" acha `recarga.confirmar`. `quem.nome` é o de Configurações, ou vazio.
```json
{ "itens": [{ "id": "762", "acao": "pix.feito", "frase": "Marcou o Pix como feito", "quem": { "id": "...", "email": "equipe@exemplo.com", "nome": "Sônia" }, "alvo": "...", "nome": "Ana Paiva", "valor": 80, "detalhe": { "centavos": 8000 }, "ip": "...", "em": "..." }], "proximo": null, "total": 1 }
```

### GET /auditoria/quem
Quem da equipe já fez alguma coisa, para o filtro "Quem fez": `{ "itens": [{ "id", "email", "nome" }] }`.

### GET /eu
Quem está no painel: `{ id, email, nome, dono, lidos, foto, fotoBase, fotoCorte }`. `lidos`: os avisos do sino que a pessoa já viu, até 1.000. O nome, os quatro avisos (`dinheiro`, `cadastros`, `atendimento`, `operacao`) e `ocultar` são de `PATCH /v1/conta/preferencias`.

### POST /avisos/lidos
`{ "ids": ["..."] }`. Marca avisos do sino como vistos, só para quem está usando. O sino da equipe é montado pela tela, com as filas. 204.

### PUT /eu/foto
Como em `/v1/conta/foto`: a imagem no corpo, o corte no endereço.

### PATCH /eu/foto
Corta de novo a mesma foto.

### DELETE /eu/foto
Tira a foto.

### GET /eu/foto/:id
A foto inteira, só para quem a enviou.

## Recargas e saldo

### GET /dinheiro/caixa
De quem é o dinheiro que está na conta.
```json
{ "empresas": { "saldo": 2230, "quantas": 1, "devendo": 0, "reservado": 352 }, "pessoas": { "total": 80, "confirmado": 0, "naFila": 80, "retido": 0, "quantas": 0 }, "naoESeu": 2662 }
```

### GET /dinheiro/ganho
`?de=&ate=`; sem datas, o mês até hoje. `total` já é do Ponto União; `previsto` ainda pode mudar. `?historico=sim` acrescenta `historico`: todos os meses desde o primeiro ganho, no formato de `porMes`, seja qual for o período.
```json
{ "periodo": { "de": "2026-12-01", "ate": "2026-12-25" }, "total": 33.6, "missoes": { "taxa": 32, "base": 320, "quantas": 2 }, "antecipacoes": { "taxa": 1.6, "quantas": 1 }, "previsto": { "taxa": 16, "missoes": 1 }, "porMes": [{ "mes": "2026-12", "missoes": 32, "antecipacoes": 1.6, "quantas": 2, "pedidos": 1, "total": 33.6 }], "empresas": { "itens": [{ "id": "...", "nome": "Mercado", "missoes": 2, "base": 320, "taxa": 32 }], "proximo": null, "total": 1 } }
```

### GET /dinheiro/ganho.csv
O ganho por empresa no período, em planilha. As duas últimas linhas são as antecipações e o total, iguais aos de `/dinheiro/ganho`.

### GET /dinheiro/saldos
O saldo de todas as unidades. `?situacao=`: `todas` (padrão), `comSaldo`, `devendo`, `zerado`, `baixo` (os mesmos de `/dinheiro/saldos-baixos`); `?ordem=`: `nome` (padrão), `menor`, `maior`; `?empresa=`; `?busca=`: empresa, unidade ou CNPJ. Unidade removida ou empresa encerrada só aparece se ainda tem dinheiro.
```json
{ "soma": { "saldo": 950, "devendo": 50, "reservado": 176, "empresas": 2 }, "itens": [{ "empresa": { "id": "...", "nome": "Mercado", "cnpj": "...", "situacao": "ativa" }, "unidade": { "id": "...", "nome": "Centro", "removida": false }, "modo": "saldo", "saldo": 900, "devendo": 0, "reservado": 176, "baixo": false, "recarga": null }], "proximo": null, "total": 3 }
```
`soma` é a do filtro inteiro, não só da página. Sem filtro, `saldo`, `devendo` e `reservado` são os de `/dinheiro/caixa`. No item, `saldo` já vem com o que a unidade deve descontado e pode ser negativo; `devendo` diz quanto é a dívida.

### GET /dinheiro/saldos.csv
Os mesmos filtros, em planilha.

### GET /dinheiro/saldos-baixos
Unidades com saldo abaixo da regra `SALDO_BAIXO` (`minimo`), do menor saldo ao maior. Só quem já recarregou. Quem paga por fatura não entra, nem empresa desativada ou encerrando. `total` conta unidades; `empresas`, empresas.
```json
{ "minimo": 200, "empresas": 1, "itens": [{ "empresa": { "id": "...", "nome": "Mercado", "situacao": "ativa" }, "unidade": { "id": "...", "nome": "Centro" }, "saldo": 50, "reservado": 176, "recarga": { "id": "...", "fase": "conferencia", "valor": 100, "criadaEm": "...", "informadaEm": "..." } }], "proximo": null, "total": 1 }
```
`reservado` já saiu do saldo e paga as missões publicadas. `recarga`: a que está em aberto, `aguardando` ou `conferencia`; `null` se não há. `saldo` pode ser negativo.

### GET /dinheiro/recargas
`?fase=`: `aguardando`, `conferencia`, `confirmada`, `diferente`, `recusada`, `vencida` ou `cancelada`. Ou `encerradas`: tudo o que não espera mais ninguém. Em `conferencia`, a que avisou antes vem primeiro; em `aguardando`, a que vence antes; as outras, da mais nova. `?busca=`: a empresa, por nome, razão social ou CNPJ, com ou sem pontos, sem diferença de acento ou maiúscula; todas as palavras precisam aparecer. No CNPJ, a partir de 3 números. Junto com `limite` e `cursor`; `total` é o do filtro.
```json
{ "itens": [{ "id": "...", "fase": "conferencia", "empresa": { "id": "...", "nome": "Mercado", "cnpj": "...", "situacao": "ativa" }, "unidade": { "id": "...", "nome": "Centro" }, "valor": 200, "recebido": null, "motivo": "", "por": "Sônia", "criadaEm": "...", "venceEm": "...", "informadaEm": "...", "informadaPor": "Sônia", "pagaEm": null, "conferidaEm": null, "codigoPix": "", "comprovante": { "tipo": "application/pdf" }, "modo": "manual" }], "proximo": null, "total": 1, "soma": { "pedido": 200, "chegou": 0, "pagas": 0 }, "empresas": 1, "fases": { "aguardando": 2, "conferencia": 1, "confirmada": 0, "diferente": 0, "recusada": 0, "vencida": 0, "cancelada": 0 } }
```
`modo`: `manual` espera a equipe; `automatico` a Efí confirma sozinha, e `pagaEm` diz quando.
`soma` e `empresas` são do filtro inteiro. `fases` conta cada situação dentro da busca, seja qual for a `fase` pedida.

### GET /dinheiro/recargas.csv
Os mesmos filtros, em planilha, com "Como entrou" (manual ou automática) e "Comprovante". Vale para todas: até 5.000 linhas, texto que começaria uma fórmula sai como texto, e baixar fica na auditoria.

### GET /dinheiro/recargas/:id/comprovante
O arquivo. Abrir fica registrado.

### POST /dinheiro/recargas/:id/confirmar
Sem `recebido`, chegou o valor pedido. O saldo recebe o que chegou.
```json
{ "recebido": 180, "codigoPix": "E1234567820261224123012345678901", "nota": "Chegou com valor menor" }
{ "id": "...", "fase": "diferente", "valor": 200, "recebido": 180, "motivo": "", "codigoPix": "E1234567820261224123012345678901", "conferidaEm": "..." }
```
`codigoPix`: o código do Pix no extrato (E e mais 31 letras ou números). Sem ele, a recarga entra e fica marcada sem código. 400 se não for um código, ou se a data dele estiver no futuro. Corrigir a recarga inteira em Saldos libera o código.

409 `pix-repetido` (o Pix já entrou em outra recarga, que vem em `recarga`), `ja-conferida` (com outro valor ou outro código), `nao-chegou` (no automático, a Efí ainda não recebeu). Vale também para a recusada, a vencida e a cancelada: se o dinheiro apareceu, ele é da empresa.

### POST /dinheiro/recargas/:id/recusar
`{ "motivo": "Não achamos o Pix no extrato." }`, 10 letras ou mais; a empresa lê. Responde a recarga. 409 `ja-conferida`, `recarga-cancelada`.

### GET /dinheiro/empresas/:id/movimentos
`?unidade=&tipo=`: `recarga`, `missao`, `estorno`, `devolucao` ou `ajuste`. `corrigivel`, só nas entradas, é o máximo que `corrigir` aceita. `origem`: `equipe` (saldo posto pela equipe), `contestacao` (cobrança contestada e aceita) ou vazio. `devolucao` é o saldo devolvido à empresa que encerrou.
```json
{ "itens": [{ "id": "...", "unit": "...", "kind": "recarga", "value": 180, "by": "Sônia", "at": "2026-12-24T09:30", "text": "Pix", "origem": "", "corrigivel": 180 }], "proximo": null, "total": 1, "unidades": [{ "id": "...", "name": "Centro", "gone": false, "value": 2180, "last": "2026-12-24T09:30" }] }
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

## Relatórios

### GET /relatorios/:id
Um relatório na tela, com filtros, somas e páginas. Os nomes, os filtros e a resposta estão em `features/Relatorios.md`.

### GET /relatorios/:id.pdf
O mesmo relatório em PDF, com os mesmos filtros. Fica no Registro como `relatorio.baixar`.

### GET /relatorios/:id.csv
O mesmo em planilha. Também fica no Registro.

## Pix das pessoas

### GET /dinheiro/repasses/semana
```json
{ "dia": "2026-12-25", "pagar": { "quantos": 29, "total": 6497 }, "antecipacoes": { "quantos": 1, "total": 78.4, "ate": "..." }, "comAlerta": { "quantos": 2, "total": 180 }, "proximo": { "dia": "2027-01-01", "quantos": 3, "total": 240 }, "semChave": [{ "conta": "...", "nome": "Ana Paiva", "total": 80 }], "semChaveTotal": { "quantos": 1, "total": 80 } }
```
`semChave` para em 100 pessoas; `semChaveTotal` conta todas.

`comAlerta`: quantos dos que a equipe paga têm chave trocada. Já estão em `pagar` e `antecipacoes`: não some de novo.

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

`?situacao=`: `falhou` (padrão), `enviando`, `pago`, `todas`. `?tipo=`: `semanal`, `antecipado`, `todos`. Também `busca`, `de`, `ate`. Traz `soma`, `taxas`, `pessoas` e `antecipados` (quantos são antecipação) do filtro inteiro, não só da parte lida.

`?fila=`: `pixDaSemana`, `antecipacoes`, `pixParados`, `pixComFalha` ou `pixComAlerta`: os mesmos Pix do contador de `/filas`. Já diz a situação; `situacao` é ignorada. `?fila=paraFazer`: as três primeiras juntas. `?fila=pixVoltou`: os que a Efí avisou que voltaram sem dizer quanto (`conferirDevolucao`), à espera de `devolvido`; o contador é `devolucoes`, em `GET /gateway/conferencia`. Fica fora o Pix do automático que ainda anda sozinho (`fila`, `saldo`, `acesso`): ninguém deve marcá-lo. `?ordem=prazo`: o que vence antes primeiro. `?ordem=recentes`: o último pago primeiro. `?conta=`: só de uma pessoa; com `situacao=todas`, o histórico dela.
```json
{ "itens": [{ "id": "...", "conta": "...", "nome": "Ana Paiva", "tipo": "antecipado", "early": true, "date": "2026-12-25", "situacao": "enviando", "motivo": "", "total": 78.4, "fee": 1.6, "missoes": 1, "regraVersao": 1, "chave": "an•••@exemplo.com", "pixTipo": "email", "pedidoEm": "...", "pagoEm": null, "idBanco": "...", "ate": "...", "atrasado": false, "alerta": null, "foto": "/v1/equipe/fotos/.../128", "emVerificacao": false, "retido": 0, "voltou": 0, "taxaVoltou": 0, "falhouEm": null }], "proximo": null, "total": 1, "soma": 78.4, "taxas": 1.6, "pessoas": 1 }
```
`foto`: vazio se não há. `emVerificacao`: há alerta travando a conta. `retido`: quanto da pessoa está retido agora, fora deste Pix. Os três também vêm em um Pix.

### GET /dinheiro/repasses.csv
Os mesmos filtros. A chave sai escondida. As quatro últimas colunas são do alerta: qual é, quando trocou, quem trocou e a chave anterior.

### GET /dinheiro/repasses/:id
Um Pix, com `items`: as missões que ele paga, com `name` (a função por extenso), `start` e `hours`. No Pix de que uma parte voltou, são as do envio: soma dos `items` - `fee` - `voltou` - `taxaVoltou` = `total`. Exceção: devolução de parte registrada antes da migração 161.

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
`{ "motivo": "Chave não encontrada", "valor": 30 }`. `motivo`: 5 letras ou mais; a pessoa lê. Mesma resposta de `feito`, com `situacao: "falhou"`, `valor` (o que ficou com a pessoa) e `voltou`.

`valor` é opcional: o total deste Pix que voltou até agora, em reais. Sem ele, voltou tudo. Voltou uma parte: `situacao` continua `pago`. `0`: a equipe conferiu, e nada voltou. Vale para o Pix da equipe e para o que a Efí já pagou. 409 `ainda-nao-pago`, `pix-do-gateway` · 422 `valor`.

Na tela: "Voltou tudo" não manda `valor`. "Voltou uma parte" pede o valor **somado até agora**: voltaram R$ 30 e depois R$ 10, mande 40. O máximo é `total` + `voltou`. Depois, `total` é o que ficou com a pessoa, a parte que voltou entra no próximo Pix dela, e a taxa da antecipação volta na mesma proporção.

Nas listas, `voltou` diz quanto já voltou (0 se nada), `taxaVoltou`, a taxa da antecipação que voltou junto, e `conferirDevolucao`, desde quando a Efí avisou sem dizer o valor.

### POST /dinheiro/repasses/:id/reenviar
Volta para a fila com a chave de agora. A resposta traz `alerta`. A taxa continua a do pedido. 409 `situacao` · 422 `sem-chave`, `sem-ganhos`.

### POST /dinheiro/repasses/:id/soltar
Só para Pix do automático que espera a conferência da chave. `{ "conferido": "o trocadaEm que a tela mostrou" }`, como em `feito`. O sistema envia em seguida. 409 `situacao`, `conferir-chave`, `chave-trocada`.

### POST /dinheiro/repasses/:id/assumir
Só o dono. `{ "senha", "motivo" }`, com 5 letras ou mais. O sistema deixa de enviar este Pix, e a equipe paga pelo banco e marca como feito. Só aceita se a Efí disser que ele não está lá. 409 `esta-na-efi`, `espere`, `situacao` · 502 a Efí não respondeu.

### GET /dinheiro/ganhos
`?conta=` obrigatória: os valores de uma pessoa, com `ganho` (o id para reter), `pix` e `retido`.

### POST /dinheiro/ganhos/:id/reter
`{ "motivo": "..." }`. 409 `ja-paga`, `ja-retido`.

### GET /dinheiro/retidos
`?situacao=`: `abertos` (padrão), `analise`, `contestado`, `liberado`, `descontado`, `fechados` (os dois últimos juntos), `todos`. `?busca=`: a pessoa ou a loja. Item: `{ id, conta, nome, foto, item, valor, desconto, ficou, motivo, motivoDeReter, porque, situacao, texto, desde, fim }`. `valor` é o da missão, antes do desconto. Ao descontar, `motivo` passa a ser o do desconto, que a pessoa lê; o de reter continua em `motivoDeReter`. `item` traz `name`, a função por extenso. `soma`, `ficaram` e `pessoas` são do filtro inteiro.

### POST /dinheiro/retidos/:id/liberar
Sem corpo. 422 `ja-respondida`.

### POST /dinheiro/retidos/:id/descontar
`{ "desconto": 20, "motivo": "..." }`. 422 `ja-respondida`, `desconto-alto`.

### GET /dinheiro/contestacoes
`?tipo=`: `ganho` (padrão), `fatura` ou `todos`. `?situacao=`: `analise` (padrão), `aceita`, `negada`, `retirada`, `fechadas` (as três últimas) ou `todas`. `?busca=`: pessoa, loja ou unidade. Item: `{ id, tipo, de, conta, foto, loja, empresa, unidade, role, name, date, start, hours, valor, motivo, texto, situacao, resposta, credito, desde, respondidaEm }`. `tipos` conta cada tipo no filtro; `credito` soma o que foi aceito.

### POST /dinheiro/contestacoes/:id/decisao
```json
{ "decisao": "aceitar", "credito": 20, "resposta": "Você trabalhou uma hora a mais." }
{ "decisao": "negar", "resposta": "O horário confere com a entrada." }
```
409 `ja-respondida` · 422 `sem-chave`, `credito-alto`.

## Faturas e bloqueio

### GET /dinheiro/faturas
`?situacao=`: `vencida` (padrão), `aberta` (com as vencidas), `emDia` (sem elas), `paga`, `todas`; `?empresa=`; `?busca=`: a empresa, o CNPJ ou o número da nota. Item: `{ id, empresa: { id, nome, situacao, cnpj }, bloqueio: { bloqueada, origem, motivo }, competencia, name, total, falta, desde, vencimento, left, state, pagaEm, metodo, notaFiscal, informadaEm, informadaPor }`. `informadaEm`: a empresa disse que pagou e espera a conferência. **`left` são os dias até vencer; o que falta pagar, em reais, é `falta`.** `origem`: `divida` ou `equipe`. `soma`, `faltam` e `empresas` são do filtro inteiro.

### GET /dinheiro/faturas.csv
Os mesmos filtros, em planilha.

### POST /dinheiro/faturas/:id/confirmar
`{ "nota": "" }` → `{ id, state, pagaEm }`. O dinheiro chegou na conta do Ponto União: a fatura vira paga, a empresa é avisada e, se o bloqueio era por dívida, volta. Vale mesmo sem a empresa avisar. Repetir não muda nada. 409 `com-o-banco`: há um código do banco em aberto.

### POST /dinheiro/faturas/:id/recusar
`{ "motivo": "Não achamos este Pix no extrato." }`. A empresa disse que pagou e não chegou: ela lê o motivo e pode pagar ou avisar de novo. 409 `nao-informada`, `ja-paga`.

### PUT /dinheiro/faturas/:id/nota-fiscal
`{ "numero": "123" }` → `{ id, notaFiscal }`.

### POST /dinheiro/empresas/:id/bloqueio
```json
{ "bloquear": true, "motivo": "A loja não respondeu à equipe" }
{ "id": "...", "situacao": "bloqueada", "motivo": "...", "origem": "equipe" }
```
Bloquear por cima da dívida é aceito: aí, pagar não solta. `{ "bloquear": false, "motivo": "Endereço conferido" }` libera, com `origem: null`; o motivo é obrigatório, com 10 letras ou mais, e fica só na auditoria. 409 `situacao`.

### GET /dinheiro/problemas
O que o banco avisou e não deu baixa: `{ id, tipo, alvo, detalhe, em }`. Só os que ninguém resolveu.

### POST /dinheiro/problemas/:id/resolvido
Sem corpo. A equipe olhou: sai da lista e fica na auditoria (`pagamento.resolvido`). Repetir não anota de novo. 404 quando não existe.

## Cadastros

### GET /cadastros
`?situacao=`: `analise` (padrão), `revisao`, `recusado`, `corrigir`, `aprovado`, ou `decididos`: aprovado, em uso ou não aprovado, do último ao primeiro. `?busca=` procura no nome, sem acento. Pagina por `pagina`, a partir de 1: `{ total, proximo, itens }`, com `proximo` sendo a página seguinte, aceita também em `cursor`.
```json
{ "id": "...", "tipo": "autonomo", "status": "analise", "revisao": false, "nome": "Ana Paiva", "email": "...", "enviadoEm": "...", "decididoEm": null, "motivo": "", "corrigir": [], "motivos": {}, "procurador": false, "empresa": null, "foto": "", "cidade": "Canoas, RS", "funcoes": ["caixa"], "docs": [["frente", "Documento com foto, frente"]], "responderAte": null, "atrasado": false }
```
`docs`: só o que chegou, com o id que `corrigir` recebe. `empresa`: o id dela, depois que o cadastro vira conta. `foto` fica vazia em quem ainda não entrou. Com `status: "concluido"`, os dados saíram do cadastro: use `POST /contas/:area/:id/dados`.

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
`?area=autonomo` ou `empresa` (obrigatória), `situacao`, `origem` (`divida` ou `equipe`, das bloqueadas), `busca` (nome, e-mail ou cidade, sem acento). Quem pediu para sair vem primeiro. A pessoa traz `missoesFeitas`; a empresa, `modo`, `unidades` (quantas) e `saldo`, em reais, nulo em quem paga por fatura.
```json
{ "itens": [{ "id": "...", "nome": "Mercado", "email": "...", "situacao": "bloqueada", "motivo": "...", "origem": "divida", "saidaPedidaEm": null, "criadoEm": "...", "missoesMarcadas": 3, "emVerificacao": false, "suspensaAte": null, "cidade": "Novo Hamburgo, RS", "foto": "" }], "proximo": null, "total": 1, "totais": { "todas": 1, "ativas": 0, "verificacao": 0, "saindo": 0, "bloqueadas": 1, "desativadas": 0 } }
```
`?estado=`: `ativas`, `suspensas` (só autônomo), `verificacao`, `saindo`, `bloqueadas` (só empresa) ou `desativadas`. `totais` conta cada um com a mesma busca. Uma conta pode estar em mais de um, e por isso eles não somam `todas`; `ativas` é quem não está em nenhum outro. `saindo` vem do pedido mais antigo. Estado que não existe para a área volta vazio, com `totais` nulo.
`cidade` vem do CEP e fica vazia enquanto não se sabe.

### GET /contas/:area/:id
A ficha. Abrir fica registrado.
```json
{ "id": "...", "area": "autonomo", "nome": "Ana Paiva", "email": "...", "celular": "...", "situacao": "ativa", "motivo": "", "saidaPedidaEm": null, "criadoEm": "...", "pix": { "tipo": "email", "pix": "an•••@exemplo.com", "alerta": null }, "podeTrocarChave": false, "emVerificacao": false, "suspensao": { "ate": "...", "motivo": "falta" }, "missoesFeitas": 12, "faltas": 1, "missoesMarcadas": 2, "alertasAbertos": 0, "pedidosAbertos": 1, "aReceber": 160, "naFila": 80, "foto": "", "cidade": "Novo Hamburgo, RS", "funcoes": [{ "id": "caixa", "nome": "Operador de caixa", "feitas": 12 }], "nota": { "media": 4.8, "quantas": 10 }, "ultimasFaltas": [], "retido": 0, "recebido": 1240 }
{ "id": "...", "area": "empresa", "nome": "Mercado", "razao": "...", "cnpj": "...", "email": "...", "telefone": "", "responsavel": "Sônia", "modo": "saldo", "situacao": "bloqueada", "motivo": "...", "saidaPedidaEm": null, "criadoEm": "...", "origem": "equipe", "avisoDoBloqueio": "A conta está bloqueada. Motivo: ...", "emVerificacao": false, "alertasAbertos": 0, "missoesMarcadas": 0, "faturasVencidas": { "quantas": 0, "total": 0 }, "cidade": "Novo Hamburgo, RS", "segmento": { "id": "mercado", "nome": "Supermercado" }, "unidades": [{ "id": "...", "name": "Centro", "gone": false, "value": 2000, "endereco": "...", "cidade": "Novo Hamburgo, RS", "reservado": 176 }], "gestores": [{ "id": "...", "conta": "...", "nome": "Sônia", "email": "...", "papel": "dono", "vinculo": "procurador", "unidade": null, "desde": "...", "procuracao": "falta" }] }
```
`notasContestadas`: `[{ id, motivo, situacao, em, loja, estrelas }]`, com `situacao` `analise`, `aceita` (retirada) ou `negada` (mantida); até 50. `funcoes`: as que a pessoa escolheu e as que já fez. `ultimasFaltas`: até 10, no formato de `/missoes/faltas`; todas em `/missoes/faltas?conta=`. `retido`: em análise ou contestado. `recebido`: tudo o que já foi pago por Pix. Gestor com `conta` nula ainda não aceitou o convite; `procuracao` só vem em quem é `procurador`.
O resto da ficha sai das listas: `/missoes?conta=` ou `?empresa=`, `/dinheiro/repasses?conta=`, `/dinheiro/faturas?empresa=`, `/documentos?conta=` ou `?empresa=`, `/carteiras?conta=` e `/auditoria?alvo=`.

### POST /contas/:area/:id/dados
O botão "Ver dados". Sem corpo. Cada pedido fica na auditoria como `conta.ver`, sem os dados, e a resposta não fica guardada.
```json
{ "id": "...", "area": "autonomo", "cpf": "529.982.247-25", "email": "...", "celular": "...", "pix": { "tipo": "email", "chave": "ana@exemplo.com" } }
{ "id": "...", "area": "empresa", "cnpj": "...", "razao": "...", "email": "...", "telefone": "...", "cpfDeQuemAssina": "" }
```

### POST /contas/:area/:id/situacao
`{ "situacao": "desativada", "motivo": "..." }` ou `{ "situacao": "ativa", "motivo"? }`, em que o motivo de reativar é só da equipe e fica na auditoria → `{ id, area, situacao, motivo }`. Na empresa, também `origem`, `voltouBloqueada` e `avisoDoBloqueio`.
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

### GET /registros-de-acesso
Quem excluiu a conta e ainda tem acessos ou documentos guardados, da exclusão mais nova à mais antiga, autônomos e gestores. `conta` é o código que a consulta abaixo pede. Sem nome, CPF, e-mail nem telefone: a API não os tem mais. `codigo`: o começo dele, para mostrar. `?busca=` procura pelo código. `?contar=sim`: só o `total`, com `itens` vazio, para a etiqueta da tela; não abre a lista e não vira linha na auditoria. `ate`: o dia em que o último acesso guardado vence; depois dele, a conta sai da lista. Abrir fica na auditoria, como `acesso.ver-excluidas`.
```json
{ "itens": [{ "conta": "...", "codigo": "3f2a91bc", "tipo": "gestor", "excluidaEm": "2026-12-20", "ate": "2027-06-20" }], "proximo": null, "total": 1 }
```

### POST /registros-de-acesso
Os acessos de quem excluiu a conta, pelo prazo da regra no dia em que ela saiu (6 meses ou mais). `conta`: o código da lista acima. `motivo`: 10 letras ou mais. Cada consulta fica registrada.
```json
{ "conta": "...", "motivo": "Ordem judicial do processo X" }
{ "conta": "...", "guardaMeses": 6, "itens": [{ "ip": "203.0.113.7", "entrouEm": "...", "ultimoAcesso": "..." }],
  "documentos": [{ "id": "...", "nome": "Selfie", "tipo": "image/jpeg", "ate": "2027-06-20", "endereco": "/v1/arquivos/.../conteudo" }] }
```
`documentos`: os que a regra mandou guardar. Quem fez esta consulta pode abri-los por 24 horas; sem ela, `GET /arquivos/:id/conteudo` responde 422 `pede-motivo`.

### PUT /pessoas/:id/chave-pix
Só com a conta desativada. `senha` é a de quem está no painel; `identidade`, como conferiu quem é. Com `tipo: "cpf"`, não precisa mandar `chave`: vale o CPF do cadastro.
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

### POST /empresas/:id/encerramento/concluir
Encerra na hora a empresa que pediu, sem esperar a tarefa. Sem corpo. 422 `empresa-com-pendencia`, com `pendencias` · 422 `sem-pedido`. A devolução do saldo já encerra sozinha quando era só isso.

### POST /empresas/:id/devolucao
`{ "valor": 80, "comprovante": "número do Pix" }`: o saldo que já voltou por fora.

## Documentos e carteiras

### GET /motivos
Os motivos prontos de não aprovar o cadastro, desativar e bloquear. Só os ligados; mudam na chave `motivosDaEquipe` de `/conteudos`. Mande o `nome` como `motivo` na decisão: é o que a pessoa ou a empresa lê.
```json
{ "cadastro": [{ "id": "outra", "nome": "O documento é de outra pessoa" }], "desativarAutonomo": [], "desativarEmpresa": [], "bloquearEmpresa": [] }
```

### GET /recusas
Os motivos prontos. `texto` é o que a pessoa lê; `devolve`, se o que valia antes volta. Só os ligados; a lista muda na chave `recusas` de `/conteudos`.
```json
{ "itens": [{ "id": "ilegivel", "grupo": "envio", "nome": "Ilegível", "devolve": true, "texto": "Não deu para ler o arquivo. Envie de novo, com a imagem inteira e nítida." }], "notaMin": 10 }
```

### GET /documentos
`?situacao=analise` (padrão), `pedidos`, `decididos` ou `todos`; `?busca=` por pessoa ou empresa; `?conta=` (pessoa, ou o id da empresa) ou `?empresa=`, que traz os de todos os gestores dela. Item: `{ id, conta, doc, name, state, pedido, motivo, ate, enviadoEm, arquivo, anteriores, de, foto, alertas, resultado, decididoEm, suspeita }`. `resultado`: `aprovar`, `recusar` ou vazio, a última resposta da equipe. `suspeita`: um alerta ainda segura este documento. `anteriores`: o que valia antes, para comparar. `name` é o nome do dia em que foi pedido ou enviado.

### GET /documentos/para-todos
Os pedidos feitos a todos: `{ id, area, documento, nome, motivo, ate, pedidos, em, terminadoEm }`. `pedidos`: quantos já receberam.

### POST /documentos/para-todos/previa
`{ "area": "autonomo", "documento": "endereco" }`. Diz em `recebem` quantas pessoas ou empresas receberiam. Não grava.

### POST /documentos/para-todos
`{ "area": "autonomo", "documento": "endereco", "motivo": "...", "ate": "2027-01-10" }`. O prazo é obrigatório. 201 com o pedido · 409 `em-andamento`.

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
`?situacao=`: `analise` (padrão), `aceita`, `recusada`, `respondidas` (as duas), `todas`; `?conta=`; `?busca=` pelo nome. Cada item traz também `foto`, `suspeita`, `responderAte` (o fim do dia de `ate`) e `atrasado`. `anterior` é a que valia antes da troca, ou `null`.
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
`agora`: já começou, não dá para cancelar, e vem com o contato da loja. `futuras`: da mais próxima à mais distante. `status` diz se confirmou presença. Cada uma traz também `name` (a função por extenso), `start` e `hours`, em números.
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
`?situacao=`: `aberto` (do mais antigo), `confirmado`, `limpo`, `decididos` (os dois, do último ao primeiro). Traz `arquivo` (o que está sob suspeita), `anterior: { em, arquivo }` ou nulo, `funcoes` (as pedidas, na carteira) e `foto`. Filtros: `conta` (id da pessoa ou da empresa) e `busca` (nome da pessoa ou da empresa). `area` diz de quem é: em `empresa`, `empresa` traz o id, `nome` é o da empresa, e `conta` é quem enviou. `esperaHoras` só nos abertos. `outros`: quantos mais seguram a conta. `solta`: limpar este devolve as reservas, ou as publicações da empresa.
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
`?quando=`: `proximas`, `acontecendo`, `encerradas`, `canceladas`, `todas`, ou as abas da tela, em que cada missão está em uma só: `hoje`, `depois` e `passadas` (as canceladas ficam aqui); `conta` (as da pessoa, inclusive as que faltou), `empresa`, `funcao`, `de`, `ate`, `comVaga`, `semCheckin`, `comFalta`, `busca` (loja, unidade, pessoa ou função). Cada item traz `taxa`, em %. `equipe: [{ caso, conta, nome, status }]`: quem está na missão, menos quem saiu ou perdeu o lugar. Também `publicadaEm`, `ultimaReservaEm` e `cancelamento`, como em `/missoes/:id`.
Com `resumo=true`, vem também a conta do filtro inteiro: `resumo: { todas, agora, checkin, abertas, faltas, canceladas, pessoasSemCheckin, lugares, totalDeFaltas }`. Sem check-in, no resumo, é como no Início: só enquanto a missão acontece.
```json
{ "itens": [{ "id": "...", "state": "proxima", "role": "caixa", "name": "Operador de caixa", "date": "2026-12-27", "start": 9, "hours": 4, "rate": 20, "seats": 2, "reservadas": 1, "feitas": 0, "faltas": 0, "chegaram": 0, "semCheckin": [{ "conta": "...", "nome": "Ana Paiva", "minutos": 25 }], "valor": 0, "prepaid": true, "empresa": { "id": "...", "nome": "Mercado" }, "unidade": { "id": "...", "nome": "Centro" } }], "proximo": null, "total": 1 }
```

`reservadas`: com lugar. `chegaram`: fizeram check-in. `semCheckin`: quem passou da tolerância (`TOLERANCIA_MIN` da missão) sem check-in, com os minutos desde o começo. Lugar vazio é `seats` - `reservadas`.

### GET /missoes/:id
A missão com as pessoas e `casos: [{ id, person, status }]`. Também `chegaram`, `semCheckin` com os minutos, `publicadaEm`, `ultimaReservaEm` (ou nulo) e `notaContestada`: o id da que espera a equipe, ou nulo. O código da entrada não sai. `cancelamento`: `null` ou `{ "em": "...", "por": "Sônia", "motivo": "" }`. `motivo` vazio: a empresa não disse. É o texto do dia: trocar a lista depois não muda. Quem trabalha não recebe esse motivo em lugar nenhum.

A lista que a empresa vê ao cancelar é `cancelamento`, na chave `motivos` de `/conteudos`, com itens `{ "id": "nao-preciso", "nome": "Não preciso mais", "ligado": true }`; "Outro" não desliga. Para a empresa, chega em `GET /v1/config`, como `motivos.cancelamento: [["Não preciso mais", "Não preciso mais"], ...]`, só os ligados.

### GET /missoes/casos/:id
Os dois lados: `mission`, `person`, `historico` (quem, quando) e `suspensoes`. Entrada negada ainda sem decisão traz também `faltasRecentes` e `suspensaoPrevista`.

### GET /missoes/decididos
O que a equipe já decidiu, do mais novo. `?tipo=`: `horas`, `negadas`, `suspensoes`, `faltas`; `conta`, `empresa`, `de`, `ate`, `busca` (pessoa, empresa ou unidade).
```json
{ "itens": [{ "id": "812", "tipo": "horas", "decisao": "outro", "motivo": "...", "decididoEm": "...", "por": { "id": "...", "email": "equipe@exemplo.com" }, "hours": 4, "valor": 80, "participacao": "...", "person": { "id": "...", "name": "Ana Paiva" }, "place": "Mercado", "unit": "Centro", "mission": { "id": "...", "role": "caixa", "name": "Operador de caixa", "date": "2026-12-24", "start": 9, "hours": 4 } }], "proximo": null, "total": 1 }
```
`foto` e `caso`: o que cada lado disse, para reler. Em `horas`, também `horas: { from, to, hours }`, o horário que valeu. `hours` e `valor` só vêm em `horas`. Falta desfeita pela equipe: `decisao` é `desfeita`.

### GET /missoes/horas
Horários em disputa, do mais antigo. Item das três filas: `{ id, participacao, desde, foto, person, place, unit, caso, mission }`, com `mission.taxa` em %. Aqui o `cursor` é um texto: devolva como veio.

### POST /missoes/horas/:id/decisao
`{ "decisao": "pessoa", "motivo": "..." }`, `"loja"`, ou `{ "decisao": "outro", "from": "09:00", "to": "13:00", "motivo": "..." }`. 422 `ja-decidido`.

### GET /missoes/negadas
Entradas negadas em revisão. Cada uma traz `faltasRecentes`, as da janela da regra, e `suspensaoPrevista: { horas, dias }`, o que "falta" aplicaria agora.

### POST /missoes/negadas/:id/decisao
`{ "decisao": "certa", "motivo": "..." }` ou `"falta"`. 422 `ja-decidido`.

### GET /missoes/suspensoes
Faltas justificadas, com `on` e `until`, `suspensao: { ate }` com a hora certa (nula se já terminou) e `vez`: que falta é esta na janela da regra. O `id` é o da suspensão; `participacao` abre o caso.

### POST /missoes/suspensoes/:id/decisao
`{ "decisao": "aceitar", "motivo": "..." }` ou `"negar"`. Aceitar tira a falta e encurta a suspensão da falta seguinte. 422 `ja-decidido`, `missao-aberta`.

### GET /missoes/faltas
`?conta=&empresa=&busca=`: as faltas registradas, da mais nova. Item: `{ id, foto, vez, suspensao, justificativa, person, place, unit, marcadaEm, mission }`. `marcadaEm`: na falta antiga, sem esse registro, é o fim da missão. `suspensao: { ate }` só enquanto vale; `justificativa`: o id em `/missoes/suspensoes`, se espera a equipe.

### GET /missoes/faltas/:id
O que muda se a equipe desfizer. `cobra` é o lugar que a loja volta a pagar; `saldoDepois` pode ficar negativo. Sem saldo pago antes, os dois saldos são `null` e `cobra` é 0. `valorDoLugar`: quanto o lugar custa à loja, nos dois casos.
```json
{ "id": "...", "person": { "id": "...", "name": "Ana Paiva" }, "place": "Mercado", "unit": "Centro", "mission": { "id": "...", "role": "caixa", "name": "Operador de caixa", "date": "2026-12-25", "start": 9, "hours": 4 }, "marcadaEm": "...", "lojaAte": "...", "podeDesfazer": true, "volta": "confirmada", "cobra": 88, "saldo": 2088, "saldoDepois": 2000, "suspensao": { "ate": "..." }, "outraSuspensao": null }
```
`outraSuspensao` continua valendo, e pode encurtar. 422 `situacao`: já não há falta.

### POST /missoes/faltas/:id/desfazer
Sem prazo. `{ "motivo": "A loja marcou a pessoa errada" }`, que os dois lados leem → `{ "id", "status": "confirmada" }`. 422 `missao-cancelada`, ou a falta já foi desfeita.

## Turmas

### GET /turmas
`?situacao=`: `proximas`, `marcar` (terminou e falta dizer quem veio, a mais antiga primeiro), `encerradas` (feitas e canceladas, sem as que esperam a marca), `feitas`, `passadas`, `canceladas`, `todas`. Com `pessoas=sim`, cada turma traz `people`. `quantas` conta `proximas`, `marcar`, `encerradas`, `feitas` e `canceladas`, com a mesma busca. `?busca=`: nome ou endereço. `porMarcar`: quantas pessoas estão sem marca depois que a turma começa.
```json
{ "itens": [{ "id": "...", "name": "Caixa na prática", "text": "...", "curso": "caixa", "place": "Rua Exemplo, 10", "how": "Leve um documento.", "when": "Seg, 28/12, 9h às 12h", "date": "2026-12-28", "start": 9, "hours": 3, "seats": 20, "left": 19, "taken": 1, "canceled": false, "reason": "", "started": false, "over": false }], "proximo": null, "total": 1 }
```

### GET /turmas/enderecos
Os quatro últimos endereços usados: `{ "itens": ["Rua Exemplo, 10"] }`.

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
Ou uma marca para cada pessoa, até 500, sem repetir ninguém:
```json
{ "marcas": [{ "conta": "a", "marca": "concluiu" }, { "conta": "b", "marca": "faltou" }] }
```
Salva tudo ou nada: se uma pessoa não está na turma, ninguém é marcado. Mandar de novo não muda nem registra outra vez. 422 `cedo`, `turma-cancelada`.

## Pedidos

### GET /pedidos
`?grupo=`: `suporte`, `lgpd`, `seguro`, `conta`; `?situacao=`: `esperando` (padrão), `respondidos`, `encerrados`, `todos`; `busca` por nome, empresa, assunto ou texto. `ordem=recentes`: o que mudou por último primeiro. A resposta traz `grupos: { suporte, lgpd, seguro, conta }`, quantos há de cada na mesma situação e busca. Cada pedido traz também `foto`, `chegou` (dia e hora, como as mensagens), `criadoEm` e `esperaDesde`.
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

### POST /seguro/imagem
Reserva o lugar da imagem do seguro: `{ id, enviarPara, metodo, maximoMb }`. Mande o conteúdo em `enviarPara` (JPG, PNG ou WEBP, até 5 MB; a foto é refeita, sem a localização) e salve o `id` em `imagem`, na chave `seguro` de `/conteudos`. Só aparece depois de salvar, e segue a versão, o histórico e a auditoria do conteúdo. Vazio tira a imagem. 400 `dado-invalido`, campo `imagem`: não chegou inteira.

### GET /seguro/imagem/:id
A imagem, também antes de salvar. A que ninguém salvou sai depois de um dia; a que esteve em alguma versão fica, porque a versão pode voltar.

### POST /cursos/arquivos
Reserva o lugar da foto ou do PDF de uma aula: `{ id, enviarPara, metodo, maximoMb }`. Mande o conteúdo em `enviarPara` e salve o `id` em `lessons[].file`, na chave `cursos` de `/conteudos`.

### POST /cursos/videos
`{ "tamanho": 52428800 }` → `{ id, parteBytes, partes }`. O vídeo vai em pedaços. 413 `grande-demais`: passou de `CURSO_VIDEO_MB`.

### PUT /cursos/videos/:id/partes/:n
Um pedaço, de `parteBytes` bytes (o último, o que sobrar), a partir do 0. Repetir troca o anterior. 400 `arquivo`: incompleto, ou não é MP4 nem MOV.

### POST /cursos/videos/:id/concluir
Junta os pedaços: `{ id, tipo, tamanho }`. 400 `arquivo` se faltar algum. Repetir não muda nada.

### GET /cursos/arquivos/:id
O arquivo de uma aula, também antes de salvar. Aceita `Range`. O que ninguém salvou sai em 1 dia; o que saiu do curso, em 30.

### POST /revisoes/:id/decisao
`{ "aceita": true, "resposta": "..." }`. Aceitar reativa a conta, e a resposta traz `conta` com a situação em que ela ficou: a empresa que parou bloqueada volta bloqueada. 422 `ja-decidido`. Negar deixa a conversa aberta; com `"encerrar": true`, fecha.

### GET /avaliacoes
Notas contestadas. `?situacao=`: `analise` (padrão) ou `decididas`, com `situacao` (`aceita`: retirada, `negada`: mantida), `resposta` e `respondidaEm`; a retirada continua com as estrelas e o comentário. `?busca=`: pessoa, loja ou função. Traz `conta` e `foto` de quem trabalhou. `media: { nota, quantas, semEsta: { nota, quantas } }`: a média de agora de quem contestou e como fica sem a nota.

### POST /avaliacoes/:id/decisao
`{ "aceita": true, "resposta": "..." }`. Aceitar retira a nota. 422 `ja-decidido`.

### GET /camisetas
`?estado=`: `pagamento` (Pix para conferir, com `comprovante` e `total`), `pedida` (padrão), `separada`, `pronta`, `entregue`, `recusada`. `?busca=`: nome, tamanho ou como recebe. A resposta traz `estados`, quantas há em cada etapa. Cada item: `pedidaEm`, com a hora, e `foto`.

### POST /camisetas/etapa
Várias de uma vez, até 100: `{ "camisetas": ["a", "b"], "estado": "separada" }` → `{ "feitas": ["a"], "falhas": [{ "id": "b", "motivo": "etapa", "texto": "..." }] }`. A que outra pessoa já mudou não impede as outras. Recusar é uma por vez, com motivo.

### PATCH /camisetas/:id
Pix para conferir: `estado: "pagamento"` vai para `pedida` (o Pix caiu) ou `recusada`, com motivo. O registro guarda o valor.
Foto de quem já tem a camiseta: `modo: "foto"`, `estado: "analise"` e `arquivo`, o endereço da imagem. Vai direto para `entregue` (aprovada) ou `recusada`.
`{ "estado": "separada" }`, sem pular etapa, ou `{ "estado": "recusada", "motivo": "..." }`. 422 `etapa`.

### POST /contas/autonomo/:id/camiseta
`{ "recebeu": true }` → `{ "id", "camisetaEm" }`. Para a camiseta entregue em mãos, sem pedido, ou marcada por engano. Marcar um pedido como `entregue` faz o mesmo. É esta marca que libera o check-in quando `CAMISETA_OBRIGATORIA` está ligada.

### POST /contas/autonomo/:id/curso
`{ "curso": "caixa", "feito": true }` → `{ "id", "cursos" }`. Para o treinamento dado fora de uma turma, na empresa ou com a equipe. Abre a função na hora e avisa a pessoa. `false` desmarca, vale só para reserva nova e zera as aulas daquele curso. Repetir não muda nada. A ficha da pessoa traz `cursos`, com `origem`: `curso`, `turma`, `equipe`, `carteira` ou nula.

### GET /dicas
`?situacao=`: `analise`, `publicada`, `recusada`. `?busca=`: nome ou texto. `quantas` conta as três com a mesma busca. Cada dica tem `em`, `decididaEm` (nula enquanto espera) e `rosto`, a foto de quem mandou. Recusada pode ser publicada depois, e publicada pode sair do mural.

### POST /dicas/:id/decisao
`{ "decisao": "publicar", "assunto": "..." }` ou `{ "decisao": "recusar", "motivo": "..." }`. 422 `ja-decidido`.

## Comunidade

### GET /comunidade/fila
`?filtro=todos|analise|denuncias|contestacoes|retiradas|fora&busca=&limite=&cursor=`. `todos`: o que espera decisão, do mais denunciado ao mais antigo. `fora`: saiu do ar e não pediu revisão, do último ao primeiro. Os outros, os mais antigos primeiro. `quantos` conta todos os filtros com a mesma busca. `rosto`: a foto da pessoa; `saiuEm`: quando saiu do ar, ou nulo. Cada item: `{ tipo: "item" | "perfil", id, pai, texto, assunto, foto, situacao, motivo, em, denuncias, contestacao, de: { id, perfil, nome } }`. `pai` preenchido é comentário.

### GET /comunidade/itens/:id/foto
A imagem da publicação, também antes de aparecer. 404 sem foto.

### POST /comunidade/itens/:id/decisao
`{ decisao: "publicar" | "retirar", motivo, limitar? }`. `limitar: true`, só com `retirar`: a pessoa passa a só ler, na mesma decisão, e a resposta traz `perfil`. `retirar` exige motivo, que a pessoa lê. Fecha as denúncias e responde à contestação aberta. 422 `ja-decidido`: já tinha saído.

### POST /comunidade/perfis/:id/decisao
`{ decisao: "liberar" | "parar", motivo }`. `parar` exige motivo: a pessoa só lê, e o que publicou some enquanto durar. 422 `ja-decidido`.

## Regras e textos

### GET /regras
Cada regra com `porFuncao` (aceita exceção em `funcoes[].regras`), nome, explicação, unidade, limites, valor inicial e atual, e `textosACorrigir`.

#### Regras por função
`GET /regras` traz `porFuncao`: para cada função, cada regra que ela pode ter diferente, com `{ valor, de, geral }`. `de` é `"geral"` ou `"funcao"`.
Para criar uma exceção, mande `FUNCOES` inteira com `regras` no item: `{ "id": "caixa", "nome": "Operador de caixa", "centavos": 2000, "regras": { "HORAS_MAX": 10 } }`. Para voltar ao geral, tire a chave de `regras`. A ordem da lista é a ordem na tela.
Trocar a geral alcança só as funções sem exceção. `POST /regras/previa` diz em `funcoes` quais mudam. O conflito é conferido função por função e o erro traz o nome dela.

### POST /regras/previa
O que mudaria e o que segue como está, sem salvar. `avisos`: o que mostrar antes de salvar, como a duração máxima acima de 8 h. `funcoes`, em cada mudança: os ids que ela atinge; `null` se a regra não é por função.
```json
{ "base": 1, "valores": { "FALTA_DESFAZER_H": 24 } }
{ "versao": 1, "mudancas": [{ "regra": "FALTA_DESFAZER_H", "nome": "Prazo para desfazer uma falta", "unidade": "h", "vale": "reserva", "antes": 48, "depois": 24, "quando": "Vale para as reservas feitas depois da troca." }], "mudouNoMeio": [], "avisos": [], "textosACorrigir": [], "pedeSenha": false, "continuam": { "missoes": 0, "reservas": 1, "ganhos": 0, "antecipacoes": 0, "recargas": 0 } }
```

### POST /regras
`{ "base": 1, "valores": { "FALTA_DESFAZER_H": 24 }, "motivo": "...", "senha": "só se pedeSenha" }`. 409 `regra-mudou` · 422 `nada-mudou`, `pede-senha`, `senha-incorreta`.

### GET /regras/historico
`?regra=&quem=&de=&ate=`. Item: `{ versao, em, por, motivo, mudancas }`.

### GET /regras/versoes/:versao
Uma versão inteira.

### GET /conteudos/campos
Tudo o que se pode trocar, campo a campo, para a tela se montar sozinha: `{ campos, porFuncao, grupos, lugares, semContato }`. `porFuncao` são os campos de cada item de `funcoes`: com `excecao: true`, ausente segue a regra `geral`.
`{ "chave": "contatos", "campo": "whatsapp", "grupo": "Contatos", "nome": "WhatsApp do suporte", "ajuda": "Com DDD.", "tipo": "whatsapp", "max": 20, "obrigatorio": false, "chaves": "", "pedeSenha": true, "novoAceite": false, "vazio": "O botão some...", "onde": [{ "id": "entrar", "nome": "Entrada" }] }`. No `campo`, `*` é cada item da lista. `semContato: true`: ninguém consegue falar com a equipe fora do aplicativo, e o painel precisa avisar.

### GET /conteudos
`{ itens: [{ chave, grupo, nome, valor, versao, trocado, em, por, motivo }], chaves }`. `chaves` são as `{chaves}` dos textos, com o valor de hoje.

### GET /conteudos/:chave
Uma só. `?versao=` traz uma troca antiga daquela chave.

### GET /conteudos/historico
`?chave=&quem=&de=&ate=`. Item: `{ versao, chave, nome, inicial, em, por, motivo, mudancas: [{ campo, antes, depois }] }`. Com `valores=sim`, também `antes` e `valor`: o conteúdo inteiro antes e depois daquela troca, para voltar a ele.

### POST /conteudos/:chave/previa
`{ base?, valor }`. Confere e diz `mudancas`, `mudouNoMeio`, `avisos` e `pedeSenha`. Não grava.

### PUT /conteudos/:chave
`{ "base": 12, "valor": ..., "motivo": "...", "senha": "só se pedeSenha" }`. `base` é a `versao` que a pessoa abriu. 409 `conteudo-mudou`, com `mudancas` · 422 `nada-mudou`, `pede-senha`, `senha-incorreta`, `em-uso` · 400 `dado-invalido`, com o caminho em `campo` ("empresa.0.a"). Taxa da empresa escrita à mão: 400 com `trecho` e `sugestao`.

### POST /conteudos/:chave/voltar
`{ "versao": 9, "base": 12, "motivo": "...", "senha"? }`. Cria outra versão com o valor da 9.

### DELETE /conteudos/:chave
`{ "base": 12, "motivo": "...", "senha"? }`. Volta ao valor inicial. `legal` e `funcoes` não voltam.

### GET /avisos
Cada aviso: `{ versao, itens: [{ modelo, nome, area, obrigatorio, umFica, chaves: [{ nome, exemplo }], pede, canais: [{ id, nome, ligado, desliga }] }] }`. `area`: `autonomo`, `empresa`, `todos` ou `pedaco`, que é um trecho de outro aviso. `obrigatorio` diz por que não desliga ("dinheiro", "segurança", "dados pessoais"). `umFica`: cada canal desliga, e um precisa ficar. Os textos ficam na chave `avisos` de `/conteudos`: `{ titulo, texto, botao, sino, celular, email }`, só com os que o aviso tem.

### POST /avisos/:modelo/previa
`{ textos? }`: os daquele aviso, ainda sem salvar. Confere como ao salvar e devolve `{ modelo, nome, area, obrigatorio, titulo, texto, botao, sino, celular, email }`, com dados inventados. Canal que não sai vem `null`. `email` traz `{ assunto, texto, html }`: mostre o `html` em um `iframe` com `sandbox`.

### GET /emails
Os modelos de e-mail: `{ itens: [{ modelo, nome, grupo, exemplos: [{ numero, quando, nome }] }] }`. Os textos ficam na chave `emails` de `/conteudos`, um objeto por modelo; `moldura` é o rodapé de todos.

### POST /emails/:modelo/previa
`{ textos? }`: os textos daquele modelo, ainda sem salvar. Sem eles, os que valem. Confere como ao salvar e devolve `{ modelo, itens: [{ numero, quando, nome, remetente, assunto, texto, html }] }`, um por situação, com dados inventados. Mostre o `html` em um `iframe` com `sandbox`.

### POST /emails/:modelo/teste
`{ textos?, exemplo? }`. Manda o exemplo de número `exemplo` (0 se faltar) para o e-mail de quem pediu, com `[Teste]` no assunto: `{ enviado, para, assunto }`. `enviado: false`: a API está no modo registro. 502 `email-nao-saiu` · 429 depois de 20 na hora.

## Arquivos

### GET /armazenamento
```json
{ "onde": "cloudflare", "quantos": 1240, "bytes": 1310000000, "maior": 9800000, "guardados": 3, "trocados": 12, "apagando": 0,
  "tipos": [{ "id": "documentos", "quantos": 640, "bytes": 800000000 }], "meses": [{ "mes": "2026-12", "quantos": 210, "bytes": 240000000 }] }
```
`onde`: `cloudflare` ou `servidor`. `guardados`: documentos de quem já saiu, com dia para apagar. `trocados`: versões antigas, que ainda ocupam espaço. `apagando`: já saíram do banco e esperam a limpeza. `tipos`, do maior para o menor: `documentos`, `contratos`, `fotos`, `anexos`, `comprovantes`, `comunidade`, `seguro`. `meses`: os últimos 6, com o que entrou e ainda está guardado. Nunca traz conta, bucket nem chave.

### POST /armazenamento/teste
Guarda, abre e apaga um arquivo de teste. `{ ok, texto }`: a frase já é a da tela. Fica na auditoria como `armazenamento.testar`.

## Donos

### GET /donos
```json
{ "contas": [{ "id": "...", "email": "equipe@exemplo.com", "dono": true, "situacao": "ativa" }] }
```

### PUT /donos/:id
`{ "dono": true, "senha": "..." }`. Responde a lista. Todos os donos recebem um e-mail. 404 `nao-existe` · 422 `senha-incorreta`, `ultimo-dono`, `conta-desativada`.

### POST /acessos
`{ "email": "...", "senha": "..." }`, com a senha de quem dá o acesso. 201 com a lista de `GET /donos`. A conta nasce sem senha conhecida: a pessoa recebe o e-mail `acesso-equipe` e cria a dela em Esqueci a senha. Todos os donos são avisados. 422 `ja-tem-acesso`, `senha-incorreta` · 429 depois de 20 na hora.

### PUT /acessos/:id
`{ "ativo": false, "senha": "..." }`. Desativar encerra as sessões na hora, e a entrada responde como a de quem não tem conta. 404 `nao-existe` · 422 `voce-mesmo`, `e-dono`, `senha-incorreta`.

## Gateway de pagamento

Ainda não liga o modo automático. O passo a passo está em [Efí](Efi.md). Nenhuma rota devolve valor inteiro.

### GET /gateway
`falta` é o que ainda impede ligar o automático, em frases prontas para a tela; `itens` traz o mesmo com `id`: `credencial`, `certificado`, `teste`, `avisos`, `comissao`, `fatura` e `parecer`. `automatico` diz se ele está ligado. `pareceres` traz a última resposta de cada um; `saida`, se os Pix estão parados, por quê e quantos esperam. Cada credencial traz também `avisoEm`: quando chegou o último aviso da Efí.
Para ligar ou voltar, troque a regra `MODO_FINANCEIRO` em `POST /regras`. Faltando algo, 422 `falta-para-ativar`, com `falta` e `itens`.
```json
{ "ambiente": "producao", "automatico": false, "falta": [], "aoTestar": "O teste cria um código Pix de R$ 0,01...", "credenciais": [{ "id": "...", "provedor": "efi", "ambiente": "producao", "situacao": "ativa", "clientId": "•••1111", "clientSecret": "•••2222", "chavePix": "•••", "reserva": 50, "certificado": { "digital": "9f2a11c0", "de": "...", "ate": "...", "vencido": false, "dias": 364 }, "teste": { "em": "...", "ok": true, "vale": true, "itens": [{ "item": "entrada", "ok": true, "texto": "A Efí aceitou o certificado e as chaves neste ambiente." }] }, "criadaEm": "...", "ativadaEm": "...", "antigaAte": null, "desligadaEm": null, "motivo": "" }] }
```

### POST /gateway/credenciais
`{ "senha", "ambiente": "teste" ou "producao", "clientId", "clientSecret", "certificado": ".p12 em base64", "senhaCertificado": "se houver", "chavePix", "chaveComissao": "a que recebe a comissão, opcional", "reserva": 50 }`. Responde 201 com a credencial em `rascunho`.
Para gravar por etapas, como a tela faz: `parcial: true`. O rascunho fica com o que veio, `completa` vem `false`, `certificado` vem `null` até o arquivo chegar, e testar ou pôr para valer responde 422 `falta`.
Para trocar só uma parte: `base` com o id de outra credencial, e só os campos novos. 400 `certificado` (com `campo`) · 422 `falta`, `ambiente`, `senha-incorreta` · 409 `desligada`.

### POST /gateway/credenciais/:id/testar
`{ "ciente": true }`. Mostre antes o texto `aoTestar`, de `GET /gateway`: um código de R$ 0,01 é criado e cancelado, e aparece no histórico da Efí. Sem `ciente`, 409 `confirme-o-teste` com o mesmo texto, e a Efí não é chamada. Não move dinheiro. Responde a credencial com `teste.itens`: `entrada`, `permissoes`, `saldo` e `chave`. Até 10 vezes em 10 minutos. 409 `desligada`.

### POST /gateway/credenciais/:id/ativar
`{ "senha", "outraConta": false }`. 409 `outra-conta`: a chave Pix mudou; peça a confirmação e mande `outraConta: true`. 409 `desligada` · 422 `sem-teste`, `ambiente`, `certificado-vencido`, `senha-incorreta`.

### POST /gateway/credenciais/:id/desligar
`{ "senha", "motivo", "mesmoAssim": false }`. Apaga os valores do banco. Não tem volta. 409 `em-uso`: o automático está ligado ou há dinheiro que passa por ela; peça a confirmação e mande `mesmoAssim: true` · 422 `senha-incorreta`.

### POST /gateway/credenciais/:id/avisos
`{ "senha" }`. Diz à Efí para onde mandar os avisos. Já acontece ao pôr a credencial para valer; use se falhou. 422 `nao-vale`, `sem-endereco` (falta `API_PUBLICA` no servidor) · 502 a Efí não aceitou.

### POST /gateway/pareceres
`{ "senha", "quem": "advogado", "contador" ou "gateway", "ok": true, "dia": "2026-12-25", "nota": "o que foi respondido, 10 letras ou mais" }`. Vale a última resposta de cada um, e o "não" também conta. Responde a lista atual.

### GET /gateway/conferencia
O dinheiro na conta da Efí cobre o que é das empresas e das pessoas? Consulta a Efí na hora.
```json
{ "naConta": 400, "bloqueado": { "total": 0, "contestacao": 0, "judicial": 0 }, "devido": 580, "emVoo": 0, "reserva": 50, "comissao": 8, "falta": 180, "sobra": 0, "aMais": 0, "devolucoes": 0, "cobre": false, "conferidaEm": "..." }
```
`bloqueado`: o que a Efí prendeu, por contestação de Pix (MED) ou ordem judicial. Nunca conta em `sobra`. `emVoo`: Pix que a Efí aceitou e ainda não confirmou. `aMais`: dinheiro sem dono no livro, como um depósito da equipe ou uma devolução sem registro. `devolucoes`: Pix devolvidos que a equipe precisa registrar. 422 `sem-gateway` · 502 a Efí não respondeu.

### GET /gateway/passagem
O saldo antigo das empresas que ainda pode passar para o automático: `{ "total", "unidades", "empresas", "livreNaConta", "falta", "cobre" }`.

### POST /gateway/passagem
`{ "senha", "total": 500 }`, com o `total` que a tela mostrou. Mande antes o dinheiro para a conta da Efí. O saldo que cada empresa vê não muda. 409 `valor-diferente`, `mudou-agora` · 422 `modo-manual`, `sem-saldo`, `falta-na-conta` (com `falta`).

### GET /gateway/comissoes
As 30 últimas: `{ "itens": [{ "id", "semana", "valor", "situacao", "motivo", "pagoEm", "criadaEm" }] }`.

### POST /gateway/comissoes
`{ "senha" }`. Pede agora a comissão da semana. Responde `{ "feita": true, "comissao" }` ou `{ "feita": false, "porque": "texto para a tela" }`. Repetir não paga de novo.

### POST /gateway/saida/tentar
Sem corpo. Tenta agora, sem esperar a próxima hora marcada. Se um Pix passar, a fila anda.

### PUT /gateway/credenciais/:id/reserva
`{ "senha", "reserva": 80.5 }`. O valor que fica na conta para tarifas e estornos. 409 `desligada` · 422 `senha-incorreta`.
