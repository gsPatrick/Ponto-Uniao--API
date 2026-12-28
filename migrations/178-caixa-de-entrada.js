/**
 * caixa_mensagens: os e-mails que o sistema mandaria, enquanto não há servidor de e-mail (EMAIL_MODO=caixa).
 * Cada mensagem é de uma conta, e não de um endereço: contas diferentes podem ter o mesmo e-mail.
 */
export async function up(sql) {
  await sql(`CREATE TABLE caixa_mensagens (
    id uuid PRIMARY KEY,
    conta_id uuid NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
    conteudo_cifrado bytea NOT NULL,
    lida_em timestamptz,
    criado_em timestamptz NOT NULL DEFAULT now()
  )`);
  await sql("CREATE INDEX caixa_da_conta ON caixa_mensagens (conta_id, criado_em DESC)");
  await sql("CREATE INDEX caixa_antigas ON caixa_mensagens (criado_em)");
}
export async function down(sql) { await sql("DROP TABLE caixa_mensagens"); }
