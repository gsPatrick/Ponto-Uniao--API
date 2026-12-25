/** Carteira de trabalho digital em PDF: comprova experiência e libera a função sem curso. Cada envio é uma linha, e só um espera resposta por vez. */
export async function up(sql) {
  await sql(`CREATE TABLE carteiras (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, arquivo_id uuid REFERENCES arquivos ON DELETE SET NULL,
    funcoes jsonb NOT NULL, aceitas jsonb NOT NULL DEFAULT '[]', situacao text NOT NULL DEFAULT 'analise' CHECK (situacao IN ('analise','aceita','recusada')), motivo text NOT NULL DEFAULT '',
    ate date NOT NULL, enviada_em timestamptz NOT NULL, decidida_em timestamptz, decidida_por uuid REFERENCES contas,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE UNIQUE INDEX carteiras_uma ON carteiras (conta_id) WHERE situacao = 'analise'");
  await sql("CREATE INDEX carteiras_conta ON carteiras (conta_id, enviada_em DESC)");
  // A função liberada pela carteira vale na reserva como a do curso, mas não conta como curso feito.
  await sql("ALTER TABLE cursos_feitos ADD COLUMN origem text NOT NULL DEFAULT 'curso' CHECK (origem IN ('curso','carteira'))");
}
export async function down(sql) {
  await sql("DELETE FROM cursos_feitos WHERE origem = 'carteira'");
  await sql("ALTER TABLE cursos_feitos DROP COLUMN origem");
  await sql("DROP TABLE carteiras");
}
