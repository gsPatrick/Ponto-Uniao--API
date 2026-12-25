/** Quanto espera a equipe em cada fila, e desde quando. Os filtros são os mesmos das listas. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";

const VIVA = "FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.cancelada_em IS NULL AND";
/** nome: [de onde vem, a data que conta]. */
const FILAS = {
  cadastros: ["FROM cadastros WHERE status = 'analise'", "enviado_em"],
  revisoes: ["FROM cadastros WHERE status = 'recusado' AND revisao", "enviado_em"],
  documentos: ["FROM documentos WHERE situacao = 'analise'", "enviado_em"],
  horas: [`${VIVA} p.situacao = 'analise' AND p.acerto->>'stage' = 'revisao'`, "p.atualizado_em"],
  negadas: [`${VIVA} p.situacao = 'barrada' AND p.negada->>'stage' = 'revisao'`, "p.atualizado_em"],
  suspensoes: ["FROM suspensoes s JOIN participacoes p ON p.id = s.participacao_id WHERE s.encerrada_em IS NULL AND jsonb_typeof(s.justificativa) = 'object'", "s.atualizado_em"],
  contestacoes: ["FROM contestacoes WHERE tipo IN ('ganho','fatura') AND situacao = 'analise'", "criado_em"],
  avaliacoes: ["FROM contestacoes WHERE tipo = 'nota' AND situacao = 'analise'", "criado_em"],
  retidos: ["FROM retencoes WHERE situacao IN ('analise','contestado')", "criado_em"],
  suporte: ["FROM pedidos WHERE apagado_em IS NULL AND situacao IN ('enviado','atendimento') AND grupo = 'suporte'", "atualizado_em"],
  lgpd: ["FROM pedidos WHERE apagado_em IS NULL AND situacao IN ('enviado','atendimento') AND grupo = 'lgpd'", "criado_em"],
  seguro: ["FROM pedidos WHERE apagado_em IS NULL AND situacao IN ('enviado','atendimento') AND grupo = 'seguro'", "criado_em"],
  contas: ["FROM pedidos WHERE apagado_em IS NULL AND situacao IN ('enviado','atendimento') AND grupo = 'conta'", "criado_em"],
  pixComFalha: ["FROM repasses WHERE situacao = 'falhou'", "criado_em"],
  faturasVencidas: ["FROM faturas WHERE situacao = 'aberta' AND vencimento < :hoje", "vencimento::timestamptz"],
  encerramentos: ["FROM empresas WHERE encerramento_pedido_em IS NOT NULL AND encerrada_em IS NULL", "encerramento_pedido_em"],
  camisetas: ["FROM camisetas WHERE estado IN ('pedida','separada')", "criado_em"],
  dicas: ["FROM dicas WHERE situacao = 'analise'", "criado_em"],
};
export async function filas() {
  const sql = Object.entries(FILAS).map(([nome, [de, data]]) => `SELECT '${nome}' AS nome, count(*)::int AS quantos, min(${data}) AS desde ${de}`).join(" UNION ALL ");
  const linhas = await sequelize.query(sql, { replacements: { hoje: diaEm(agora()) }, type: QueryTypes.SELECT });
  return Object.fromEntries(linhas.map((l) => [l.nome, { quantos: l.quantos, desde: l.desde }]));
}
/** Tarefa automática que falhou na última vez. */
export const tarefasComFalha = () => sequelize.query("SELECT nome, ultima_em AS em, erro FROM tarefas WHERE ok = false ORDER BY nome", { type: QueryTypes.SELECT });
