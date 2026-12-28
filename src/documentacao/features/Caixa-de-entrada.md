# Caixa de entrada provisória

Existe só com `EMAIL_MODO=caixa`. Em vez de sair por SMTP, cada e-mail fica guardado, cifrado, na tabela `caixa_mensagens`, e a pessoa lê em `/caixa-de-entrada`.

| Rota | O que faz |
|---|---|
| `GET /v1/caixa` | `{ligada}`, e com a caixa aberta, `email` e `mensagens` |
| `POST /v1/caixa/entrar` | Abre com o e-mail e a senha da conta |
| `GET /v1/caixa/:id` | A mensagem inteira. Marca como lida |
| `POST /v1/caixa/sair` | Fecha |

- A caixa fecha sozinha em uma hora, ao trocar a senha e ao sair.
- Um código usado, vencido ou trocado por outro volta com `vale: false`.
- As mensagens saem em 7 dias, e junto com a conta excluída.

## O que ela não faz
- **Protege menos que um e-mail de verdade:** a mesma senha abre a conta e a caixa, então o código deixa de ser uma segunda barreira.
- **Esqueci a senha:** sem a senha, a pessoa não abre a caixa para ver o código.
- **Convite para quem ainda não tem conta:** não há onde guardar.

Use só na demonstração. Antes de abrir ao público, ligue o SMTP.
