/**
 * A última troca da chave Pix, na conta da pessoa: quando, quem trocou e a chave de antes, escondida.
 * É o que a equipe lê antes de pagar. Quem já trocou vem da auditoria. Cadastrar a primeira chave não é troca.
 */
export async function up(sql) {
  await sql(`ALTER TABLE autonomos ADD COLUMN pix_trocado_em timestamptz, ADD COLUMN pix_trocado_por text CHECK (pix_trocado_por IN ('pessoa','equipe')), ADD COLUMN pix_anterior text,
    ADD CONSTRAINT autonomos_troca_inteira CHECK ((pix_trocado_em IS NULL) = (pix_trocado_por IS NULL) AND (pix_trocado_em IS NULL) = (pix_anterior IS NULL))`);
  await sql(`UPDATE autonomos a SET pix_trocado_em = date_trunc('milliseconds', t.em), pix_trocado_por = CASE t.acao WHEN 'pix.trocar' THEN 'pessoa' ELSE 'equipe' END, pix_anterior = t.detalhe->>'de'
    FROM (SELECT DISTINCT ON (alvo) alvo, em, acao, detalhe FROM auditoria WHERE acao IN ('pix.trocar','pix.trocar.equipe') AND coalesce(detalhe->>'de', '') <> '' ORDER BY alvo, em DESC, id DESC) t
    WHERE t.alvo = a.conta_id::text AND a.pix_cifrado IS NOT NULL`);
}
export async function down(sql) { await sql("ALTER TABLE autonomos DROP COLUMN pix_trocado_em, DROP COLUMN pix_trocado_por, DROP COLUMN pix_anterior"); }
