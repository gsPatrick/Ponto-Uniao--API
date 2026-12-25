# Suporte, revisão de conta, seguro, camiseta e nota

## Situações

Pedido: `enviado → atendimento → respondido → encerrado`. Escrever de novo volta para `enviado`; reabrir volta para `respondido` ou `enviado`.

Camiseta: `pedida → separada → pronta → entregue`, ou `cancelada` enquanto está em `pedida`.

## Pedidos (`/api/v1/suporte`, com sessão)

| Rota | Para quê |
|---|---|
| `GET /pedidos?situacao=&limite=&cursor=` | Lista com a conversa, abertos primeiro |
| `POST /pedidos` | Abre um pedido |
| `POST /pedidos/:id/mensagens` | `{ texto }` |
| `PATCH /pedidos/:id` | `{ situacao: "encerrado" \| "reaberto" }` |
| `DELETE /pedidos/:id` | Só encerrado. Some da lista; a equipe ainda vê |

```json
{ "tipo": "suporte", "assunto": "Pagamento", "texto": "O meu Pix não caiu ainda." }
```

O assunto precisa estar na lista da área em `GET /config`. A conversa da empresa aparece para todos os gestores dela.

## Conta desativada (`/api/v1/conta/revisao`)

A sessão continua: a pessoa entra só para ver o motivo, levar os dados e pedir revisão. `GET` diz `{ conta, contaMotivo, revisao }`; `POST { texto }` pede. Na empresa, só o Responsável.

## Seguro, camiseta e nota

| Rota | Para quê |
|---|---|
| `GET /seguro` | Missões no período coberto e pedidos. `valendo: false`: ainda é exemplo |
| `POST /seguro/pedidos` | `{ missao, lugar, dia, texto }` |
| `DELETE /seguro/pedidos/:id` | Retira |
| `GET`, `POST` e `DELETE /autonomo/camiseta` | `{ tamanho, modo }`. Uma por vez |
| `PUT /app/nota` | `{ nota, notaTexto }`. Motivo obrigatório até três estrelas |

## Equipe (`/api/v1/equipe`)

| Rota | Para quê |
|---|---|
| `GET /pedidos?grupo=&situacao=` | Fila. Grupos: `suporte`, `lgpd`, `seguro`, `conta` |
| `GET` e `PATCH /pedidos/:id` | Abre (fica na auditoria); `atendimento` ou `encerrado` |
| `POST /pedidos/:id/mensagens` | Responde e avisa, sem o texto no aviso |
| `GET /contas?area=&situacao=&busca=` | Com as missões ainda marcadas |
| `POST /contas/:area/:id/situacao` | `{ situacao: "desativada", motivo }` ou `{ situacao: "ativa" }` |
| `POST /revisoes/:id/decisao` | `{ aceita, resposta }`. Aceitar reativa |
| `GET /camisetas`, `PATCH /camisetas/:id` | Próxima etapa, sem pular |
| `GET /avaliacoes`, `POST /avaliacoes/:id/decisao` | Nota contestada: `{ aceita, resposta }` |

Desativar **não** cancela missões já marcadas.

Erros: `aberto`, `encerrado`, `etapa`, `ja-separada`, `sem-endereco`, `conta-ativa`, `ja-decidido` (422) · 409 quando já existe pedido aberto · 404 para o que é de outra pessoa.
