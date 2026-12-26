/**
 * O dia em que cada ganho vai para a conta. Fica gravado quando a loja confirma as horas, pela regra daquele instante:
 * trocar o dia do repasse no painel só vale para o que for confirmado depois.
 */
import { proximoRepasse } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { regrasAgora } from "../regras/regras.service.js";
import { consulta } from "./ganhos-lista.service.js";

/** Para o ganho que nasce agora. */
export async function repasseNovo(transaction) {
  const { versao, valores } = await regrasAgora(transaction);
  return { regraVersao: versao, repassePrevisto: proximoRepasse(diaEm(agora()), valores.REPASSE_DIA_SEMANA, valores.REPASSE_FERIADO) };
}
/** O que não saiu no dia (retido, sem chave ou devolvido) vai para o repasse seguinte, ainda pela regra do próprio ganho. */
export const passarAdiante = (contaId, transaction) => consulta("UPDATE ganhos SET repasse_previsto = repasse_depois_de(:agora, regra_versao) WHERE conta_id = :contaId AND repasse_id IS NULL AND repasse_previsto <= :hoje RETURNING id", { contaId, agora: agora(), hoje: diaEm(agora()) }, transaction);
/** Os próximos Pix da pessoa: { date, centavos, n, depois }. Quase sempre é um dia só; depois de uma troca de regra podem ser dois. */
export async function proximoPix(contaId, transaction) {
  const dias = await consulta(`SELECT g.repasse_previsto AS dia, count(*)::int AS n, sum(g.centavos)::bigint AS centavos FROM ganhos g WHERE g.conta_id = :contaId AND g.repasse_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM retencoes x WHERE x.ganho_id = g.id AND x.situacao IN ('analise','contestado')) GROUP BY 1 ORDER BY 1`, { contaId }, transaction);
  const hoje = diaEm(agora());
  const [primeiro, ...depois] = dias;
  if (!primeiro) {
    const { valores } = await regrasAgora(transaction);
    return { date: proximoRepasse(hoje, valores.REPASSE_DIA_SEMANA, valores.REPASSE_FERIADO), centavos: 0, n: 0, depois: [] };
  }
  return { date: primeiro.dia < hoje ? hoje : primeiro.dia, centavos: primeiro.centavos, n: primeiro.n, depois: depois.map((d) => ({ date: d.dia, centavos: d.centavos, n: d.n })) };
}
