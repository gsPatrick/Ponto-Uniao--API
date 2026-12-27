/** De quem é o dinheiro que está na conta, e quanto o Ponto União ganhou. Tudo somado no banco, em centavos. */
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { COMBINADO_CENTAVOS, VAGA, comTaxaSql } from "../../utils/valor-sql.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import { MODOS } from "../saldo/saldo-lancar.service.js";

const LOCAL = (campo) => `(${campo} AT TIME ZONE 'America/Sao_Paulo')`;
const taxaSql = (centavos) => `(${comTaxaSql(centavos)} - ${centavos})`;
/** Quem ainda está na missão e não teve as horas confirmadas. Falta e entrada negada aceita já devolveram o valor à empresa. */
const POR_CONFERIR = "p.horas_ok_em IS NULL AND (p.situacao IN ('reservada','confirmada','presente','analise','finalizada') OR (p.situacao = 'barrada' AND p.negada->>'stage' <> 'certa'))";
/** O que as empresas já pagaram por missões que ainda não fecharam: lugares vazios de missão que não terminou, e pessoas por conferir. */
export const EM_MISSOES = `SELECT m.id, m.unidade_id, m.modo, m.paga_antes, coalesce(p.pessoas, 0) AS pessoas, coalesce(p.taxa, 0) AS taxa,
    CASE WHEN m.sobra_em IS NULL AND (m.paga_antes OR m.fim_em > :agora) THEN greatest(0, m.vagas - p.quantos) ELSE 0 END AS vazios, ${VAGA} AS vaga, ${taxaSql(VAGA)} AS taxa_vaga
  FROM missoes m CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE p.situacao NOT IN ('saiu','perdeu')) AS quantos,
      sum(${COMBINADO_CENTAVOS}) FILTER (WHERE ${POR_CONFERIR}) AS pessoas, sum(${taxaSql(COMBINADO_CENTAVOS)}) FILTER (WHERE ${POR_CONFERIR}) AS taxa
    FROM participacoes p WHERE p.missao_id = m.id) p
  WHERE m.cancelada_em IS NULL AND (p.pessoas > 0 OR (m.sobra_em IS NULL AND (m.paga_antes OR m.fim_em > :agora)))`;

export const RESERVADO = "pessoas + taxa + vazios * (vaga + taxa_vaga)";

/**
 * Unidade no vermelho não cobre o saldo das outras: aparece à parte, em `devendo`.
 * `modos`: só o dinheiro de uma parte. O manual está na conta da equipe, e o automático, no gateway: uma não cobre a outra.
 * `naoESeu` é o que precisa estar na conta para cobrir empresas e pessoas. `reservado` já saiu do saldo das empresas,
 * mas ainda pode voltar: nem as pessoas nem o Ponto União ganharam nada dele.
 */
