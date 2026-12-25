/** Uma contestação aberta por nota, mesmo com dois envios juntos; e a busca de logos sem ler a tabela inteira. */
export async function up(sql) {
  await sql("CREATE UNIQUE INDEX contestacoes_nota ON contestacoes (participacao_id, (empresa_id IS NULL)) WHERE tipo = 'nota' AND situacao <> 'retirada'");
  await sql("CREATE INDEX arquivos_por_papel ON arquivos (papel) WHERE situacao = 'pronto'");
}
export async function down(sql) { await sql("DROP INDEX IF EXISTS contestacoes_nota"); await sql("DROP INDEX IF EXISTS arquivos_por_papel"); }
