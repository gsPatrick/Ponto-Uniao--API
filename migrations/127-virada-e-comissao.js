/**
 * A virada: o ok de fora (advogado, contador e gateway), a passagem do saldo antigo e a comissão do Ponto União.
 * A comissão tem no máximo um envio por semana que valha, e o banco garante.
 */
export async function up(sql) {
  await sql(`CREATE TABLE gateway_pareceres (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quem text NOT NULL CHECK (quem IN ('advogado','contador','gateway')), ok boolean NOT NULL, dia date NOT NULL, nota text NOT NULL,
    por uuid REFERENCES contas, criado_em timestamptz NOT NULL DEFAULT now())`);
  await sql(`CREATE TABLE comissoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), credencial_id uuid NOT NULL REFERENCES credenciais_gateway, semana date NOT NULL, centavos bigint NOT NULL CHECK (centavos > 0),
    situacao text NOT NULL DEFAULT 'enviando' CHECK (situacao IN ('enviando','pago','falhou')), id_externo text NOT NULL UNIQUE, motivo text NOT NULL DEFAULT '', tentado_em timestamptz, pago_em timestamptz,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE UNIQUE INDEX comissoes_semana ON comissoes (semana) WHERE situacao <> 'falhou'");
  await sql("ALTER TABLE movimentos DROP CONSTRAINT movimentos_tipo_check");
  await sql("ALTER TABLE movimentos ADD CONSTRAINT movimentos_tipo_check CHECK (tipo IN ('recarga','missao','estorno','devolucao','ajuste','passagem'))");
  await sql("ALTER TABLE credenciais_gateway ADD COLUMN conferida_em timestamptz, ADD COLUMN conferencia_falta bigint");
}
export async function down(sql) {
  await sql("ALTER TABLE credenciais_gateway DROP COLUMN conferida_em, DROP COLUMN conferencia_falta");
  await sql("ALTER TABLE movimentos DROP CONSTRAINT movimentos_tipo_check");
  await sql("ALTER TABLE movimentos ADD CONSTRAINT movimentos_tipo_check CHECK (tipo IN ('recarga','missao','estorno','devolucao','ajuste'))");
  await sql("DROP TABLE comissoes"); await sql("DROP TABLE gateway_pareceres");
}
