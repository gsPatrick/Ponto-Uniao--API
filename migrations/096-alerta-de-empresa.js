/** O alerta também vale para a empresa: `empresa_id` diz de quem é a trava, e `conta_id` continua dizendo quem enviou o documento. */
export async function up(sql) {
  await sql("ALTER TABLE alertas ADD COLUMN empresa_id uuid REFERENCES empresas ON DELETE CASCADE");
  await sql("CREATE INDEX alertas_empresa ON alertas (empresa_id) WHERE situacao <> 'limpo'");
}
/** Sem a coluna, um alerta de empresa passaria a ser da pessoa que enviou: sai junto. A auditoria continua. */
export async function down(sql) {
  await sql("DELETE FROM alertas WHERE empresa_id IS NOT NULL");
  await sql("ALTER TABLE alertas DROP COLUMN empresa_id");
}
