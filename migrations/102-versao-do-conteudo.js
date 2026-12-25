/**
 * Cada registro guarda que conteúdo valia quando nasceu: o termo aceito, a empresa na fatura, o nome do que a loja oferecia.
 * Quem criar sem dizer fica com o de agora. As linhas antigas recebem o do dia delas. Nada disto toca em `movimentos`, que é fechado.
 */
const TABELAS = ["aceites", "faturas", "repasses", "cobrancas", "missoes", "documentos", "emails", "pedidos"];
export async function up(sql) {
  // Padrão fixo primeiro: o banco preenche as linhas antigas sem reescrever a tabela.
  const [[{ inicial, trocas }]] = await sql("SELECT max(versao) FILTER (WHERE inicial) AS inicial, count(*) FILTER (WHERE NOT inicial)::int AS trocas FROM conteudos_versoes");
  for (const t of TABELAS) {
    await sql(`ALTER TABLE ${t} ADD COLUMN conteudo_versao int NOT NULL DEFAULT ${inicial} REFERENCES conteudos_versoes (versao)`);
    if (trocas) await sql(`UPDATE ${t} x SET conteudo_versao = v.versao FROM (SELECT t.id, max(c.versao) AS versao FROM ${t} t JOIN conteudos_versoes c ON c.em <= t.criado_em AND c.versao > ${inicial} GROUP BY t.id) v WHERE v.id = x.id`);
    await sql(`ALTER TABLE ${t} ALTER COLUMN conteudo_versao SET DEFAULT conteudo_atual()`);
  }
}
export async function down(sql) { for (const t of TABELAS) await sql(`ALTER TABLE ${t} DROP COLUMN conteudo_versao`); }
