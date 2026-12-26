/** Os números do período e a foto de agora. Tudo somado no banco. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { contarSemCheckin } from "../equipe-missoes/lista.service.js";
import { DENTRO, FEITA, GANHO } from "../../utils/valor-sql.js";

const PERIODO = "m.dia BETWEEN :de AND :ate";
const LOCAL = (campo) => `(${campo} AT TIME ZONE 'America/Sao_Paulo')::date`;
const pct = (parte, todo) => (todo ? Math.round((parte / todo) * 100) : null);

export async function numeros({ de, ate }) {
  const consultar = (sql) => sequelize.query(sql, { replacements: { de, ate, agora: agora(), hoje: diaEm(agora()) }, type: QueryTypes.SELECT });
  const [[missoes], [gente], [contas], [hoje], [dinheiro], porDia, semCheckin] = await Promise.all([
    consultar(`SELECT count(*)::int AS publicadas, count(*) FILTER (WHERE cancelada_em IS NOT NULL)::int AS canceladas, coalesce(sum(vagas) FILTER (WHERE cancelada_em IS NULL), 0)::int AS vagas FROM missoes m WHERE ${PERIODO}`),
    consultar(`SELECT count(*) FILTER (WHERE ${DENTRO})::int AS reservas, count(*) FILTER (WHERE ${FEITA})::int AS feitas, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas, count(*) FILTER (WHERE p.situacao = 'perdeu')::int AS perderam,
        count(DISTINCT p.conta_id) FILTER (WHERE ${FEITA})::int AS pessoas, coalesce(sum(${GANHO}) FILTER (WHERE ${FEITA}), 0)::bigint AS centavos,
        coalesce(sum(${GANHO}::numeric / m.valor_hora_centavos) FILTER (WHERE ${FEITA}), 0)::float AS horas, avg(p.nota_pessoa)::float AS nota_pessoas, avg(nullif(p.nota_loja, 0))::float AS nota_lojas
      FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE ${PERIODO} AND m.cancelada_em IS NULL`),
    consultar(`SELECT (SELECT count(*) FROM contas c JOIN autonomos a ON a.conta_id = c.id WHERE c.situacao = 'ativa' AND c.excluida_em IS NULL)::int AS autonomos,
        (SELECT count(*) FROM contas c JOIN autonomos a ON a.conta_id = c.id WHERE c.excluida_em IS NULL AND ${LOCAL("a.criado_em")} BETWEEN :de AND :ate)::int AS autonomos_novos,
        (SELECT count(DISTINCT conta_id) FROM suspensoes WHERE encerrada_em IS NULL AND fim_em > :agora)::int AS suspensos,
        (SELECT count(*) FROM empresas WHERE situacao = 'ativa')::int AS empresas, (SELECT count(*) FROM empresas WHERE situacao = 'bloqueada')::int AS bloqueadas,
        (SELECT count(*) FROM empresas WHERE ${LOCAL("criado_em")} BETWEEN :de AND :ate)::int AS empresas_novas`),
    consultar(`SELECT count(*) FILTER (WHERE dia = :hoje)::int AS missoes, count(*) FILTER (WHERE inicio_em <= :agora AND fim_em > :agora)::int AS acontecendo,
        coalesce(sum(greatest(0, vagas - g.gente)) FILTER (WHERE inicio_em > :agora), 0)::int AS vagas_abertas
      FROM missoes m CROSS JOIN LATERAL (SELECT count(*)::int AS gente FROM participacoes p WHERE p.missao_id = m.id AND ${DENTRO}) g WHERE m.cancelada_em IS NULL AND m.fim_em > CAST(:agora AS timestamptz) - interval '1 day'`),
    consultar(`SELECT (SELECT coalesce(sum(total_centavos), 0) FROM faturas WHERE situacao = 'aberta')::bigint AS a_receber, (SELECT coalesce(sum(total_centavos), 0) FROM faturas WHERE situacao = 'aberta' AND vencimento < :hoje)::bigint AS vencido,
        (SELECT coalesce(sum(centavos), 0) FROM movimentos)::bigint AS saldo_empresas, (SELECT coalesce(sum(coalesce(recebido_centavos, centavos)), 0) FROM cobrancas WHERE situacao = 'paga' AND ${LOCAL("paga_em")} BETWEEN :de AND :ate)::bigint AS recebido,
        (SELECT coalesce(sum(taxa_centavos), 0) FROM faturas WHERE situacao = 'paga' AND ${LOCAL("paga_em")} BETWEEN :de AND :ate)::bigint AS taxas,
        (SELECT coalesce(sum(centavos), 0) FROM ganhos WHERE repasse_id IS NULL)::bigint AS a_repassar, (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE situacao = 'pago' AND dia BETWEEN :de AND :ate)::bigint AS repassado`),
    consultar(`SELECT m.dia::text AS dia, count(DISTINCT m.id)::int AS missoes, count(p.id) FILTER (WHERE ${FEITA})::int AS feitas FROM missoes m LEFT JOIN participacoes p ON p.missao_id = m.id WHERE ${PERIODO} AND m.cancelada_em IS NULL GROUP BY 1 ORDER BY 1`),
    contarSemCheckin(),
  ]);
  return {
    hoje: { missoes: hoje.missoes, acontecendo: hoje.acontecendo, vagasAbertas: hoje.vagas_abertas, semCheckin },
    missoes: { publicadas: missoes.publicadas, canceladas: missoes.canceladas, vagas: missoes.vagas, reservas: gente.reservas, preenchimento: pct(gente.reservas, missoes.vagas), feitas: gente.feitas, faltas: gente.faltas, perderamLugar: gente.perderam,
      presenca: pct(gente.feitas, gente.feitas + gente.faltas), pessoas: gente.pessoas, horas: Math.round(gente.horas * 100) / 100, valor: reais(gente.centavos), notaPessoas: gente.nota_pessoas && Math.round(gente.nota_pessoas * 10) / 10, notaLojas: gente.nota_lojas && Math.round(gente.nota_lojas * 10) / 10 },
    contas: { autonomos: contas.autonomos, autonomosNovos: contas.autonomos_novos, suspensos: contas.suspensos, empresas: contas.empresas, empresasNovas: contas.empresas_novas, bloqueadas: contas.bloqueadas },
    dinheiro: { aReceber: reais(dinheiro.a_receber), vencido: reais(dinheiro.vencido), saldoEmpresas: reais(dinheiro.saldo_empresas), recebido: reais(dinheiro.recebido), taxas: reais(dinheiro.taxas), aRepassar: reais(dinheiro.a_repassar), repassado: reais(dinheiro.repassado) },
    porDia,
  };
}
