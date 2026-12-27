/** O dinheiro da empresa chegou (ou não). Dá baixa uma vez, só com o valor certo. */
import { Cobranca, Empresa, Fatura, sequelize } from "../../models/index.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { avisarRecargaConfirmada } from "../avisos/avisos-prontos.service.js";
import { liberarSePagou } from "../faturas/bloqueio.service.js";
import { FORMA } from "../faturas/faturas.constants.js";
import { lancar } from "../saldo/saldo-lancar.service.js";
import { anotarProblema } from "./problemas.service.js";

/** A fatura vira paga, os outros códigos dela deixam de valer e a empresa é avisada. */
export async function baixarFatura(f, empresa, { metodo, em }, transaction) {
  await f.update({ situacao: "paga", pagaEm: em, metodo }, { transaction });
  await Cobranca.update({ situacao: "cancelada" }, { where: { faturaId: f.id, situacao: "aberta" }, transaction });
  await avisar({ empresa: empresa.id, unidade: f.unidadeId, permissao: "dinheiro", modelo: "fatura-paga", dados: { mes: nomeDoMes(f.competencia).toLowerCase() }, chave: `fatura-paga:${f.id}` }, transaction);
  return liberarSePagou(empresa, transaction);
}
async function pagarFatura(c, empresa, em, transaction) {
  const f = await Fatura.findByPk(c.faturaId, { lock: true, transaction });
  if (f.situacao === "paga") return anotarProblema("fatura-em-dobro", c.id, { fatura: f.id, centavos: c.centavos }, transaction);
  // Um código antigo, de antes de um crédito, cobre a fatura e sobra: a equipe devolve a diferença.
  if (c.centavos > f.totalCentavos) await anotarProblema("fatura-a-mais", c.id, { fatura: f.id, sobra: c.centavos - f.totalCentavos }, transaction);
  return baixarFatura(f, empresa, { metodo: c.metodo, em }, transaction);
}
/** Entra na parte do saldo em que o pedido nasceu, porque é nessa conta que o dinheiro está. Entra o que chegou de verdade: a equipe pode ter visto outro valor na conta. */
export async function porSaldo(c, empresa, transaction) {
  const centavos = c.recebidoCentavos ?? c.centavos;
  // Ninguém mais entra nesta empresa: a equipe devolve o dinheiro por fora.
  if (empresa.situacao === "encerrada") return anotarProblema("recarga-de-encerrada", c.id, { empresa: empresa.id, centavos }, transaction);
  await lancar({ unidadeId: c.unidadeId, tipo: "recarga", centavos, por: c.pedidaPorNome, texto: FORMA[c.metodo], chave: `recarga:${c.id}`, modo: c.modo }, transaction);
  await avisarRecargaConfirmada(c, transaction);
}
/** Pagamento atrasado, de um código já vencido ou cancelado, ainda é dinheiro que entrou: vale. */
export async function aplicarCobranca({ id, situacao, centavos, em }) {
  const alvo = await Cobranca.findOne({ where: { idExterno: String(id) }, attributes: ["id", "empresaId"] });
  if (!alvo) { await anotarProblema("sem-dono", id, { tipo: "cobranca", centavos }); return "ignorado"; }
  return sequelize.transaction(async (transaction) => {
    const empresa = await Empresa.findByPk(alvo.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const c = await Cobranca.findByPk(alvo.id, { lock: true, transaction });
    if (c.situacao === "paga") return "repetido";
    if (situacao !== "paga") {
      if (c.situacao !== "aberta" || !["vencida", "cancelada"].includes(situacao)) return "ignorado";
      await c.update({ situacao }, { transaction });
      return situacao;
    }
    if (centavos !== c.centavos) { await anotarProblema("valor-diferente", c.id, { esperado: c.centavos, veio: centavos ?? null }, transaction); return "divergente"; }
    const quando = em && em <= agora() ? em : agora();
    await c.update({ situacao: "paga", pagaEm: quando }, { transaction });
    if (c.faturaId) await pagarFatura(c, empresa, quando, transaction); else await porSaldo(c, empresa, transaction);
    return "paga";
  });
}
