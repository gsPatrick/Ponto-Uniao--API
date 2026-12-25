/** Quem pode se inscrever em curso presencial. É o único lugar que decide. */
import { Conta } from "../../models/index.js";
import { naoPermitido, semSessao } from "../../utils/app-error.js";
import { contaEmVerificacao } from "../alertas/alertas.service.js";

/**
 * Chamar com a linha do autônomo travada: a desativação espera a mesma fila. `valores`: as regras de agora, porque a inscrição é uma ação nova.
 * Suspensa entra sempre: curso não é missão. Quem já está na turma não passa por aqui.
 */
export async function conferirQuemEntra(contaId, valores, transaction) {
  if (!(await Conta.count({ where: { id: contaId, situacao: "ativa", excluidaEm: null, exclusaoPedidaEm: null }, transaction }))) throw semSessao();
  if (!valores.VERIFICACAO_ENTRA_TURMA && await contaEmVerificacao(contaId, transaction)) throw naoPermitido("conta-em-verificacao", "Sua conta está em verificação. Por enquanto não dá para se inscrever. Se precisar, fale com o suporte.");
}
