/**
 * O documento aprovado e o que chegou para trocar convivem até a equipe decidir, então este papel aceita mais de um arquivo pronto.
 * O índice antigo era um por papel. Continua assim no cadastro, na logo e nos comprovantes.
 */
const INDICE = "CREATE UNIQUE INDEX arquivos_papel ON arquivos (conta_id, papel) WHERE situacao = 'pronto'";
export async function up(sql) {
  await sql("DROP INDEX arquivos_papel");
  await sql(`${INDICE} AND papel NOT LIKE 'doc:%' AND papel <> 'carteira'`);
}
/** Fica um por papel: o que está no documento ou, sem ele, o mais novo. */
export async function down(sql) {
  await sql(`DELETE FROM arquivos WHERE id IN (SELECT id FROM (SELECT a.id, row_number() OVER (PARTITION BY a.conta_id, a.papel
    ORDER BY (EXISTS (SELECT 1 FROM documentos d WHERE d.arquivo_id = a.id) OR EXISTS (SELECT 1 FROM carteiras c WHERE c.arquivo_id = a.id)) DESC, a.atualizado_em DESC, a.id) AS n
    FROM arquivos a WHERE a.situacao = 'pronto') x WHERE x.n > 1)`);
  await sql("DROP INDEX arquivos_papel");
  await sql(INDICE);
}
