/** O saldo de cada unidade em duas partes, e um Pix da semana para cada modo: na virada, a pessoa pode ter ganhos dos dois. */
export async function up(sql) {
  await sql("CREATE INDEX movimentos_unidade_modo ON movimentos (unidade_id, modo) INCLUDE (centavos)");
  await sql("CREATE UNIQUE INDEX repasses_semana_modo ON repasses (conta_id, dia, modo) WHERE tipo = 'semanal'");
  await sql("DROP INDEX repasses_semana");
}
export async function down(sql) {
  await sql("CREATE UNIQUE INDEX repasses_semana ON repasses (conta_id, dia) WHERE tipo = 'semanal'");
  await sql("DROP INDEX repasses_semana_modo"); await sql("DROP INDEX movimentos_unidade_modo");
}
