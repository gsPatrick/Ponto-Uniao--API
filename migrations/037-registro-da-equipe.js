/** O registro do painel lê só o que a equipe fez, do mais novo ao mais velho, sem varrer a auditoria inteira. */
export async function up(sql) { await sql("CREATE INDEX IF NOT EXISTS auditoria_conta ON auditoria (conta_id, id DESC)"); }
export async function down(sql) { await sql("DROP INDEX IF EXISTS auditoria_conta"); }
