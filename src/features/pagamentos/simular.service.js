/** Faz o papel do banco nos testes locais: assina um aviso e entrega pela mesma porta. Não existe em produção. */
import { env } from "../../config/env.js";
import { Auditoria, Cobranca } from "../../models/index.js";
import { assinar } from "../../providers/pagamentos/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { receberAviso } from "./aviso.service.js";
import { cobrancaTela } from "./cobrar.service.js";

export const existeSimulacao = ({ producao, PAGAMENTOS_MODO }) => !producao && PAGAMENTOS_MODO !== "manual";
export async function pagarCobranca(equipe, id, centavos, ip) {
  if (!existeSimulacao(env)) throw naoExiste("Este endereço não existe na API.");
  const c = await Cobranca.findByPk(id);
  if (!c) throw naoExiste("Não encontramos esta cobrança.");
  await Auditoria.create({ contaId: equipe.id, acao: "pagamento.simular", alvo: id, ip, em: agora() });
  const bruto = JSON.stringify({ tipo: "cobranca", id: c.idExterno, situacao: "paga", centavos: centavos ?? c.centavos, em: agora().toISOString() });
  return { resultado: await receberAviso({ bruto, assinatura: assinar(bruto) }), cobranca: cobrancaTela(await c.reload()) };
}
