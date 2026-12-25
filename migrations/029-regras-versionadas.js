/**
 * Regras em versões que só crescem, e a versão em cada registro. Contrato: Maturacao/14-regras-versionadas.md.
 * A versão 1 são os valores iniciais do código. O que a equipe já tinha trocado em `conteudos` vira as versões seguintes, na ordem da auditoria.
 */
import { FUNCOES_PADRAO } from "../src/config/funcoes.js";
import { RECEBER_PADRAO, REGRAS_PADRAO } from "../src/config/regras.js";
import { diferencas } from "../src/utils/regras-diferencas.js";

const COM_VERSAO = ["missoes", "participacoes", "suspensoes", "ganhos", "repasses", "cobrancas"];
const texto = (v) => `'${String(v).replaceAll("'", "''")}'`;
const json = (v) => `${texto(JSON.stringify(v))}::jsonb`;

/** As trocas antigas, na ordem. A auditoria guarda o valor de ANTES de cada troca; o de depois é o "antes" da seguinte, e o da última é o que está valendo. */
async function trocasAntigas(sql) {
  const [atuais] = await sql("SELECT chave, valor, por, atualizado_em AS em FROM conteudos WHERE chave IN ('regras', 'funcoes')");
  const [eventos] = await sql("SELECT conta_id AS por, alvo AS chave, detalhe->'antes' AS antes, em FROM auditoria WHERE acao IN ('conteudo.trocar', 'conteudo.voltar') AND alvo IN ('regras', 'funcoes') ORDER BY em, id");
  const vale = (chave) => atuais.find((c) => c.chave === chave)?.valor ?? null;
  const trocas = eventos.map((e, i) => { const outra = eventos.slice(i + 1).find((x) => x.chave === e.chave); return { ...e, valor: outra ? outra.antes : vale(e.chave) }; });
  // Sem rastro na auditoria, o que está valendo ainda precisa entrar.
  for (const c of atuais) if (!trocas.some((t) => t.chave === c.chave)) trocas.push(c);
  return trocas.sort((a, b) => a.em - b.em);
}
export async function up(sql) {
  await sql(`CREATE TABLE regras_versoes (
    versao int PRIMARY KEY CHECK (versao > 0), valores jsonb NOT NULL, mudancas jsonb NOT NULL DEFAULT '[]',
    por uuid, por_nome text NOT NULL DEFAULT '', motivo text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '', em timestamptz NOT NULL DEFAULT now())`);
  const gravar = (versao, valores, { mudancas = [], por = null, motivo, em }) => sql(`INSERT INTO regras_versoes (versao, valores, mudancas, por, por_nome, motivo, em)
    VALUES (${versao}, ${json(valores)}, ${json(mudancas)}, ${por ? texto(por) : "NULL"}, coalesce((SELECT email FROM contas WHERE id = ${por ? `${texto(por)}::uuid` : "NULL"}), ''), ${texto(motivo)}, ${em ? texto(em.toISOString()) : "now()"})`);

  const trocas = await trocasAntigas(sql);
  const [[{ inicio }]] = await sql("SELECT least(now(), (SELECT min(criado_em) FROM contas), (SELECT min(criado_em) FROM missoes)) AS inicio");
  const primeira = trocas.length && trocas[0].em < inicio ? new Date(trocas[0].em - 1000) : inicio;
  let versao = 1, valores = { ...REGRAS_PADRAO, FUNCOES: FUNCOES_PADRAO, RECEBER: RECEBER_PADRAO };
  await gravar(1, valores, { motivo: "Valores iniciais", em: primeira });
  for (const t of trocas) {
    const novos = t.chave === "funcoes" ? { ...valores, FUNCOES: t.valor ?? FUNCOES_PADRAO } : { ...valores, ...REGRAS_PADRAO, ...t.valor };
    const mudancas = diferencas(valores, novos);
    if (!mudancas.length) continue;
    valores = novos;
    await gravar(++versao, valores, { mudancas, por: t.por, motivo: "Trocada antes do histórico de versões", em: t.em });
  }
  await sql("DELETE FROM conteudos WHERE chave IN ('regras', 'funcoes')");

  // Só cresce, e nem esvaziar a tabela é permitido. A conta de quem trocou não é referência: o histórico sobrevive a ela.
  await sql("CREATE FUNCTION regras_fechadas() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'versão de regra não muda nem some'; END $$");
  await sql("CREATE TRIGGER regras_versoes_fixas BEFORE UPDATE OR DELETE ON regras_versoes FOR EACH ROW EXECUTE FUNCTION regras_fechadas()");
  await sql("CREATE TRIGGER regras_versoes_cheias BEFORE TRUNCATE ON regras_versoes FOR EACH STATEMENT EXECUTE FUNCTION regras_fechadas()");

  // Rede de segurança: quem criar sem dizer a versão fica com a que vale naquele instante, e nunca sem nenhuma.
  await sql("CREATE FUNCTION regra_atual() RETURNS int LANGUAGE sql STABLE AS $$ SELECT max(versao) FROM regras_versoes $$");
  for (const t of COM_VERSAO) {
    await sql(`ALTER TABLE ${t} ADD COLUMN regra_versao int NOT NULL DEFAULT 1 REFERENCES regras_versoes (versao)`);
    if (versao > 1) await sql(`UPDATE ${t} SET regra_versao = coalesce((SELECT max(v.versao) FROM regras_versoes v WHERE v.em <= ${t}.criado_em), 1)`);
    await sql(`ALTER TABLE ${t} ALTER COLUMN regra_versao SET DEFAULT regra_atual()`);
  }
  // Nunca o próprio dia: horas confirmadas na sexta vão no Pix da outra semana.
  await sql(`CREATE FUNCTION repasse_depois_de(quando timestamptz, regra int) RETURNS date LANGUAGE sql STABLE AS $$
    SELECT d.dia + coalesce(nullif((((SELECT coalesce((valores->>'REPASSE_DIA_SEMANA')::int, ${REGRAS_PADRAO.REPASSE_DIA_SEMANA}) FROM regras_versoes WHERE versao = regra) - extract(dow FROM d.dia)::int + 7) % 7), 0), 7)
    FROM (SELECT (quando AT TIME ZONE 'America/Sao_Paulo')::date AS dia) d $$`);
  await sql("ALTER TABLE ganhos ADD COLUMN repasse_previsto date");
  await sql("UPDATE ganhos SET repasse_previsto = repasse_depois_de(criado_em, regra_versao)");
  await sql("ALTER TABLE ganhos ALTER COLUMN repasse_previsto SET DEFAULT repasse_depois_de(now(), regra_atual()), ALTER COLUMN repasse_previsto SET NOT NULL");
  await sql("CREATE INDEX ganhos_previstos ON ganhos (repasse_previsto) WHERE repasse_id IS NULL");
  // Até quando a equipe prometeu o Pix antecipado.
  await sql("ALTER TABLE repasses ADD COLUMN previsto_em timestamptz");
}
export async function down(sql) {
  const [[v]] = await sql("SELECT versao, valores FROM regras_versoes ORDER BY versao DESC LIMIT 1");
  const { FUNCOES, RECEBER: _, ...regras } = v.valores;
  if (v.versao > 1) await sql(`INSERT INTO conteudos (chave, valor) VALUES ('regras', ${json(regras)}), ('funcoes', ${json(FUNCOES)})`);
  await sql("ALTER TABLE repasses DROP COLUMN previsto_em");
  await sql("ALTER TABLE ganhos DROP COLUMN repasse_previsto");
  for (const t of COM_VERSAO) await sql(`ALTER TABLE ${t} DROP COLUMN regra_versao`);
  await sql("DROP TABLE regras_versoes");
  await sql("DROP FUNCTION repasse_depois_de(timestamptz, int)");
  await sql("DROP FUNCTION regra_atual()");
  await sql("DROP FUNCTION regras_fechadas()");
}
