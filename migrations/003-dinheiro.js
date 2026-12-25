const TEMPO = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
const ID = "id uuid PRIMARY KEY DEFAULT gen_random_uuid()";
const TABELAS = ["contestacoes", "gastos", "retencoes", "ganhos", "antecipacoes", "repasses", "movimentos", "cobrancas", "fatura_itens", "faturas"];

export async function up(sql) {
  await sql(`CREATE TABLE faturas (
    ${ID}, empresa_id uuid NOT NULL REFERENCES empresas, unidade_id uuid REFERENCES unidades,
    competencia text NOT NULL CHECK (competencia ~ '^\\d{4}-\\d{2}$'), vencimento date NOT NULL, fechada_em timestamptz NOT NULL,
    total_centavos bigint NOT NULL, taxa_centavos bigint NOT NULL DEFAULT 0,
    situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta','paga')), paga_em timestamptz, metodo text, nota_fiscal text, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX faturas_uma ON faturas (empresa_id, competencia, coalesce(unidade_id, '00000000-0000-0000-0000-000000000000'))");
  await sql(`CREATE TABLE fatura_itens (
    ${ID}, fatura_id uuid NOT NULL REFERENCES faturas ON DELETE CASCADE, participacao_id uuid UNIQUE REFERENCES participacoes,
    missao_id uuid NOT NULL REFERENCES missoes, minutos int NOT NULL, centavos bigint NOT NULL, texto text NOT NULL DEFAULT '', ${TEMPO})`);
  await sql("CREATE INDEX fatura_itens_fatura ON fatura_itens (fatura_id)");

  await sql(`CREATE TABLE cobrancas (
    ${ID}, empresa_id uuid NOT NULL REFERENCES empresas, fatura_id uuid REFERENCES faturas, unidade_id uuid REFERENCES unidades,
    metodo text NOT NULL CHECK (metodo IN ('pix','boleto')), centavos bigint NOT NULL CHECK (centavos > 0), codigo text NOT NULL DEFAULT '',
    situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta','paga','vencida','cancelada')),
    id_externo text UNIQUE, vence_em timestamptz NOT NULL, paga_em timestamptz, pedida_por uuid REFERENCES gestores, pedida_por_nome text NOT NULL DEFAULT '',
    ${TEMPO}, CHECK ((fatura_id IS NULL) <> (unidade_id IS NULL)))`);
  await sql(`CREATE TABLE movimentos (
    ${ID}, unidade_id uuid NOT NULL REFERENCES unidades, tipo text NOT NULL CHECK (tipo IN ('recarga','missao','estorno')),
    centavos bigint NOT NULL CHECK (centavos <> 0), por text NOT NULL DEFAULT '', texto text NOT NULL, detalhe text NOT NULL DEFAULT '',
    missao_id uuid REFERENCES missoes, participacao_id uuid REFERENCES participacoes, chave text NOT NULL UNIQUE, em timestamptz NOT NULL)`);
  await sql("CREATE INDEX movimentos_unidade ON movimentos (unidade_id, em DESC)");
  // O livro só cresce: corrigir é lançar outro movimento.
  await sql("CREATE FUNCTION livro_fechado() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'movimento não muda nem some'; END $$");
  await sql("CREATE TRIGGER movimentos_fixos BEFORE UPDATE OR DELETE ON movimentos FOR EACH ROW EXECUTE FUNCTION livro_fechado()");

  await sql(`CREATE TABLE repasses (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, dia date NOT NULL, tipo text NOT NULL DEFAULT 'semanal' CHECK (tipo IN ('semanal','antecipado')),
    centavos bigint NOT NULL CHECK (centavos > 0), taxa_centavos bigint NOT NULL DEFAULT 0,
    situacao text NOT NULL DEFAULT 'enviando' CHECK (situacao IN ('enviando','pago','falhou')), motivo text NOT NULL DEFAULT '',
    id_externo text UNIQUE, chave_mascarada text NOT NULL DEFAULT '', semana date, pago_em timestamptz, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX repasses_semana ON repasses (conta_id, dia) WHERE tipo = 'semanal'");
  await sql(`CREATE TABLE ganhos (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas, participacao_id uuid NOT NULL UNIQUE REFERENCES participacoes, missao_id uuid NOT NULL REFERENCES missoes,
    centavos bigint NOT NULL CHECK (centavos >= 0), repasse_id uuid REFERENCES repasses, ${TEMPO})`);
  await sql("CREATE INDEX ganhos_abertos ON ganhos (conta_id) WHERE repasse_id IS NULL");
  await sql("CREATE INDEX ganhos_repasse ON ganhos (repasse_id)");
  await sql(`CREATE TABLE retencoes (
    ${ID}, ganho_id uuid NOT NULL REFERENCES ganhos, motivo text NOT NULL, situacao text NOT NULL DEFAULT 'analise' CHECK (situacao IN ('analise','contestado','liberado','descontado')),
    texto text NOT NULL DEFAULT '', resolvida_em timestamptz, por uuid REFERENCES contas, ${TEMPO})`);
  await sql("CREATE UNIQUE INDEX retencoes_uma ON retencoes (ganho_id) WHERE situacao IN ('analise','contestado')");
  await sql(`CREATE TABLE gastos (
    ${ID}, conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, tipo text NOT NULL, centavos bigint NOT NULL CHECK (centavos > 0),
    dia date NOT NULL, nota text NOT NULL DEFAULT '', ${TEMPO})`);
  await sql("CREATE INDEX gastos_conta ON gastos (conta_id, dia DESC)");
  await sql(`CREATE TABLE contestacoes (
    ${ID}, tipo text NOT NULL CHECK (tipo IN ('ganho','fatura','nota')), conta_id uuid NOT NULL REFERENCES contas, empresa_id uuid REFERENCES empresas,
    ganho_id uuid REFERENCES ganhos, fatura_id uuid REFERENCES faturas, fatura_item_id uuid REFERENCES fatura_itens, participacao_id uuid REFERENCES participacoes,
    motivo text NOT NULL, texto text NOT NULL DEFAULT '', situacao text NOT NULL DEFAULT 'analise' CHECK (situacao IN ('analise','aceita','negada','retirada')),
    resposta text NOT NULL DEFAULT '', credito_centavos bigint, respondida_em timestamptz, respondida_por uuid REFERENCES contas, ${TEMPO})`);
  await sql("CREATE INDEX contestacoes_fila ON contestacoes (tipo, criado_em) WHERE situacao = 'analise'");
  await sql("CREATE INDEX contestacoes_conta ON contestacoes (conta_id)");
}
export async function down(sql) { for (const t of TABELAS) await sql(`DROP TABLE IF EXISTS ${t} CASCADE`); await sql("DROP FUNCTION IF EXISTS livro_fechado"); }
