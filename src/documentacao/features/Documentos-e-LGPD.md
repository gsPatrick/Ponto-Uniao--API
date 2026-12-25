# Documentos, termos, LGPD e exclusão

## Situações

Documento: `falta → analise → ok`. Recusar volta para `falta`, com motivo e prazo. Em `docPedido`, `recusado: true` e `enviado` separam a recusa de um pedido que ainda não teve envio.

## Documentos (`/api/v1/documentos`, com sessão)

| Rota | Para quê |
|---|---|
| `GET /` | Enviados, pedido da equipe (`docPedido`), comprovantes e termos |
| `POST /:id` | Prepara o envio: devolve `{ id, enviarPara }` |
| `POST /:id/confirmar` | `{ arquivo }`. Manda para análise |
| `{ trocar: true }` nos dois | "Enviar outro": aceita documento em análise ou aprovado, que volta para a equipe |
| `GET /:id/arquivo?parte=` | Abre o que foi enviado |

Autônomo: `identidade`, `selfie`, `endereco`, `alimentos`. Empresa: `contrato-social`, `responsavel`, `procuracao`, só com o Responsável; o Financeiro vê só a cobrança.

**Equipe:** `GET /equipe/documentos?situacao=analise|pedidos`, `POST /equipe/contas/:id/documentos` e `POST /equipe/documentos/:id/decisao`.

```json
{ "decisao": "recusar", "motivo": "A imagem não está legível.", "ate": "2027-01-10" }
```

## Termos (`/api/v1/termos`)

`GET /` diz `falta`, `aceite`, `aceites` e o que mudou. `POST /aceite` com `{ versao }`: só a versão atual. Na empresa, o Responsável aceita por todos. A base da área traz `settings.termos` `{ versao, data, mudancas }`: a tela compara com `aceite` sem outra chamada.

## LGPD (`/api/v1/lgpd`)

| Rota | Para quê |
|---|---|
| `GET /copia` | Arquivo com os dados da pessoa. Cinco por hora |
| `GET` e `POST /pedidos` | `{ tipo, texto }`. Prazo de resposta: 15 dias, em `prazo` (também na base) |
| `DELETE /pedidos/:id` | Retira |

A cópia não leva código da loja, nome de outra pessoa nem recado da missão. O Responsável leva a empresa; os outros gestores, o próprio cadastro, as unidades que cuidam e, com acesso ao dinheiro, a cobrança.

## Excluir (`POST /api/v1/conta/excluir`)

```json
{ "senha": "...", "confirmacao": "EXCLUIR" }
```

`GET /conta/excluir` diz antes, sem mudar nada: `{ pendencias, inativada: { ate } | null }`.

Recusa com `conta-com-pendencia` (422) e `pendencias: [{ id, texto }]` enquanto houver:

- **Autônomo:** `missao`, `horas`, `receber`, `contestacao`.
- **Empresa:** `unico-responsavel` e, junto, `missao`, `horas`, `fatura`, `saldo`.

Tudo em uma transação; os arquivos saem do disco depois. E-mail e CPF ficam livres. A linha de `contas` continua, vazia, porque missões, ganhos e Pix apontam para ela.

Ficam com a empresa: logo, contrato, procuração e as conversas com o suporte.

Erros: `senha-incorreta` · `ja-aprovado`, `sem-arquivo`, `ja-decidido`, `nao-responsavel` (422) · `em-analise` (409).
