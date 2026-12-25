const TEMPO = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
const ID = "id uuid PRIMARY KEY DEFAULT gen_random_uuid()";
const TABELAS = ["cursos_feitos", "modelos", "listas_pessoa", "relacoes", "suspensoes", "participacao_historico", "participacoes", "missoes"];

export async function up(sql) {
  await sql(`CREATE TABLE missoes (
    ${ID}, empresa_id uuid NOT NULL REFERENCES empresas, unidade_id uuid NOT NULL REFERENCES unidades,
    funcao text NOT NULL, dia date NOT NULL,
    inicio_min int NOT NULL CHECK (inicio_min BETWEEN 0 AND 1439), duracao_min int NOT NULL CHECK (duracao_min > 0),
    inicio_em timestamptz NOT NULL, fim_em timestamptz NOT NULL, fuso text NOT NULL,
    vagas int NOT NULL CHECK (vagas > 0), valor_hora_centavos int NOT NULL CHECK (valor_hora_centavos > 0), adicional int NOT NULL DEFAULT 0,
    notas text NOT NULL DEFAULT '', endereco text NOT NULL, latitude double precision, longitude double precision,
    exige jsonb, oferece jsonb NOT NULL DEFAULT '[]', codigo_cifrado bytea NOT NULL,
    lote uuid NOT NULL, publicada_por uuid REFERENCES gestores, publicada_por_nome text NOT NULL DEFAULT '',
    paga_antes boolean NOT NULL DEFAULT false, sobra_em timestamptz, cancelada_em timestamptz, ${TEMPO})`);
  await sql("CREATE INDEX missoes_unidade ON missoes (unidade_id, inicio_em)");
  await sql("CREATE INDEX missoes_empresa ON missoes (empresa_id, inicio_em)");
  await sql("CREATE INDEX missoes_abertas ON missoes (inicio_em) WHERE cancelada_em IS NULL");
  await sql("CREATE INDEX missoes_sobra ON missoes (fim_em) WHERE paga_antes AND sobra_em IS NULL AND cancelada_em IS NULL");

  await sql(`CREATE TABLE participacoes (
    ${ID}, missao_id uuid NOT NULL REFERENCES missoes, conta_id uuid NOT NULL REFERENCES contas,
    situacao text NOT NULL CHECK (situacao IN ('reservada','confirmada','presente','finalizada','analise','falta','barrada','saiu','perdeu')),
    antes text, entrada_em timestamptz, saida_em timestamptz, manual boolean NOT NULL DEFAULT false, pela_loja boolean NOT NULL DEFAULT false,
    horas_ok_em timestamptz, valor_centavos int, atraso_min int,
    nota_pessoa int CHECK (nota_pessoa BETWEEN 1 AND 5), nota_pessoa_texto text NOT NULL DEFAULT '', nota_pessoa_em timestamptz,
    nota_loja int CHECK (nota_loja BETWEEN 0 AND 5), nota_loja_texto text NOT NULL DEFAULT '', nota_loja_em timestamptz,
    extra_min int, extra_estado text CHECK (extra_estado IN ('pedida','aceita','recusada')),
    negada jsonb, acerto jsonb, ${TEMPO})`);
  // Quem saiu pode reservar de novo; ninguém ocupa dois lugares na mesma missão.
  await sql("CREATE UNIQUE INDEX participacoes_uma ON participacoes (missao_id, conta_id) WHERE situacao NOT IN ('saiu','perdeu')");
  await sql("CREATE INDEX participacoes_conta ON participacoes (conta_id, situacao)");
  await sql("CREATE INDEX participacoes_missao ON participacoes (missao_id)");

  await sql(`CREATE TABLE participacao_historico (
    id bigserial PRIMARY KEY, participacao_id uuid NOT NULL REFERENCES participacoes, de text, para text NOT NULL,
    por uuid, acao text NOT NULL, detalhe jsonb NOT NULL DEFAULT '{}', informado_em timestamptz, em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE INDEX historico_participacao ON participacao_historico (participacao_id, em)");

  await sql(`CREATE TABLE suspensoes (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, participacao_id uuid REFERENCES participacoes,
    desde date NOT NULL, ate date NOT NULL, justificativa jsonb, encerrada_em timestamptz, encerrada_motivo text, ${TEMPO})`);
  await sql("CREATE INDEX suspensoes_conta ON suspensoes (conta_id, ate) WHERE encerrada_em IS NULL");

  await sql(`CREATE TABLE relacoes (
    empresa_id uuid NOT NULL REFERENCES empresas, conta_id uuid NOT NULL REFERENCES contas,
    tipo text NOT NULL CHECK (tipo IN ('favorito','bloqueado','escondida')), criado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (empresa_id, conta_id, tipo))`);
  await sql("CREATE INDEX relacoes_conta ON relacoes (conta_id, tipo)");
  await sql(`CREATE TABLE listas_pessoa (
    conta_id uuid NOT NULL REFERENCES contas, missao_id uuid NOT NULL REFERENCES missoes,
    tipo text NOT NULL CHECK (tipo IN ('salva','avise')), criado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (conta_id, missao_id, tipo))`);
  await sql("CREATE INDEX listas_missao ON listas_pessoa (missao_id, tipo)");
  await sql(`CREATE TABLE modelos (${ID}, empresa_id uuid NOT NULL REFERENCES empresas ON DELETE CASCADE, dados jsonb NOT NULL, ${TEMPO})`);
  await sql(`CREATE TABLE cursos_feitos (conta_id uuid NOT NULL REFERENCES contas, curso text NOT NULL, em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (conta_id, curso))`);
}
export async function down(sql) { for (const t of TABELAS) await sql(`DROP TABLE IF EXISTS ${t} CASCADE`); }
