/**
 * As situações de uma missão da empresa, dentro do banco. Mesmas contas de lib/company.js e CompanyTeam/state.js do front.
 * Usa os apelidos `m` (missoes), `u` (unidades) e `p` (participacoes), e o valor :agora.
 */
import { QueryTypes } from "sequelize";
import { FUNCOES } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { contem, palavras, semAcento, semAcentoSql } from "../../utils/busca.js";
import { regraSql } from "../../utils/regra-sql.js";
import { COMBINADO, COMBINADO_CENTAVOS, DENTRO, FEITA, GANHO, VAGA } from "../../utils/valor-sql.js";

const SEM_SAIDA = `(p.situacao = 'presente' AND m.inicio_em + (${COMBINADO} + ${regraSql("SAIDA_ATE_MIN", "m.regra_versao", "m.funcao")}) * interval '1 minute' <= :agora)`;
/** Espera uma resposta da loja: horas, horário informado, falta de registro ou entrada negada. */
const ESPERA = `((p.situacao = 'finalizada' AND p.horas_ok_em IS NULL) OR (p.situacao = 'analise' AND p.acerto->>'stage' = 'loja')
  OR (p.situacao IN ('reservada','confirmada') AND m.fim_em <= :agora) OR (p.situacao = 'barrada' AND p.negada->>'stage' = 'loja') OR ${SEM_SAIDA})`;

/** where: { empresaId, unidadeId } de filtroUnidade. filtros: os da tela. Devolve { sql, valores }. */
function escolher({ empresaId, unidadeId }, { funcao, dia, mes, busca }) {
  const onde = ["m.empresa_id = :empresaId"];
  const valores = { empresaId, unidadeId, funcao, dia, mes, agora: agora() };
  if (unidadeId) onde.push("m.unidade_id = :unidadeId");
  if (funcao) onde.push("m.funcao = :funcao");
  // A que começou na véspera e vira a noite também acontece neste dia.
  if (dia) onde.push("(m.dia = :dia OR (m.dia = CAST(:dia AS date) - 1 AND m.inicio_min + m.duracao_min > 1440))");
  if (mes) onde.push("to_char(m.dia, 'YYYY-MM') = :mes");
  palavras(busca).forEach((palavra, i) => {
    valores[`palavra${i}`] = contem(palavra);
    const nomes = FUNCOES.filter((f) => semAcento(f.nome).includes(palavra)).map((f) => `'${f.id}'`);
    onde.push(`(${nomes.length ? `m.funcao IN (${nomes.join(",")}) OR ` : ""}${semAcentoSql("u.nome")} LIKE :palavra${i}
      OR EXISTS (SELECT 1 FROM participacoes p JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.missao_id = m.id AND ${DENTRO} AND ${semAcentoSql("a.nome")} LIKE :palavra${i}))`);
  });
  return { sql: onde.join(" AND "), valores };
}
/** Cada missão com quanta gente tem, se terminou, se espera a loja e quanto custa agora. */
const LISTA = (onde) => `WITH contas AS (
  SELECT m.id, m.dia, m.inicio_em, m.vagas, m.cancelada_em IS NOT NULL AS cancelada, g.gente, g.espera, g.trabalhando, g.ganho, g.na_loja, m.vagas * ${VAGA} AS cheia,
    (m.cancelada_em IS NOT NULL OR (g.gente > 0 AND g.fechados = g.gente) OR m.fim_em < :agora) AS acabou
  FROM missoes m JOIN unidades u ON u.id = m.unidade_id CROSS JOIN LATERAL (
    SELECT count(*)::int AS gente, count(*) FILTER (WHERE p.situacao IN ('finalizada','falta','barrada')) AS fechados,
      coalesce(bool_or(${ESPERA}), false) AS espera, coalesce(bool_or(p.situacao = 'presente' AND NOT ${SEM_SAIDA}), false) AS trabalhando,
      coalesce(sum(${GANHO}) FILTER (WHERE ${FEITA}), 0) AS ganho, coalesce(sum(${COMBINADO_CENTAVOS}) FILTER (WHERE p.situacao = 'presente'), 0) AS na_loja
    FROM participacoes p WHERE p.missao_id = m.id AND ${DENTRO}) g
  WHERE ${onde}
), lista AS (
  SELECT *, acabou AND (cancelada OR NOT trabalhando) AS encerrada, espera AND NOT cancelada AS conferir,
    CASE WHEN cancelada THEN 0 WHEN NOT acabou THEN cheia WHEN trabalhando THEN ganho + na_loja ELSE ganho END AS custo
  FROM contas)`;
export const ABA = { proximas: "NOT encerrada", conferir: "conferir", encerradas: "encerrada AND NOT conferir" };
export const COM_VAGA = "NOT cancelada AND inicio_em > :agora AND vagas > gente";
/** `sql` lê de `lista`. */
export function consultar(alcance, filtros, sql, mais = {}) {
  const { sql: onde, valores } = escolher(alcance, filtros);
  return sequelize.query(`${LISTA(onde)} ${sql}`, { replacements: { ...valores, ...mais }, type: QueryTypes.SELECT });
}
