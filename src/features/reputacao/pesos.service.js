/** Quanto vale cada parte da pontuação, para uma pessoa. */
import { QueryTypes } from "sequelize";
import { regra } from "../../config/regras.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { sequelize } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";

const de = (r) => [r.PESO_NOTA, r.PESO_PRESENCA, r.PESO_EXPERIENCIA, r.EXPERIENCIA_MISSOES];
const comNomes = ([nota, presenca, feitas, cheia]) => ({ nota, presenca, feitas, cheia });
/** A média dos pesos de cada missão, na regra do dia em que ela foi publicada. As três partes continuam somando 100. grupos: [{ versao, n }] */
export function pesosJuntos(grupos, valoresDe) {
  const total = grupos.reduce((t, g) => t + g.n, 0), media = (i) => grupos.reduce((t, g) => t + de(valoresDe(g.versao))[i] * g.n, 0) / total;
  const nota = Math.round(media(0)), presenca = Math.min(100 - nota, Math.round(media(1)));
  return { nota, presenca, feitas: 100 - nota - presenca, cheia: Math.max(1, Math.round(media(3))) };
}
/** Os pesos de agora. */
export const pesosDeAgora = () => comNomes(de(regra));
/** Em "todos", valem os pesos de agora, sem ir ao banco. Em "novas", quem ainda não fez missão também segue os de agora. */
export async function pesosDe(contaId, transaction) {
  if (regra.PONTUACAO_VALE !== "novas") return pesosDeAgora();
  const grupos = await sequelize.query(`SELECT m.regra_versao AS versao, count(*)::int AS n FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.conta_id = $contaId AND p.situacao IN ('finalizada', 'falta') GROUP BY 1`, { bind: { contaId }, type: QueryTypes.SELECT, transaction });
  if (!grupos.length) return pesosDeAgora();
  await carregarRegras(grupos.map((g) => g.versao), transaction);
  return pesosJuntos(grupos, regrasDe);
}
