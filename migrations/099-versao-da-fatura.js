/** A fatura fechada guarda a versão das regras: vencimento e dias até bloquear são os de quando ela fechou. As antigas recebem a versão que valia naquele dia. */
export async function up(sql) {
  await sql("ALTER TABLE faturas ADD COLUMN regra_versao int");
  await sql("UPDATE faturas f SET regra_versao = coalesce((SELECT max(r.versao) FROM regras_versoes r WHERE r.em <= coalesce(f.fechada_em, now())), 1)");
  await sql("ALTER TABLE faturas ALTER COLUMN regra_versao SET DEFAULT regra_atual(), ALTER COLUMN regra_versao SET NOT NULL, ADD FOREIGN KEY (regra_versao) REFERENCES regras_versoes (versao)");
}
export async function down(sql) { await sql("ALTER TABLE faturas DROP COLUMN regra_versao"); }
