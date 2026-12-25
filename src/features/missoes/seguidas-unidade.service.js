/** Trava contra vínculo: quantas missões seguidas a pessoa pode ter na mesma unidade, ou na mesma empresa. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { diaMes } from "../../utils/calendario.js";
import { passaDasSeguidas } from "../../utils/seguidas.js";

/** Falta, entrada negada e reserva que caiu não contam. */
export const CONTAM_SEGUIDAS = ["reservada", "confirmada", "presente", "analise", "finalizada"];

/**
 * null, ou { max, escopo, volta }. `valores`: as regras de agora, porque a reserva é uma ação nova. Quem já reservou não é tocado.
 * Na reserva, chame com a pessoa travada: duas reservas juntas não podem furar.
 */
export async function seguidasNaUnidade(contaId, missao, { SEGUIDAS_MAX: max, SEGUIDAS_ESCOPO: escopo, SEGUIDAS_PAUSA_DIAS: pausaDias }, transaction) {
  if (!max) return null; // 0 desliga o limite
  const naEmpresa = escopo === "empresa";
  const missoes = await sequelize.query(`
    SELECT m.dia::text AS dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin" FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.conta_id = $contaId AND ${naEmpresa ? "m.empresa_id" : "m.unidade_id"} = $onde AND m.id <> $id AND m.cancelada_em IS NULL AND p.situacao = ANY($contam::text[])
      AND m.dia BETWEEN $dia::date - $alcance::int AND $dia::date + $alcance::int`,
  { bind: { contaId, onde: naEmpresa ? missao.empresaId : missao.unidadeId, id: missao.id, dia: missao.dia, contam: CONTAM_SEGUIDAS, alcance: (max + 1) * (pausaDias + 2) }, type: QueryTypes.SELECT, transaction });
  const passa = passaDasSeguidas(missoes, missao, { max, pausaDias });
  return passa && { ...passa, escopo };
}
export const textoSeguidas = ({ max, escopo, volta }) =>
  `O limite é de ${max} ${max === 1 ? "missão seguida" : "missões seguidas"} na mesma ${escopo === "empresa" ? "empresa" : "loja"}.${volta ? ` Aqui, você pode ter missão de novo a partir de ${diaMes(volta)}.` : ""}`;
