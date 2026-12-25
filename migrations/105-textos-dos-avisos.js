/**
 * Os textos e os canais dos avisos entram em `conteudos_versoes`, na chave `avisos`, com uma cópia do dia em 105-textos-dos-avisos.json.
 * Em `eventos`: `modelo` diz qual aviso é, `conteudo_versao`, de que versão veio o texto, e `no_sino`, se ele aparece no sino. Os de antes, e os que
 * ainda mandam o texto pronto, ficam sem modelo.
 * Desfazer tira só as colunas: versão de conteúdo não some, e o código antigo ignora a chave.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const COPIA = readFileSync(new URL("./105-textos-dos-avisos.json", import.meta.url), "utf8"), SOMA = "5a4b658d555df30d";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("105-textos-dos-avisos.json mudou. Migração aplicada não muda: use gravarInicial em uma migração nova.");
export async function up(sql) {
  await gravarInicial(sql, "avisos", JSON.parse(COPIA));
  await sql(`ALTER TABLE eventos ADD COLUMN modelo text, ADD COLUMN conteudo_versao int REFERENCES conteudos_versoes (versao), ADD COLUMN no_sino boolean NOT NULL DEFAULT true,
    ADD CONSTRAINT eventos_modelo_e_versao CHECK ((modelo IS NULL) = (conteudo_versao IS NULL))`);
}
export const down = (sql) => sql("ALTER TABLE eventos DROP COLUMN modelo, DROP COLUMN conteudo_versao, DROP COLUMN no_sino");
