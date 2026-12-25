const TEMPO = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
const ID = "id uuid PRIMARY KEY DEFAULT gen_random_uuid()";
const TABELAS = ["conteudos", "notas_app", "reacoes", "dicas", "camisetas", "documentos", "mensagens", "pedidos"];

export async function up(sql) {
  await sql(`CREATE TABLE pedidos (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, grupo text NOT NULL CHECK (grupo IN ('suporte','lgpd','seguro','conta')),
    tipo text NOT NULL, assunto text NOT NULL DEFAULT '', texto text NOT NULL, onde text NOT NULL DEFAULT '', dados jsonb NOT NULL DEFAULT '{}',
    situacao text NOT NULL DEFAULT 'enviado' CHECK (situacao IN ('enviado','atendimento','respondido','encerrado')), apagado_em timestamptz, ${TEMPO})`);
  await sql("CREATE INDEX pedidos_conta ON pedidos (conta_id, criado_em DESC)");
  await sql("CREATE INDEX pedidos_fila ON pedidos (grupo, atualizado_em) WHERE situacao <> 'encerrado'");
  await sql(`CREATE TABLE mensagens (
    ${ID}, pedido_id uuid NOT NULL REFERENCES pedidos ON DELETE CASCADE, de text NOT NULL CHECK (de IN ('voce','suporte')),
    conta_id uuid REFERENCES contas, texto text NOT NULL, automatica boolean NOT NULL DEFAULT false, ${TEMPO})`);
  await sql("CREATE INDEX mensagens_pedido ON mensagens (pedido_id, criado_em)");
  await sql(`CREATE TABLE documentos (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, tipo text NOT NULL, arquivo_id uuid REFERENCES arquivos ON DELETE SET NULL,
    situacao text NOT NULL DEFAULT 'falta' CHECK (situacao IN ('falta','analise','ok')), pedido boolean NOT NULL DEFAULT false,
    motivo text NOT NULL DEFAULT '', ate date, enviado_em timestamptz, decidido_por uuid REFERENCES contas, ${TEMPO}, UNIQUE (conta_id, tipo))`);
  await sql(`CREATE TABLE camisetas (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, tamanho text NOT NULL, modo text NOT NULL CHECK (modo IN ('retirada','entrega')),
    estado text NOT NULL DEFAULT 'pedida' CHECK (estado IN ('pedida','separada','pronta','entregue','cancelada')), ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX camisetas_uma ON camisetas (conta_id) WHERE estado <> 'cancelada'");
  await sql(`CREATE TABLE dicas (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, assunto text NOT NULL DEFAULT '', texto text NOT NULL,
    situacao text NOT NULL DEFAULT 'analise' CHECK (situacao IN ('analise','publicada','recusada')), ${TEMPO})`);
  await sql(`CREATE TABLE reacoes (conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, dica text NOT NULL, reacao text NOT NULL CHECK (reacao IN ('ajudou','usar','faco')), PRIMARY KEY (conta_id, dica))`);
  await sql("CREATE INDEX reacoes_dica ON reacoes (dica, reacao)");
  await sql(`CREATE TABLE notas_app (conta_id uuid PRIMARY KEY REFERENCES contas ON DELETE CASCADE, nota int NOT NULL CHECK (nota BETWEEN 1 AND 5), texto text NOT NULL DEFAULT '', ${TEMPO})`);
  // Só o que a equipe trocou. Sem linha, vale o conteúdo do código.
  await sql(`CREATE TABLE conteudos (chave text PRIMARY KEY, valor jsonb NOT NULL, por uuid REFERENCES contas, ${TEMPO})`);
}
export async function down(sql) { for (const t of TABELAS) await sql(`DROP TABLE IF EXISTS ${t} CASCADE`); }
