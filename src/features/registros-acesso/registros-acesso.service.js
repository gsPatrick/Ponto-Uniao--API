/**
 * Excluir a conta encerra as sessões na hora, mas a política de privacidade promete guardar os registros de acesso (Marco Civil da Internet).
 * Fica só o mínimo, separado da conta: IP, entrada e último uso. Quem tem o id da conta chega à referência; o contrário, não.
 */
import { QueryTypes } from "sequelize";
import { regra } from "../../config/regras.js";
import { Auditoria, RegistroAcesso, sequelize } from "../../models/index.js";
import { indice } from "../../utils/cripto.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { contasGuardadas, guardadosDe } from "../arquivos/guarda.service.js";
import { regrasAgora } from "../regras/regras-ler.service.js";

/** O prazo é do painel (GUARDA_ACESSO_MESES), contado do último uso de cada acesso, e fica gravado no registro: a troca não alcança quem já saiu. Menos de 6 meses o banco recusa. */
const LOTE = 500;
const VENCEU = (meses) => `ultimo_acesso < CAST(:agora AS timestamptz) - ${meses} * interval '1 month'`;
export const referenciaDe = (contaId) => indice(`acesso:${contaId}`);
const consultar = (sql, replacements, transaction) => sequelize.query(sql, { replacements: { agora: agora(), ...replacements }, type: QueryTypes.SELECT, transaction });

/** Apaga as sessões e guarda o registro no mesmo comando: nem o uso do último segundo se perde. O que já passou do prazo não é guardado. */
export const trocarSessoesPorRegistros = async (contaId, transaction) => consultar(`WITH s AS (DELETE FROM sessoes WHERE conta_id = :contaId RETURNING ip, criado_em, ultimo_acesso)
  INSERT INTO registros_acesso (referencia, ip, entrou_em, ultimo_acesso, guarda_meses) SELECT :referencia, ip, criado_em, ultimo_acesso, :meses FROM s WHERE NOT ${VENCEU(":meses")} RETURNING id`, { contaId, referencia: referenciaDe(contaId), meses: (await regrasAgora(transaction)).valores.GUARDA_ACESSO_MESES }, transaction);

/** Só a equipe, com o motivo, e a consulta fica na auditoria mesmo quando não há nada. */
export async function verRegistros(equipe, { conta, motivo }, ip) {
  const itens = await RegistroAcesso.findAll({ where: { referencia: referenciaDe(conta) }, order: [["ultimoAcesso", "DESC"], ["id", "ASC"]] });
  const documentos = await guardadosDe(conta);
  await Auditoria.create({ contaId: equipe.id, acao: "acesso.ver-registros", alvo: conta, detalhe: { motivo, quantos: itens.length, documentos: documentos.length }, ip, em: agora() }, {});
  return { conta, documentos, guardaMeses: itens[0]?.guardaMeses ?? regra.GUARDA_ACESSO_MESES, itens: itens.map((r) => ({ ip: r.ip, entrouEm: r.entrouEm, ultimoAcesso: r.ultimoAcesso })) };
}
/** O começo do código da conta, curto para ler em voz alta. `busca` aceita o curto ou o inteiro. */
const codigoDe = (id) => id.slice(0, 8);
/**
 * Quem excluiu a conta e ainda tem registro ou documento dentro do prazo, da exclusão mais nova à mais antiga: é onde a equipe acha o código que `verRegistros` pede.
 * Nada a mais é guardado: a referência de cada conta excluída é refeita aqui, com a chave do servidor, e comparada com as que existem. `ate`: o dia em que o último registro vence.
 */
export async function listarExcluidas(equipe, { busca = "", contar = "nao", limite, cursor }, ip) {
  const guardados = await consultar(`SELECT referencia, max(ultimo_acesso + guarda_meses * interval '1 month') AS ate, min(ultimo_acesso) AS desde FROM registros_acesso WHERE NOT ${VENCEU("guarda_meses")} GROUP BY referencia`);
  const ate = new Map(guardados.map((g) => [g.referencia, g.ate])), docs = await contasGuardadas();
  const desde = new Date(Math.min(agora(), ...guardados.map((g) => +g.desde)) - 864e5); // o último uso vem antes da exclusão
  const contas = guardados.length || docs.size ? await consultar("SELECT id, tipo, excluida_em FROM contas WHERE (excluida_em >= :desde OR id IN (:docs)) AND excluida_em IS NOT NULL AND tipo IN ('autonomo','gestor') ORDER BY excluida_em DESC, id", { desde, docs: docs.size ? [...docs.keys()] : [null] }) : [];
  const todas = contas.map((c) => ({ conta: c.id, codigo: codigoDe(c.id), tipo: c.tipo, excluidaEm: diaEm(c.excluida_em), ate: [ate.get(referenciaDe(c.id)), docs.get(c.id)].filter(Boolean).sort((x, y) => y - x)[0] })).filter((c) => c.ate && c.conta.startsWith(busca.trim().toLowerCase()));
  if (contar === "sim") return { itens: [], proximo: null, total: todas.length }; // só o número da etiqueta: ninguém viu a lista, nada a anotar
  const itens = todas.slice(cursor, cursor + limite).map((c) => ({ ...c, ate: diaEm(c.ate) }));
  await Auditoria.create({ contaId: equipe.id, acao: "acesso.ver-excluidas", alvo: "registros-de-acesso", detalhe: { quantas: itens.length, total: todas.length }, ip, em: agora() });
  return emPartes(itens, todas.length, { limite, cursor });
}
/** Contas com alerta aberto ou confirmado, delas ou da empresa em que estavam: os registros esperam a equipe. */
const presas = async () => (await consultar(`SELECT DISTINCT c.id FROM contas c LEFT JOIN gestores g ON g.conta_id = c.id JOIN alertas a ON (a.conta_id = c.id OR a.empresa_id = g.empresa_id) AND a.situacao <> 'limpo'`)).map((c) => referenciaDe(c.id));
/** Tarefa da limpeza: apaga o que passou do prazo, aos poucos. */
export async function apagarVencidos() {
  for (;;) {
    const seguram = await presas();
    const saiu = await consultar(`DELETE FROM registros_acesso WHERE id IN (SELECT id FROM registros_acesso WHERE ${VENCEU("guarda_meses")} ${seguram.length ? "AND referencia NOT IN (:seguram)" : ""} ORDER BY ultimo_acesso LIMIT :lote) RETURNING id`, { seguram, lote: LOTE });
    if (saiu.length < LOTE) return;
  }
}
