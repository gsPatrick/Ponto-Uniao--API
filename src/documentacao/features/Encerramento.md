# Sair do Ponto União

## Excluir a conta: `POST /v1/conta/excluir`

| Situação | O que acontece | Resposta |
|---|---|---|
| Nada em aberto | Os dados são apagados na hora; CPF e e-mail ficam livres | 204 |
| Suspensa | A conta fica **inativada**: ninguém entra, e o CPF continua preso. Quando a suspensão termina, a tarefa `exclusoes` apaga os dados | 200 `{ situacao: "inativada", ate }` |
| Desativada pela equipe | Igual, sem prazo. Termina quando a equipe reativar | 200 com `ate: null` |
| Missão, horas ou valor em aberto | Recusa e diz o que falta | 422 `conta-com-pendencia` |

`GET /v1/conta/excluir` antecipa a resposta: `{ pendencias: [{ id, texto }], inativada: { ate } }`, ou `inativada: null` quando apaga na hora.

Quem tenta outro cadastro com o CPF recebe 409 `conta-suspensa`, sem data nem motivo: quem digita o número pode não ser a pessoa. Quem entra com a senha certa recebe 403 `conta-suspensa`, com a data. CNPJ de empresa bloqueada ou desativada também responde 409 `conta-suspensa`.

## Encerrar a empresa

| Rota | Quem | O que faz |
|---|---|---|
| `GET /v1/empresa/encerramento` | Responsável | `situacao` (`nenhum`, `pedido`, `encerrada`), `pendencias`, `podePedir`, `devolver` (saldo e créditos que voltam) e `pagar` (faturas em aberto), em reais |
| `POST /v1/empresa/encerramento` | Responsável | `{ senha, confirmacao: "ENCERRAR" }` |
| `DELETE /v1/empresa/encerramento` | Responsável | Desiste, enquanto não terminou |
| `GET`, `POST`, `DELETE /v1/equipe/empresas/:id/encerramento` | Equipe | O mesmo, com `{ motivo }` |
| `POST /v1/equipe/empresas/:id/devolucao` | Equipe | `{ valor, comprovante }`: registra o saldo que já foi devolvido por fora |

1. Missão ou horas em aberto impedem o pedido (422 `empresa-com-pendencia`).
2. Com o pedido feito, ninguém publica nem põe saldo (`empresa-encerrando`), e a última fatura fecha na hora.
3. A tarefa `encerramentos` termina quando não há fatura, saldo, crédito nem contestação.
4. Bloqueada ou desativada, a empresa espera, e o CNPJ continua preso.

Somem os acessos de todos os gestores, os dados pessoais deles, a logo, os modelos, os favoritos e os contatos. Ficam missões, horas, faturas, razão social, CNPJ, contrato e procuração. O CNPJ fica livre para um cadastro novo.
