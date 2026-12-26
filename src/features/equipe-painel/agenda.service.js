/**
 * O que fazer, para quem e até quando: uma linha por fila e por prazo, com os primeiros nomes.
 * Sai das mesmas FILAS dos contadores: a soma de `quantos` de uma fila é a contagem dela em /filas.
 */
import { QueryTypes } from "sequelize";
import { Cadastro, sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, instante, somarDias } from "../../utils/tempo.js";
import { donosDe } from "../equipe-apoio/equipe-pedidos.service.js";
import { desdeRecente } from "../pagamentos/chave-alerta.service.js";
import { FILAS, TROCAS_DE_PRAZO } from "./filas.constants.js";

export const QUANDO = ["atrasado", "hoje", "amanha", "semana", "depois", "livre"];
const NOMES = 3;
const NA_AGENDA = Object.entries(FILAS).filter(([, f]) => !f.dentro);
const ITENS = NA_AGENDA.map(([nome, f]) => `SELECT '${nome}' AS fila, ${f.desde} AS desde, (${f.prazo ?? "NULL"})::timestamptz AS prazo, (${f.valor ?? "NULL"})::bigint AS centavos, ${f.quem} AS quem, coalesce(${f.alerta ?? "false"}, false) AS alerta ${f.de}`).join(" UNION ALL ");
/** Primeiro junta por pessoa, para o mesmo nome não aparecer duas vezes na linha. */
const SQL = `WITH ${TROCAS_DE_PRAZO}, itens AS (${ITENS}),
  marcados AS (SELECT *, CASE WHEN prazo IS NULL THEN 'livre' WHEN prazo < :agora THEN 'atrasado' WHEN prazo < :amanha THEN 'hoje' WHEN prazo < :depois THEN 'amanha' WHEN prazo < :semana THEN 'semana' ELSE 'depois' END AS quando FROM itens),
  gente AS (SELECT fila, quando, quem, count(*) AS quantos, min(prazo) AS prazo, min(desde) AS desde, sum(centavos) AS centavos, count(*) FILTER (WHERE alerta) AS alertas FROM marcados GROUP BY 1, 2, 3),
  em_ordem AS (SELECT *, row_number() OVER (PARTITION BY fila, quando ORDER BY prazo, desde, quem) AS lugar FROM gente)
  SELECT fila, quando, sum(quantos)::int AS quantos, min(prazo) AS prazo, min(desde) AS desde, sum(centavos)::bigint AS centavos, sum(alertas)::int AS alertas,
    json_agg(quem ORDER BY lugar) FILTER (WHERE lugar <= ${NOMES}) AS quem FROM em_ordem GROUP BY 1, 2`;

/** Map "letra + id" → nome. Uma consulta por tipo, só dos nomes que vão aparecer. */
async function nomesDe(chaves) {
  const ids = (letra) => [...new Set(chaves.filter((c) => c[0] === letra).map((c) => c.slice(1)))];
  const tabela = async (letra, nome) => { const l = ids(letra); return l.length ? sequelize.query(`SELECT id, nome FROM ${nome} WHERE id IN (:l)`, { replacements: { l }, type: QueryTypes.SELECT }) : []; };
  const [pessoas, cadastros, empresas, gestores, turmas] = await Promise.all([donosDe(ids("p")), ids("c").length ? Cadastro.findAll({ where: { contaId: ids("c") } }) : [], tabela("e", "empresas"), tabela("g", "gestores"), tabela("t", "turmas")]);
  return new Map([
    ...[...pessoas.values()].map((p) => [`p${p.id}`, p.empresa?.nome || p.nome || p.email]), ...cadastros.map((c) => [`c${c.contaId}`, c.dados.nome]),
    ...[["e", empresas], ["g", gestores], ["t", turmas]].flatMap(([letra, l]) => l.map((x) => [letra + x.id, x.nome])),
  ]);
}
export async function agenda() {
  const em = agora(), hoje = diaEm(em), inicio = (dias) => instante(somarDias(hoje, dias), 0);
  const linhas = await sequelize.query(SQL, { replacements: { hoje, agora: em, recente: await desdeRecente(), amanha: inicio(1), depois: inicio(2), semana: inicio(8) }, type: QueryTypes.SELECT });
  const nomes = await nomesDe(linhas.flatMap((l) => l.quem));
  const itens = linhas.map((l) => ({
    id: `${l.fila}-${l.quando}`, fila: l.fila, acao: FILAS[l.fila].acao, quando: l.quando, prazo: l.prazo, desde: l.desde, quantos: l.quantos, nomes: l.quem.map((c) => nomes.get(c) ?? ""), mais: l.quantos - l.quem.length,
    total: l.centavos === null ? null : reais(l.centavos), alertas: l.alertas,
  })).sort((a, b) => QUANDO.indexOf(a.quando) - QUANDO.indexOf(b.quando) || (a.prazo && b.prazo ? a.prazo - b.prazo : 0) || a.desde - b.desde || a.id.localeCompare(b.id));
  return { em, itens, quantos: itens.reduce((n, i) => n + i.quantos, 0) };
}
