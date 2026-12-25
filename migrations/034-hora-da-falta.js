/** Quando a falta foi marcada: dela corre o prazo para a loja desfazer. As antigas recebem a hora do histórico. */
export async function up(sql) {
  await sql("ALTER TABLE participacoes ADD COLUMN falta_em timestamptz");
  await sql(`UPDATE participacoes p SET falta_em = coalesce((SELECT max(h.em) FROM participacao_historico h WHERE h.participacao_id = p.id AND h.para = 'falta'), p.atualizado_em)
    WHERE p.situacao = 'falta'`);
}
export async function down(sql) { await sql("ALTER TABLE participacoes DROP COLUMN falta_em"); }
