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
| `POST /v1/equipe/empresas/:id/encerramento/concluir` | Equipe | Encerra na hora, se não falta nada |
| `POST /v1/equipe/empresas/:id/devolucao` | Equipe | `{ valor, comprovante }`: registra o saldo que já foi devolvido por fora |

1. Missão ou horas em aberto impedem o pedido (422 `empresa-com-pendencia`).
2. Com o pedido feito, ninguém publica nem põe saldo (`empresa-encerrando`), e a última fatura fecha na hora.
3. A tarefa `encerramentos` termina quando não há fatura, saldo, crédito, contestação nem recarga já paga à espera da conferência. O pedido cancela as outras recargas em aberto; a que alguém informou como paga continua valendo até a equipe responder. Se o dinheiro chegar depois de encerrada, vira o problema `recarga-de-encerrada`, para a equipe devolver.
4. Bloqueada, desativada ou em verificação, a empresa espera, e o CNPJ continua preso.

Somem os acessos de todos os gestores, os dados pessoais deles, a logo, os modelos, os favoritos e os contatos. Ficam missões, horas, faturas, razão social, CNPJ, contrato e procuração. O CNPJ fica livre para um cadastro novo.

## Turmas e alertas

Excluir ou só inativar a conta libera na hora os lugares nas turmas que ainda não começaram. Inativada, o e-mail diz quais. Excluir apaga também inscrições e alertas junto com os dados.

Quem enviou um arquivo com alerta aberto ou confirmado, autônomo ou gestor, pede a exclusão e a conta só fica inativada:

- RG, selfie e documentos ficam, trave ou não a regra a conta. O pedido feito antes do alerta também espera: `terminarExclusoes` confere de novo com a conta travada, e `esvaziarConta` se recusa a apagar.
- Quando a equipe limpa o alerta, a exclusão termina sozinha. Confirmado, continua guardado.
- A resposta e o e-mail são neutros. Antes de pedir, a pessoa baixa a cópia dos dados; depois, pede ao suporte.
- **Depende do advogado:** por quanto tempo guardar depois de confirmado. Até lá, só a equipe solta. No código, `enviouSobAlerta`, em `alertas.service.js`.

O encerramento da empresa espera do mesmo jeito, também com a regra desligada e com o pedido feito antes do alerta.

## Registros de acesso

A política promete guardar os registros de acesso por pelo menos 6 meses. Ao excluir a conta, as sessões param na hora, e `registros_acesso` guarda só IP, entrada e último uso.

- `referencia` é embaralhada com `CHAVE_BUSCA`: nem o id da conta fica na tabela. Trocar essa chave faz perder a ligação.
- **Documentos de quem exclui a conta:** `GUARDA_DOCUMENTOS_MESES`. 0 apaga na hora. Com prazo, o dia de apagar (`arquivos.guardar_ate`) é marcado na saída, e trocar a regra depois não mexe em quem já saiu. A foto do perfil sai sempre na hora.
- **Contrato e procuração da empresa que encerra:** `GUARDA_CONTRATO_MESES`. 0 é sem prazo.
- O documento guardado só abre para quem registrou o pedido oficial nas últimas 24 horas; sem isso, 422 `pede-motivo`. A lista vem em `documentos`, na resposta de `POST /equipe/registros-de-acesso`.
- Só a equipe vê, em `POST /equipe/registros-de-acesso`, com motivo. A consulta fica na auditoria como `acesso.ver-registros`.
- O prazo é a regra `GUARDA_ACESSO_MESES`. O mínimo de 6 está no código e no banco, porque é o piso da lei: o painel só aumenta.
- `GET /equipe/registros-de-acesso` lista as contas excluídas que ainda têm registro no prazo: só código, tipo, dia da exclusão e até quando. Não guarda nada para isso: refaz a referência de cada conta excluída e compara. Abrir fica na auditoria como `acesso.ver-excluidas`.
- Cada registro guarda o prazo do dia da exclusão (`guarda_meses`). Aumentar a regra não alcança quem já saiu.
- A tarefa `limpeza` apaga em lotes.
