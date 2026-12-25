/** Um pedido e a conversa dele. Suporte, LGPD, seguro e revisão de conta usam a mesma tabela. */
import { Op } from "sequelize";
import { PRAZO_LGPD_DIAS } from "../../config/conteudo/ajuda.js";
import { contar } from "../../middlewares/limite.js";
import { Mensagem, Pedido, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, momentoEm, somarDias } from "../../utils/tempo.js";
import { mudou } from "../avisos/avisar.service.js";
import { contasDe, responde } from "./quem.service.js";
import { DO_SUPORTE, PEDIDOS_POR_DIA, POR_HORA } from "./suporte.constants.js";

export const CONVERSA = { model: Mensagem, as: "mensagens", separate: true, order: [["criadoEm", "ASC"], ["id", "ASC"]] };
export const verPedido = (p) => ({
  id: p.id, tipo: p.tipo, assunto: p.assunto, texto: p.texto, onde: p.onde, data: diaEm(p.criadoEm), situacao: p.situacao,
  conversa: (p.mensagens ?? []).map((m) => ({ de: m.de, texto: m.texto, em: momentoEm(m.criadoEm), auto: m.automatica })),
  ...(p.grupo === "lgpd" && { prazo: somarDias(diaEm(p.criadoEm), PRAZO_LGPD_DIAS) }),
  ...(Object.keys(p.dados ?? {}).length && { dados: p.dados }),
});
/** O que esta pessoa alcança. Pedido sobre dados é de quem pediu; os Responsáveis da empresa dividem os deles. */
export async function alcance(q, transaction) {
  const [todas, minhas] = q.gestor ? [await contasDe(q, null, transaction), responde(q) ? await contasDe(q, "dono", transaction) : [q.conta.id]] : [[q.conta.id], [q.conta.id]];
  return { apagadoEm: null, [Op.or]: [{ grupo: DO_SUPORTE, contaId: todas }, { grupo: "lgpd", contaId: minhas }] };
}
export async function abrirPedido({ conta }, dados, transaction) {
  await contar(`pedidos:${conta.id}`, PEDIDOS_POR_DIA, 86400, "Você abriu muitos pedidos hoje. Continue em um deles ou tente amanhã.");
  const p = await Pedido.create({ contaId: conta.id, onde: "", dados: {}, situacao: "enviado", ...dados }, { transaction });
  await mudou({ conta: conta.id }, transaction);
  return p;
}
/** Trava o pedido: resposta da equipe e da pessoa ao mesmo tempo entram em fila. */
export const mexer = (q, id, fn) => sequelize.transaction(async (transaction) => {
  const p = await Pedido.findOne({ where: { id, ...(await alcance(q, transaction)) }, lock: true, transaction });
  if (!p) throw naoExiste("Não encontramos este pedido.");
  await fn(p, transaction);
  await mudou({ conta: p.contaId }, transaction);
  return p;
});
/** Grava a data mesmo se a situação é a mesma: a lista ordena pela última mensagem. */
export const marcar = (p, situacao, transaction) => { p.situacao = situacao; p.changed("situacao", true); return p.save({ transaction }); };
export const reler = async (id) => verPedido(await Pedido.findByPk(id, { include: CONVERSA }));

export async function responder(q, id, texto) {
  await contar(`mensagens:${q.conta.id}`, POR_HORA, 3600, "Você mandou muitas mensagens. Espere um pouco.");
  await mexer(q, id, async (p, transaction) => {
    if (p.situacao === "encerrado") throw naoPermitido("encerrado", "Este pedido foi encerrado. Se o problema voltou, é só reabrir.");
    await Mensagem.create({ pedidoId: p.id, de: "voce", contaId: q.conta.id, texto }, { transaction });
    await marcar(p, "enviado", transaction);
  });
  return reler(id);
}
export async function mudarSituacao(q, id, situacao) {
  await mexer(q, id, async (p, transaction) => {
    if (situacao === "encerrado") return p.situacao !== "encerrado" && marcar(p, "encerrado", transaction);
    if (p.situacao !== "encerrado") return;
    await marcar(p, await Mensagem.count({ where: { pedidoId: id }, transaction }) ? "respondido" : "enviado", transaction);
  });
  return reler(id);
}
/** Some da tela da pessoa; a equipe guarda o registro. */
export const apagar = (q, id) => mexer(q, id, async (p, transaction) => {
  if (p.situacao !== "encerrado") throw naoPermitido("aberto", "Encerre o pedido antes de apagar.");
  await p.update({ apagadoEm: agora() }, { transaction });
});
/** "Retirar", em seguro e LGPD: encerra e some de uma vez. */
export const retirar = (q, id, grupo) => mexer(q, id, async (p, transaction) => {
  if (p.grupo !== grupo) throw naoExiste("Não encontramos este pedido.");
  await p.update({ situacao: "encerrado", apagadoEm: agora() }, { transaction });
});
