/** A taxa que valia na publicação, em porcentagem. Missão antiga foi publicada sem taxa e continua assim. */
export async function up(sql) { await sql("ALTER TABLE missoes ADD COLUMN taxa_pct double precision NOT NULL DEFAULT 0 CHECK (taxa_pct >= 0)"); }
export async function down(sql) { await sql("ALTER TABLE missoes DROP COLUMN taxa_pct"); }
