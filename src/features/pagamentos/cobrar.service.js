/** Gera o código para pagar uma fatura ou pôr saldo. Quem diz que foi pago é o banco. */
import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { regra } from "../../config/regras.js";
import { Arquivo, Cobranca, Empresa, Fatura, Unidade, sequelize } from "../../models/index.js";
import { gatewayAtual } from "../../providers/pagamentos/efi/aberta.js";
import { COM_BANCO, provedorDe } from "../../providers/pagamentos/index.js";
import { AppError, conflito, foraDoAr, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { emReais } from "../../utils/moeda.js";
import { log } from "../../utils/log.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm, instante, somarDias } from "../../utils/tempo.js";
import { regrasAgora } from "../regras/regras.service.js";
import { faseDe, papelDaRecarga } from "../saldo/recarga-fase.js";
import { pedeComprovante, regraDaRecarga } from "../saldo/recarga-regra.js";

/** Sem código: a empresa paga na chave do Ponto União, avisa, e a equipe confere. `pix` nulo: ela combina com a equipe. */
const semBanco = (c) => provedorDe(c).esperaEquipe;
export const cobrancaTela = (c) => ({
  id: c.id, metodo: c.metodo, codigo: c.codigo, qr: c.metodo === "pix" ? c.codigo : null, valor: reais(c.centavos), venceEm: c.venceEm, situacao: c.situacao,
  criadaEm: c.criadoEm, por: c.pedidaPorNome, informadaEm: c.informadaEm ?? null, informadaPor: c.informadaPor ?? "",
  ...(c.faturaId && { bill: c.faturaId, daEquipe: semBanco(c), pix: semBanco(c) ? c.receber ?? null : null }), ...(c.unidadeId && { unit: c.unidadeId }), ...(c.pagaEm && { pagaEm: c.pagaEm }),
});
const fimDoDia = (dia) => new Date(instante(somarDias(dia, 1), 0) - 1000);
function prazo(metodo, vencimento, valores) {
  if (metodo === "pix") return daqui({ minutos: valores.FATURA_PIX_H * 60 });
  const minimo = somarDias(diaEm(agora()), valores.BOLETO_DIAS);
  return fimDoDia(vencimento > minimo ? vencimento : minimo);
}
const nova = (dados, gestor, transaction) => { const id = randomUUID(); return Cobranca.create({ id, idExterno: `cob-${id}`, empresaId: gestor.empresaId, codigo: "", situacao: "aberta", pedidaPor: gestor.id, pedidaPorNome: gestor.nome, ...dados }, { transaction }); };
/** A cobrança já está gravada com o nosso id: se o banco cair, a próxima tentativa continua esta mesma. */
async function pedirCodigo(cobranca, descricao) {
  if (cobranca.codigo) return cobrancaTela(cobranca);
  try {
    const { codigo } = await provedorDe(cobranca).criarCobranca({ id: cobranca.idExterno, metodo: cobranca.metodo, centavos: cobranca.centavos, venceEm: cobranca.venceEm, descricao });
    return cobrancaTela(await cobranca.update({ codigo }));
  } catch (e) {
    if (e instanceof AppError) throw e; // "só por Pix" não é banco fora do ar
    log.error({ cobranca: cobranca.id, motivo: e.message }, "banco não gerou o código");
    throw foraDoAr("O banco está fora do ar. Tente de novo em instantes.");
  }
}
/** Alguém disse que já pagou, e ainda está no tempo de espera que valia quando a cobrança foi gerada. Quando quem confere é a equipe, espera a resposta dela. */
const informadaHaPouco = () => sequelize.literal(`(coalesce(provedor, ${sequelize.escape(provedorDe().nome)}) = 'manual' AND informada_em IS NOT NULL OR informada_em > ${sequelize.escape(agora())}::timestamptz - ${regraSql("PAGAMENTO_INFORMADO_DIAS", "regra_versao")} * interval '1 day')`);
/** Abrir a folha de pagar várias vezes devolve o mesmo código enquanto ele vale. */
export async function cobrarFatura(gestor, faturaId, metodo) {
  const [cobranca, fatura] = await sequelize.transaction(async (transaction) => {
    await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const f = await Fatura.findOne({ where: { id: faturaId, empresaId: gestor.empresaId, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) }, transaction });
    if (!f) throw naoExiste("Não encontramos esta fatura.");
    if (f.situacao === "paga") throw conflito("ja-paga", "Esta fatura já foi paga.");
    const paga = await Cobranca.findOne({ where: { faturaId, situacao: "aberta", [Op.and]: informadaHaPouco() }, transaction });
    if (paga) throw conflito("pagamento-informado", `${paga.informadaPor} informou que já pagou esta fatura. Espere ${semBanco(paga) ? "a nossa equipe" : "o banco"} confirmar.`);
    const { versao, valores } = await regrasAgora(transaction), { receber } = await regraDaRecarga(transaction);
    const viva = await Cobranca.findOne({ where: { faturaId, metodo, situacao: "aberta", centavos: f.totalCentavos, venceEm: { [Op.gt]: agora() } }, transaction });
    return [viva ? await comDestino(viva, receber, transaction) : await nova({ faturaId, metodo, receber, centavos: f.totalCentavos, venceEm: prazo(metodo, f.vencimento, valores), regraVersao: versao }, gestor, transaction), f];
  });
  return pedirCodigo(cobranca, fatura.competencia.replace("-", " "));
}
/** No manual não há código: a empresa paga ao Ponto União e a equipe confere. No automático, o pedido nasce na conta do gateway que vale agora, e termina nela. */
export async function cobrarRecarga(gestor, { unit, centavos, metodo = "pix" }) {
  if (gestor.unidadeId && gestor.unidadeId !== unit) throw naoExiste("Não encontramos esta unidade.");
  if (!(await Unidade.count({ where: { id: unit, empresaId: gestor.empresaId, removidaEm: null } }))) throw naoExiste("Não encontramos esta unidade.");
  const cobranca = await sequelize.transaction(async (transaction) => {
    const e = await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (e.encerramentoPedidoEm) throw naoPermitido("empresa-encerrando", "A empresa está sendo encerrada, então não dá para pôr saldo.");
    const regra = await regraDaRecarga(transaction);
    if (centavos < regra.minimo * 100) throw naoPermitido("valor", `O mínimo é ${emReais(regra.minimo * 100)}.`, { campo: "value" });
    if (centavos > regra.maximo * 100) throw naoPermitido("valor", `O máximo é ${emReais(regra.maximo * 100)}.`, { campo: "value" });
    if (regra.automatico && metodo !== "pix") throw naoPermitido("so-pix", "Por enquanto, só dá para recarregar por Pix.", { campo: "metodo" });
    const conta = regra.automatico ? await gatewayAtual(transaction).catch(() => { throw foraDoAr("Não conseguimos gerar o Pix agora. Tente de novo mais tarde."); }) : { modo: "manual" };
    // Quem volta à folha continua no mesmo pedido.
    const viva = await Cobranca.findOne({ where: { unidadeId: unit, faturaId: null, ...conta, metodo, centavos, pedidaPor: gestor.id, situacao: "aberta", informadaEm: null, venceEm: { [Op.gt]: agora() } }, transaction });
    if (viva) return comDestino(viva, regra.receber, transaction);
    return nova({ ...conta, unidadeId: unit, metodo, centavos, venceEm: daqui({ dias: regra.dias }), minimoCentavos: regra.minimo * 100, receber: regra.receber, regraVersao: regra.versao }, gestor, transaction);
  });
  if (!provedorDe(cobranca).esperaEquipe) await pedirCodigo(cobranca, "SALDO");
  return { ...recargaTela(cobranca), comprovante: false };
}
async function achar(gestor, id, opcoes) {
  const c = await Cobranca.findOne({ where: { id, empresaId: gestor.empresaId }, include: { model: Fatura, as: "fatura", attributes: ["unidadeId"] }, ...opcoes });
  if (!c || (gestor.unidadeId && (c.unidadeId ?? c.fatura?.unidadeId) !== gestor.unidadeId)) throw naoExiste("Não encontramos esta cobrança.");
  return c;
}
export const verCobranca = async (gestor, id) => cobrancaTela(await achar(gestor, id));
/** "Já paguei" não dá baixa em nada: só avisa os outros gestores enquanto o banco não confirma. O Pix cai na hora e não precisa. */
export const informar = (gestor, id, sim) => sequelize.transaction(async (transaction) => {
  await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const c = await achar(gestor, id, { transaction });
  if (c.situacao === "paga") throw conflito("ja-paga", "Este pagamento já foi confirmado.");
  if (c.metodo !== "boleto" && !semBanco(c)) throw naoPermitido("so-boleto", "O Pix é confirmado na hora. Não precisa avisar.");
  if (c.situacao !== "aberta") throw conflito("cobranca-encerrada", c.metodo === "boleto" ? "Este boleto não vale mais. Gere outro." : "Este pedido não vale mais. Abra a fatura de novo.");
  if (!sim) return cobrancaTela(await c.update({ informadaEm: null, informadaPor: "" }, { transaction }));
  return cobrancaTela(c.informadaEm ? c : await c.update({ informadaEm: agora(), informadaPor: gestor.nome }, { transaction }));
});
/** Pedida antes de a equipe cadastrar a chave: não prometia destino nenhum, então recebe o de agora. A que já tem o dela não muda. */
const comDestino = (c, receber, transaction) => (c.receber || !receber || c.modo !== "manual" ? c : c.update({ receber }, { transaction }));
/** O mesmo, só para mostrar: ler não grava. */
export async function destinoNaTela(lista) {
  const sem = lista.filter((c) => !c.receber && c.modo === "manual" && c.situacao !== "paga" && c.situacao !== "cancelada");
  if (sem.length) { const { receber } = await regraDaRecarga(); if (receber) for (const c of sem) c.setDataValue("receber", receber); }
  return lista;
}
/** A recarga na tela da empresa: a situação, por que foi recusada, quanto chegou e para onde mandar, como valia no pedido. `pix` nulo: a empresa combina com o Ponto União. */
export function recargaTela(c) {
  const fase = faseDe(c);
  return {
    ...cobrancaTela(c), fase, motivo: c.motivo ?? "", recebido: c.recebidoCentavos ? reais(c.recebidoCentavos) : null, conferidaEm: c.conferidaEm ?? null,
    automatica: c.modo === "automatico", pedeComprovante: pedeComprovante(c), minimo: c.minimoCentavos ? reais(c.minimoCentavos) : null, pix: ["aguardando", "conferencia", "vencida", "recusada"].includes(fase) ? c.receber ?? null : null,
  };
}
/** A que depende de um banco e ainda está sem código não aparece: não há o que pagar. */
const SEM_CODIGO_PRONTO = () => sequelize.literal(`NOT (codigo = '' AND coalesce(provedor, ${sequelize.escape(provedorDe().nome)}) IN (${COM_BANCO().map((n) => sequelize.escape(n)).join(", ")}))`);
/** As em andamento, sempre; as resolvidas e as vencidas, por um tempo. O pedido igual e sem pagamento aparece uma vez. */
export async function recargas(gestor) {
  const lista = await Cobranca.findAll({ where: { empresaId: gestor.empresaId, faturaId: null, unidadeId: gestor.unidadeId ?? { [Op.ne]: null }, [Op.or]: [
    { situacao: "aberta", informadaEm: { [Op.ne]: null } }, { venceEm: { [Op.gt]: daqui({ dias: -regra.RECARGA_NA_TELA_DIAS }) }, [Op.and]: SEM_CODIGO_PRONTO() },
  ] }, order: [["criadoEm", "DESC"]], limit: 50 });
  await destinoNaTela(lista);
  const comArquivo = new Set(!lista.length ? [] : (await Arquivo.findAll({ where: { papel: lista.map((c) => papelDaRecarga(c.id)), situacao: "pronto" }, attributes: ["papel"] })).map((a) => a.papel));
  const vistos = new Set();
  const repetida = (c) => { const chave = `${c.unidadeId}:${c.centavos}:${c.pedidaPor}`; return vistos.has(chave) || !vistos.add(chave); };
  return lista.map((c) => ({ c, t: { ...recargaTela(c), comprovante: comArquivo.has(papelDaRecarga(c.id)) } })).filter(({ c, t }) => !["aguardando", "vencida"].includes(t.fase) || !repetida(c)).map(({ t }) => t);
}
