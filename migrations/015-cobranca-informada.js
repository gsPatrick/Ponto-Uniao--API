/** Boleto leva até dois dias úteis para o banco avisar: quem pagou diz isso, e ninguém paga a mesma fatura de novo. */
export async function up(sql) {
  await sql("ALTER TABLE cobrancas ADD COLUMN informada_em timestamptz, ADD COLUMN informada_por text NOT NULL DEFAULT ''");
}
export async function down(sql) { await sql("ALTER TABLE cobrancas DROP COLUMN informada_em, DROP COLUMN informada_por"); }
