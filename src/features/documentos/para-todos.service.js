/**
 * Pedir um documento também a quem já foi aprovado. É uma escolha à parte: mudar a exigência não mexe com quem já está aqui.
 * Ninguém perde o acesso: o pedido aparece em Documentos, com o prazo e o aviso, como o que a equipe faz a uma pessoa só.
 * Fica de fora quem já tem o documento, já o enviou ou já recebeu um pedido dele. Na empresa, recebe um Responsável.
 */
import { QueryTypes } from "sequelize";
import { papeisDoDocumento } from "../../config/conteudo/documentos.js";
import { Auditoria, Conta, Documento, DocumentoParaTodos, sequelize } from "../../models/index.js";
import { conflito, invalido } from "../../utils/app-error.js";
import { cadaUm } from "../../utils/cada-um.js";
import { diaMes } from "../../utils/calendario.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { conteudoAgora, conteudoDe } from "../conteudo/conteudos-ler.service.js";
import { nomeNaEpoca } from "../conteudo/listas.service.js";

const LOTE = 200, SEGUNDOS = 20;
const ATIVA = "c.situacao = 'ativa' AND c.excluida_em IS NULL AND c.exclusao_pedida_em IS NULL AND c.criado_em <= :em";
const SEM = (contas) => `NOT EXISTS (SELECT 1 FROM documentos d WHERE d.conta_id IN (${contas}) AND d.tipo = :tipo AND (d.situacao <> 'falta' OR d.pedido))
  AND NOT EXISTS (SELECT 1 FROM arquivos x WHERE x.conta_id IN (${contas}) AND x.situacao = 'pronto' AND x.papel IN (:papeis))`;
const DONOS = "SELECT o.conta_id FROM gestores o WHERE o.empresa_id = e.id AND o.papel = 'dono' AND o.removido_em IS NULL AND o.conta_id IS NOT NULL";
const QUEM = {
  autonomo: `SELECT c.id FROM contas c JOIN autonomos a ON a.conta_id = c.id WHERE ${ATIVA} AND ${SEM("c.id")}`,
  empresa: `SELECT DISTINCT ON (e.id) c.id FROM empresas e JOIN gestores g ON g.empresa_id = e.id AND g.papel = 'dono' AND g.removido_em IS NULL JOIN contas c ON c.id = g.conta_id
    WHERE ${ATIVA} AND e.situacao IN ('ativa','bloqueada') AND e.encerramento_pedido_em IS NULL AND (:tipo <> 'procuracao' OR e.procuracao) AND ${SEM(DONOS)} ORDER BY e.id, g.criado_em, g.id`,
};
const consultar = ({ area, tipo, em }, antes, depois, transaction, extra) => sequelize.query(`${antes} (${QUEM[area]}) q ${depois}`, { replacements: { tipo, em, papeis: papeisDoDocumento(tipo), ...extra }, type: QueryTypes.SELECT, transaction });

async function daLista(area, documento, transaction) {
  const { versao, valor } = await conteudoAgora("documentos", transaction), d = valor[area].find((x) => x.id === documento);
  if (!d || d.uso === "desligado") throw invalido("dado-invalido", "Escolha um documento da lista que não esteja desligado.", { campo: "documento" });
  return { versao, nome: d.nome };
}
/** Quantas pessoas ou empresas receberiam. Não grava nada. */
export async function previaParaTodos({ area, documento }) {
  const { nome } = await daLista(area, documento), [{ n }] = await consultar({ area, tipo: documento, em: agora() }, "SELECT count(*)::int AS n FROM", "");
  return { area, documento, nome, recebem: n };
}
const ver = async (p) => ({ id: p.id, area: p.area, documento: p.tipo, nome: await nomeNaEpoca("documentos", p.area, p.tipo, p.conteudoVersao), motivo: p.motivo, ate: p.ate, pedidos: p.pedidos, em: p.criadoEm, terminadoEm: p.terminadoEm });
export async function pedirParaTodos(equipe, { area, documento, motivo, ate }, ip) {
  return ver(await sequelize.transaction(async (transaction) => {
    const { versao } = await daLista(area, documento, transaction);
    await sequelize.query("SELECT pg_advisory_xact_lock(726404)", { transaction }); // dois da equipe ao mesmo tempo
    if (await DocumentoParaTodos.count({ where: { area, tipo: documento, terminadoEm: null }, transaction })) throw conflito("em-andamento", "Este documento já está sendo pedido a todos.");
    const p = await DocumentoParaTodos.create({ area, tipo: documento, motivo, ate, conteudoVersao: versao, por: equipe.id, criadoEm: agora() }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "documento.pedir-a-todos", alvo: p.id, detalhe: { area, doc: documento, motivo, ate }, ip }, { transaction });
    return p;
  }));
}
export async function listarParaTodos({ limite, cursor }) {
  const { rows, count } = await DocumentoParaTodos.findAndCountAll({ order: [["criadoEm", "DESC"], ["id", "ASC"]], limit: limite, offset: cursor });
  return emPartes(await Promise.all(rows.map(ver)), count, { limite, cursor });
}
/** Trava a conta e confere de novo: a pessoa pode ter acabado de enviar. */
const pedirA = (p, alvo, contaId) => sequelize.transaction(async (transaction) => {
  await Conta.findByPk(contaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  if (!(await consultar(alvo, "SELECT 1 FROM", "WHERE q.id = :contaId", transaction, { contaId })).length) return;
  const campos = { situacao: "falta", pedido: true, motivo: p.motivo, ate: p.ate, enviadoEm: null, aprovadoEm: null, decididoPor: p.por, conteudoVersao: p.conteudoVersao };
  const linha = await Documento.findOne({ where: { contaId, tipo: p.tipo }, transaction });
  await (linha ? linha.update(campos, { transaction }) : Documento.create({ contaId, tipo: p.tipo, ...campos }, { transaction }));
  await avisar({ conta: contaId, modelo: "documento-pedido-prazo", dados: { data: diaMes(p.ate) }, chave: `para-todos:${p.id}:${contaId}` }, transaction);
  await p.increment("pedidos", { transaction });
});
/** Tarefa do servidor, aos poucos. Quem já recebeu sai da busca sozinho: parar no meio não repete nem pula ninguém. */
export async function pedirAosPoucos() {
  let feitos = 0;
  for (const p of await DocumentoParaTodos.findAll({ where: { terminadoEm: null }, order: [["criadoEm", "ASC"]] })) {
    const alvo = { area: p.area, tipo: p.tipo, em: p.criadoEm }, valor = (await conteudoDe("documentos", p.conteudoVersao))[p.area];
    if (!valor.some((d) => d.id === p.tipo)) throw new Error(`O documento "${p.tipo}" não está na lista.`);
    const lista = await consultar(alvo, "SELECT q.id FROM", `LIMIT ${LOTE}`);
    feitos += await cadaUm(lista, ({ id }) => pedirA(p, alvo, id), { juntos: 1, segundos: SEGUNDOS });
    if (lista.length < LOTE && !(await consultar(alvo, "SELECT 1 FROM", "LIMIT 1")).length) await p.update({ terminadoEm: agora() });
  }
  return feitos;
}
