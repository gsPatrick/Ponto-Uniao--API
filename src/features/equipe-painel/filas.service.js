/** Quanto espera a equipe em cada fila, e desde quando. Os filtros são os mesmos das listas. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { COM_ALERTA, desdeRecente } from "../pagamentos/chave-alerta.service.js";
import { SEM_VINCULO } from "../equipe-pessoas/vinculos.service.js";

const VIVA = "FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.cancelada_em IS NULL AND";
/** nome: [de onde vem, a data que conta, o valor em centavos, o prazo mais perto]. */
const FILAS = {
  cadastros: ["FROM cadastros WHERE status = 'analise'", "enviado_em"],
  revisoes: ["FROM cadastros WHERE status = 'recusado' AND revisao", "enviado_em"],
  documentos: ["FROM documentos WHERE situacao = 'analise'", "enviado_em"],
  carteiras: ["FROM carteiras WHERE situacao = 'analise'", "enviada_em"],
  alertas: ["FROM alertas WHERE situacao = 'aberto'", "aberto_em"],
  vinculos: [SEM_VINCULO, "g.criado_em"],
  turmas: ["FROM turmas t WHERE t.cancelada_em IS NULL AND t.fim_em <= :agora AND EXISTS (SELECT 1 FROM turma_inscricoes i WHERE i.turma_id = t.id AND i.situacao = 'inscrita')", "fim_em"],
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
  recargas: ["FROM cobrancas WHERE fatura_id IS NULL AND informada_em IS NOT NULL AND situacao IN ('aberta','vencida')", "informada_em", "centavos"],
  pixDaSemana: ["FROM repasses WHERE situacao = 'enviando' AND tipo = 'semanal' AND (modo = 'manual' OR espera_motivo = 'equipe')", "criado_em", "centavos"],
  antecipacoes: ["FROM repasses WHERE situacao = 'enviando' AND tipo = 'antecipado' AND (modo = 'manual' OR espera_motivo = 'equipe')", "criado_em", "centavos", "previsto_em"],
  pixComAlerta: [`FROM repasses r JOIN autonomos a ON a.conta_id = r.conta_id WHERE r.situacao = 'enviando' AND ${COM_ALERTA}`, "r.criado_em", "r.centavos"], // já contados nas duas filas acima
  pixParados: ["FROM repasses WHERE espera_motivo IN ('limite','recusa')", "espera_desde", "centavos"], // do gateway: esperam o limite, o saldo ou o acesso
  pixComFalha: ["FROM repasses WHERE situacao = 'falhou'", "criado_em", "centavos"],
  faturasVencidas: ["FROM faturas WHERE situacao = 'aberta' AND vencimento < :hoje", "vencimento::timestamptz", "total_centavos"],
  encerramentos: ["FROM empresas WHERE encerramento_pedido_em IS NOT NULL AND encerrada_em IS NULL", "encerramento_pedido_em"],
  camisetas: ["FROM camisetas WHERE estado IN ('pedida','separada')", "criado_em"],
  dicas: ["FROM dicas WHERE situacao = 'analise'", "criado_em"],
};
export async function filas() {
  const sql = Object.entries(FILAS).map(([nome, [de, data, valor, prazo]]) => `SELECT '${nome}' AS nome, count(*)::int AS quantos, min(${data}) AS desde, ${valor ? `coalesce(sum(${valor}), 0)` : "NULL"}::bigint AS centavos, ${prazo ? `min(${prazo})` : "NULL"}::timestamptz AS ate ${de}`).join(" UNION ALL ");
  const linhas = await sequelize.query(sql, { replacements: { hoje: diaEm(agora()), agora: agora(), recente: await desdeRecente() }, type: QueryTypes.SELECT });
  return Object.fromEntries(linhas.map((l) => [l.nome, { quantos: l.quantos, desde: l.desde, ...(FILAS[l.nome][2] && { total: reais(l.centavos) }), ...(FILAS[l.nome][3] && { ate: l.ate, atrasado: !!l.ate && l.ate < agora() }) }]));
}
/** Tarefa automática que falhou na última vez. */
export const tarefasComFalha = () => sequelize.query("SELECT nome, ultima_em AS em, erro FROM tarefas WHERE ok = false ORDER BY nome", { type: QueryTypes.SELECT });
