/** O mês que está correndo, pelas horas reais: `currentBill`, `monthCost` e `costMonths` do front, somados no banco. */
import { diasEntre, mesMais, nomeDoMes } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { comTaxaSql, DENTRO, FEITA, GANHO, VAGA } from "../../utils/valor-sql.js";
import { consulta, visiveis } from "./faturas-lista.service.js";
import { MESES_GRAFICO } from "./faturas.constants.js";

const RESERVADA = "p.situacao IN ('reservada','confirmada','presente') AND m.fim_em > :agora";
/** `gasto` conta tudo o que foi trabalhado; `atual`, só o que vai entrar na fatura. Falta e entrada negada não somam. */
export async function mesAtual(gestor) {
  const hoje = diaEm(agora());
  const [de, ate] = [`${mesDe(hoje)}-01`, `${mesMais(mesDe(hoje), 1)}-01`];
  const [l] = await consulta(`WITH por AS (
      SELECT m.paga_antes AS antes, coalesce(sum(${comTaxaSql(GANHO)}) FILTER (WHERE ${FEITA}), 0) AS feito, coalesce(sum(${comTaxaSql(VAGA)}) FILTER (WHERE ${RESERVADA}), 0) AS marcado,
        coalesce(sum(${comTaxaSql(GANHO)}) FILTER (WHERE p.situacao = 'finalizada' AND p.horas_ok_em IS NOT NULL), 0) AS certo, coalesce(sum((${GANHO})::numeric / m.valor_hora_centavos) FILTER (WHERE ${FEITA}), 0) AS horas,
        (m.fim_em < :agora OR bool_and(p.situacao IN ('finalizada','falta','barrada'))) AND (bool_or(p.situacao = 'finalizada' AND p.horas_ok_em IS NULL) OR bool_or(p.situacao = 'analise' AND p.acerto->>'stage' = 'loja')
          OR bool_or(p.situacao IN ('reservada','confirmada') AND m.fim_em <= :agora)) AS conferir
      FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${DENTRO}
      WHERE m.empresa_id = :empresaId ${gestor.unidadeId ? "AND m.unidade_id = :unidadeId" : ""} AND m.cancelada_em IS NULL AND m.dia >= :de AND m.dia < :ate GROUP BY m.id)
    SELECT coalesce(sum(feito), 0)::bigint AS feito, coalesce(sum(marcado), 0)::bigint AS marcado, coalesce(sum(feito) FILTER (WHERE antes), 0)::bigint AS com_saldo,
      coalesce(sum(feito) FILTER (WHERE NOT antes), 0)::bigint AS na_fatura, coalesce(sum(marcado) FILTER (WHERE NOT antes), 0)::bigint AS marcado_fatura, coalesce(sum(certo) FILTER (WHERE NOT antes), 0)::bigint AS certo,
      coalesce(sum(horas) FILTER (WHERE NOT antes), 0)::float AS horas, count(*) FILTER (WHERE conferir AND NOT antes) AS conferir FROM por`, { ...visiveis(gestor), de, ate, agora: agora() });
  return {
    gasto: { done: reais(l.feito), booked: reais(l.marcado) },
    atual: { key: mesDe(hoje), name: nomeDoMes(mesDe(hoje)), done: reais(l.na_fatura), booked: reais(l.marcado_fatura), sure: reais(l.certo), check: reais(Math.max(0, l.na_fatura - l.certo)), hours: l.horas, wait: l.conferir, paid: reais(l.com_saldo), fechaEm: diasEntre(hoje, ate) },
  };
}
/** Doze meses. Os passados somam as faturas com o que foi trabalhado em missão paga antes; o atual, tudo o que foi trabalhado. Sempre com a taxa. */
export async function gastoPorMes(gestor, feitoAgora) {
  const mes = mesDe(diaEm(agora()));
  const linhas = await consulta(`SELECT competencia, sum(total)::bigint AS total FROM (
      SELECT competencia, total_centavos AS total FROM faturas WHERE empresa_id = :empresaId ${gestor.unidadeId ? "AND unidade_id = :unidadeId" : ""} AND competencia > :desde
      UNION ALL SELECT to_char(m.dia, 'YYYY-MM'), ${comTaxaSql(GANHO)} FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${FEITA}
        WHERE m.empresa_id = :empresaId ${gestor.unidadeId ? "AND m.unidade_id = :unidadeId" : ""} AND m.paga_antes AND m.cancelada_em IS NULL AND m.dia >= CAST(:desde || '-01' AS date) + interval '1 month') x GROUP BY 1`, { ...visiveis(gestor), desde: mesMais(mes, -MESES_GRAFICO) });
  const mapa = new Map(linhas.map((l) => [l.competencia, l.total]));
  return Array.from({ length: MESES_GRAFICO }, (_, i) => {
    const m = mesMais(mes, i + 1 - MESES_GRAFICO);
    return m === mes ? { mes: m, valor: feitoAgora, now: true } : { mes: m, valor: reais(mapa.get(m) ?? 0), ...(!mapa.has(m) && { empty: true }) };
  });
}
