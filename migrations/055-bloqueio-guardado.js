/**
 * Desativar deixa de apagar o bloqueio da empresa: o motivo dele fica guardado, e a origem também, para voltar ao reativar.
 * Nas já desativadas: a equipe bloqueou e nunca liberou, volta da equipe. Sem bloqueio da equipe, mas bloqueada no dia em que parou, era dívida, e a dívida é conferida de novo ao reativar.
 */
const AUTOMATICO = "Há fatura vencida sem pagamento.";
export async function up(sql) {
  await sql("ALTER TABLE empresas ADD COLUMN bloqueio_motivo text NOT NULL DEFAULT ''");
  await sql("UPDATE empresas SET bloqueio_origem = NULL WHERE situacao IN ('ativa', 'desativada')");
  await sql(`UPDATE empresas e SET bloqueio_origem = 'equipe', bloqueio_motivo = coalesce(u.motivo, '')
    FROM (SELECT DISTINCT ON (alvo) alvo, acao, detalhe->>'motivo' AS motivo FROM auditoria WHERE acao IN ('empresa.bloquear', 'empresa.liberar') ORDER BY alvo, em DESC, id DESC) u
    WHERE e.situacao = 'desativada' AND u.alvo = e.id::text AND u.acao = 'empresa.bloquear'`);
  await sql(`UPDATE empresas e SET bloqueio_origem = 'divida', bloqueio_motivo = '${AUTOMATICO}'
    FROM (SELECT DISTINCT ON (alvo) alvo, detalhe->>'de' AS de FROM auditoria WHERE acao = 'conta.desativar' ORDER BY alvo, em DESC, id DESC) u
    WHERE e.situacao = 'desativada' AND e.bloqueio_origem IS NULL AND u.alvo = e.id::text AND u.de = 'bloqueada'`);
}
export async function down(sql) {
  await sql("UPDATE empresas SET bloqueio_origem = NULL WHERE situacao = 'desativada'");
  await sql("ALTER TABLE empresas DROP COLUMN bloqueio_motivo");
}
