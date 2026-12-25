/** O dia da aprovação fica gravado: trocado e recusado por erro de envio, o documento volta a valer com a data em que foi aprovado. */
export async function up(sql) {
  await sql("ALTER TABLE documentos ADD COLUMN aprovado_em timestamptz");
  await sql("UPDATE documentos SET aprovado_em = atualizado_em WHERE situacao = 'ok'");
}
export async function down(sql) { await sql("ALTER TABLE documentos DROP COLUMN aprovado_em"); }
