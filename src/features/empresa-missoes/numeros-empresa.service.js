/** Os números do Início da empresa, somados no banco: a lista que chega ao aparelho não é completa. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { comTaxaSql, DENTRO, FEITA, GANHO, VAGA } from "../../utils/valor-sql.js";

const somar = (alcance, campos, onde, mais = {}) => sequelize.query(`SELECT ${campos} FROM missoes m LEFT JOIN participacoes p ON p.missao_id = m.id AND ${DENTRO}
  WHERE m.empresa_id = :empresaId ${alcance.unidadeId ? "AND m.unidade_id = :unidadeId" : ""} ${onde}`, { replacements: { ...alcance, agora: agora(), ...mais }, type: QueryTypes.SELECT }).then(([l]) => l);

/** missoes: todas, menos as canceladas. abertas: as que ainda não acabaram, com a mesma conta de isOver, do front (todo mundo já fechado também é fim). */
const MISSOES = `count(*) FILTER (WHERE cancelada_em IS NULL) AS missoes, count(*) FILTER (WHERE cancelada_em IS NULL AND fim_em > :agora AND NOT (
    EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = missoes.id AND ${DENTRO}) AND NOT EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = missoes.id AND ${DENTRO} AND p.situacao NOT IN ('finalizada','falta','barrada')))) AS abertas`;
const umaCasa = (n) => Math.round(n * 10) / 10;
const nota = (n) => (n ? n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "–");
/** Com a taxa do Ponto União: é o que a empresa paga. done: já trabalhado no mês. booked: reservado e ainda por fazer. alcance: { empresaId, unidadeId }. */
export async function gastoDoMes(alcance, mes = mesDe(diaEm(agora()))) {
  const l = await somar(alcance, `coalesce(sum(${comTaxaSql(GANHO)}) FILTER (WHERE ${FEITA}), 0)::bigint AS done,
    coalesce(sum(${comTaxaSql(VAGA)}) FILTER (WHERE p.situacao IN ('reservada','confirmada','presente') AND m.fim_em >= :agora), 0)::bigint AS booked`,
  "AND m.cancelada_em IS NULL AND m.dia >= CAST(:mes || '-01' AS date) AND m.dia < CAST(:mes || '-01' AS date) + interval '1 month'", { mes });
  return { done: reais(l.done), booked: reais(l.booked) };
}
/**
 * { [idUnidade]: { seats, taken, people, hours, rating, missoes, abertas, gastoMes } }, para o filtro por unidade do Início.
 * Uma consulta para todas: empresa com muitas lojas não faz uma por loja.
 */
export async function numerosPorUnidade({ empresaId, unidadeId }, mes = mesDe(diaEm(agora()))) {
  const NO_MES = "m.dia >= CAST(:mes || '-01' AS date) AND m.dia < CAST(:mes || '-01' AS date) + interval '1 month'";
  const linhas = await sequelize.query(`SELECT u.id, coalesce(v.seats, 0)::int AS seats, coalesce(v.missoes, 0)::int AS missoes, coalesce(v.abertas, 0)::int AS abertas, coalesce(g.taken, 0)::int AS taken, coalesce(g.people, 0)::int AS people, coalesce(g.hours, 0)::float8 AS hours, g.rating::float8 AS rating, coalesce(g.done, 0)::bigint AS done, coalesce(g.booked, 0)::bigint AS booked
    FROM unidades u
    LEFT JOIN (SELECT unidade_id, sum(vagas) FILTER (WHERE cancelada_em IS NULL AND fim_em > :agora) AS seats, ${MISSOES} FROM missoes WHERE empresa_id = :empresaId GROUP BY 1) v ON v.unidade_id = u.id
    LEFT JOIN (SELECT m.unidade_id, count(DISTINCT p.conta_id) AS people, avg(nullif(p.nota_pessoa, 0)) AS rating,
        sum(p.valor_centavos::numeric / m.valor_hora_centavos) FILTER (WHERE p.horas_ok_em IS NOT NULL) AS hours,
        count(*) FILTER (WHERE m.cancelada_em IS NULL AND m.fim_em > :agora) AS taken,
        sum(${comTaxaSql(GANHO)}) FILTER (WHERE m.cancelada_em IS NULL AND ${FEITA} AND ${NO_MES}) AS done,
        sum(${comTaxaSql(VAGA)}) FILTER (WHERE m.cancelada_em IS NULL AND p.situacao IN ('reservada','confirmada','presente') AND m.fim_em >= :agora AND ${NO_MES}) AS booked
      FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${DENTRO} WHERE m.empresa_id = :empresaId GROUP BY 1) g ON g.unidade_id = u.id
    WHERE u.empresa_id = :empresaId AND u.removida_em IS NULL ${unidadeId ? "AND u.id = :unidadeId" : ""}`, { replacements: { empresaId, unidadeId, agora: agora(), mes }, type: QueryTypes.SELECT });
  return Object.fromEntries(linhas.map(({ id, done, booked, ...l }) => [id, { ...l, hours: umaCasa(l.hours), rating: nota(l.rating), gastoMes: { done: reais(done), booked: reais(booked) } }]));
}
/**
 * { seats, taken, people, hours, rating, missoes, abertas, gastoMes, registros }. alcance: { empresaId, unidadeId }.
 * `registros` é o que a aba Meus dados conta: quantos horários, avaliações dadas e missões publicadas existem ao todo.
 */
export async function numerosDaEmpresa(alcance) {
  const [gente, [vagas], gastoMes] = await Promise.all([
    somar(alcance, `count(DISTINCT p.conta_id)::int AS people, avg(nullif(p.nota_pessoa, 0))::float8 AS rating,
      coalesce(sum(p.valor_centavos::numeric / m.valor_hora_centavos) FILTER (WHERE p.horas_ok_em IS NOT NULL), 0)::float8 AS hours,
      count(*) FILTER (WHERE m.cancelada_em IS NULL AND m.fim_em > :agora AND p.id IS NOT NULL)::int AS taken,
      count(*) FILTER (WHERE p.entrada_em IS NOT NULL OR p.saida_em IS NOT NULL)::int AS horarios, count(*) FILTER (WHERE p.nota_pessoa > 0)::int AS avaliacoes`, ""),
    sequelize.query(`SELECT coalesce(sum(vagas) FILTER (WHERE cancelada_em IS NULL AND fim_em > :agora), 0)::int AS seats, count(*)::int AS publicadas, ${MISSOES} FROM missoes WHERE empresa_id = :empresaId ${alcance.unidadeId ? "AND unidade_id = :unidadeId" : ""}`, { replacements: { ...alcance, agora: agora() }, type: QueryTypes.SELECT }),
    gastoDoMes(alcance),
  ]);
  return { seats: vagas.seats, taken: gente.taken, people: gente.people, hours: umaCasa(gente.hours), rating: nota(gente.rating), missoes: Number(vagas.missoes), abertas: Number(vagas.abertas), gastoMes, registros: { horarios: gente.horarios, avaliacoes: gente.avaliacoes, publicadas: vagas.publicadas } };
}