export async function caixa(modos = MODOS) {
  const [l] = await consulta(`WITH em_missoes AS (${EM_MISSOES}) SELECT
    (SELECT coalesce(sum(greatest(0, s)), 0) FROM (SELECT sum(centavos) AS s FROM movimentos WHERE modo IN (:modos) GROUP BY unidade_id, modo) u)::bigint AS saldo,
    (SELECT coalesce(-sum(least(0, s)), 0) FROM (SELECT sum(centavos) AS s FROM movimentos WHERE modo IN (:modos) GROUP BY unidade_id, modo) u)::bigint AS devendo,
    (SELECT coalesce(sum(${RESERVADO}), 0) FROM em_missoes WHERE paga_antes AND modo IN (:modos))::bigint AS reservado,
    (SELECT coalesce(sum(centavos), 0) FROM ganhos WHERE repasse_id IS NULL AND modo IN (:modos))::bigint AS livres,
    (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE situacao = 'enviando' AND modo IN (:modos))::bigint AS na_fila,
    (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE situacao = 'falhou' AND id_externo LIKE 'cred-%' AND modo IN (:modos))::bigint AS creditos,
    (SELECT coalesce(sum(centavos), 0) FROM ganhos g WHERE repasse_id IS NULL AND modo IN (:modos) AND EXISTS (SELECT 1 FROM retencoes x WHERE x.ganho_id = g.id AND x.situacao IN ('analise','contestado')))::bigint AS retido,
    (SELECT count(DISTINCT conta_id) FROM ganhos WHERE repasse_id IS NULL AND centavos > 0 AND modo IN (:modos))::int AS pessoas,
    (SELECT count(DISTINCT u.empresa_id) FROM (SELECT unidade_id FROM movimentos WHERE modo IN (:modos) GROUP BY 1 HAVING sum(centavos) > 0) s JOIN unidades u ON u.id = s.unidade_id)::int AS empresas`, { agora: agora(), modos });
  const devido = l.livres + l.na_fila + l.creditos;
  return {
    empresas: { saldo: reais(l.saldo), quantas: l.empresas, devendo: reais(l.devendo), reservado: reais(l.reservado) },
    pessoas: { total: reais(devido), confirmado: reais(l.livres + l.creditos), naFila: reais(l.na_fila), retido: reais(l.retido), quantas: l.pessoas },
    naoESeu: reais(l.saldo + l.reservado + devido),
  };
}
const FEITO = `p.horas_ok_em IS NOT NULL AND ${LOCAL("p.horas_ok_em")}::date BETWEEN :de AND :ate`;
const ADIANTADO = `tipo = 'antecipado' AND situacao = 'pago' AND taxa_centavos > 0 AND ${LOCAL("pago_em")}::date BETWEEN :de AND :ate`;
/** Cada mês entre `de` e `ate`, do mais antigo ao mais novo. Mês sem nada não vem. */
const meses = async (valores) => (await consulta(`SELECT mes, sum(missoes)::bigint AS missoes, sum(antes)::bigint AS antes, sum(quantas)::int AS quantas, sum(pedidos)::int AS pedidos FROM (
        SELECT to_char(${LOCAL("p.horas_ok_em")}, 'YYYY-MM') AS mes, sum(${taxaSql("p.valor_centavos")}) AS missoes, 0 AS antes, count(DISTINCT m.id) AS quantas, 0 AS pedidos FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE ${FEITO} GROUP BY 1
        UNION ALL SELECT to_char(${LOCAL("pago_em")}, 'YYYY-MM'), 0, sum(taxa_centavos), 0, count(*) FROM repasses WHERE ${ADIANTADO} GROUP BY 1) t GROUP BY 1 ORDER BY 1`, valores))
  .map((m) => ({ mes: m.mes, missoes: reais(m.missoes), antecipacoes: reais(m.antes), quantas: m.quantas, pedidos: m.pedidos, total: reais(m.missoes + m.antes) }));
/** `historico`: todos os meses, desde o primeiro ganho, seja qual for o período pedido. É o gráfico da tela Ganho. Ganho é o que veio de horas confirmadas, com a taxa gravada em cada missão. `previsto` ainda pode mudar e não entra no total. */
export async function ganho({ de, ate, limite, cursor, historico = "nao" }) {
  const valores = { de, ate, limite, cursor, agora: agora() };
  const [[missoes], [antes], [previsto], porMes, porEmpresa] = await Promise.all([
    consulta(`SELECT coalesce(sum(${taxaSql("p.valor_centavos")}), 0)::bigint AS taxa, coalesce(sum(p.valor_centavos), 0)::bigint AS base, count(DISTINCT m.id)::int AS missoes FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE ${FEITO}`, valores),
    consulta(`SELECT coalesce(sum(taxa_centavos), 0)::bigint AS taxa, count(*)::int AS quantas FROM repasses WHERE ${ADIANTADO}`, valores),
    consulta(`WITH em_missoes AS (${EM_MISSOES}) SELECT coalesce(sum(taxa + vazios * taxa_vaga), 0)::bigint AS taxa, count(*) FILTER (WHERE taxa + vazios * taxa_vaga > 0)::int AS missoes FROM em_missoes`, valores),
    meses(valores),
    consulta(`SELECT e.id, e.nome, count(DISTINCT m.id)::int AS missoes, sum(p.valor_centavos)::bigint AS base, sum(${taxaSql("p.valor_centavos")})::bigint AS taxa, count(*) OVER ()::int AS total
      FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id WHERE ${FEITO} GROUP BY e.id, e.nome ORDER BY taxa DESC, e.nome, e.id LIMIT :limite OFFSET :cursor`, valores),
  ]);
  return {
    periodo: { de, ate }, total: reais(missoes.taxa + antes.taxa),
    missoes: { taxa: reais(missoes.taxa), base: reais(missoes.base), quantas: missoes.missoes }, antecipacoes: { taxa: reais(antes.taxa), quantas: antes.quantas },
    previsto: { taxa: reais(previsto.taxa), missoes: previsto.missoes },
    porMes, ...(historico === "sim" && { historico: await meses({ ...valores, de: "2020-01-01", ate: diaEm(agora()) }) }),
    empresas: emPartes(porEmpresa.map((e) => ({ id: e.id, nome: e.nome, missoes: e.missoes, base: reais(e.base), taxa: reais(e.taxa) })), porEmpresa[0]?.total ?? 0, { limite, cursor }),
  };
}
