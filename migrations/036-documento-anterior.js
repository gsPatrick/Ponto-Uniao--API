/** Trocar um documento aprovado volta para análise. O aprovado fica guardado aqui até a equipe decidir, para ela comparar os dois. */
export async function up(sql) { await sql("ALTER TABLE documentos ADD COLUMN anteriores uuid[] NOT NULL DEFAULT '{}'"); }
export async function down(sql) { await sql("ALTER TABLE documentos DROP COLUMN anteriores"); }
