/**
 * emails.prioridade: 1 para o código que a pessoa espera na tela, 5 para o resto. Com mil avisos na fila, o código passa na frente.
 * Um índice por canal em `entregas`: notificação e e-mail saem em filas separadas, e um servidor de e-mail lento não segura a notificação.
 */
export async function up(sql) {
  await sql("ALTER TABLE emails ADD COLUMN prioridade smallint NOT NULL DEFAULT 5");
  await sql("DROP INDEX emails_esperando");
  await sql("CREATE INDEX emails_esperando ON emails (prioridade, proxima_em) WHERE situacao = 'esperando'");
  await sql("DROP INDEX entregas_fila");
  await sql("CREATE INDEX entregas_fila ON entregas (canal, proxima_em) WHERE situacao = 'esperando'");
}
export async function down(sql) {
  await sql("DROP INDEX entregas_fila");
  await sql("CREATE INDEX entregas_fila ON entregas (proxima_em) WHERE situacao = 'esperando'");
  await sql("DROP INDEX emails_esperando");
  await sql("CREATE INDEX emails_esperando ON emails (proxima_em) WHERE situacao = 'esperando'");
  await sql("ALTER TABLE emails DROP COLUMN prioridade");
}
