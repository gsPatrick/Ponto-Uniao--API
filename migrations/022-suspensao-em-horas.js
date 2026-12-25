/** Suspensão contada em horas, com o motivo. `desde` e `ate` continuam sendo os dias que as telas mostram. */
export async function up(sql) {
  await sql("ALTER TABLE suspensoes ADD COLUMN inicio_em timestamptz, ADD COLUMN fim_em timestamptz, ADD COLUMN motivo text NOT NULL DEFAULT 'falta' CHECK (motivo IN ('falta','sem-confirmar'))");
  // As antigas acabavam na virada do dia `ate`, no horário de Brasília.
  await sql("UPDATE suspensoes SET inicio_em = desde::timestamp AT TIME ZONE 'America/Sao_Paulo', fim_em = ate::timestamp AT TIME ZONE 'America/Sao_Paulo'");
  await sql("ALTER TABLE suspensoes ALTER COLUMN inicio_em SET NOT NULL, ALTER COLUMN fim_em SET NOT NULL");
  await sql("CREATE INDEX suspensoes_valendo ON suspensoes (conta_id, fim_em) WHERE encerrada_em IS NULL");
}
export async function down(sql) {
  await sql("DROP INDEX suspensoes_valendo");
  await sql("ALTER TABLE suspensoes DROP COLUMN inicio_em, DROP COLUMN fim_em, DROP COLUMN motivo");
}
