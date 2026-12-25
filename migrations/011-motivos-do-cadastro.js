/** Motivo de cada arquivo ou etapa que a equipe mandou corrigir no cadastro. O motivo geral continua em `motivo`. */
export async function up(sql) { await sql("ALTER TABLE cadastros ADD COLUMN motivos jsonb NOT NULL DEFAULT '{}'"); }
export async function down(sql) { await sql("ALTER TABLE cadastros DROP COLUMN motivos"); }
