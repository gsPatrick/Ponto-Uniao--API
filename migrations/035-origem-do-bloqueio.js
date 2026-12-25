/**
 * Quem bloqueou a empresa: "divida" (automático, sai ao pagar) ou "equipe" (só a equipe tira).
 * O bloqueio automático nunca passou pela auditoria. Então só é dívida quando o motivo é o automático e a última ação da equipe não foi bloquear.
 * Na dúvida, fica como da equipe: pagar não solta quem a equipe parou.
 */
export async function up(sql) {
  await sql("ALTER TABLE empresas ADD COLUMN bloqueio_origem text CHECK (bloqueio_origem IN ('divida', 'equipe'))");
  await sql(`UPDATE empresas e SET bloqueio_origem = CASE WHEN e.motivo = 'Há fatura vencida sem pagamento.'
      AND coalesce((SELECT a.acao FROM auditoria a WHERE a.alvo = e.id::text AND a.acao IN ('empresa.bloquear', 'empresa.liberar') ORDER BY a.em DESC, a.id DESC LIMIT 1), '') <> 'empresa.bloquear'
    THEN 'divida' ELSE 'equipe' END WHERE e.situacao = 'bloqueada'`);
}
export async function down(sql) { await sql("ALTER TABLE empresas DROP COLUMN bloqueio_origem"); }
