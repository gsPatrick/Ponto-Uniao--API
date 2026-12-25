/** Gera o código para pagar uma fatura ou pôr saldo. Quem diz que foi pago é o banco. */
import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { Cobranca, Empresa, Fatura, Unidade, sequelize } from "../../models/index.js";
import { criarCobranca } from "../../providers/pagamentos/index.js";
import { conflito, foraDoAr, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm, instante, somarDias } from "../../utils/tempo.js";
import { BOLETO_DIAS, INFORMADA_DIAS, PIX_HORAS, RECARGA_VENCIDA_DIAS } from "../faturas/faturas.constants.js";

export const cobrancaTela = (c) => ({
  id: c.id, metodo: c.metodo, codigo: c.codigo, qr: c.metodo === "pix" ? c.codigo : null, valor: reais(c.centavos), venceEm: c.venceEm, situacao: c.situacao,
  criadaEm: c.criadoEm, por: c.pedidaPorNome, informadaEm: c.informadaEm ?? null, informadaPor: c.informadaPor ?? "",
  ...(c.faturaId && { bill: c.faturaId }), ...(c.unidadeId && { unit: c.unidadeId }), ...(c.pagaEm && { pagaEm: c.pagaEm }),
});
const fimDoDia = (dia) => new Date(instante(somarDias(dia, 1), 0) - 1000);
function prazo(metodo, vencimento) {
  if (metodo === "pix") return daqui({ minutos: PIX_HORAS * 60 });
  const minimo = somarDias(diaEm(agora()), BOLETO_DIAS);
  return fimDoDia(vencimento > minimo ? vencimento : minimo);
}
const nova = (dados, gestor, transaction) => { const id = randomUUID(); return Cobranca.create({ id, idExterno: `cob-${id}`, empresaId: gestor.empresaId, codigo: "", situacao: "aberta", pedidaPor: gestor.id, pedidaPorNome: gestor.nome, ...dados }, { transaction }); };
/** A cobrança já está gravada com o nosso id: se o banco cair, a próxima tentativa continua esta mesma. */
async function pedirCodigo(cobranca, descricao) {
  if (cobranca.codigo) return cobrancaTela(cobranca);
  try {
    const { codigo } = await criarCobranca({ id: cobranca.idExterno, metodo: cobranca.metodo, centavos: cobranca.centavos, venceEm: cobranca.venceEm, descricao });
    return cobrancaTela(await cobranca.update({ codigo }));
  } catch (e) {
    log.error({ cobranca: cobranca.id, motivo: e.message }, "banco não gerou o código");
    throw foraDoAr("O banco está fora do ar. Tente de novo em instantes.");
  }
}
/** Abrir a folha de pagar várias vezes devolve o mesmo código enquanto ele vale. */
export async function cobrarFatura(gestor, faturaId, metodo) {
  const [cobranca, fatura] = await sequelize.transaction(async (transaction) => {
    await Empresa.findByPk(gestor.empresaId, { lock: true, transaction });
    const f = await Fatura.findOne({ where: { id: faturaId, empresaId: gestor.empresaId, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) }, transaction });
    if (!f) throw naoExiste("Não encontramos esta fatura.");
    if (f.situacao === "paga") throw conflito("ja-paga", "Esta fatura já foi paga.");
    const paga = await Cobranca.findOne({ where: { faturaId, situacao: "aberta", informadaEm: { [Op.gt]: daqui({ dias: -INFORMADA_DIAS }) } }, transaction });
    if (paga) throw conflito("pagamento-informado", `${paga.informadaPor} informou que já pagou esta fatura. Espere o banco confirmar.`);
    const viva = await Cobranca.findOne({ where: { faturaId, metodo, situacao: "aberta", centavos: f.totalCentavos, venceEm: { [Op.gt]: agora() } }, transaction });
    return [viva ?? await nova({ faturaId, metodo, centavos: f.totalCentavos, venceEm: prazo(metodo, f.vencimento) }, gestor, transaction), f];
  });
  return pedirCodigo(cobranca, fatura.competencia.replace("-", " "));
}
export async function cobrarRecarga(gestor, { unit, centavos, metodo }) {
  if (gestor.unidadeId && gestor.unidadeId !== unit) throw naoExiste("Não encontramos esta unidade.");
  if (!(await Unidade.count({ where: { id: unit, empresaId: gestor.empresaId, removidaEm: null } }))) throw naoExiste("Não encontramos esta unidade.");
  const cobranca = await sequelize.transaction(async (transaction) => {
    const e = await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (e.encerramentoPedidoEm) throw naoPermitido("empresa-encerrando", "A empresa está sendo encerrada, então não dá para pôr saldo.");
    // Quem volta à folha, ou troca de Pix para boleto e de volta, continua no mesmo código.
    const viva = await Cobranca.findOne({ where: { unidadeId: unit, faturaId: null, metodo, centavos, pedidaPor: gestor.id, situacao: "aberta", informadaEm: null, venceEm: { [Op.gt]: agora() } }, transaction });
    return viva ?? await nova({ unidadeId: unit, metodo, centavos, venceEm: prazo(metodo, "") }, gestor, transaction);
  });
  return pedirCodigo(cobranca, "SALDO");
}
async function achar(gestor, id, opcoes) {
  const c = await Cobranca.findOne({ where: { id, empresaId: gestor.empresaId }, include: { model: Fatura, as: "fatura", attributes: ["unidadeId"] }, ...opcoes });
  if (!c || (gestor.unidadeId && (c.unidadeId ?? c.fatura?.unidadeId) !== gestor.unidadeId)) throw naoExiste("Não encontramos esta cobrança.");
  return c;
}
export const verCobranca = async (gestor, id) => cobrancaTela(await achar(gestor, id));
/** "Já paguei" não dá baixa em nada: só avisa os outros gestores enquanto o banco não confirma. O Pix cai na hora e não precisa. */
export const informar = (gestor, id, sim) => sequelize.transaction(async (transaction) => {
  await Empresa.findByPk(gestor.empresaId, { lock: true, transaction });
  const c = await achar(gestor, id, { transaction });
  if (c.situacao === "paga") throw conflito("ja-paga", "Este pagamento já foi confirmado.");
  if (c.metodo !== "boleto") throw naoPermitido("so-boleto", "O Pix é confirmado na hora. Não precisa avisar.");
  if (c.situacao !== "aberta") throw conflito("cobranca-encerrada", "Este boleto não vale mais. Gere outro.");
  if (!sim) return cobrancaTela(await c.update({ informadaEm: null, informadaPor: "" }, { transaction }));
  return cobrancaTela(c.informadaEm ? c : await c.update({ informadaEm: agora(), informadaPor: gestor.nome }, { transaction }));
});
/** Recargas à espera do banco e as que venceram há pouco, para a pessoa continuar de onde parou. Pix e boleto do mesmo pedido aparecem uma vez. */
export async function recargas(gestor) {
  const lista = await Cobranca.findAll({ where: { empresaId: gestor.empresaId, faturaId: null, unidadeId: gestor.unidadeId ?? { [Op.ne]: null }, situacao: ["aberta", "vencida"], codigo: { [Op.ne]: "" }, venceEm: { [Op.gt]: daqui({ dias: -RECARGA_VENCIDA_DIAS }) } }, order: [["criadoEm", "DESC"]], limit: 50 });
  const vistos = new Set();
  const repetida = (c) => { const chave = `${c.unidadeId}:${c.centavos}:${c.pedidaPor}`; return vistos.has(chave) || !vistos.add(chave); };
  return lista.filter((c) => c.informadaEm || !repetida(c)).map(cobrancaTela);
}
