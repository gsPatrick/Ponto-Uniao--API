import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { horario } from "../participacao/missao-textos.service.js";
import { OCUPAM_HORARIO } from "./missoes.constants.js";

const virou = (m) => (m.inicioMin + m.duracaoMin > 1440 ? " do dia seguinte" : "");
/** Outra missão da pessoa que bate com este horário, contando a hora extra que ela já aceitou. */
export async function horarioOcupado(contaId, { id, inicioEm, fimEm }, transaction) {
  const [m] = await sequelize.query(`
    SELECT m.id, m.funcao, m.dia::text AS dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin"
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.conta_id = $contaId AND p.situacao = ANY($ocupam::text[]) AND m.cancelada_em IS NULL AND m.id <> $id AND m.inicio_em < $fimEm
      AND m.fim_em + make_interval(mins => CASE WHEN p.extra_estado = 'aceita' THEN p.extra_min ELSE 0 END) > $inicioEm
    ORDER BY m.inicio_em LIMIT 1`, { bind: { contaId, id, inicioEm, fimEm, ocupam: OCUPAM_HORARIO }, type: QueryTypes.SELECT, transaction });
  if (!m) return null;
  return { id: m.id, role: m.funcao, date: m.dia, start: m.inicioMin / 60, hours: m.duracaoMin / 60, text: `${funcao(m.funcao).nome}, ${horario(m)}${virou(m)}` };
}
