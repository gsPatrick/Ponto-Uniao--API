/** Faturas no formato das telas (mapa, 4.6). No banco há uma linha por pessoa; na tela, uma por missão. */
import { Op, QueryTypes } from "sequelize";
import { Cobranca, Fatura, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { diasEntre, mesesEntre, nomeDoMes } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { cobrancaTela } from "../pagamentos/cobrar.service.js";
import { FORMA } from "./faturas.constants.js";

export const consulta = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
/** A fatura da empresa inteira é de quem cuida de todas as unidades. Quem cuida de uma vê só a fatura separada dela. */
export const visiveis = (gestor) => ({ empresaId: gestor.empresaId, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) });
export async function acharFatura(gestor, id, opcoes = {}) {
  const f = await Fatura.findOne({ where: { id, ...visiveis(gestor) }, ...opcoes });
  if (!f) throw naoExiste("Não encontramos esta fatura.");
  return f;
}
const GRUPO = "GROUP BY i.fatura_id, m.id, CASE WHEN i.participacao_id IS NULL THEN i.id END";
/** O `id` do item é o da primeira linha da missão: é ele que a contestação aponta. Crédito é uma linha à parte, sem pessoa. */
export async function itensDe(ids, transaction) {
  const mapa = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return mapa;
  for (const l of await consulta(`SELECT i.fatura_id AS fatura, (array_agg(i.id ORDER BY i.id))[1] AS id, m.id AS missao, m.dia, m.funcao, m.unidade_id AS unidade, count(i.participacao_id) AS pessoas,
      sum(i.minutos) AS minutos, sum(i.centavos)::bigint AS centavos, max(i.texto) AS texto FROM fatura_itens i JOIN missoes m ON m.id = i.missao_id WHERE i.fatura_id IN (:ids) ${GRUPO} ORDER BY m.dia, m.inicio_em, m.id`, { ids }, transaction)) {
    mapa.get(l.fatura).push({ id: l.id, date: l.dia, role: l.funcao, unit: l.unidade, people: l.pessoas, hours: l.minutos / 60, pay: reais(l.centavos), mission: l.missao, ...(l.texto && { text: l.texto }) });
  }
  return mapa;
}
export const situacaoDe = (f, hoje) => (f.situacao === "paga" ? "paga" : f.vencimento < hoje ? "vencida" : "aberta");
/** `comItens` diz de quais faturas trazer as missões; as outras vêm só com as somas e `resumida`. */
export async function telasDe(faturas, comItens = () => true) {
  const ids = faturas.map((f) => f.id);
  if (!ids.length) return [];
  const [somas, itens, cobrancas] = await Promise.all([
    consulta("SELECT fatura_id AS id, count(DISTINCT missao_id) FILTER (WHERE participacao_id IS NOT NULL) AS missoes, sum(minutos) AS minutos FROM fatura_itens WHERE fatura_id IN (:ids) GROUP BY 1", { ids }),
    itensDe(faturas.filter(comItens).map((f) => f.id)),
    Cobranca.findAll({ where: { faturaId: ids, situacao: "aberta", [Op.or]: [{ venceEm: { [Op.gt]: agora() } }, { informadaEm: { [Op.ne]: null } }] }, order: [["criadoEm", "ASC"]] }),
  ]);
  const [porId, aberta, hoje] = [new Map(somas.map((s) => [s.id, s])), new Map([...cobrancas.filter((c) => !c.informadaEm), ...cobrancas.filter((c) => c.informadaEm)].map((c) => [c.faturaId, c])), diaEm(agora())];
  return faturas.map((f) => ({
    id: f.id, month: mesesEntre(f.competencia, mesDe(hoje)), key: f.competencia, name: nomeDoMes(f.competencia),
    missions: porId.get(f.id)?.missoes ?? 0, hours: (porId.get(f.id)?.minutos ?? 0) / 60, total: reais(f.totalCentavos), taxa: reais(f.taxaCentavos),
    items: itens.get(f.id) ?? [], ...(!itens.has(f.id) && { resumida: true }),
    status: f.situacao === "paga" ? "Paga" : "Em aberto", state: situacaoDe(f, hoje), vencimento: f.vencimento, left: diasEntre(hoje, f.vencimento), fechadaEm: diaEm(f.fechadaEm),
    ...(f.pagaEm && { paidOn: diaEm(f.pagaEm), method: FORMA[f.metodo] ?? f.metodo }), ...(f.unidadeId && { unidade: f.unidadeId }), ...(f.notaFiscal && { notaFiscal: f.notaFiscal }),
    cobranca: aberta.has(f.id) ? cobrancaTela(aberta.get(f.id)) : null,
  }));
}
export const filtroFaturas = ({ situacao = "todas", ano }) => ({
  ...(situacao === "pagas" && { situacao: "paga" }), ...(situacao === "abertas" && { situacao: "aberta" }), ...(ano && { competencia: { [Op.startsWith]: `${ano}-` } }),
});
export const RECENTES = [["competencia", "DESC"], ["criadoEm", "DESC"], ["id", "ASC"]];
export async function listar(gestor, { limite, cursor, itens, ...q }) {
  const where = visiveis(gestor);
  const [{ rows, count }, [aberto], anos] = await Promise.all([
    Fatura.findAndCountAll({ where: { ...where, ...filtroFaturas(q) }, order: RECENTES, limit: limite, offset: cursor }),
    consulta(`SELECT count(*) AS n, coalesce(sum(total_centavos), 0)::bigint AS total, count(*) FILTER (WHERE vencimento < :hoje) AS vencidas FROM faturas WHERE situacao = 'aberta' AND empresa_id = :empresaId ${where.unidadeId ? "AND unidade_id = :unidadeId" : ""}`, { ...where, hoje: diaEm(agora()) }),
    consulta(`SELECT DISTINCT left(competencia, 4) AS ano FROM faturas WHERE empresa_id = :empresaId ${where.unidadeId ? "AND unidade_id = :unidadeId" : ""} ORDER BY 1 DESC`, where),
  ]);
  return { ...emPartes(await telasDe(rows, () => itens), count, { limite, cursor }), aberto: { n: aberto.n, total: reais(aberto.total), vencidas: aberto.vencidas }, anos: anos.map((a) => a.ano) };
}
