/** Cada abertura do aplicativo lê os repasses da pessoa, e só os semanais tinham índice: o resto percorria a tabela inteira. */
export async function up(sql) { await sql("CREATE INDEX repasses_conta ON repasses (conta_id, dia)"); }
export async function down(sql) { await sql("DROP INDEX repasses_conta"); }
