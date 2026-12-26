/** Um pedido e a conversa dele. Suporte, LGPD, seguro e revisão de conta usam a mesma tabela. */
import { conferirLimite } from "../conteudo/listas.service.js";
import { Op } from "sequelize";
import { contar } from "../../middlewares/limite.js";
import { Anexo, Arquivo, Mensagem, Pedido, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, momentoEm } from "../../utils/tempo.js";
import { mudou } from "../avisos/avisar.service.js";
import { prenderAnexos, verAnexo } from "./anexos.service.js";
import { contasDe, responde } from "./quem.service.js";
import { DO_SUPORTE, PEDIDOS_POR_DIA, POR_HORA } from "./suporte.constants.js";

export const CONVERSA = [
  { model: Mensagem, as: "mensagens", separate: true, order: [["criadoEm", "ASC"], ["id", "ASC"]] },
  { model: Anexo, as: "anexos", separate: true, order: [["ordem", "ASC"], ["arquivoId", "ASC"]], include: { model: Arquivo, as: "arquivo", required: true, attributes: ["mime", "tamanho"] } },
];
/** Só aparece quando há anexo: `tipo` diz à tela que a mensagem tem mais do que texto. */
const comAnexos = (p, mensagem, daEquipe) => {
  const meus = (p.anexos ?? []).filter((x) => x.mensagemId === (mensagem?.id ?? null));
  return meus.length ? { ...(mensagem && { tipo: mensagem.tipo }), anexos: meus.map((x) => verAnexo(x, daEquipe)) } : {};
};
export const verPedido = (p, { daEquipe = false } = {}) => ({
  id: p.id, tipo: p.tipo, assunto: p.assunto, texto: p.texto, onde: p.onde, data: diaEm(p.criadoEm), situacao: p.situacao,
  conversa: (p.mensagens ?? []).map((m) => ({ de: m.de, texto: m.texto, em: momentoEm(m.criadoEm), auto: m.automatica, ...comAnexos(p, m, daEquipe) })), ...comAnexos(p, null, daEquipe),
  ...(p.grupo === "lgpd" && { prazo: p.prazo }),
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
export const marcar = (p, situacao, transaction) => { if (situacao === "enviado" && !["enviado", "atendimento"].includes(p.situacao)) p.esperaDesde = agora(); p.situacao = situacao; p.changed("situacao", true); return p.save({ transaction }); };
export const reler = async (id) => verPedido(await Pedido.findByPk(id, { include: CONVERSA }));

/** Mensagem e anexos na mesma transação. */
export async function escrever(p, { contaId, de, texto, anexos = [] }, transaction) {
  const m = await Mensagem.create({ pedidoId: p.id, de, contaId, texto, tipo: anexos.length ? "anexos" : "texto" }, { transaction });
  await prenderAnexos(contaId, anexos, { pedidoId: p.id, mensagemId: m.id }, transaction);
  return m;
}
export async function responder(q, id, { texto, anexos }) {
  await conferirLimite("mensagemDoSuporte", texto, "texto");
  await contar(`mensagens:${q.conta.id}`, POR_HORA, 3600, "Você mandou muitas mensagens. Espere um pouco.");
  await mexer(q, id, async (p, transaction) => {
    if (p.situacao === "encerrado") throw naoPermitido("encerrado", "Este pedido foi encerrado. Se o problema voltou, é só reabrir.");
    await escrever(p, { contaId: q.conta.id, de: "voce", texto, anexos }, transaction);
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
