/**
 * Turmas presenciais com lugares e inscrição, o alerta da equipe sobre um arquivo e o motivo da recusa da carteira.
 * As turmas que estavam em `conteudos` (chave `presenciais`) vêm para a tabela. O dia delas era texto livre: ficam sem data até a equipe marcar uma.
 */
const TEMPO = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
export async function up(sql) {
  await sql(`CREATE TABLE turmas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text NOT NULL, texto text NOT NULL DEFAULT '', curso text NOT NULL DEFAULT '', lugar text NOT NULL, como text NOT NULL DEFAULT '', quando_texto text NOT NULL DEFAULT '',
    dia date, inicio_min int CHECK (inicio_min BETWEEN 0 AND 1439), duracao_min int CHECK (duracao_min > 0), inicio_em timestamptz, fim_em timestamptz, mudou_em timestamptz,
    lugares int NOT NULL CHECK (lugares BETWEEN 1 AND 500), regra_versao int NOT NULL DEFAULT 1 REFERENCES regras_versoes,
    cancelada_em timestamptz, cancelada_motivo text NOT NULL DEFAULT '', antiga text UNIQUE, criada_por uuid REFERENCES contas, ${TEMPO},
    CONSTRAINT turmas_data_inteira CHECK (num_nulls(dia, inicio_min, duracao_min, inicio_em, fim_em) IN (0, 5)))`);
  await sql("CREATE INDEX turmas_fim ON turmas (fim_em) WHERE cancelada_em IS NULL");
  await sql(`CREATE TABLE turma_inscricoes (
    turma_id uuid NOT NULL REFERENCES turmas ON DELETE CASCADE, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    situacao text NOT NULL DEFAULT 'inscrita' CHECK (situacao IN ('inscrita','cancelada','presente','concluiu','faltou')),
    inscrita_em timestamptz NOT NULL, cancelada_em timestamptz, marcada_em timestamptz, marcada_por uuid REFERENCES contas,
    regra_versao int NOT NULL DEFAULT 1 REFERENCES regras_versoes, ${TEMPO}, PRIMARY KEY (turma_id, conta_id))`);
  await sql("CREATE INDEX turma_inscricoes_conta ON turma_inscricoes (conta_id)");
  await sql(`INSERT INTO turmas (nome, texto, lugar, como, quando_texto, lugares, regra_versao, antiga)
    SELECT t->>'name', coalesce(t->>'text', ''), coalesce(t->>'place', ''), coalesce(t->>'how', ''), coalesce(t->>'when', ''), coalesce((r.valores->>'TURMA_LUGARES')::int, 20), r.versao, t->>'id'
    FROM conteudos c, jsonb_array_elements(c.valor) t, (SELECT versao, valores FROM regras_versoes ORDER BY versao DESC LIMIT 1) r WHERE c.chave = 'presenciais'`);
  await sql("DELETE FROM conteudos WHERE chave = 'presenciais'");
  // De qual turma veio a função: desmarcar por engano tira só o que ela liberou.
  await sql("ALTER TABLE cursos_feitos DROP CONSTRAINT cursos_feitos_origem_check");
  await sql("ALTER TABLE cursos_feitos ADD COLUMN turma_id uuid REFERENCES turmas, ADD CONSTRAINT cursos_feitos_origem_check CHECK (origem IN ('curso','carteira','turma')), ADD CONSTRAINT cursos_feitos_turma CHECK ((origem = 'turma') = (turma_id IS NOT NULL))");
  await sql("ALTER TABLE carteiras ADD COLUMN recusa text NOT NULL DEFAULT ''");
  await sql(`CREATE TABLE alertas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, origem text NOT NULL CHECK (origem IN ('carteira','documento')), alvo uuid NOT NULL, doc text NOT NULL DEFAULT '',
    recusa text NOT NULL, nota text NOT NULL, situacao text NOT NULL DEFAULT 'aberto' CHECK (situacao IN ('aberto','confirmado','limpo')), trava boolean NOT NULL,
    regra_versao int NOT NULL DEFAULT 1 REFERENCES regras_versoes, aberto_por uuid REFERENCES contas, aberto_em timestamptz NOT NULL, decidido_por uuid REFERENCES contas, decidido_em timestamptz, decisao_nota text NOT NULL DEFAULT '', ${TEMPO})`);
  await sql("CREATE INDEX alertas_conta ON alertas (conta_id) WHERE situacao <> 'limpo'");
}
export async function down(sql) {
  await sql("DROP TABLE alertas");
  await sql("ALTER TABLE carteiras DROP COLUMN recusa");
  await sql("DELETE FROM cursos_feitos WHERE origem = 'turma'");
  await sql("ALTER TABLE cursos_feitos DROP CONSTRAINT cursos_feitos_turma, DROP CONSTRAINT cursos_feitos_origem_check, DROP COLUMN turma_id");
  await sql("ALTER TABLE cursos_feitos ADD CONSTRAINT cursos_feitos_origem_check CHECK (origem IN ('curso','carteira'))");
  await sql(`INSERT INTO conteudos (chave, valor) SELECT 'presenciais', jsonb_agg(jsonb_build_object('id', coalesce(antiga, id::text), 'name', nome, 'text', texto, 'place', lugar, 'how', como,
      'when', CASE WHEN dia IS NULL THEN quando_texto ELSE to_char(dia, 'DD/MM/YYYY') || ', ' || to_char(inicio_em AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI') END) ORDER BY criado_em, nome)
    FROM turmas WHERE cancelada_em IS NULL HAVING count(*) > 0`);
  await sql("DROP TABLE turma_inscricoes");
  await sql("DROP TABLE turmas");
}
