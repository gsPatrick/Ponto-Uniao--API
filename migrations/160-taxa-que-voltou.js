/**
 * `taxa_voltou_centavos`, em repasses: a taxa da antecipação que voltou para a pessoa junto com a parte que o banco devolveu.
 * Sem ela, a tela não consegue mostrar a conta do Pix: valor das missões - taxa - o que voltou = o que ficou com a pessoa.
 * Os que já tinham devolução de uma parte ganham a mesma proporção, que foi a conta usada na hora.
 */
export async function up(sql) {
  await sql("ALTER TABLE repasses ADD COLUMN taxa_voltou_centavos bigint NOT NULL DEFAULT 0 CHECK (taxa_voltou_centavos >= 0)");
  await sql("UPDATE repasses SET taxa_voltou_centavos = round(taxa_centavos::numeric * devolvido_centavos / centavos) WHERE situacao = 'pago' AND devolvido_centavos > 0 AND taxa_centavos > 0 AND centavos > 0");
}
export async function down(sql) { await sql("ALTER TABLE repasses DROP COLUMN taxa_voltou_centavos"); }
