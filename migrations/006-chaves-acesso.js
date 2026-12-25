/** Face ID, Touch ID e digital. O banco guarda só a chave pública: rosto e digital nunca saem do aparelho. */
export async function up(sql) {
  await sql(`CREATE TABLE chaves_acesso (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    credencial text NOT NULL UNIQUE, chave_publica bytea NOT NULL, contador bigint NOT NULL DEFAULT 0, transportes jsonb NOT NULL DEFAULT '[]',
    nome text NOT NULL, sincronizada boolean NOT NULL DEFAULT false, usada_em timestamptz,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE INDEX chaves_acesso_conta ON chaves_acesso (conta_id)");
  // Cada pergunta vale uma vez e por pouco tempo. "passe" é a prova de que a pessoa acabou de se confirmar.
  await sql(`CREATE TABLE desafios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid REFERENCES contas ON DELETE CASCADE,
    uso text NOT NULL CHECK (uso IN ('criar','entrar','confirmar','passe')), desafio text NOT NULL UNIQUE, vence_em timestamptz NOT NULL,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE INDEX desafios_vence ON desafios (vence_em)");
}
export async function down(sql) { await sql("DROP TABLE IF EXISTS desafios"); await sql("DROP TABLE IF EXISTS chaves_acesso"); }
