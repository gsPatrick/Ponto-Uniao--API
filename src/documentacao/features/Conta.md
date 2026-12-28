# Conta

Todas pedem sessão. Endereços a partir de `/api/v1/conta`.

| Rota | Corpo | Para quê |
|---|---|---|
| `GET /preferencias` | | Só o que a pessoa mudou; os padrões ficam no front |
| `PATCH /preferencias` | qualquer opção da área | Junta com o que já existe. O que é estado do servidor (`biometria`, `outroAparelho`, `duasEtapas`, `documentos`, `trocados`) vem calculado na base e aqui é recusado. `guia`: onde a pessoa parou no primeiro acesso (`dados`, `telas`, `feito` ou vazio); a conta aprovada e a do convite nascem em `dados` |
| `POST /preferencias/restaurar` | | Volta ao padrão, mantendo meta, reserva, o guia e, na equipe, o nome e os `conferidos` (Primeiros passos do painel) |
| `GET /sessoes` · `DELETE /sessoes/:id` | | Aparelhos conectados. Encerrar o atual também tira o cookie |
| `DELETE /sessoes` | | Sai de todos os outros aparelhos: `{ encerradas }` |
| `POST` e `DELETE /duas-etapas` | `senha` | Liga e desliga |
| `POST /contato` | `senha` e `email` ou `telefone` | Manda o código |
| `POST /contato/confirmar` | `code` | Aplica a mudança |

- `melhorar` ligado: o site manda `POST /v1/app/uso` com `tela`, `aparelho` e `instalado`, e a API só soma. Desligado, o pedido é ignorado (204).
- `vibrar`, `numero` e `pushDepois` valem só no aparelho e ficam na sessão.
- A lista de opções de cada área está em `conta.schema.js`. Opção nova no front entra lá.
- Sem SMS contratado, a troca de celular é confirmada pelo e-mail atual.

Erros: `dado-invalido` (400) · `senha-incorreta` (422) · `mesmo-contato` (422, o e-mail ou celular já é o da conta) · `email-ocupado` (409).
