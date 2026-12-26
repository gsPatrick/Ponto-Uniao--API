/**
 * Quando cada caso passou a esperar a equipe, para o prazo interno contar do dia certo. `atualizado_em` muda por outros motivos.
 * cadastros.revisao_em: pediu revisão da recusa. suspensoes.justificada_em: justificou a falta. pedidos.espera_desde: voltou a esperar resposta; vazia, conta de quando abriu.
 */
export async function up(sql) {
  await sql("ALTER TABLE cadastros ADD COLUMN revisao_em timestamptz");
  await sql("ALTER TABLE suspensoes ADD COLUMN justificada_em timestamptz");
  await sql("ALTER TABLE pedidos ADD COLUMN espera_desde timestamptz");
  await sql("UPDATE cadastros SET revisao_em = atualizado_em WHERE revisao");
  await sql("UPDATE suspensoes SET justificada_em = atualizado_em WHERE jsonb_typeof(justificativa) = 'object'");
  // A primeira mensagem da pessoa depois da última resposta da equipe.
  await sql(`UPDATE pedidos p SET espera_desde = (SELECT min(m.criado_em) FROM mensagens m WHERE m.pedido_id = p.id AND m.de = 'voce'
    AND m.criado_em > (SELECT max(r.criado_em) FROM mensagens r WHERE r.pedido_id = p.id AND r.de = 'suporte' AND NOT r.automatica)) WHERE p.situacao IN ('enviado','atendimento')`);
}
export async function down(sql) {
  await sql("ALTER TABLE pedidos DROP COLUMN espera_desde"); await sql("ALTER TABLE suspensoes DROP COLUMN justificada_em"); await sql("ALTER TABLE cadastros DROP COLUMN revisao_em");
}
