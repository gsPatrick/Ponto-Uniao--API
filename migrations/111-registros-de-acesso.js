/**
 * Os registros de acesso de quem excluiu a conta: IP, entrada e último uso, pelo prazo da política de privacidade.
 * `referencia` é embaralhada com a chave do servidor: o banco sozinho não diz de quem é. Sem ligação com `contas`, de propósito.
 */
export async function up(sql) {
  await sql(`CREATE TABLE registros_acesso (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), referencia text NOT NULL, ip text NOT NULL DEFAULT '', entrou_em timestamptz NOT NULL, ultimo_acesso timestamptz NOT NULL)`);
  await sql("CREATE INDEX registros_acesso_referencia ON registros_acesso (referencia)");
  await sql("CREATE INDEX registros_acesso_prazo ON registros_acesso (ultimo_acesso)");
}
export async function down(sql) { await sql("DROP TABLE registros_acesso"); }
