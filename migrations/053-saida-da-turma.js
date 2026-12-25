/** Por que a pessoa saiu da turma. Vazio: ainda está nela, ou saiu antes de existir este campo. */
export async function up(sql) {
  await sql("ALTER TABLE turma_inscricoes ADD COLUMN saida text NOT NULL DEFAULT '' CHECK (saida IN ('','pessoa','conta-desativada','exclusao'))");
}
export async function down(sql) { await sql("ALTER TABLE turma_inscricoes DROP COLUMN saida"); }
