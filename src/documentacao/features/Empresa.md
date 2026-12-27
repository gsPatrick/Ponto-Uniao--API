# Conta da empresa

Tudo em `/api/v1/empresa`, com sessão de gestor. Toda gravação fica na auditoria e aceita `Idempotency-Key`, menos remover gestor.

| Rota | Quem pode | Para quê |
|---|---|---|
| `GET /` | todos | Dados, cobrança, unidades, gestores, favoritos e bloqueados. Funciona com a empresa desativada, para ler o motivo |
| `PATCH /` | `conta` | `nome` (40), `segmento`, `telefone`, `email`, `sobre` (10 a 160) |
| `PATCH /cobranca` | `dinheiro` | `emailFatura`, `pagamento`, `pedido` (30), `limite`, `separar`, `autoHoras`, `modo`. Valem para a empresa inteira: quem cuida de uma unidade só recebe 403 |
| `POST /unidades`, `PATCH` e `DELETE /unidades/:id` | `conta` | `nome` (24), `cep`, `endereco`, `chegada` |
| `POST /gestores`, `PATCH` e `DELETE /gestores/:id` | `pessoas` | `nome`, `email`, `papel`, `unidade` (vazio = todas) |
| `DELETE /gestores/:id`, com o próprio id | todos | Deixar a empresa. Funciona também com a empresa desativada |
| `GET /gestores/:id/convite` | `pessoas` | `{ link, conviteVenceEm }`. O endereço do convite pendente, para copiar de novo |
| `POST /gestores/:id/convite` | `pessoas` | Envia outro convite. O anterior para de valer |
| `GET /avaliacoes?unidade=&estrelas=&cursor=` | todos | O que as pessoas acharam da empresa |
| `GET /gastos.csv?mes=&unidade=` | `dinheiro` | Uma linha por pessoa que trabalhou |

Quem cuida de uma unidade só recebe a dela e os gestores que a alcançam. `razao`, `cnpj`, `desde`, `procuracao` e a situação só a equipe muda.

## Unidades

- Nome único na empresa, sem diferenciar maiúsculas.
- O CEP define o fuso. CEP que não existe é recusado; consulta fora do ar não impede de salvar.
- Não remove a última, nem com missão aberta, saldo ou recarga esperando pagamento.
- Unidade com gestor que cuida só dela, ou com convite para ela, não sai (`com-gestor`): antes, a pessoa muda de unidade ou perde o acesso.

## Gestores

- Convite só como `gerente` ou `financeiro`. Vira `dono` quem já entrou.
- Sempre resta um responsável que já entrou e está ativo. A empresa fica travada durante a mudança, então dois pedidos juntos não deixam a conta sem ninguém.
- Não contam como Responsável ativo: convite pendente, conta desativada e conta com exclusão pedida.
- Remover é revogar: a linha fica com o nome, porque missões, recargas e auditoria apontam para ela. Sair sozinho marca `proprio: true` na auditoria.
- Quem saiu não entra mais (`sem-empresa`) e pode ser convidado de novo com o mesmo e-mail.
- Papel e unidade valem no pedido seguinte da pessoa.
- Remover quem já entrou pede `{ "senha" }` e derruba as sessões. Cancelar convite não pede.
- O e-mail de quem já entrou só a própria pessoa muda. No convite pendente, trocar o e-mail envia outro convite.
- `link` vem na resposta que cria o convite e em `GET /gestores/:id/convite`. O banco guarda só o resumo dele: o código é refeito com o id, o número do envio (`convite_envio`) e uma chave tirada de `CHAVE_DADOS`.
- `link` é `null` se o convite foi aceito, venceu, ou é de antes do `convite_envio`: reenviar cria outro. Reenviado, trocado o e-mail ou cancelado, o endereço de antes não abre mais.
- O endereço vale como uma senha: nunca vai para a base, a repetição, a auditoria, o canal ao vivo ou o registro.

```json
{ "nome": "Rui Tavares", "email": "rui@loja.com", "papel": "gerente", "unidade": "" }
```

Erros: `nome-repetido`, `email-repetido`, `ja-entrou` (409) · `ultima-unidade`, `missao-aberta`, `com-saldo`, `recarga-aberta`, `com-gestor`, `unico-responsavel`, `ainda-nao-entrou`, `email-da-pessoa`, `convite-usado`, `senha-incorreta` (422) · `sem-permissao` (403).

## O que cada papel recebe da cobrança
Vale na base, em `GET /v1/empresa`, na resposta de `PATCH /cobranca` e na cópia dos dados. Campo que a pessoa não pode ver não vem.
- Todos: `autoHoras` e `modo`.
- Com `dinheiro`: também `emailFatura`, `pagamento`, `pedido` e `separar`.
- Com `dinheiro` e a empresa toda: também `limite`. No sino, a linha do limite do mês segue a mesma regra (`veOLimite`, em `middlewares/perfil.js`).
