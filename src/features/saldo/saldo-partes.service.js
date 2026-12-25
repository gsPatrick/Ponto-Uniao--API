/**
 * O livro guarda um valor só por lançamento. Aqui ele se abre em "Pessoas" e "Taxa do Ponto União", com a porcentagem gravada na missão.
 * Lançamento de lugares é sempre um número inteiro de lugares; o de horas e o de hora extra saem da participação.
 */
import { Op } from "sequelize";
import { Missao, Participacao } from "../../models/index.js";
import { centavosDe, combinado, paraCentavos, reais } from "../../utils/horas.js";
import { Valor } from "../../utils/planilha.js";
import { custoDe } from "../../utils/taxa.js";

const DE_PESSOA = {
  horas: (m, p) => centavosDe(combinado(m, p), m.valorHoraCentavos) - p.valorCentavos,
  extra: (m, p) => centavosDe(m.duracaoMin, m.valorHoraCentavos) - centavosDe(m.duracaoMin + p.extraMin, m.valorHoraCentavos),
};
function pessoas(v, m, p) {
  const conta = DE_PESSOA[v.chave.split(":")[0]];
  if (conta) return p ? conta(m, p) : null;
  const [lugar, valor] = [custoDe(m, m.duracaoMin), centavosDe(m.duracaoMin, m.valorHoraCentavos)];
  return lugar && v.centavos % lugar === 0 ? (v.centavos / lugar) * valor : null;
}
const loteDe = (v) => (v.chave.startsWith("publicar:") ? v.chave.slice(9) : null);
/** linhas: { id, chave, centavos, missao_id, participacao_id }. Devolve Map de id para { people, fee }; sem taxa, a linha fica de fora. */
export async function partesDe(linhas) {
  const da = linhas.filter((v) => ["missao", "estorno"].includes(v.tipo));
  if (!da.length) return new Map();
  const unicos = (l) => [...new Set(l.filter(Boolean))];
  const [missoes, gente] = await Promise.all([
    Missao.findAll({ where: { [Op.or]: [{ id: unicos(da.map((v) => v.missao_id)) }, { lote: unicos(da.map(loteDe)) }], taxaPct: { [Op.gt]: 0 } }, attributes: ["id", "lote", "duracaoMin", "valorHoraCentavos", "taxaPct"] }),
    Participacao.findAll({ where: { id: unicos(da.map((v) => v.participacao_id)) }, attributes: ["id", "extraMin", "extraEstado", "valorCentavos"] }),
  ]);
  const [porId, porLote, porPessoa] = [new Map(missoes.map((m) => [m.id, m])), new Map(missoes.map((m) => [m.lote, m])), new Map(gente.map((p) => [p.id, p]))];
  return new Map(da.flatMap((v) => {
    const m = porId.get(v.missao_id) ?? porLote.get(loteDe(v));
    const parte = m ? pessoas(v, m, porPessoa.get(v.participacao_id)) : null;
    return parte === null ? [] : [[v.id, { people: reais(parte), fee: reais(v.centavos - parte) }]];
  }));
}
/** Sem taxa, as duas colunas ficam vazias: a coluna Valor é que soma o saldo. */
export const partesCsv = (v) => (v?.fee === undefined ? ["", ""] : [new Valor(paraCentavos(v.people)), new Valor(paraCentavos(v.fee))]);
