/** Fila dos e-mails. O conteúdo fica cifrado (tem código e endereço) e some assim que o e-mail sai. */
export async function up(sql) {
  await sql(`CREATE TABLE emails (
    id uuid PRIMARY KEY, modelo text NOT NULL, conteudo_cifrado bytea,
    situacao text NOT NULL DEFAULT 'esperando' CHECK (situacao IN ('esperando','enviado','falhou','vencido')),
    tentativas int NOT NULL DEFAULT 0, proxima_em timestamptz NOT NULL, vence_em timestamptz NOT NULL, erro text NOT NULL DEFAULT '',
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
    CHECK ((situacao = 'esperando') = (conteudo_cifrado IS NOT NULL)))`);
  await sql("CREATE INDEX emails_esperando ON emails (proxima_em) WHERE situacao = 'esperando'");
}
export async function down(sql) { await sql("DROP TABLE emails"); }
