/**
 * Anexos nas conversas com o suporte, e a lista do que ainda precisa sair do armazenamento.
 * Banco e armazenamento não têm transação juntos: apagar a linha anota o arquivo aqui, e a limpeza repete até ele sair.
 */
const SITUACOES = "'esperando','pronto','trocado'";
const situacoes = async (sql, lista) => {
  await sql("ALTER TABLE arquivos DROP CONSTRAINT arquivos_situacao_check");
  await sql(`ALTER TABLE arquivos ADD CONSTRAINT arquivos_situacao_check CHECK (situacao IN (${lista}))`);
};
export async function up(sql) {
  // `recebendo`: um envio de cada vez por arquivo.
  await situacoes(sql, `${SITUACOES},'recebendo'`);
  // Sem pedido, o anexo ainda não foi enviado. Sem mensagem, veio junto com a abertura do pedido.
  await sql(`CREATE TABLE anexos (
    arquivo_id uuid PRIMARY KEY REFERENCES arquivos ON DELETE CASCADE, pedido_id uuid REFERENCES pedidos ON DELETE CASCADE, mensagem_id uuid REFERENCES mensagens ON DELETE CASCADE,
    nome text NOT NULL, ordem int NOT NULL DEFAULT 0, criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(), CHECK (mensagem_id IS NULL OR pedido_id IS NOT NULL))`);
  await sql("CREATE INDEX anexos_pedido ON anexos (pedido_id, mensagem_id)");
  await sql("CREATE INDEX anexos_mensagem ON anexos (mensagem_id)");
  // Sem CHECK de propósito: um tipo novo de mensagem não pede migração, e a tela mostra o texto do que não conhece.
  await sql("ALTER TABLE mensagens ADD COLUMN tipo text NOT NULL DEFAULT 'texto'");
  await sql("CREATE TABLE arquivos_apagar (id uuid PRIMARY KEY, em timestamptz NOT NULL DEFAULT now())");
  await sql(`CREATE FUNCTION anotar_arquivo_apagado() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
    INSERT INTO arquivos_apagar (id) VALUES (OLD.id) ON CONFLICT DO NOTHING; RETURN OLD; END $f$`);
  await sql("CREATE TRIGGER arquivos_apagados AFTER DELETE ON arquivos FOR EACH ROW EXECUTE FUNCTION anotar_arquivo_apagado()");
}
/** O conteúdo dos anexos continua no armazenamento, cifrado e sem dono: rode a limpeza antes de desfazer. */
export async function down(sql) {
  await sql("DROP TRIGGER arquivos_apagados ON arquivos"); await sql("DROP FUNCTION anotar_arquivo_apagado()"); await sql("DROP TABLE arquivos_apagar");
  await sql("ALTER TABLE mensagens DROP COLUMN tipo"); await sql("DROP TABLE anexos");
  await sql("DELETE FROM arquivos WHERE papel LIKE 'anexo:%'"); await sql("UPDATE arquivos SET situacao = 'esperando' WHERE situacao = 'recebendo'");
  await situacoes(sql, SITUACOES);
}
