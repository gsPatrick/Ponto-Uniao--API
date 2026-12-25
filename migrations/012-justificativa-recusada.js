/** Justificativa não aceita: a pessoa vê o motivo na suspensão, e não só no aviso que passa. */
export async function up(sql) { await sql("ALTER TABLE suspensoes ADD COLUMN recusada jsonb"); }
export async function down(sql) { await sql("ALTER TABLE suspensoes DROP COLUMN recusada"); }
