/**
 * cobrancas.codigo_pix: o código que o banco dá a cada Pix (fim a fim, "E" e mais 31), copiado do extrato por quem confirma a recarga.
 * Único: o mesmo Pix nunca vira saldo em duas recargas, nem com duas pessoas confirmando juntas. Vazio: o banco não mostra o código.
 */
export async function up(sql) {
  await sql("ALTER TABLE cobrancas ADD COLUMN codigo_pix text CONSTRAINT cobrancas_codigo_pix CHECK (codigo_pix ~ '^E[0-9]{20}[A-Z0-9]{11}$')");
  await sql("CREATE UNIQUE INDEX cobrancas_codigo_pix_unico ON cobrancas (codigo_pix) WHERE codigo_pix IS NOT NULL");
}
/** Sem os códigos, um Pix já usado poderia entrar de novo: com algum guardado, desfazer é recusado. */
export async function down(sql) {
  const [[{ n }]] = await sql("SELECT count(*)::int AS n FROM cobrancas WHERE codigo_pix IS NOT NULL");
  if (n) throw new Error("Há recargas com o código do Pix: desfazer deixaria usar o mesmo Pix de novo.");
  await sql("ALTER TABLE cobrancas DROP COLUMN codigo_pix");
}
