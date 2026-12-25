/**
 * A saída pelo gateway: por que um Pix espera, e se a saída da conta parou.
 * `tentado_em`: pode haver algo na Efí desde então, e só ela diz. Recusa certa não conta como tentativa.
 * `espera_motivo`: fila (vai já), limite (a saída parou), recusa (só este foi recusado), chave (a equipe confere), equipe (o dono assumiu à mão).
 */
export async function up(sql) {
  await sql(`ALTER TABLE repasses ADD COLUMN tentado_em timestamptz, ADD COLUMN recusado_em timestamptz, ADD COLUMN espera_motivo text, ADD COLUMN espera_desde timestamptz, ADD COLUMN chave_conferida_em timestamptz,
    ADD CONSTRAINT repasses_espera CHECK (espera_motivo IS NULL OR (espera_motivo IN ('fila','limite','recusa','chave','equipe') AND espera_desde IS NOT NULL AND modo = 'automatico' AND situacao = 'enviando'))`);
  await sql("CREATE INDEX repasses_espera_saida ON repasses (espera_motivo, previsto_em, dia, criado_em) WHERE espera_motivo IS NOT NULL");
  await sql("ALTER TABLE credenciais_gateway ADD COLUMN saida_parada_em timestamptz, ADD COLUMN saida_motivo text NOT NULL DEFAULT '', ADD COLUMN saida_tenta_em timestamptz, ADD COLUMN saida_recusou uuid");
}
export async function down(sql) {
  await sql("ALTER TABLE credenciais_gateway DROP COLUMN saida_parada_em, DROP COLUMN saida_motivo, DROP COLUMN saida_tenta_em, DROP COLUMN saida_recusou");
  await sql("ALTER TABLE repasses DROP COLUMN tentado_em, DROP COLUMN recusado_em, DROP COLUMN espera_motivo, DROP COLUMN espera_desde, DROP COLUMN chave_conferida_em");
}
