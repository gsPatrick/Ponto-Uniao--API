const TABELAS = ["auditoria", "idempotencias", "limites", "gestores", "unidades", "empresas", "autonomos", "arquivos", "cadastros", "aceites", "codigos", "sessoes", "contas"];
const TEMPO = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
const ID = "id uuid PRIMARY KEY DEFAULT gen_random_uuid()";

export async function up(sql) {
  await sql(`CREATE TABLE contas (
    ${ID},
    tipo text NOT NULL CHECK (tipo IN ('autonomo','gestor','equipe')),
    email text NOT NULL CHECK (email = lower(email)),
    senha_hash text NOT NULL,
    email_confirmado_em timestamptz,
    cpf_cifrado bytea, cpf_indice text,
    celular text NOT NULL DEFAULT '',
    situacao text NOT NULL DEFAULT 'ativa' CHECK (situacao IN ('ativa','desativada')),
    motivo text NOT NULL DEFAULT '',
    duas_etapas boolean NOT NULL DEFAULT false,
    preferencias jsonb NOT NULL DEFAULT '{}',
    excluida_em timestamptz, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX contas_email ON contas (tipo, email) WHERE excluida_em IS NULL");
  // Quem só começou o cadastro não segura o CPF de ninguém.
  await sql("CREATE UNIQUE INDEX contas_cpf ON contas (cpf_indice) WHERE tipo = 'autonomo' AND email_confirmado_em IS NOT NULL AND excluida_em IS NULL");

  await sql(`CREATE TABLE sessoes (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    aparelho text NOT NULL DEFAULT '', navegador text NOT NULL DEFAULT '', sistema text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '',
    preferencias jsonb NOT NULL DEFAULT '{}',
    ultimo_acesso timestamptz NOT NULL DEFAULT now(), encerrada_em timestamptz, ${TEMPO})`);
  await sql("CREATE INDEX sessoes_conta ON sessoes (conta_id) WHERE encerrada_em IS NULL");

  await sql(`CREATE TABLE codigos (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    uso text NOT NULL CHECK (uso IN ('cadastro','senha','duasEtapas','contato')),
    codigo_hash text NOT NULL, novo_valor text,
    tentativas int NOT NULL DEFAULT 0, vence_em timestamptz NOT NULL, usado_em timestamptz,
    pedido_hash text, permissao_hash text, permissao_vence_em timestamptz, ${TEMPO}, UNIQUE (conta_id, uso))`);

  await sql(`CREATE TABLE aceites (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    versao text NOT NULL, documentos jsonb NOT NULL, ip text NOT NULL DEFAULT '', ${TEMPO}, UNIQUE (conta_id, versao))`);

  await sql(`CREATE TABLE cadastros (
    conta_id uuid PRIMARY KEY REFERENCES contas ON DELETE CASCADE,
    tipo text NOT NULL CHECK (tipo IN ('autonomo','empresa')),
    status text NOT NULL DEFAULT 'email' CHECK (status IN ('email','dados','analise','corrigir','recusado','aprovado','concluido')),
    max int NOT NULL DEFAULT 0,
    dados_cifrados bytea, cnpj text,
    motivo text NOT NULL DEFAULT '', corrigir jsonb NOT NULL DEFAULT '[]', revisao boolean NOT NULL DEFAULT false,
    enviado_em timestamptz, decidido_em timestamptz, decidido_por uuid REFERENCES contas, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX cadastros_cnpj ON cadastros (cnpj) WHERE status <> 'email'");
  await sql("CREATE INDEX cadastros_fila ON cadastros (enviado_em) WHERE status = 'analise' OR revisao");

  await sql(`CREATE TABLE arquivos (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE,
    papel text NOT NULL, mime text NOT NULL, tamanho int NOT NULL DEFAULT 0,
    situacao text NOT NULL DEFAULT 'esperando' CHECK (situacao IN ('esperando','pronto','trocado')), ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX arquivos_papel ON arquivos (conta_id, papel) WHERE situacao = 'pronto'");

  await sql(`CREATE TABLE autonomos (
    conta_id uuid PRIMARY KEY REFERENCES contas ON DELETE CASCADE,
    nome text NOT NULL, apelido text NOT NULL DEFAULT '', bio text NOT NULL DEFAULT '',
    experiencias jsonb NOT NULL DEFAULT '[]', transporte text NOT NULL DEFAULT '',
    endereco text NOT NULL DEFAULT '', latitude double precision, longitude double precision,
    contato_nome text NOT NULL DEFAULT '', contato_telefone text NOT NULL DEFAULT '',
    pix_tipo text NOT NULL DEFAULT 'cpf', pix_cifrado bytea, ${TEMPO})`);

  await sql(`CREATE TABLE empresas (
    ${ID}, nome text NOT NULL, razao text NOT NULL, cnpj text NOT NULL UNIQUE,
    telefone text NOT NULL DEFAULT '', email text NOT NULL, segmento text NOT NULL, sobre text NOT NULL DEFAULT '',
    desde date NOT NULL, procuracao boolean NOT NULL DEFAULT false,
    situacao text NOT NULL DEFAULT 'ativa' CHECK (situacao IN ('ativa','bloqueada','desativada')), motivo text NOT NULL DEFAULT '',
    email_fatura text NOT NULL, pagamento text NOT NULL DEFAULT 'boleto' CHECK (pagamento IN ('boleto','pix')),
    pedido text NOT NULL DEFAULT '', limite_centavos bigint NOT NULL DEFAULT 0 CHECK (limite_centavos >= 0),
    separar boolean NOT NULL DEFAULT false, auto_horas text NOT NULL DEFAULT 'nunca' CHECK (auto_horas IN ('nunca','24','48','72')),
    modo text NOT NULL DEFAULT 'fatura' CHECK (modo IN ('fatura','saldo')), ${TEMPO})`);

  await sql(`CREATE TABLE unidades (
    ${ID}, empresa_id uuid NOT NULL REFERENCES empresas ON DELETE CASCADE,
    nome text NOT NULL, cep text NOT NULL DEFAULT '', endereco text NOT NULL, chegada text NOT NULL DEFAULT '',
    latitude double precision, longitude double precision, fuso text NOT NULL DEFAULT 'America/Sao_Paulo',
    removida_em timestamptz, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX unidades_nome ON unidades (empresa_id, lower(nome)) WHERE removida_em IS NULL");

  await sql(`CREATE TABLE gestores (
    ${ID}, empresa_id uuid NOT NULL REFERENCES empresas ON DELETE CASCADE,
    conta_id uuid UNIQUE REFERENCES contas, unidade_id uuid REFERENCES unidades,
    nome text NOT NULL, email text NOT NULL CHECK (email = lower(email)),
    papel text NOT NULL CHECK (papel IN ('dono','gerente','financeiro')),
    convite_hash text UNIQUE, convite_vence_em timestamptz, aceito_em timestamptz, removido_em timestamptz, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX gestores_email ON gestores (empresa_id, email) WHERE removido_em IS NULL");

  await sql("CREATE TABLE limites (chave text PRIMARY KEY, quantos int NOT NULL, ate timestamptz NOT NULL)");
  await sql(`CREATE TABLE idempotencias (
    conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, chave text NOT NULL, pedido_hash text NOT NULL,
    status int, corpo jsonb, em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (conta_id, chave))`);
  await sql(`CREATE TABLE auditoria (
    id bigserial PRIMARY KEY, conta_id uuid, acao text NOT NULL, alvo text NOT NULL DEFAULT '',
    detalhe jsonb NOT NULL DEFAULT '{}', ip text NOT NULL DEFAULT '', em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE INDEX auditoria_alvo ON auditoria (alvo, em)");
}
export async function down(sql) { for (const t of TABELAS) await sql(`DROP TABLE IF EXISTS ${t} CASCADE`); }
