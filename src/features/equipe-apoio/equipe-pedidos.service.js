/** Suporte, LGPD, seguro e revisão de conta: a fila da equipe, do que espera há mais tempo para o mais novo. */
import { Op, QueryTypes } from "sequelize";
import { Auditoria, Pedido, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { momentoEm } from "../../utils/tempo.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { CONVERSA, escrever as escreverNoPedido, marcar, verPedido } from "../suporte/pedidos.service.js";

const ESPERAM = ["enviado", "atendimento"];
const SITUACAO = { esperando: ESPERAM, respondidos: ["respondido"], encerrados: ["encerrado"], todos: [...ESPERAM, "respondido", "encerrado"] };
/** Nome e contato de quem escreveu, de uma vez para a página inteira. */
export async function donosDe(ids) {
  if (!ids.length) return new Map();
  const linhas = await sequelize.query(`SELECT c.id, c.tipo, c.email, c.celular, c.situacao, coalesce(a.nome, g.nome, '') AS nome, e.id AS empresa_id, e.nome AS empresa
    FROM contas c LEFT JOIN autonomos a ON a.conta_id = c.id LEFT JOIN gestores g ON g.conta_id = c.id LEFT JOIN empresas e ON e.id = g.empresa_id WHERE c.id IN (:ids)`, { replacements: { ids }, type: QueryTypes.SELECT });
  return new Map(linhas.map((l) => [l.id, { id: l.id, area: l.tipo === "gestor" ? "empresa" : l.tipo, nome: l.nome, email: l.email, celular: l.celular, situacao: l.situacao, ...(l.empresa_id && { empresa: { id: l.empresa_id, nome: l.empresa } }) }]));
}
/** `chegou`: o dia e a hora do pedido, como as mensagens. `esperaDesde`: quando voltou a esperar a equipe. A foto só na pessoa. */
const ver = (p, dono, fotos) => ({ ...verPedido(p, { daEquipe: true }), grupo: p.grupo, de: dono ?? null, foto: dono?.area === "autonomo" ? fotos?.get(p.contaId) ?? "" : "", chegou: momentoEm(p.criadoEm), criadoEm: p.criadoEm, esperaDesde: p.esperaDesde ?? p.criadoEm, atualizadoEm: p.atualizadoEm, apagado: !!p.apagadoEm });
const GRUPOS = ["suporte", "lgpd", "seguro", "conta"];
/** `grupos`: quantos de cada tipo na mesma situação e busca, para os botões. `ordem=recentes`: o que mudou por último primeiro. */
export async function listarPedidos({ grupo, situacao, ordem, busca, limite, cursor }) {
  const achados = palavras(busca).map((p) => sequelize.literal(`EXISTS (SELECT 1 FROM contas c LEFT JOIN autonomos a ON a.conta_id = c.id LEFT JOIN gestores g ON g.conta_id = c.id LEFT JOIN empresas e ON e.id = g.empresa_id WHERE c.id = "Pedido"."conta_id" AND ${semAcentoSql("concat_ws(' ', a.nome, g.nome, e.nome, \"Pedido\".\"assunto\", \"Pedido\".\"texto\")")} LIKE ${sequelize.escape(contem(p))})`));
  const base = { apagadoEm: null, situacao: SITUACAO[situacao], [Op.and]: achados };
  const { rows, count } = await Pedido.findAndCountAll({ where: { ...base, ...(grupo && { grupo }) }, include: CONVERSA, order: [["atualizadoEm", ordem === "recentes" ? "DESC" : "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const contas = [...new Set(rows.map((p) => p.contaId))], [donos, fotos, contagem] = await Promise.all([donosDe(contas), fotosParaEquipe(contas), Pedido.count({ where: base, group: ["grupo"] })]), quantos = new Map(contagem.map((l) => [l.grupo, l.count]));
  return { ...emPartes(rows.map((p) => ver(p, donos.get(p.contaId), fotos)), count, { limite, cursor }), grupos: Object.fromEntries(GRUPOS.map((g) => [g, quantos.get(g) ?? 0])) };
}
async function reler(id) {
  const p = await Pedido.findByPk(id, { include: CONVERSA });
  if (!p) throw naoExiste("Não encontramos este pedido.");
  const [donos, fotos] = await Promise.all([donosDe([p.contaId]), fotosParaEquipe([p.contaId])]);
  return ver(p, donos.get(p.contaId), fotos);
}
export async function abrirPedidoDaEquipe(equipe, id, ip) {
  const p = await reler(id);
  await Auditoria.create({ contaId: equipe.id, acao: "pedido.abrir", alvo: id, ip });
  return p;
}
const RESPONDEU = { suporte: "suporte-respondeu", conta: "revisao-respondeu", lgpd: "lgpd-respondeu", seguro: "seguro-respondeu" };
export const escrever = (equipe, p, texto, transaction, anexos) => escreverNoPedido(p, { contaId: equipe.id, de: "suporte", texto, anexos }, transaction);
const mexer = (id, fn) => sequelize.transaction(async (transaction) => {
  const p = await Pedido.findOne({ where: { id, apagadoEm: null }, lock: true, transaction });
  if (!p) throw naoExiste("Não encontramos este pedido.");
  await fn(p, transaction);
});
export async function responderPedido(equipe, id, { texto, anexos }, ip) {
  await mexer(id, async (p, transaction) => {
    if (p.situacao === "encerrado") throw naoPermitido("encerrado", "Este pedido foi encerrado. Só a pessoa pode reabrir.");
    const m = await escrever(equipe, p, texto, transaction, anexos);
    await marcar(p, "respondido", transaction);
    await Auditoria.create({ contaId: equipe.id, acao: "pedido.responder", alvo: id, detalhe: { mensagem: m.id, ...(anexos.length && { anexos: anexos.length }) }, ip }, { transaction });
    // O texto da resposta fica só na conversa: o aviso aparece na tela bloqueada.
    await avisar({ conta: p.contaId, modelo: RESPONDEU[p.grupo], chave: `pedido:${m.id}` }, transaction);
  });
  return reler(id);
}
export async function mudarPedido(equipe, id, { situacao }, ip) {
  await mexer(id, async (p, transaction) => {
    if (p.situacao === situacao) return;
    if (situacao === "atendimento" && p.situacao !== "enviado") throw naoPermitido("situacao", "Este pedido já passou desta etapa.");
    const de = p.situacao;
    await marcar(p, situacao, transaction);
    await Auditoria.create({ contaId: equipe.id, acao: `pedido.${situacao}`, alvo: id, detalhe: { de }, ip }, { transaction });
    await avisar({ conta: p.contaId, modelo: `${p.grupo === "lgpd" ? "lgpd" : "pedido"}-${situacao}` }, transaction);
  });
  return reler(id);
}
