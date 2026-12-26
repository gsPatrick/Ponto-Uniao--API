/** 25/12/2026. A área em que a sessão foi aberta. Conta que virar da equipe não leva para o painel uma sessão aberta sem código. */
export async function up(sql) {
  await sql("ALTER TABLE sessoes ADD COLUMN tipo text CHECK (tipo IN ('autonomo', 'gestor', 'equipe'))");
  await sql("UPDATE sessoes s SET tipo = c.tipo FROM contas c WHERE c.id = s.conta_id");
}
export async function down(sql) { await sql("ALTER TABLE sessoes DROP COLUMN tipo"); }
