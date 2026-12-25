/**
 * Os textos dos e-mails entram em `conteudos_versoes`, na chave `emails`, com uma cópia do dia em 104-textos-dos-emails.json.
 * `entregas.conteudo_versao`: o aviso por e-mail também sai com o texto de quando entrou na fila.
 * Desfazer tira só a coluna: versão de conteúdo não some, e o código antigo ignora a chave.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const COPIA = readFileSync(new URL("./104-textos-dos-emails.json", import.meta.url), "utf8"), SOMA = "f17487815fdfdf72";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("104-textos-dos-emails.json mudou. Migração aplicada não muda: use gravarInicial em uma migração nova.");
export async function up(sql) {
  await gravarInicial(sql, "emails", JSON.parse(COPIA));
  // Padrão fixo primeiro: o banco preenche as linhas antigas sem reescrever a tabela.
  const [[{ versao }]] = await sql("SELECT max(versao) AS versao FROM conteudos_versoes");
  await sql(`ALTER TABLE entregas ADD COLUMN conteudo_versao int NOT NULL DEFAULT ${versao} REFERENCES conteudos_versoes (versao)`);
  await sql("ALTER TABLE entregas ALTER COLUMN conteudo_versao SET DEFAULT conteudo_atual()");
}
export const down = (sql) => sql("ALTER TABLE entregas DROP COLUMN conteudo_versao");
