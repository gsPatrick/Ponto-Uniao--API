/** Recarga conferida pela equipe, com o que valia no pedido: valor mínimo e dados para pagar. E o ajuste que a equipe faz no saldo. */
export async function up(sql) {
  await sql("ALTER TABLE cobrancas DROP CONSTRAINT cobrancas_situacao_check");
  await sql("ALTER TABLE cobrancas ADD CONSTRAINT cobrancas_situacao_check CHECK (situacao IN ('aberta','paga','vencida','cancelada','recusada'))");
  await sql(`ALTER TABLE cobrancas ADD COLUMN motivo text NOT NULL DEFAULT '', ADD COLUMN recebido_centavos bigint CHECK (recebido_centavos > 0), ADD COLUMN conferida_em timestamptz,
    ADD COLUMN conferida_por uuid REFERENCES contas, ADD COLUMN minimo_centavos bigint, ADD COLUMN receber jsonb`);
  await sql("ALTER TABLE movimentos DROP CONSTRAINT movimentos_tipo_check");
  await sql("ALTER TABLE movimentos ADD CONSTRAINT movimentos_tipo_check CHECK (tipo IN ('recarga','missao','estorno','devolucao','ajuste'))");
}
export async function down(sql) {
  // O livro nunca muda: com ajuste lançado, a volta para aqui, de propósito.
  await sql("ALTER TABLE movimentos DROP CONSTRAINT movimentos_tipo_check");
  await sql("ALTER TABLE movimentos ADD CONSTRAINT movimentos_tipo_check CHECK (tipo IN ('recarga','missao','estorno','devolucao'))");
  await sql("ALTER TABLE cobrancas DROP COLUMN motivo, DROP COLUMN recebido_centavos, DROP COLUMN conferida_em, DROP COLUMN conferida_por, DROP COLUMN minimo_centavos, DROP COLUMN receber");
  await sql("UPDATE cobrancas SET situacao = 'cancelada' WHERE situacao = 'recusada'");
  await sql("ALTER TABLE cobrancas DROP CONSTRAINT cobrancas_situacao_check");
  await sql("ALTER TABLE cobrancas ADD CONSTRAINT cobrancas_situacao_check CHECK (situacao IN ('aberta','paga','vencida','cancelada'))");
}
