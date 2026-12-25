const TEMPO = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
const ID = "id uuid PRIMARY KEY DEFAULT gen_random_uuid()";
const TABELAS = ["tarefas", "entregas", "inscricoes", "avisos_lidos", "eventos"];

export async function up(sql) {
  // Um evento é de uma pessoa (conta_id) ou de uma empresa (empresa_id), e aí a permissão e a unidade dizem quem vê.
  await sql(`CREATE TABLE eventos (
    ${ID}, conta_id uuid REFERENCES contas ON DELETE CASCADE, empresa_id uuid REFERENCES empresas ON DELETE CASCADE,
    unidade_id uuid REFERENCES unidades, permissao text,
    tipo text NOT NULL, titulo text NOT NULL, texto text NOT NULL DEFAULT '', missao_id uuid REFERENCES missoes,
    chave text UNIQUE, em timestamptz NOT NULL, distribuido_em timestamptz, CHECK ((conta_id IS NULL) <> (empresa_id IS NULL)))`);
  await sql("CREATE INDEX eventos_conta ON eventos (conta_id, em DESC)");
  await sql("CREATE INDEX eventos_empresa ON eventos (empresa_id, em DESC)");
  await sql("CREATE INDEX eventos_novos ON eventos (em) WHERE distribuido_em IS NULL");
  await sql("CREATE TABLE avisos_lidos (conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, chave text NOT NULL, em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (conta_id, chave))");
  await sql(`CREATE TABLE inscricoes (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, sessao_id uuid NOT NULL REFERENCES sessoes ON DELETE CASCADE,
    endpoint text NOT NULL UNIQUE, p256dh text NOT NULL, auth text NOT NULL, ${TEMPO})`);
  await sql("CREATE INDEX inscricoes_conta ON inscricoes (conta_id)");
  await sql(`CREATE TABLE entregas (
    ${ID}, evento_id uuid NOT NULL REFERENCES eventos ON DELETE CASCADE, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    canal text NOT NULL CHECK (canal IN ('push','email','whats')), situacao text NOT NULL DEFAULT 'esperando' CHECK (situacao IN ('esperando','enviada','falhou','dispensada')),
    tentativas int NOT NULL DEFAULT 0, proxima_em timestamptz NOT NULL, erro text NOT NULL DEFAULT '', ${TEMPO}, UNIQUE (evento_id, conta_id, canal))`);
  await sql("CREATE INDEX entregas_fila ON entregas (proxima_em) WHERE situacao = 'esperando'");
  await sql("CREATE TABLE tarefas (nome text PRIMARY KEY, ultima_em timestamptz, ok boolean, erro text NOT NULL DEFAULT '')");
}
export async function down(sql) { for (const t of TABELAS) await sql(`DROP TABLE IF EXISTS ${t} CASCADE`); }
