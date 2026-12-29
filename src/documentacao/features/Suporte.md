# Suporte, revisão de conta, seguro, camiseta e nota

## Situações

Pedido: `enviado → atendimento → respondido → encerrado`. Escrever de novo volta para `enviado`; reabrir volta para `respondido` ou `enviado`.

Camiseta: `pagamento → pedida → separada → pronta → entregue`, ou `cancelada` enquanto está em `pedida` e não foi paga. A equipe pode recusar antes da entrega (`recusada`, com `motivo`); a pessoa vê o motivo e pode pedir de novo.

Já tenho a camiseta (28/12/2026): a pessoa envia uma foto usando a dela. Modo `foto`, `analise → entregue` ou `recusada`, com `motivo`. Aprovada, vale como recebida. O pedido que ainda estava em `pedida` sai quando a foto chega. Só imagem, uma por vez. Sem `camisetaEm`, reservar responde 422 `sem-camiseta`, se `CAMISETA_NA_RESERVA` estiver ligada.

Camiseta paga (29/12/2026): com `CAMISETA_VALOR` acima de zero, a pessoa paga por Pix na chave de `RECEBER` e envia o comprovante. O pedido nasce em `pagamento`, com o valor, a entrega e a versão da regra gravados: mudar o preço não mexe no que já foi pedido. A equipe confere no extrato e passa para `pedida`, ou recusa com motivo. Depois de pagar, a pessoa não cancela sozinha (`ja-paga`): fala com o suporte. O sistema não devolve dinheiro: recusou um pedido pago, a equipe devolve por Pix. Com valor zero e sem entrega, o pedido vai direto para `pedida`.

## Pedidos (`/api/v1/suporte`, com sessão)

| Rota | Para quê |
|---|---|
| `GET /pedidos?situacao=&limite=&cursor=` | Lista com a conversa, abertos primeiro |
| `POST /pedidos` | Abre um pedido |
| `POST /pedidos/:id/mensagens` | `{ texto?, anexos?: [id] }`. Um dos dois é obrigatório |
| `POST /anexos` | `{ nome }` → `{ id, enviarPara, metodo, maximoMb }` |
| `GET /anexos/:id?mini=sim` | O arquivo, ou a miniatura da imagem |
| `DELETE /anexos/:id` | Tira, antes de enviar a mensagem |
| `PATCH /pedidos/:id` | `{ situacao: "encerrado" \| "reaberto" }` |
| `DELETE /pedidos/:id` | Só encerrado. Some da lista; a equipe ainda vê |

```json
{ "tipo": "suporte", "assunto": "Pagamento", "texto": "O meu Pix não caiu ainda." }
```

O assunto precisa estar na lista da área em `GET /config`. A conversa da empresa aparece para todos os gestores dela.

## Anexos

Três passos: `POST /anexos`, `PUT` do conteúdo em `enviarPara` e o `id` em `anexos`, ao abrir o pedido ou na mensagem. Com anexo, pedido e mensagem trazem `anexos: [{ id, tipo, nome, tamanho, endereco }]`, com `tipo` `imagem` ou `pdf`, e a mensagem traz `tipo`.

- JPG, PNG, WEBP ou PDF, pelo conteúdo real, até `ANEXO_MB` (começa em 5 MB), e até `ANEXOS_POR_MENSAGEM` por mensagem (começa em 5). As duas são regras do painel. A foto é refeita, sem localização.
- 5 por mensagem, 30 por dia para cada pessoa e 300 para cada pessoa da equipe [EX], em `suporte.constants.js`.
- Abre quem vê o pedido. A equipe também, com registro na auditoria. Para os outros, 404.
- Não há endereço público nem assinado: o conteúdo está cifrado e só a API abre. O PDF sai com `nosniff` e CSP que não deixa executar nada.

**Guarda [EX]:** enquanto a conta existir. Do autônomo, sai ao excluir a conta. Da empresa, sai quando ela encerra: o gestor que sai deixa a conversa. O que não foi enviado sai em 1 dia. Pedido apagado pela pessoa continua com a equipe. O prazo final depende do advogado.

Erros: `arquivo` (400) · `grande-demais` (413) · `anexo-nao-chegou` (422) · `ja-enviado`, `em-andamento` (409) · `muitas-tentativas` (429) · `fora-do-ar` (502).

## Conta desativada (`/api/v1/conta/revisao`)

A sessão continua: a pessoa entra só para ver o motivo, levar os dados e pedir revisão. `GET` diz `{ conta, contaMotivo, revisao }`; `POST { texto }` pede. Na empresa, só o Responsável.

## Seguro, camiseta e nota

| Rota | Para quê |
|---|---|
| `GET /seguro` | Missões no período coberto e pedidos. `valendo: false`: ainda é exemplo |
| `GET /seguro/imagem/autonomo/:id` e `/empresa/:id` | A imagem do seguro. O `:id` é o campo `imagem` de `GET /seguro` e do `/v1/config`; vazio, não há imagem. Só abre a que já foi publicada, e só para quem entrou |
| `POST /seguro/pedidos` | `{ missao, lugar, dia, texto }` |
| `DELETE /seguro/pedidos/:id` | Retira |
| `GET`, `POST` e `DELETE /autonomo/camiseta` | `{ tamanho, modo, comprovante, total }`. Sem comprovante, quando há valor: 422 `falta-comprovante`. Preço trocado há mais de 24 horas: 409 `valor-mudou`. O `GET` também devolve `pix`, a chave para pagar. O tamanho vem da lista que a equipe mantém. Uma por vez |
| `POST /autonomo/camiseta/comprovante` | `{ id, enviarPara, maximoMb }`. Foto ou PDF; o `id` vai em `comprovante` no pedido |
| `POST /autonomo/camiseta/foto` e `/foto/confirmar` | O primeiro devolve `{ id, enviarPara, maximoMb }`; depois do envio, `{ arquivo }` põe a foto na fila da equipe |
| `PUT /app/nota` | `{ nota, notaTexto }`. Motivo obrigatório até três estrelas |

## Equipe (`/api/v1/equipe`)

| Rota | Para quê |
|---|---|
| `GET /pedidos?grupo=&situacao=` | Fila. Grupos: `suporte`, `lgpd`, `seguro`, `conta` |
| `GET` e `PATCH /pedidos/:id` | Abre (fica na auditoria); `atendimento` ou `encerrado` |
| `POST /pedidos/:id/mensagens` | Responde e avisa, sem o texto no aviso. Também aceita `anexos` |
| `POST`, `GET` e `DELETE /anexos` | Como os da pessoa. Abrir fica na auditoria |
| `GET /contas?area=&situacao=&busca=` | Com as missões ainda marcadas |
| `POST /contas/:area/:id/situacao` | `{ situacao: "desativada", motivo }` ou `{ situacao: "ativa" }` |
| `POST /revisoes/:id/decisao` | `{ aceita, resposta }`. Aceitar reativa |
| `GET /camisetas`, `PATCH /camisetas/:id` | Próxima etapa, sem pular, ou `{ estado: "recusada", motivo }` (10 letras ou mais) |
| `GET /avaliacoes`, `POST /avaliacoes/:id/decisao` | Nota contestada: `{ aceita, resposta }` |

Desativar **não** cancela missões já marcadas.

Erros: `aberto`, `encerrado`, `etapa`, `ja-separada`, `sem-endereco`, `conta-ativa`, `ja-decidido` (422) · 409 quando já existe pedido aberto · 404 para o que é de outra pessoa.
