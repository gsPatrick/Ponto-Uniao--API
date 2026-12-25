/** A pessoa discorda de um valor: já pago (contestação) ou retido para análise. Quem responde é a equipe. */
import { Auditoria, Contestacao, Ganho, Repasse, Retencao, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { travarCarteira } from "../pagamentos/pix.service.js";
import { VALEM } from "./ganhos-base.service.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { consulta, ganhoTela, retidos } from "./ganhos-lista.service.js";

/** As retiradas somem, como na tela. `id` traz uma só. */
export async function contestacoes(contaId, { limite = 100, cursor = 0, id = null } = {}) {
  const linhas = await consulta(`SELECT c.id, g.repasse_id AS pix, g.missao_id AS missao, m.funcao, m.dia, e.nome AS loja, g.centavos, c.motivo, c.texto, c.situacao, c.resposta, c.credito_centavos AS credito,
      to_char(c.criado_em AT TIME ZONE m.fuso, 'YYYY-MM-DD') AS data, count(*) OVER () AS total
    FROM contestacoes c JOIN ganhos g ON g.id = c.ganho_id JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id
    WHERE c.conta_id = :contaId AND c.tipo = 'ganho' AND c.situacao <> 'retirada' ${id ? "AND c.id = :id" : ""} ORDER BY c.criado_em DESC, c.id LIMIT :limite OFFSET :cursor`, { contaId, limite, cursor, id });
  const itens = linhas.map((l) => ({ id: l.id, pix: l.pix, item: ganhoTela(l), motivo: l.motivo, texto: l.texto, data: l.data, situacao: l.situacao, resposta: l.resposta, credito: l.credito === null ? null : reais(l.credito) }));
  return emPartes(itens, linhas[0]?.total ?? 0, { limite, cursor });
}
export async function contestar(contaId, { mission, pix, motivo: pedido, texto }) {
  const id = await sequelize.transaction(async (transaction) => {
    const { nome: motivo } = await escolher("motivos", "ganho", pedido, { campo: "motivo", erro: "Escolha a missão e o motivo." }, transaction);
    await conferirLimite("contestacaoDoGanho", texto, "texto", transaction);
    await travarCarteira(contaId, transaction);
    const ganho = await Ganho.findOne({ where: { contaId, missaoId: mission, ...(pix && { repasseId: pix }) }, order: [[sequelize.literal("volta_de IS NOT NULL"), "ASC"], ["criadoEm", "ASC"]], include: { model: Repasse, as: "repasse" }, transaction });
    if (!ganho || (pix && ganho.repasseId !== pix)) throw naoExiste("Não encontramos este valor.");
    if (!VALEM.includes(ganho.repasse?.situacao)) throw naoPermitido("ainda-nao-pago", "Você pode contestar depois que o Pix deste valor sair.");
    if (await Contestacao.count({ where: { ganhoId: ganho.id, situacao: "analise" }, transaction })) throw conflito("ja-contestado", "Este valor já está em análise.");
    const c = await Contestacao.create({ tipo: "ganho", contaId, ganhoId: ganho.id, motivo, texto, situacao: "analise", resposta: "" }, { transaction });
    await Auditoria.create({ contaId, acao: "ganho.contestar", alvo: c.id, detalhe: { motivo }, em: agora() }, { transaction });
    return c.id;
  });
  return (await contestacoes(contaId, { id })).itens[0];
}
export async function retirar(contaId, id) {
  const [n] = await Contestacao.update({ situacao: "retirada" }, { where: { id, contaId, tipo: "ganho", situacao: "analise" } });
  if (n) return;
  const c = await Contestacao.findOne({ where: { id, contaId, tipo: "ganho" } });
  if (!c) throw naoExiste("Não encontramos esta contestação.");
  if (c.situacao !== "retirada") throw naoPermitido("ja-respondida", "A equipe já respondeu esta contestação.");
}
/** Pode chegar da fila sem internet: vale a hora em que a pessoa escreveu. */
export async function contestarRetido(contaId, id, text, feito) {
  await conferirLimite("contestacaoDoGanho", text, "text", undefined, feito);
  await sequelize.transaction(async (transaction) => {
    await travarCarteira(contaId, transaction);
    const r = await Retencao.findOne({ where: { id }, include: { model: Ganho, as: "ganho", where: { contaId } }, transaction });
    if (!r) throw naoExiste("Não encontramos este valor retido.");
    if (r.situacao === "contestado") { if (r.texto === text) return; throw conflito("ja-contestado", "Você já contestou este valor. A equipe vai responder."); }
    if (r.situacao !== "analise") throw naoPermitido("ja-respondida", "A análise deste valor já terminou.");
    await r.update({ situacao: "contestado", texto: text }, { transaction });
    await Auditoria.create({ contaId, acao: "retido.contestar", alvo: id, detalhe: { informadoEm: feito.informado }, em: feito.em }, { transaction });
  });
  const { holds } = await retidos(contaId);
  return holds.find((h) => h.id === id);
}
