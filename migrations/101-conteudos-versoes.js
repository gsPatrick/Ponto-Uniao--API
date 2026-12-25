/**
 * O conteúdo que a equipe troca, em versões que só crescem. Contrato: Maturacao/16-tudo-editavel.md.
 * O número é um só para todas as chaves. Os valores iniciais estão em 101-conteudos-versoes.json, uma cópia do dia: publicar um texto novo no código não muda o que alguém já aceitou.
 * O que a equipe tinha trocado em `conteudos` vira as versões seguintes, na ordem da auditoria. A tabela antiga fica guardada, sem uso.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { diferencasDeConteudo } from "../src/utils/conteudo-diferencas.js";

const COPIA = readFileSync(new URL("./101-conteudos-versoes.json", import.meta.url), "utf8"), SOMA = "960dca7a754fbde5";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("101-conteudos-versoes.json mudou. Migração aplicada não muda: use gravarInicial, de src/utils/conteudo-inicial.js, em uma migração nova.");
const INICIAIS = JSON.parse(COPIA);
const texto = (v) => `'${String(v).replaceAll("'", "''")}'`;
const json = (v) => `${texto(JSON.stringify(v))}::jsonb`;
/** O nome de antes e o de agora. O número de exemplo do WhatsApp acaba. */
const PARA = {
  whatsapp: ["contatos", (v) => ({ ...INICIAIS.contatos, whatsapp: v.number ? v.number.replace(/^(?=\d{10,11}$)/, "55") : "" })],
  localCamiseta: ["camiseta", (v) => ({ ...INICIAIS.camiseta, local: v })],
  legal: ["legal", (v) => ({ minuta: false, ...v })],
};
const deAgora = (chave, valor) => { const [nova, mudar] = PARA[chave] ?? [chave, (v) => v]; return { chave: nova, valor: valor === null ? INICIAIS[nova] : mudar(valor) }; };
/** A auditoria guarda o valor de ANTES de cada troca; o de depois é o "antes" da seguinte, e o da última é o que está valendo. */
async function trocasAntigas(sql) {
  const [atuais] = await sql("SELECT chave, valor, por, atualizado_em AS em FROM conteudos WHERE chave NOT IN ('regras', 'funcoes')");
  const [eventos] = await sql("SELECT conta_id AS por, alvo AS chave, detalhe->'antes' AS antes, em FROM auditoria WHERE acao IN ('conteudo.trocar', 'conteudo.voltar') AND alvo NOT IN ('regras', 'funcoes') ORDER BY em, id");
  const vale = (chave) => atuais.find((c) => c.chave === chave)?.valor ?? null;
  const trocas = eventos.map((e, i) => { const outra = eventos.slice(i + 1).find((x) => x.chave === e.chave); return { ...e, valor: outra ? outra.antes ?? null : vale(e.chave) }; });
  // Sem rastro na auditoria, o que está valendo ainda precisa entrar.
  for (const c of atuais) if (!trocas.some((t) => t.chave === c.chave)) trocas.push(c);
  return trocas.sort((a, b) => a.em - b.em).map((t) => ({ ...t, ...deAgora(t.chave, t.valor) })).filter((t) => t.chave in INICIAIS);
}
export async function up(sql) {
  await sql(`CREATE TABLE conteudos_versoes (
    versao int PRIMARY KEY CHECK (versao > 0), chave text NOT NULL, valor jsonb NOT NULL, mudancas jsonb NOT NULL DEFAULT '[]', inicial boolean NOT NULL DEFAULT false,
    por uuid, por_nome text NOT NULL DEFAULT '', motivo text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '', em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE INDEX conteudos_versoes_chave ON conteudos_versoes (chave, versao DESC)");
  const trocas = await trocasAntigas(sql);
  const [[{ inicio }]] = await sql("SELECT least(now(), (SELECT min(criado_em) FROM contas)) AS inicio");
  const primeira = trocas.length && trocas[0].em < inicio ? new Date(trocas[0].em - 1000) : inicio;
  let versao = 0;
  const gravar = ({ chave, valor, mudancas = [], inicial = false, por = null, motivo, em }) => sql(`INSERT INTO conteudos_versoes (versao, chave, valor, mudancas, inicial, por, por_nome, motivo, em)
    VALUES (${++versao}, ${texto(chave)}, ${json(valor)}, ${json(mudancas)}, ${inicial}, ${por ? texto(por) : "NULL"}, coalesce((SELECT email FROM contas WHERE id = ${por ? `${texto(por)}::uuid` : "NULL"}), ''), ${texto(motivo)}, ${texto(em.toISOString())})`);
  const valendo = structuredClone(INICIAIS);
  for (const [chave, valor] of Object.entries(INICIAIS)) await gravar({ chave, valor, inicial: true, motivo: "Valor inicial", em: primeira });
  for (const { chave, valor, por, em } of trocas) {
    const mudancas = diferencasDeConteudo(valendo[chave], valor);
    if (!mudancas.length) continue;
    valendo[chave] = valor;
    await gravar({ chave, valor, mudancas, por, motivo: "Trocado antes do histórico de versões", em });
  }
  // Só cresce, e nem esvaziar a tabela é permitido. A conta de quem trocou não é referência: o histórico sobrevive a ela.
  await sql("CREATE FUNCTION conteudos_fechados() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'versão de conteúdo não muda nem some'; END $$");
  await sql("CREATE TRIGGER conteudos_versoes_fixas BEFORE UPDATE OR DELETE ON conteudos_versoes FOR EACH ROW EXECUTE FUNCTION conteudos_fechados()");
  await sql("CREATE TRIGGER conteudos_versoes_cheias BEFORE TRUNCATE ON conteudos_versoes FOR EACH STATEMENT EXECUTE FUNCTION conteudos_fechados()");
  await sql("CREATE FUNCTION conteudo_atual() RETURNS int LANGUAGE sql STABLE AS $$ SELECT max(versao) FROM conteudos_versoes $$");
}
/** `conteudos` volta a ter o que está valendo. */
export async function down(sql) {
  const [linhas] = await sql("SELECT DISTINCT ON (chave) chave, valor, inicial, por, em FROM conteudos_versoes ORDER BY chave, versao DESC");
  await sql("DELETE FROM conteudos");
  const antiga = (chave, valor, l) => sql(`INSERT INTO conteudos (chave, valor, por, criado_em, atualizado_em) VALUES (${texto(chave)}, ${json(valor)}, (SELECT id FROM contas WHERE id = ${l.por ? `${texto(l.por)}::uuid` : "NULL"}), ${texto(l.em.toISOString())}, ${texto(l.em.toISOString())})`);
  for (const l of linhas.filter((x) => !x.inicial)) {
    if (l.chave === "contatos") await antiga("whatsapp", { number: l.valor.whatsapp, sample: "(00) 00000-0000" }, l);
    else if (l.chave === "camiseta") await antiga("localCamiseta", l.valor.local, l);
    else if (l.chave === "legal") { const { minuta: _, ...valor } = l.valor; await antiga("legal", valor, l); }
    else if (!["empresa", "privacidade", "remetente", "sitemeta", "telas"].includes(l.chave)) await antiga(l.chave, l.valor, l);
  }
  await sql("DROP FUNCTION conteudo_atual()");
  await sql("DROP TABLE conteudos_versoes");
  await sql("DROP FUNCTION conteudos_fechados()");
}
