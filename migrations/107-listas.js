/**
 * As listas que a equipe edita entram em `conteudos_versoes`: `motivos`, `opcoes`, `documentos`, `recusas`, `lgpd` e `limites`. A chave `avisos` ganha os textos
 * dos avisos de documento, fatura e bloqueio. A cópia do dia está em 107-listas.json.
 * `alertas` e `carteiras` passam a guardar a versão do conteúdo: o motivo da recusa aparece com o nome da época.
 * Desfazer tira só as colunas: versão de conteúdo não some, e o código antigo ignora as chaves.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const COPIA = readFileSync(new URL("./107-listas.json", import.meta.url), "utf8"), SOMA = "cd5a0598dfd8e2bf";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("107-listas.json mudou. Migração aplicada não muda: use gravarInicial em uma migração nova.");
const TABELAS = ["alertas", "carteiras"];
export async function up(sql) {
  // Antes das chaves novas: a linha antiga aponta para o que já existia.
  const [[{ inicial }]] = await sql("SELECT max(versao) FILTER (WHERE inicial) AS inicial FROM conteudos_versoes");
  for (const t of TABELAS) {
    await sql(`ALTER TABLE ${t} ADD COLUMN conteudo_versao int NOT NULL DEFAULT ${inicial} REFERENCES conteudos_versoes (versao)`);
    await sql(`ALTER TABLE ${t} ALTER COLUMN conteudo_versao SET DEFAULT conteudo_atual()`);
  }
  for (const [chave, valor] of Object.entries(JSON.parse(COPIA))) await gravarInicial(sql, chave, valor);
}
export async function down(sql) { for (const t of TABELAS) await sql(`ALTER TABLE ${t} DROP COLUMN conteudo_versao`); }
