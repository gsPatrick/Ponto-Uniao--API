/**
 * Os textos e a ordem das seções do site entram em `conteudos_versoes`, na chave `site`, com uma cópia do dia em 106-textos-do-site.json.
 * Desfazer não tira nada: versão de conteúdo não some, e o código antigo ignora a chave.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const COPIA = readFileSync(new URL("./106-textos-do-site.json", import.meta.url), "utf8"), SOMA = "2e663c6ab4dc9c59";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("106-textos-do-site.json mudou. Migração aplicada não muda: use gravarInicial em uma migração nova.");
export const up = (sql) => gravarInicial(sql, "site", JSON.parse(COPIA));
export const down = async () => {};
