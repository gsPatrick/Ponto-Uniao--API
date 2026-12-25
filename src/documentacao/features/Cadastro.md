# Cadastro, arquivos, convites e equipe

## Situações

`email → dados → analise → aprovado → concluido`

Da análise também saem `corrigir` (trocar arquivo ou rever etapa) e `recusado` (corrigir ou pedir revisão).

## Cadastro (`/api/v1/cadastro`, com sessão)

| Rota | Para quê |
|---|---|
| `GET /` | Rascunho, situação, itens da análise e arquivos. O CPF vem escondido |
| `PATCH /` | Salva a etapa. Aceita campo pela metade |
| `POST /arquivos` | `{ papel }` → `{ id, enviarPara, metodo, maximoMb }` |
| `POST /enviar` | Confere **tudo** de novo e manda para análise |
| `POST` e `DELETE /revisao` | Pede ou desiste da revisão, se recusado |
| `POST /entrar` | Aprovado: cria a área. Repetir não duplica |

Papéis: autônomo `frente`, `verso`, `selfie`; empresa `contrato`, `frente`, `verso`, `procuracao`. `nova` é o arquivo pedido em `corrigir`. Documento criado no painel usa `doc:<id>`.

`GET /` traz `documentos`: `[{ id, nome, ajuda, texto, soFoto, exigido, papeis, enviado }]`. Vale a lista do dia em que o cadastro começou (`cadastros.conteudo_versao`). A conferência e a equipe seguem a mesma lista.

## Arquivos (`/api/v1/arquivos/:id/conteudo`)

`PUT` com o conteúdo bruto, até 10 MB; `GET` para ver. JPEG, PNG, WebP ou PDF, conferidos pelo conteúdo. A foto é refeita, sem localização. Anexo do suporte tem limite de 5 MB e não abre por aqui. Tudo é cifrado antes de ser guardado, na pasta ou no R2, e só o dono e a equipe abrem; a abertura pela equipe fica na auditoria.

**Ainda não há antivírus** para PDF.

## Convites (`/api/v1/convites/:token`, sem sessão)

`GET` diz a situação: `aberto`, `usado`, `cancelado`, `vencido` ou `invalido`. `POST /aceitar` com `nome`, `senha` e `aceite` cria o acesso e já entra. Vale sete dias. `temConta: true` avisa que o e-mail já abre outra empresa: aceitar responde `email-ocupado`.

## Equipe (`/api/v1/equipe`, só conta da equipe)

| Rota | Para quê |
|---|---|
| `GET /cadastros?situacao=&pagina=&limite=` | Fila, do mais antigo para o mais novo |
| `GET /cadastros/:id` | Tudo, com CPF completo |
| `POST /cadastros/:id/decisao` | Aprovar, corrigir ou recusar |

```json
{ "decisao": "corrigir", "motivo": "Falta pouco. Veja abaixo.", "corrigir": ["selfie", "dados"], "motivos": { "selfie": "Ficou escura.", "dados": "O nome não é o do documento." } }
```

`corrigir` aceita arquivos e etapas: `dados`, `endereco`, `recebimento` (autônomo); `empresa`, `responsavel`, `unidade`, `cobranca` (empresa). `motivos` é opcional, um texto por item. A pessoa recebe os dois em `GET /cadastro`, junto com `enviadoEm`.

Aceita `Idempotency-Key`. A pessoa recebe a resposta por e-mail.

Empresa aprovada começa com `modo: "saldo"` (paga antes, por Pix). Só com `FATURA_LIGADA` ela começa em `fatura`.

Erros: `cadastro-incompleto` (422, com `campo`) · `cadastro-fechado`, `cadastro-pendente`, `ja-decidido` (422) · `arquivo` (400) · `convite-usado` (409) · `convite-vencido`, `convite-cancelado` (410).
