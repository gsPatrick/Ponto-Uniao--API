/** A chave impede repetir o aviso para a mesma pessoa ou empresa. Os dois lados podem usar a mesma chave sem um engolir o outro. */
export async function up(sql) {
  await sql("ALTER TABLE eventos DROP CONSTRAINT eventos_chave_key");
  await sql("CREATE UNIQUE INDEX eventos_chave ON eventos (chave, (coalesce(conta_id, empresa_id)))");
}
export async function down(sql) {
  await sql("DROP INDEX eventos_chave");
  await sql("ALTER TABLE eventos ADD CONSTRAINT eventos_chave_key UNIQUE (chave)");
}
