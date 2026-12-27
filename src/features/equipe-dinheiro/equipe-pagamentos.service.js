/** Pix com falha, faturas de todas as empresas, bloqueio e o que o banco disse que não bate. */
import { Op, literal } from "sequelize";
import { Auditoria, Cobranca, Conta, Empresa, Fatura, Ganho, Repasse, sequelize } from "../../models/index.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { conflito, foraDoAr, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem } from "../../utils/busca.js";
import { diasEntre, nomeDoMes } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { esconderChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { taxaDe } from "../../utils/taxa.js";
import { diaEm } from "../../utils/tempo.js";
import { textoLiberada } from "../alertas/alertas.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { versaoDoConteudo } from "../conteudo/conteudos-ler.service.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { situacaoDe } from "../faturas/faturas-lista.service.js";
import { consulta, ehCredito, pixTela } from "../ganhos/ganhos-lista.service.js";
import { alertaDoPix } from "../pagamentos/chave-alerta.service.js";
import { aplicarPix, chaveDe, enviar, livresDe, travarCarteira } from "../pagamentos/pix.service.js";
import { PROBLEMA, RESOLVIDO } from "../pagamentos/problemas.service.js";
import { regrasDe } from "../regras/regras.service.js";
import { porEmpresa } from "../saldo/recarga-conferir.service.js";

/**
 * Um id novo só nasce depois que o banco encerra o anterior. "Falhou" gravado aqui não basta: a primeira tentativa pode ter chegado tarde.
 * Sem resposta do banco, não reenvia.
 */
async function exigirAnteriorEncerrado(r) {
  const provedor = provedorDe(r);
  if (r.situacao !== "falhou" || provedor.esperaEquipe || r.devolvidoEm) return; // pago e devolvido: o anterior acabou
  let antes; try { antes = await provedor.consultarPix(r.idExterno); } catch { throw foraDoAr("O banco não respondeu sobre a tentativa anterior. Tente de novo em instantes."); }
  if (["falhou", "desconhecido"].includes(antes.situacao)) return;
  if (antes.situacao === "pago") await aplicarPix({ ...antes, id: r.idExterno });
  throw conflito("anterior-em-aberto", antes.situacao === "pago" ? "A tentativa anterior foi paga. Atualize a tela." : "O banco ainda está com a tentativa anterior. Espere ela terminar.");
}
/** Tenta de novo um Pix que o banco recusou, com a chave de agora e um id novo. Só com os ganhos que ainda estão livres. */
export async function reenviar(equipe, id, ip) {
  const alvo = await Repasse.findByPk(id);
  if (!alvo) throw naoExiste("Não encontramos este Pix.");
  await exigirAnteriorEncerrado(alvo);
  const repasse = await sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(alvo.contaId, transaction);
    const r = await Repasse.findByPk(id, { lock: true, transaction });
    if (r.situacao !== "falhou" || r.idExterno !== alvo.idExterno) throw conflito("situacao", "Só dá para mandar de novo um Pix que falhou. Este já mudou de situação.");
    if (!autonomo.pixCifrado) throw naoPermitido("sem-chave", "A pessoa está sem chave Pix. Peça para ela cadastrar uma no aplicativo e mande de novo depois.");
    let { centavos, taxaCentavos: taxa } = r;
    if (!ehCredito(r.idExterno)) {
      const livres = await livresDe(r, transaction);
      const presos = livres.length ? new Set((await consulta("SELECT ganho_id AS id FROM retencoes WHERE ganho_id IN (:ids) AND situacao IN ('analise','contestado')", { ids: livres.map((g) => g.id) }, transaction)).map((x) => x.id)) : new Set();
      const vao = livres.filter((g) => !presos.has(g.id));
      const total = vao.reduce((t, g) => t + g.centavos, 0);
      // Com menos ganhos, a taxa é refeita sobre o que vai, com a porcentagem do pedido. A de hoje nunca entra.
      if (total !== r.centavos + taxa) taxa = r.tipo === "antecipado" ? taxaDe(total, regrasDe(r.regraVersao).TAXA_ANTECIPACAO_PCT) : 0;
      centavos = total - taxa;
      if (centavos <= 0) throw naoPermitido("sem-ganhos", "Os valores deste Pix já saíram em outro ou estão em Retidos. Não precisa mandar de novo.");
      await Ganho.update({ repasseId: id }, { where: { id: vao.map((g) => g.id) }, transaction });
    }
    const [, inicio, vez] = r.idExterno?.match(/^(.*-)(\d+)$/) ?? [null, `pix-${id}-`, 0]; // Pix antigo, sem id de envio: o primeiro nasce agora
    await r.update({ situacao: "enviando", motivo: "", centavos, taxaCentavos: taxa, chaveMascarada: esconderChave(chaveDe(autonomo)), tentadoEm: null, recusadoEm: null, fimAFim: null, devolvidoCentavos: 0, taxaVoltouCentavos: 0, itensEnviados: null, devolvidoEm: null, devolucaoVistaEm: null, devolucaoAConferirEm: null, idExterno: `${inicio}${Number(vez) + 1}` }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "pix.reenviar", alvo: id, detalhe: { idExterno: r.idExterno, centavos, taxa }, ip, em: agora() }, { transaction });
    return r;
  });
  await enviar(repasse);
  const { items, ...p } = pixTela(await repasse.reload(), []);
  return { ...p, alerta: await alertaDoPix(id) };
}
/** Quem disse que já pagou e espera a equipe conferir. */
const avisaramQuePagaram = async (ids) => new Map((await Cobranca.findAll({ where: { faturaId: ids, situacao: "aberta", informadaEm: { [Op.ne]: null } }, attributes: ["faturaId", "informadaEm", "informadaPor"], order: [["informadaEm", "ASC"]] })).map((c) => [c.faturaId, { informadaEm: c.informadaEm, informadaPor: c.informadaPor }]));
/** Sem empresa, todas. A página e a planilha leem daqui. `left` são os dias até vencer; o que falta pagar, em reais, é `falta`. `soma`, `faltam` e `empresas` são do filtro inteiro. */
export async function faturas({ situacao, empresa, busca = "", limite, cursor }) {
  const hoje = diaEm(agora()), nome = porEmpresa(busca, "e.id");
  const achadas = busca.trim() ? { [Op.or]: [{ empresaId: (await consulta(`SELECT e.id FROM empresas e WHERE true ${nome.onde}`, nome.valores)).map((e) => e.id) }, { notaFiscal: { [Op.iLike]: contem(busca.trim()) } }] } : {};
  const where = { ...(empresa && { empresaId: empresa }), ...achadas, ...{ aberta: { situacao: "aberta" }, emDia: { situacao: "aberta", vencimento: { [Op.gte]: hoje } }, vencida: { situacao: "aberta", vencimento: { [Op.lt]: hoje } }, paga: { situacao: "paga" }, todas: {} }[situacao] };
  const [{ rows, count }, [conta]] = await Promise.all([Fatura.findAndCountAll({ where, include: { model: Empresa, as: "empresa", attributes: ["id", "nome", "situacao", "cnpj", "motivo", "bloqueioOrigem"] }, order: [["vencimento", situacao === "paga" ? "DESC" : "ASC"], ["id", "ASC"]], limit: limite, offset: cursor }),
    Fatura.findAll({ where, raw: true, attributes: [[literal("coalesce(sum(total_centavos), 0)::bigint"), "soma"], [literal("coalesce(sum(total_centavos) FILTER (WHERE situacao = 'aberta'), 0)::bigint"), "faltam"], [literal("count(DISTINCT empresa_id)::int"), "empresas"]] })]);
  const avisou = await avisaramQuePagaram(rows.map((f) => f.id));
  return { ...emPartes(rows.map((f) => ({ id: f.id, ...(avisou.get(f.id) ?? { informadaEm: null, informadaPor: "" }), empresa: { id: f.empresa.id, nome: f.empresa.nome, situacao: f.empresa.situacao, cnpj: f.empresa.cnpj }, bloqueio: bloqueioDe(f.empresa), competencia: f.competencia, name: nomeDoMes(f.competencia), total: reais(f.totalCentavos), falta: reais(f.situacao === "paga" ? 0 : f.totalCentavos), desde: f.fechadaEm, vencimento: f.vencimento, left: diasEntre(hoje, f.vencimento), state: situacaoDe(f, hoje), pagaEm: f.pagaEm, metodo: f.metodo, notaFiscal: f.notaFiscal })), count, { limite, cursor }), soma: reais(conta.soma), faltam: reais(conta.faltam), empresas: conta.empresas };
}
/** `origem`: `divida`, que sai sozinha quando a empresa paga, ou `equipe`, que só a equipe tira. */
const bloqueioDe = (e) => { const sim = e.situacao === "bloqueada"; return { bloqueada: sim, origem: sim ? e.bloqueioOrigem ?? "equipe" : null, motivo: sim ? e.motivo : "" }; };
export async function notaFiscal(equipe, id, numero, ip) {
  const f = await Fatura.findByPk(id);
  if (!f) throw naoExiste("Não encontramos esta fatura.");
  await sequelize.transaction(async (transaction) => {
    await Auditoria.create({ contaId: equipe.id, acao: "fatura.nota-fiscal", alvo: id, detalhe: { de: f.notaFiscal, para: numero }, ip, em: agora() }, { transaction });
    await f.update({ notaFiscal: numero }, { transaction });
  });
  return { id, notaFiscal: numero };
}
/** A equipe pode bloquear por cima do bloqueio por dívida: aí pagar a fatura não solta mais. */
export async function bloqueio(equipe, id, { bloquear, motivo }, ip) {
  return sequelize.transaction(async (transaction) => {
    const e = await Empresa.findByPk(id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (!e) throw naoExiste("Não encontramos esta empresa.");
    const bloqueada = e.situacao === "bloqueada", antes = bloqueada ? e.bloqueioOrigem ?? "equipe" : null;
    if (!bloquear && !bloqueada) throw conflito("situacao", "Esta empresa não está bloqueada.");
    if (bloquear && antes === "equipe") throw conflito("situacao", "Esta empresa já está bloqueada pela equipe.");
    if (bloquear && !bloqueada && e.situacao !== "ativa") throw conflito("situacao", "Só dá para bloquear uma empresa ativa.");
    await e.update({ situacao: bloquear ? "bloqueada" : "ativa", motivo: bloquear ? motivo : "", bloqueioOrigem: bloquear ? "equipe" : null, bloqueioVersao: bloquear ? await versaoDoConteudo(transaction) : null }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: bloquear ? "empresa.bloquear" : "empresa.liberar", alvo: id, detalhe: { motivo, ...(antes && { antes }) }, ip, em: agora() }, { transaction });
    await avisar({ empresa: id, permissao: "publicar", modelo: bloquear ? "bloqueio-equipe" : "conta-liberada", dados: { explicacao: bloquear ? (await textoBloqueio(e, transaction)).texto : await textoLiberada(id, transaction) } }, transaction);
    return { id, situacao: e.situacao, motivo: e.motivo, origem: e.bloqueioOrigem };
  });
}
/** O que o banco mandou e não deu baixa: valor diferente, pago em dobro, sem dono. */
export async function problemas({ limite, cursor }) {
  const { rows, count } = await Auditoria.findAndCountAll({ where: { acao: { [Op.startsWith]: PROBLEMA }, [Op.and]: literal(`NOT EXISTS (SELECT 1 FROM auditoria r WHERE r.acao = '${RESOLVIDO}' AND r.alvo = "Auditoria".id::text)`) }, order: [["id", "DESC"]], limit: limite, offset: cursor });
  return emPartes(rows.map((a) => ({ id: a.id, tipo: a.acao.slice(PROBLEMA.length), alvo: a.alvo, detalhe: a.detalhe, em: a.em })), count, { limite, cursor });
}
/** A equipe olhou e resolveu: sai da lista, e o registro fica. Repetir não anota de novo. */
export const resolverProblema = (equipe, id, ip) => sequelize.transaction(async (transaction) => {
  const p = await Auditoria.findOne({ where: { id, acao: { [Op.startsWith]: PROBLEMA } }, transaction });
  if (!p) throw naoExiste("Não encontramos este aviso.");
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:chave))", { replacements: { chave: `${RESOLVIDO}:${id}` }, transaction });
  if (!(await Auditoria.count({ where: { acao: RESOLVIDO, alvo: String(id) }, transaction }))) await Auditoria.create({ contaId: equipe.id, acao: RESOLVIDO, alvo: String(id), detalhe: { tipo: p.acao.slice(PROBLEMA.length) }, ip, em: agora() }, { transaction });
  return { id: p.id, resolvido: true };
});
export const existeConta = async (id) => { if (!(await Conta.count({ where: { id, tipo: "autonomo" } }))) throw naoExiste("Não encontramos esta pessoa."); };
