/** Posição pelo CEP, conta inativada enquanto há suspensão e encerramento da empresa inteira. */
export async function up(sql) {
  await sql("CREATE TABLE posicoes_cep (cep text PRIMARY KEY CHECK (cep ~ '^[0-9]{8}$'), latitude double precision, longitude double precision, em timestamptz NOT NULL)");
  await sql("ALTER TABLE autonomos ADD COLUMN cep text NOT NULL DEFAULT ''");
  await sql("ALTER TABLE contas ADD COLUMN exclusao_pedida_em timestamptz");
  await sql("CREATE INDEX contas_inativadas ON contas (exclusao_pedida_em) WHERE exclusao_pedida_em IS NOT NULL AND excluida_em IS NULL");
  await sql("ALTER TABLE empresas ADD COLUMN encerramento_pedido_em timestamptz, ADD COLUMN encerrada_em timestamptz");
  await sql("ALTER TABLE empresas DROP CONSTRAINT empresas_situacao_check");
  await sql("ALTER TABLE empresas ADD CONSTRAINT empresas_situacao_check CHECK (situacao IN ('ativa','bloqueada','desativada','encerrada'))");
  // Encerrada de vez solta o CNPJ; bloqueada ou desativada continua com ele.
  await sql("ALTER TABLE empresas DROP CONSTRAINT empresas_cnpj_key");
  await sql("CREATE UNIQUE INDEX empresas_cnpj ON empresas (cnpj) WHERE situacao <> 'encerrada'");
  await sql("ALTER TABLE movimentos DROP CONSTRAINT movimentos_tipo_check");
  await sql("ALTER TABLE movimentos ADD CONSTRAINT movimentos_tipo_check CHECK (tipo IN ('recarga','missao','estorno','devolucao'))");
}
export async function down(sql) {
  await sql("ALTER TABLE movimentos DROP CONSTRAINT movimentos_tipo_check");
  await sql("ALTER TABLE movimentos ADD CONSTRAINT movimentos_tipo_check CHECK (tipo IN ('recarga','missao','estorno'))");
  await sql("DROP INDEX empresas_cnpj");
  await sql("ALTER TABLE empresas ADD CONSTRAINT empresas_cnpj_key UNIQUE (cnpj)");
  await sql("ALTER TABLE empresas DROP CONSTRAINT empresas_situacao_check");
  await sql("ALTER TABLE empresas ADD CONSTRAINT empresas_situacao_check CHECK (situacao IN ('ativa','bloqueada','desativada'))");
  await sql("ALTER TABLE empresas DROP COLUMN encerramento_pedido_em, DROP COLUMN encerrada_em");
  await sql("ALTER TABLE contas DROP COLUMN exclusao_pedida_em");
  await sql("ALTER TABLE autonomos DROP COLUMN cep");
  await sql("DROP TABLE posicoes_cep");
}
